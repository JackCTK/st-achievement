/**
 * Protobuf response messages for the ebooks and PDF split routes.
 * Key: "METHOD /route/pattern" (no "/api" prefix, Elysia ":param" style).
 * Value: fully qualified message name from src/proto/ebooks.proto.
 *
 * Not listed (never protobuf): file/binary routes (download, cover, file,
 * image file), 204 deletes, the live reader WebSocket, and the PDF split
 * ZIP download.
 */
export const ebooksProtobufRoutes: Record<string, string> = {
  "GET /ebooks": "ebooks.EbooksResponse",
  "GET /ebooks/ids": "ebooks.EbookIdsResponse",
  "GET /ebooks/folders": "ebooks.EbookFoldersResponse",
  "POST /ebooks/folders": "ebooks.EbookFolderResponse",
  "PATCH /ebooks/folders/:id": "ebooks.EbookFolderResponse",
  "POST /ebooks/albums": "ebooks.EbookAlbumResponse",
  "PUT /ebooks/albums/:id/images": "ebooks.EbookResponse",
  "GET /ebooks/:id/images": "ebooks.EbookImagesResponse",
  "POST /ebooks": "ebooks.EbookResponse",
  "POST /ebooks/uploads": "ebooks.EbookUploadStartResponse",
  "PUT /ebooks/uploads/:uploadId": "ebooks.EbookUploadChunkResponse",
  "POST /ebooks/uploads/:uploadId/complete": "ebooks.EbookResponse",
  "GET /ebooks/:id": "ebooks.EbookResponse",
  "PATCH /ebooks/:id": "ebooks.EbookResponse",
  "PATCH /ebooks/:id/progress": "ebooks.EbookResponse",
  "POST /pdf-split/uploads": "ebooks.PdfSplitUploadStartResponse",
  "PUT /pdf-split/uploads/:uploadId": "ebooks.EbookUploadChunkResponse",
  "POST /pdf-split/uploads/:uploadId/complete": "ebooks.PdfSplitJobResponse",
  "GET /pdf-split/jobs/:id": "ebooks.PdfSplitJobResponse",
};
