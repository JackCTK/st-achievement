import { createApp } from "./app";
import { env } from "./env";
import { startTmpUploadCleanup } from "./platform/storage/tmp-cleanup";

const app = createApp().listen(env.PORT);
startTmpUploadCleanup();

console.log(`API listening on http://localhost:${app.server?.port}`);
console.log(`Swagger UI: http://localhost:${app.server?.port}/swagger`);

export type App = typeof app;
