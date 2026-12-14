import { and, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { jwt } from "@elysiajs/jwt";
import { db } from "../../db";
import { ebooks, users } from "../../db/schema";
import { env } from "../../env";
import { hasAppAccess } from "../../platform/access/apps";
import { loadAppAccessState } from "../../platform/access/store";
import { toRole } from "../../platform/auth/plugin";
import {
  ebookLiveRoomKey,
  isProgressMessage,
  type EbookLiveProgressMessage,
} from "./live";
import { clampPage, progressPersistFields, toEbookDto } from "./helpers";

type LiveSocketMeta = {
  userId: number;
  ebookId: number;
  room: string;
};

type LiveSender = {
  id: string;
  send: (data: string) => void;
};

const socketMeta = new Map<string, LiveSocketMeta>();
const socketSenders = new Map<string, LiveSender>();
const rooms = new Map<string, Set<string>>();

function joinRoom(room: string, socketId: string) {
  let members = rooms.get(room);
  if (!members) {
    members = new Set();
    rooms.set(room, members);
  }
  members.add(socketId);
}

function leaveRoom(room: string, socketId: string) {
  const members = rooms.get(room);
  if (!members) return;
  members.delete(socketId);
  if (members.size === 0) rooms.delete(room);
}

function broadcastRoom(room: string, exceptId: string, payload: string) {
  const members = rooms.get(room);
  if (!members) return;
  for (const id of members) {
    if (id === exceptId) continue;
    socketSenders.get(id)?.send(payload);
  }
}

async function persistProgress(
  userId: number,
  ebookId: number,
  currentPageRaw: number,
  pageCountRaw?: number,
) {
  const [row] = await db
    .select()
    .from(ebooks)
    .where(and(eq(ebooks.id, ebookId), eq(ebooks.userId, userId)))
    .limit(1);
  if (!row) return null;

  const pageCount =
    typeof pageCountRaw === "number" && pageCountRaw > 0
      ? Math.floor(pageCountRaw)
      : row.pageCount;
  const currentPage = clampPage(currentPageRaw, pageCount);

  const [updated] = await db
    .update(ebooks)
    .set(progressPersistFields(currentPage, pageCount))
    .where(eq(ebooks.id, row.id))
    .returning();

  return updated ? toEbookDto(updated) : null;
}

export const ebookLiveRoutes = new Elysia({ name: "ebook-live" })
  .use(
    jwt({
      name: "jwt",
      secret: env.JWT_SECRET,
      exp: "30d",
    }),
  )
  .ws("/ebooks/:id/live", {
    query: t.Object({
      token: t.String({ minLength: 1 }),
    }),
    params: t.Object({
      id: t.String(),
    }),
    body: t.Object({
      type: t.Literal("progress"),
      currentPage: t.Number({ minimum: 1 }),
      pageCount: t.Optional(t.Number({ minimum: 1 })),
      clientId: t.String({ minLength: 1, maxLength: 128 }),
      at: t.Number(),
    }),
    async open(ws) {
      const ebookId = Number(ws.data.params.id);
      if (!Number.isFinite(ebookId) || ebookId <= 0) {
        ws.send(JSON.stringify({ type: "error", error: "Invalid ebook" }));
        ws.close(4400, "Invalid ebook");
        return;
      }

      const payload = await ws.data.jwt.verify(ws.data.query.token);
      if (!payload || typeof payload.sub !== "string") {
        ws.send(JSON.stringify({ type: "error", error: "Unauthorized" }));
        ws.close(4401, "Unauthorized");
        return;
      }

      const userId = Number(payload.sub);
      if (!Number.isFinite(userId)) {
        ws.send(JSON.stringify({ type: "error", error: "Unauthorized" }));
        ws.close(4401, "Unauthorized");
        return;
      }

      const [user] = await db
        .select({ id: users.id, role: users.role, disabledAt: users.disabledAt })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!user || user.disabledAt) {
        ws.send(JSON.stringify({ type: "error", error: "Unauthorized" }));
        ws.close(4401, "Unauthorized");
        return;
      }
      const role = toRole(user.role);
      const access = await loadAppAccessState(user.id, role);
      if (!hasAppAccess({ role, apps: access.apps }, "ebooks")) {
        ws.send(JSON.stringify({ type: "error", error: "App access required" }));
        ws.close(4403, "Forbidden");
        return;
      }

      const [ebook] = await db
        .select({ id: ebooks.id })
        .from(ebooks)
        .where(and(eq(ebooks.id, ebookId), eq(ebooks.userId, userId)))
        .limit(1);
      if (!ebook) {
        ws.send(JSON.stringify({ type: "error", error: "Ebook not found" }));
        ws.close(4404, "Not found");
        return;
      }

      const room = ebookLiveRoomKey(userId, ebookId);
      socketMeta.set(ws.id, { userId, ebookId, room });
      socketSenders.set(ws.id, {
        id: ws.id,
        send: (data) => {
          try {
            ws.send(data);
          } catch {
            /* closed */
          }
        },
      });
      joinRoom(room, ws.id);
      ws.send(JSON.stringify({ type: "ready", ebookId, room }));
    },
    async message(ws, message) {
      const meta = socketMeta.get(ws.id);
      if (!meta) {
        ws.send(JSON.stringify({ type: "error", error: "Not ready" }));
        return;
      }

      if (!isProgressMessage(message)) {
        ws.send(JSON.stringify({ type: "error", error: "Invalid message" }));
        return;
      }

      const updated = await persistProgress(
        meta.userId,
        meta.ebookId,
        message.currentPage,
        message.pageCount,
      );
      if (!updated) {
        ws.send(JSON.stringify({ type: "error", error: "Ebook not found" }));
        return;
      }

      const outbound: EbookLiveProgressMessage = {
        type: "progress",
        currentPage: updated.currentPage,
        pageCount: updated.pageCount,
        clientId: message.clientId,
        at: message.at,
        source: "server",
      };

      ws.send(
        JSON.stringify({
          type: "ack",
          currentPage: updated.currentPage,
          pageCount: updated.pageCount,
        }),
      );
      broadcastRoom(meta.room, ws.id, JSON.stringify(outbound));
    },
    close(ws) {
      const meta = socketMeta.get(ws.id);
      socketMeta.delete(ws.id);
      socketSenders.delete(ws.id);
      if (meta?.room) leaveRoom(meta.room, ws.id);
    },
  });
