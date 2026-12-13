import { Elysia } from "elysia";
import { ebookLibraryRoutes } from "./library-routes";
import { ebookFolderRoutes } from "./folder-routes";
import { ebookAlbumRoutes } from "./album-routes";
import { ebookUploadRoutes } from "./upload-routes";
import { ebookFileRoutes } from "./file-routes";

/** /ebooks API, composed from the per-feature route files in this folder. */
export const ebookRoutes = new Elysia()
  .use(ebookLibraryRoutes)
  .use(ebookFolderRoutes)
  .use(ebookAlbumRoutes)
  .use(ebookUploadRoutes)
  .use(ebookFileRoutes);
