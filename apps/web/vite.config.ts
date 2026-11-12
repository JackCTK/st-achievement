import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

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
