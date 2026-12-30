import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Static GitHub Pages deployment. There is no Next.js server or runtime API in
// this package; Supabase Edge Functions provide the former /api routes.
export default defineConfig({
  // GitHub Pages uses /worldseek/; Vercel can override this at build time.
  base: process.env.VITE_BASE_PATH ?? "/worldseek/",
  server: { allowedHosts: [".e2b.app"] },
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-dom/client"],
          maplibre: ["maplibre-gl"],
        },
      },
    },
  },
});
