import { apiUrl } from "../api/base";
import { getToken } from "../auth/token";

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

  const connect = () => {
    if (closed) return;
    const token = getToken();
    if (!token) return;
    stopTimers();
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
      reconnectTimer = setTimeout(connect, reconnectDelay(attempt++));
    };
  };

  connect();

  return {
    close() {
      closed = true;
      stopTimers();
      socket?.close();
      socket = null;
    },
  };
}
