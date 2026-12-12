import { createApp } from "./app";
import { env } from "./env";
import { startPdfSplitSweep } from "./modules/ebooks/pdf-split-cleanup";
import { startTmpUploadCleanup } from "./platform/storage/tmp-cleanup";

const app = createApp().listen(env.PORT);
startTmpUploadCleanup();
startPdfSplitSweep();

console.log(`API listening on http://localhost:${app.server?.port}`);
console.log(`Swagger UI: http://localhost:${app.server?.port}/swagger`);

export type App = typeof app;
