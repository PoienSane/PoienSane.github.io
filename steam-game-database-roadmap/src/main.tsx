import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

/**
 * 兼容「把路径当路由」的进入方式：
 *   /playpulse/game/730  → /playpulse/#/game/730
 *   /playpulse/search?q=dota → /playpulse/#/search?q=dota
 * 单页站本身只用 hash 路由，但外部站点、聊天工具或旧书签可能拼成路径形式；
 * 只要宿主把请求回落到 index.html，这里就能把它翻译成正确的 hash 路由，
 * 用 replace 记录，避免在浏览器历史里多出一条。
 */
const ROUTES = "game|search|rank|charts|calendar|new|deals|library|pulse|compare|shelf|insights|tags|discover|status|settings|help|me|setup|fav";
function normalizeEntry() {
  if (location.hash) return;
  const match = new RegExp(`/(${ROUTES})(?:/([^/?#]*))?/?$`).exec(location.pathname.replace(/index\.html$/, ""));
  if (!match) return;
  const [, page, tail] = match;
  const query = location.search;
  location.replace(`${location.pathname.slice(0, match.index)}/#/${page}${tail ? `/${tail}` : ""}${query}`);
}

normalizeEntry();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
