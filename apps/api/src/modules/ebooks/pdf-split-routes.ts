import { and, eq } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { db } from "../../db";
import { pdfSplitJobs } from "../../db/schema";
import {
  DEFAULT_PART_LABEL,
  isJobExpired,
  normalizePartLabel,
  toPdfSplitJobDto,
} from "./pdf-split-helpers";
import { authPlugin, requireUser } from "../../platform/auth/plugin";
import { APP_FORBIDDEN, appGuard, assertAppAccess } from "../../platform/access/guard";
import { resolveDownloadUser } from "./route-shared";
import {
  localPathForKey,
  deleteTmpUpload,
  logLeftover,
  MAX_CHUNK_BYTES,
  writeUploadChunk,
} from "../../platform/storage/ebook-storage";
import {
  deletePdfSplitJobFiles,
  pdfSplitJobDir,
  processPdfSplitJob,
  readPdfSplitUploadMeta,
  writePdfSplitUploadMeta,
} from "./pdf-split";
import { Int32 } from "../../platform/http/int32";

const jobDto = t.Object({
  id: Int32(),
  userId: Int32(),
  status: t.Union([
    t.Literal("uploading"),
    t.Literal("processing"),
    t.Literal("ready"),
    t.Literal("failed"),
  ]),
  originalFilename: t.String(),
  pagesPerPart: Int32(),
  pageCount: Int32(),
  partCount: Int32(),
  fileSizeBytes: Int32(),
  zipBytes: Int32(),
  libraryFolderId: t.Union([Int32(), t.Null()]),
  libraryEbookCount: Int32(),
  error: t.Union([t.String(), t.Null()]),
  createdAt: t.String(),
  updatedAt: t.String(),
});

async function loadOwnedJob(userId: number, jobId: number) {
  const [row] = await db
    .select()
    .from(pdfSplitJobs)
    .where(and(eq(pdfSplitJobs.id, jobId), eq(pdfSplitJobs.userId, userId)))
    .limit(1);
  return row ?? null;
}

async function expireJobIfNeeded(row: typeof pdfSplitJobs.$inferSelect) {
  if (!isJobExpired(row.createdAt)) return row;
  try {
    await deletePdfSplitJobFiles(row.userId, row.id);
    await db.delete(pdfSplitJobs).where(eq(pdfSplitJobs.id, row.id));
  } catch (error) {
    // The row stays, so the hourly sweep tries again.
    console.error(`[pdf-split] could not remove expired job ${row.id}:`, error);
  }
  throw new Error("NOT_FOUND");
}

export const pdfSplitRoutes = new Elysia({ prefix: "/pdf-split" })
  .use(authPlugin)
  .onBeforeHandle(appGuard("pdf-split"))
  .onError(({ error, set }) => {
    if (error instanceof Error && error.message === APP_FORBIDDEN) {
      set.status = 403;
      return { error: "App access required" };
    }
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    if (error instanceof Error && error.message === "NOT_FOUND") {
      set.status = 404;
      return { error: "Split job not found" };
    }
    if (error instanceof Error && error.message === "INVALID_FILE") {
      set.status = 400;
      return { error: "Only PDF files are allowed" };
    }
    if (error instanceof Error && error.message === "INVALID_CHUNK") {
      set.status = 400;
      return { error: "Invalid upload chunk" };
    }
    if (error instanceof Error && error.message === "INVALID_PAGES") {
      set.status = 400;
      return { error: "pagesPerPart must be a positive integer" };
    }
    if (error instanceof Error && error.message === "FOLDER_NAME_INVALID") {
      set.status = 400;
      return { error: "E-book folder name is required when saving to the library" };
    }
    if (error instanceof Error && error.message === "FILES_NOT_DELETED") {
      set.status = 500;
      return { error: "The split job could not be deleted. Please try again." };
    }
    if (error instanceof Error && error.message === "NOT_READY") {
      set.status = 409;
      return { error: "Split job is not ready for download" };
    }
    if (error instanceof Error && error.message.startsWith("QPDF_")) {
      set.status = 500;
      return { error: "Failed to split PDF with qpdf" };
    }
    if (error instanceof Error && error.message.startsWith("ZIP_FAILED")) {
      set.status = 500;
      return { error: "Failed to create ZIP of PDF parts" };
    }
  })
  .post(
    "/uploads",
    async ({ user, body, set }) => {
      const current = requireUser(user);
      const pagesPerPart = Math.floor(body.pagesPerPart);
      if (!Number.isFinite(pagesPerPart) || pagesPerPart < 1) {
        throw new Error("INVALID_PAGES");
      }
      const originalFilename = body.originalFilename.trim() || "document.pdf";
      if (
        !originalFilename.toLowerCase().endsWith(".pdf") &&
        body.mimeType !== "application/pdf"
      ) {
        throw new Error("INVALID_FILE");
      }
      if (!Number.isFinite(body.fileSizeBytes) || body.fileSizeBytes < 1) {
        set.status = 400;
        return { error: "fileSizeBytes is required" };
      }

      const saveToLibrary = Boolean(body.saveToLibrary);
      const folderName = body.folderName?.trim() || null;
      if (saveToLibrary && !folderName) {
        throw new Error("FOLDER_NAME_INVALID");
      }
      const partLabel = normalizePartLabel(body.partLabel ?? DEFAULT_PART_LABEL);

      const uploadId = crypto.randomUUID();
      const [job] = await db
        .insert(pdfSplitJobs)
        .values({
          userId: current.id,
          status: "uploading",
          originalFilename,
          pagesPerPart,
          fileSizeBytes: Math.floor(body.fileSizeBytes),
          updatedAt: new Date(),
        })
        .returning();

      await writePdfSplitUploadMeta(current.id, uploadId, {
        kind: "pdf-split",
        userId: current.id,
        jobId: job.id,
        originalFilename,
        fileSizeBytes: Math.floor(body.fileSizeBytes),
        receivedBytes: 0,
        chunkCount: 0,
        pagesPerPart,
        partLabel,
        saveToLibrary,
        folderName,
        createdAt: new Date().toISOString(),
      });

      return { uploadId, job: toPdfSplitJobDto(job) };
    },
    {
      detail: {
        tags: ["PdfSplit"],
        summary: "Start a chunked PDF split upload (no size cap)",
        security: [{ bearerAuth: [] }],
      },
      body: t.Object({
        originalFilename: t.String({ maxLength: 260 }),
        fileSizeBytes: t.Number({ minimum: 1 }),
        pagesPerPart: t.Number({ minimum: 1, maximum: 10_000 }),
        partLabel: t.Optional(t.String({ maxLength: 40 })),
        mimeType: t.Optional(t.String({ maxLength: 128 })),
        saveToLibrary: t.Optional(t.Boolean()),
        folderName: t.Optional(t.String({ maxLength: 80 })),
      }),
      response: {
        200: t.Object({
          uploadId: t.String(),
          job: jobDto,
        }),
        400: t.Object({ error: t.String() }),
      },
    },
  )
  .put(
    "/uploads/:uploadId",
    async ({ user, params, query, body }) => {
      const current = requireUser(user);
      const meta = await readPdfSplitUploadMeta(current.id, params.uploadId);
      if (!meta) throw new Error("NOT_FOUND");

      const index = Number(query.index);
      if (!Number.isInteger(index) || index !== meta.chunkCount) {
        throw new Error("INVALID_CHUNK");
      }

      const bytes = body instanceof Uint8Array ? body : new Uint8Array(body as ArrayBuffer);
      if (bytes.byteLength < 1 || bytes.byteLength > MAX_CHUNK_BYTES) {
        throw new Error("INVALID_CHUNK");
      }
      if (meta.receivedBytes + bytes.byteLength > meta.fileSizeBytes) {
        throw new Error("INVALID_CHUNK");
      }

      await writeUploadChunk(current.id, params.uploadId, index, bytes);
      meta.receivedBytes += bytes.byteLength;
      meta.chunkCount += 1;
      await writePdfSplitUploadMeta(current.id, params.uploadId, meta);

      return { receivedBytes: meta.receivedBytes, chunkCount: meta.chunkCount };
    },
    {
      detail: {
        tags: ["PdfSplit"],
        summary: "Upload one PDF chunk",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ uploadId: t.String() }),
      query: t.Object({ index: t.Numeric() }),
      parse: "arrayBuffer",
    },
  )
  .post(
    "/uploads/:uploadId/complete",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const meta = await readPdfSplitUploadMeta(current.id, params.uploadId);
      if (!meta) throw new Error("NOT_FOUND");
      if (meta.chunkCount < 1 || meta.receivedBytes !== meta.fileSizeBytes) {
        throw new Error("INVALID_CHUNK");
      }

      const job = await loadOwnedJob(current.id, meta.jobId);
      if (!job) throw new Error("NOT_FOUND");

      // Already finishing / finished — idempotent for client retries after CF 502.
      if (job.status === "processing" || job.status === "ready") {
        set.status = 202;
        return { job: toPdfSplitJobDto(job) };
      }
      if (job.status === "failed") {
        set.status = 409;
        return { job: toPdfSplitJobDto(job), error: job.error || "Failed to split PDF" };
      }

      const [processing] = await db
        .update(pdfSplitJobs)
        .set({ status: "processing", updatedAt: new Date(), error: "" })
        .where(eq(pdfSplitJobs.id, job.id))
        .returning();

      // Return immediately so Cloudflare (~100s) does not 502 on large PDFs.
      // Client polls GET /pdf-split/jobs/:id until ready|failed.
      void (async () => {
        try {
          const result = await processPdfSplitJob({
            userId: current.id,
            jobId: job.id,
            uploadId: params.uploadId,
            originalFilename: meta.originalFilename,
            pagesPerPart: meta.pagesPerPart,
            partLabel: meta.partLabel || DEFAULT_PART_LABEL,
            chunkCount: meta.chunkCount,
            saveToLibrary: Boolean(meta.saveToLibrary),
            folderName: meta.folderName ?? null,
          });
          const [kept] = await db
            .update(pdfSplitJobs)
            .set({
              status: "ready",
              pageCount: result.pageCount,
              partCount: result.partCount,
              zipBytes: result.zipBytes,
              zipStorageKey: result.zipStorageKey,
              libraryFolderId: result.libraryFolderId,
              libraryEbookCount: result.libraryEbookCount,
              error: "",
              updatedAt: new Date(),
            })
            .where(eq(pdfSplitJobs.id, job.id))
            .returning({ id: pdfSplitJobs.id });
          // The job was deleted during the split, so nothing else knows these files.
          if (!kept) {
            await deletePdfSplitJobFiles(current.id, job.id).catch(logLeftover(pdfSplitJobDir(current.id, job.id)));
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : "SPLIT_FAILED";
          await deleteTmpUpload(current.id, params.uploadId).catch(logLeftover(`upload ${params.uploadId}`));
          await deletePdfSplitJobFiles(current.id, job.id).catch(logLeftover(pdfSplitJobDir(current.id, job.id)));
          await db
            .update(pdfSplitJobs)
            .set({
              status: "failed",
              error: message.slice(0, 500),
              updatedAt: new Date(),
            })
            .where(eq(pdfSplitJobs.id, job.id));
        }
      })();

      set.status = 202;
      return { job: toPdfSplitJobDto(processing) };
    },
    {
      detail: {
        tags: ["PdfSplit"],
        summary: "Finish upload and start async split (poll job status)",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ uploadId: t.String() }),
    },
  )
  .get(
    "/jobs/:id",
    async ({ user, params }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");
      const job = await loadOwnedJob(current.id, id);
      if (!job) throw new Error("NOT_FOUND");
      await expireJobIfNeeded(job);
      return { job: toPdfSplitJobDto(job) };
    },
    {
      detail: {
        tags: ["PdfSplit"],
        summary: "Get split job status",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      response: {
        200: t.Object({ job: jobDto }),
      },
    },
  )
  .get(
    "/jobs/:id/download",
    async ({ user, jwt, query, params }) => {
      const current = await resolveDownloadUser(user, query.token, "pdf-split-download", jwt);
      assertAppAccess(current, "pdf-split");
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");
      const job = await loadOwnedJob(current.id, id);
      if (!job) throw new Error("NOT_FOUND");
      await expireJobIfNeeded(job);
      if (job.status !== "ready" || !job.zipStorageKey) {
        throw new Error("NOT_READY");
      }

      const file = Bun.file(await localPathForKey(job.zipStorageKey));
      if (!(await file.exists())) throw new Error("NOT_FOUND");

      const base = job.originalFilename.replace(/\.pdf$/i, "") || "document";
      const filename = `${base}_parts.zip`;
      return new Response(file, {
        headers: {
          "Content-Type": "application/zip",
          "Content-Length": String(file.size),
          "Content-Disposition": `attachment; filename="${filename.replace(/[^\x20-\x7E]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        },
      });
    },
    {
      detail: {
        tags: ["PdfSplit"],
        summary: "Download ZIP of split PDF parts",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
      query: t.Object({
        token: t.Optional(t.String()),
      }),
    },
  )
  .delete(
    "/jobs/:id",
    async ({ user, params, set }) => {
      const current = requireUser(user);
      const id = Number(params.id);
      if (!Number.isFinite(id) || id <= 0) throw new Error("NOT_FOUND");
      const job = await loadOwnedJob(current.id, id);
      if (!job) throw new Error("NOT_FOUND");
      // Files first: the row stays until they are gone, so the delete can be tried again.
      try {
        await deletePdfSplitJobFiles(job.userId, job.id);
      } catch (error) {
        console.error(`[pdf-split] could not delete the files of job ${job.id}:`, error);
        throw new Error("FILES_NOT_DELETED");
      }
      await db.delete(pdfSplitJobs).where(eq(pdfSplitJobs.id, job.id));

      // A split that was still running can have written files after the first pass.
      await deletePdfSplitJobFiles(job.userId, job.id).catch(logLeftover(pdfSplitJobDir(job.userId, job.id)));
      set.status = 204;
    },
    {
      detail: {
        tags: ["PdfSplit"],
        summary: "Delete a split job and its files",
        security: [{ bearerAuth: [] }],
      },
      params: t.Object({ id: t.String() }),
    },
  );
