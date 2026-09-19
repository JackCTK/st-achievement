import { createApp } from "./app";
import { env } from "./env";

const app = createApp().listen(env.PORT);

console.log(`API listening on http://localhost:${app.server?.port}`);
console.log(`Swagger UI: http://localhost:${app.server?.port}/swagger`);

export type App = typeof app;
