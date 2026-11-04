import { apiUrl } from "../api/base";
import { getToken } from "../auth/token";

export type EbookLiveProgress = {
  currentPage: number;
  pageCount?: number;
  clientId: string;
  at: number;
};

export type EbookLiveStatus = "connecting" | "open" | "closed" | "error";

export type EbookLiveHandle = {
  clientId: string;
  sendProgress: (currentPage: number, pageCount?: number) => boolean;
  close: () => void;
  isOpen: () => boolean;
};

function liveUrl(ebookId: number, token: string): string {
  const http = apiUrl(`/ebooks/${ebookId}/live`);
  const ws = http.replace(/^http/i, "ws");
  return `${ws}?token=${encodeURIComponent(token)}`;
}

export function connectEbookLive(options: {
  ebookId: number;
  onProgress: (msg: EbookLiveProgress) => void;
  onStatus?: (status: EbookLiveStatus) => void;
}): EbookLiveHandle {
  const clientId = crypto.randomUUID();
  let ws: WebSocket | null = null;
  let closed = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;

  const setStatus = (status: EbookLiveStatus) => options.onStatus?.(status);

  const clearReconnect = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const connect = () => {
    if (closed) return;
    const token = getToken();
    if (!token) {
      setStatus("error");
      return;
    }
    clearReconnect();
    setStatus("connecting");
    const socket = new WebSocket(liveUrl(options.ebookId, token));
    ws = socket;

    socket.onopen = () => {
      attempt = 0;
      setStatus("open");
    };

    socket.onmessage = (event) => {
      let data: unknown;
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!data || typeof data !== "object") return;
      const msg = data as Record<string, unknown>;
      if (msg.type === "progress") {
        if (typeof msg.clientId === "string" && msg.clientId === clientId) return;
        if (typeof msg.currentPage !== "number" || typeof msg.at !== "number") return;
        if (typeof msg.clientId !== "string") return;
        options.onProgress({
          currentPage: msg.currentPage,
          pageCount: typeof msg.pageCount === "number" ? msg.pageCount : undefined,
          clientId: msg.clientId,
          at: msg.at,
        });
      }
    };

    socket.onerror = () => {
      setStatus("error");
    };

    socket.onclose = () => {
      if (ws === socket) ws = null;
      setStatus("closed");
      if (closed) return;
      const delay = Math.min(10_000, 500 * 2 ** attempt);
      attempt += 1;
      reconnectTimer = setTimeout(connect, delay);
    };
  };

  connect();

  return {
    clientId,
    isOpen: () => ws?.readyState === WebSocket.OPEN,
    sendProgress: (currentPage, pageCount) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      const payload = {
        type: "progress" as const,
        currentPage,
        ...(typeof pageCount === "number" && pageCount > 0 ? { pageCount } : {}),
        clientId,
        at: Date.now(),
      };
      ws.send(JSON.stringify(payload));
      return true;
    },
    close: () => {
      closed = true;
      clearReconnect();
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
      ws = null;
    },
  };
}
