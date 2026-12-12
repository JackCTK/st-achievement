import { eq, lt } from "drizzle-orm";
import { db } from "../../db";
import { pdfSplitJobs } from "../../db/schema";
import { deletePdfSplitJobFiles } from "./pdf-split";
import { PDF_SPLIT_JOB_TTL_MS } from "./pdf-split-helpers";

const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

type ExpiredJob = { id: number; userId: number };

export type PdfSplitSweepDeps = {
  listExpired(cutoff: Date): Promise<ExpiredJob[]>;
  deleteFiles(userId: number, jobId: number): Promise<void>;
  deleteRow(jobId: number): Promise<void>;
};

const realDeps: PdfSplitSweepDeps = {
  listExpired: (cutoff) =>
    db
      .select({ id: pdfSplitJobs.id, userId: pdfSplitJobs.userId })
      .from(pdfSplitJobs)
      .where(lt(pdfSplitJobs.createdAt, cutoff)),
  deleteFiles: deletePdfSplitJobFiles,
  deleteRow: async (jobId) => {
    await db.delete(pdfSplitJobs).where(eq(pdfSplitJobs.id, jobId));
  },
};

export type PdfSplitSweepResult = { removed: number; failed: number };

/**
 * Delete split jobs past their 24 hour lifetime, files first and then the row.
 *
 * The routes already do this when someone opens an expired job, but a job nobody
 * opens again (a failed run, a zip that was never downloaded) kept its row and its
 * files forever, including the copy in R2. The row is only deleted once its files
 * are gone, so a failure is retried on the next sweep.
 */
export async function sweepExpiredPdfSplitJobs(
  options: { now?: number; deps?: PdfSplitSweepDeps } = {},
): Promise<PdfSplitSweepResult> {
  const { now = Date.now(), deps = realDeps } = options;
  const result: PdfSplitSweepResult = { removed: 0, failed: 0 };

  for (const job of await deps.listExpired(new Date(now - PDF_SPLIT_JOB_TTL_MS))) {
    try {
      await deps.deleteFiles(job.userId, job.id);
      await deps.deleteRow(job.id);
      result.removed += 1;
    } catch (error) {
      result.failed += 1;
      console.error(`[pdf-split-sweep] could not remove job ${job.id}:`, error);
    }
  }
  return result;
}

async function runSweep(): Promise<void> {
  try {
    const { removed, failed } = await sweepExpiredPdfSplitJobs();
    if (removed || failed) {
      console.log(`[pdf-split-sweep] removed ${removed} expired split jobs, ${failed} failed`);
    }
  } catch (error) {
    console.error("[pdf-split-sweep] run failed:", error);
  }
}

/** Sweep once now, then every hour. The timer does not keep the process alive. */
export function startPdfSplitSweep(): void {
  void runSweep();
  setInterval(() => void runSweep(), SWEEP_INTERVAL_MS).unref();
}
