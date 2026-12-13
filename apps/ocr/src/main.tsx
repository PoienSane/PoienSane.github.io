import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";

try {
  const saved = JSON.parse(localStorage.getItem("omnidoc.settings") || "null") as { theme?: string } | null;
  if (saved?.theme === "dark" || saved?.theme === "light") document.documentElement.dataset.theme = saved.theme;
  else delete document.documentElement.dataset.theme;
} catch { delete document.documentElement.dataset.theme; }

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
