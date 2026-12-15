import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { describeProtos } from "./src/api/protobuf-schema.ts";
import { fillCspPlaceholders } from "./src/build/csp-headers.ts";

const PROTO_DIR = fileURLToPath(new URL("../api/src/proto/", import.meta.url));

/**
 * `virtual:proto-descriptor`: the API's .proto files parsed into a JSON descriptor at
 * build time, so the browser bundle needs only protobufjs/light (no .proto parser).
 */
function protoDescriptor(): Plugin {
  const id = "virtual:proto-descriptor";
  const resolved = "\0" + id;
  return {
    name: "proto-descriptor",
    resolveId: (source) => (source === id ? resolved : null),
    load(loadId) {
      if (loadId !== resolved) return null;
      const files = readdirSync(PROTO_DIR).filter((f) => f.endsWith(".proto")).sort();
      for (const f of files) this.addWatchFile(PROTO_DIR + f);
      const sources = files.map((f) => readFileSync(PROTO_DIR + f, "utf8"));
      return `export default ${JSON.stringify(describeProtos(sources))};`;
    },
  };
}

/**
 * Fills the Content-Security-Policy placeholders in the built `_headers`: hashes of the
 * inline scripts in the built index.html, and the API origin (see src/build/csp-headers.ts).
 */
function cspHeaders(): Plugin {
  let outDir = "dist";
  let apiOrigin = "";
  return {
    name: "csp-headers",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
      apiOrigin = loadEnv(config.mode, config.envDir || process.cwd(), "VITE_").VITE_API_ORIGIN ?? "";
    },
    async closeBundle() {
      const headersPath = join(outDir, "_headers");
      const html = readFileSync(join(outDir, "index.html"), "utf8");
      const filled = await fillCspPlaceholders(readFileSync(headersPath, "utf8"), html, apiOrigin);
      writeFileSync(headersPath, filled);
    },
  };
}

export default defineConfig({
  plugins: [
    vue({
      template: {
        compilerOptions: {
          isCustomElement: (tag) => tag.startsWith("ctk-"),
        },
      },
    }),
    tailwindcss(),
    protoDescriptor(),
    cspHeaders(),
  ],
  server: {
    port: 3000,
    host: true,
    // Cloudflare Tunnel / custom domains
    allowedHosts: [
      "st-achievement.ctk-playground.cc",
      ".ctk-playground.cc",
      "localhost",
    ],
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
