import { copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

const rootDir = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

/** Keep pdf.js worker at a stable public URL (avoids broken /assets/*.mjs imports). */
function copyPdfWorker(): Plugin {
  const copy = () => {
    const workerSrc = require.resolve("pdfjs-dist/build/pdf.worker.min.mjs");
    const dest = resolve(rootDir, "public/pdf.worker.min.mjs");
    copyFileSync(workerSrc, dest);
  };
  return {
    name: "copy-pdf-worker",
    buildStart() {
      copy();
    },
    configureServer() {
      copy();
    },
  };
}

export default defineConfig({
  plugins: [vue(), tailwindcss(), copyPdfWorker()],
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
