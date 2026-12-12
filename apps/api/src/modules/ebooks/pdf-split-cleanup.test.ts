import { describe, expect, test } from "bun:test";
import { PDF_SPLIT_JOB_TTL_MS } from "./pdf-split-helpers";
import { type PdfSplitSweepDeps, sweepExpiredPdfSplitJobs } from "./pdf-split-cleanup";

function fakeDeps(
  jobs: Array<{ id: number; userId: number }>,
  failFilesFor: number[] = [],
): PdfSplitSweepDeps & { calls: string[]; cutoffs: Date[] } {
  const calls: string[] = [];
  const cutoffs: Date[] = [];
  return {
    calls,
    cutoffs,
    async listExpired(cutoff) {
      cutoffs.push(cutoff);
      return jobs;
    },
    async deleteFiles(userId, jobId) {
      if (failFilesFor.includes(jobId)) throw new Error("R2 unreachable");
      calls.push(`files:${userId}/${jobId}`);
    },
    async deleteRow(jobId) {
      calls.push(`row:${jobId}`);
    },
  };
}

describe("sweepExpiredPdfSplitJobs", () => {
  test("asks for jobs older than the 24 hour lifetime", async () => {
    const deps = fakeDeps([]);
    const now = Date.parse("2026-12-12T12:00:00Z");
    await sweepExpiredPdfSplitJobs({ now, deps });
    expect(deps.cutoffs[0]!.getTime()).toBe(now - PDF_SPLIT_JOB_TTL_MS);
  });

  test("deletes the files before the row, for every expired job", async () => {
    const deps = fakeDeps([
      { id: 1, userId: 3 },
      { id: 7, userId: 3 },
    ]);
    const result = await sweepExpiredPdfSplitJobs({ deps });
    expect(result).toEqual({ removed: 2, failed: 0 });
    expect(deps.calls).toEqual(["files:3/1", "row:1", "files:3/7", "row:7"]);
  });

  test("keeps the row when its files could not be deleted, and carries on", async () => {
    const deps = fakeDeps(
      [
        { id: 1, userId: 3 },
        { id: 2, userId: 3 },
      ],
      [1],
    );
    const result = await sweepExpiredPdfSplitJobs({ deps });
    expect(result).toEqual({ removed: 1, failed: 1 });
    expect(deps.calls).toEqual(["files:3/2", "row:2"]);
  });

  test("does nothing when there are no expired jobs", async () => {
    const deps = fakeDeps([]);
    expect(await sweepExpiredPdfSplitJobs({ deps })).toEqual({ removed: 0, failed: 0 });
    expect(deps.calls).toEqual([]);
  });
});
