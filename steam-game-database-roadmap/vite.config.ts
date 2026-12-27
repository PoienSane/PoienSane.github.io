import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 发布在站点根目录的 /playpulse/ 子路径下，相对基准保证入口与 data/ 分片在任何挂载点都能加载
export default defineConfig({
  base: "./",
  server: { host: "0.0.0.0", allowedHosts: [".e2b.app", ".e2b.dev", "localhost", "127.0.0.1"] },
  preview: { host: "0.0.0.0", allowedHosts: [".e2b.app", ".e2b.dev", "localhost", "127.0.0.1"] },
  plugins: [react(), tailwindcss(), viteSingleFile()],
  define: {
    __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  // OUT_DIR：把构建产物写到别处（本仓库预览用），此时 data/ 已在目标目录，不再复制 public/
  publicDir: process.env.OUT_DIR ? false : "public",
  build: {
    outDir: process.env.OUT_DIR || "dist",
    emptyOutDir: !process.env.OUT_DIR,
    target: "es2020",
    cssCodeSplit: false,
    chunkSizeWarningLimit: 1600,
  },
});
