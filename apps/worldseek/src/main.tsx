import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./globals.css";
import { applySettings } from "./lib/settings";

applySettings();
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
