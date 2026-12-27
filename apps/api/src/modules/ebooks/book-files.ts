import { deleteUploadFile, deleteUploadTree } from "../../platform/storage/ebook-storage";
import { deletePdfCover } from "./pdf-cover";

/** Deletes everything stored for a book. A file that is already gone counts as deleted. */
export async function deleteBookFiles(book: { kind: string; storageKey: string }): Promise<void> {
  if (book.kind === "album") {
    await deleteUploadTree(book.storageKey);
    return;
  }
  // The PDF goes first: without it no new cover can be made.
  await deleteUploadFile(book.storageKey);
  if (book.storageKey.toLowerCase().endsWith(".pdf")) await deletePdfCover(book.storageKey);
}
