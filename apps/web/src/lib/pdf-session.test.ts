import { expect, test } from "bun:test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { discardLiveSession, dropSession, parkLiveSession, takeLiveSession } from "./pdf-session";

/** Uses the real pdf.js, so an upgrade that moves or renames the teardown call fails here. */
const ONE_PAGE_PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

async function openSession(id: number) {
  const doc = await getDocument({ data: new TextEncoder().encode(ONE_PAGE_PDF), verbosity: 0 }).promise;
  return { id, fileSizeBytes: ONE_PAGE_PDF.length, doc, blobUrl: null };
}

test("parking another book frees the previous one and keeps the new one", async () => {
  const first = await openSession(1);
  const second = await openSession(2);
  parkLiveSession(first);
  expect(first.doc.loadingTask.destroyed).toBe(false);

  parkLiveSession(second);
  expect(first.doc.loadingTask.destroyed).toBe(true);
  expect(second.doc.loadingTask.destroyed).toBe(false);
  expect(takeLiveSession(1)).toBeNull();
  expect(takeLiveSession(2)).toBe(second);

  await dropSession(second);
  expect(second.doc.loadingTask.destroyed).toBe(true);
});

test("discarding the parked book frees it", async () => {
  const session = await openSession(3);
  parkLiveSession(session);
  await discardLiveSession();
  expect(session.doc.loadingTask.destroyed).toBe(true);
  expect(takeLiveSession(3)).toBeNull();
});
