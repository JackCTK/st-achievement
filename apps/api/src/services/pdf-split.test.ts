import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { qpdfExtractPages, qpdfPageCount, zipDirectoryContents } from "./pdf-split";

async function hasQpdf(): Promise<boolean> {
  try {
    const proc = Bun.spawn(["qpdf", "--version"], { stdout: "pipe", stderr: "pipe" });
    const code = await proc.exited;
    return code === 0;
  } catch {
    return false;
  }
}

async function hasZip(): Promise<boolean> {
  try {
    const proc = Bun.spawn(["zip", "-v"], { stdout: "pipe", stderr: "pipe" });
    const code = await proc.exited;
    return code === 0;
  } catch {
    return false;
  }
}

/** Minimal 1-page PDF; qpdf will still report page count. */
const MINI_PDF = `%PDF-1.1
1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj
2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj
3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>endobj
xref
0 4
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
trailer<< /Size 4 /Root 1 0 R >>
startxref
190
%%EOF
`;

describe("pdf-split qpdf smoke", () => {
  test("counts pages and zips a single extracted part when qpdf/zip exist", async () => {
    if (!(await hasQpdf()) || !(await hasZip())) {
      return;
    }

    const dir = await mkdtemp(join(tmpdir(), "pdf-split-"));
    try {
      const source = join(dir, "source.pdf");
      const parts = join(dir, "parts");
      const part1 = join(parts, "doc_part_1.pdf");
      const zipPath = join(dir, "out.zip");
      await writeFile(source, MINI_PDF);
      await mkdir(parts, { recursive: true });

      const pages = await qpdfPageCount(source);
      expect(pages).toBeGreaterThanOrEqual(1);

      await qpdfExtractPages(source, part1, 1, pages);
      const zipBytes = await zipDirectoryContents(parts, zipPath);
      expect(zipBytes).toBeGreaterThan(0);
      expect(await Bun.file(zipPath).exists()).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
