import { apiUrl } from "../api/base";

export type AdminAccessLiveHandle = { close: () => void };

const PING_MS = 25_000;
const MAX_BACKOFF_MS = 30_000;

export function adminAccessLiveUrl(token: string): string {
  const ws = apiUrl("/admin/access/live").replace(/^http/i, "ws");
  return `${ws}?token=${encodeURIComponent(token)}`;
}

/** Delay before reconnect attempt `attempt` (0-based): 1s, 2s, 4s… capped at 30s. */
export function reconnectDelay(attempt: number): number {
  return Math.min(1000 * 2 ** Math.max(0, attempt), MAX_BACKOFF_MS);
}

type VisibilitySource = Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;

/**
 * Keep a live connection only while the tab is visible. An open socket stops the API
 * machine from going idle, so a forgotten background tab would keep it running.
 */
export function connectWhileVisible(
  connect: () => AdminAccessLiveHandle,
  doc: VisibilitySource = document,
): AdminAccessLiveHandle {
  let live: AdminAccessLiveHandle | null = null;

  const update = () => {
    if (doc.hidden) {
      live?.close();
      live = null;
    } else {
      live ??= connect();
    }
  };

  doc.addEventListener("visibilitychange", update);
  update();

  return {
    close() {
      doc.removeEventListener("visibilitychange", update);
      live?.close();
      live = null;
    },
  };
}

/**
 * Admin bell socket: calls `onCount` with the number of pending access requests on
 * connect and whenever it changes. Reconnects with backoff; the server resends the
 * count on every connect, so nothing is missed while disconnected.
 */
export function connectAdminAccessLive(onCount: (count: number) => void): AdminAccessLiveHandle {
  let socket: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;

  const stopTimers = () => {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (pingTimer) clearInterval(pingTimer);
    reconnectTimer = null;
    pingTimer = null;
  };

  const connect = async () => {
    if (closed) return;
    stopTimers();
    let token: string;
    try {
      // A 60-second token for this socket only; the session token stays out of the URL.
      // Imported here so this module (and its test) stays free of the API client.
      const { api } = await import("../api/client");
      token = await api.urlToken("admin-access-live");
    } catch (e) {
      // 401/403: signed out or no longer an admin; retrying will not help.
      const status = (e as { status?: number }).status;
      if (!closed && status !== 401 && status !== 403) {
        reconnectTimer = setTimeout(() => void connect(), reconnectDelay(attempt++));
      }
      return;
    }
    if (closed) return;
    const ws = new WebSocket(adminAccessLiveUrl(token));
    socket = ws;

    ws.onopen = () => {
      attempt = 0;
      // Keeps proxies from dropping an idle connection.
      pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" }));
      }, PING_MS);
    };
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as { type?: string; count?: unknown };
        if (msg.type === "pending" && typeof msg.count === "number") onCount(msg.count);
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = (event) => {
      if (socket === ws) socket = null;
      stopTimers();
      // 4403: not an admin (any more); retrying will not help.
      if (closed || event.code === 4403) return;
      reconnectTimer = setTimeout(() => void connect(), reconnectDelay(attempt++));
    };
  };

  void connect();

  return {
    close() {
      closed = true;
      stopTimers();
      socket?.close();
      socket = null;
    },
  };
}
