export function ebookLiveRoomKey(userId: number, ebookId: number): string {
  return `ebook-live:${userId}:${ebookId}`;
}

export type EbookLiveProgressMessage = {
  type: "progress";
  currentPage: number;
  pageCount?: number;
  clientId: string;
  at: number;
  source?: "server";
};

export type EbookLiveAckMessage = {
  type: "ack";
  currentPage: number;
  pageCount: number;
};

export type EbookLiveErrorMessage = {
  type: "error";
  error: string;
};

export function isProgressMessage(value: unknown): value is EbookLiveProgressMessage {
  if (!value || typeof value !== "object") return false;
  const msg = value as Record<string, unknown>;
  return (
    msg.type === "progress" &&
    typeof msg.currentPage === "number" &&
    typeof msg.clientId === "string" &&
    typeof msg.at === "number"
  );
}
