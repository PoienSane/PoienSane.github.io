import path from "path";
import fs from "node:fs";
import crypto from "node:crypto";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  base: "/chess/",
  server: { allowedHosts: [".e2b.app"] },
  plugins: [react(), tailwindcss(), {
    name: "chess-offline-assets",
    apply: "build",
    closeBundle() {
      const dist = path.join(__dirname, "dist");
      const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
        const p = path.join(dir, e.name);
        return e.isDirectory() ? walk(p) : [p];
      });
      const paths = walk(dist).filter(p => p.endsWith("index.html") && p === path.join(dist, "index.html") || p.includes(`${path.sep}assets${path.sep}`));
      const digest = crypto.createHash("sha256");
      for (const p of paths.sort()) { digest.update(path.relative(dist, p)); digest.update(fs.readFileSync(p)); }
      const urls = paths.map(p => "/chess/" + path.relative(dist, p).split(path.sep).join("/"));
      const template = fs.readFileSync(path.join(__dirname, "scripts/sw-template.js"), "utf8");
      fs.writeFileSync(path.join(dist, "sw.js"), template.replace("__CACHE_NAME__", JSON.stringify(`chess-offline-${digest.digest("hex").slice(0, 16)}`)).replace("__PRECACHE_URLS__", JSON.stringify(urls)));
    },
  }],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
