// 交互冒烟测试：在 jsdom 里模拟真实点击与输入，覆盖全库加载、深链、收藏、对比、筛选、排序与搜索。
// 用法：node scripts/interact.mjs
import { build } from "esbuild";
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = path.join(root, "node_modules", ".interact");
await mkdir(tmp, { recursive: true });
const entry = path.join(tmp, "entry.tsx");
await writeFile(
  entry,
  `import { createElement } from "react";
import { createRoot } from "react-dom/client";
import App from ${JSON.stringify(path.join(root, "src/App.tsx"))};
export function boot(el: HTMLElement) {
  const root = createRoot(el);
  return { render: () => root.render(createElement(App)) };
}
`,
);
const outfile = path.join(tmp, "bundle.mjs");
await build({
  entryPoints: [entry], outfile, bundle: true, format: "esm", platform: "browser", target: "es2020",
  jsx: "automatic", define: { __BUILD__: '"interact"', "process.env.NODE_ENV": '"development"' },
  loader: { ".json": "json" }, logLevel: "warning",
  plugins: [{ name: "css", setup(b) {
    b.onResolve({ filter: /\.css$/ }, (a) => ({ path: a.path, namespace: "css" }));
    b.onLoad({ filter: /.*/, namespace: "css" }, () => ({ contents: "", loader: "js" }));
  } }],
});

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: "https://example.test/playpulse/", pretendToBeVisual: true,
});
const { window } = dom;
const media = (q) => ({ matches: false, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false });
Object.assign(globalThis, {
  window, document: window.document, location: window.location, history: window.history,
  HTMLElement: window.HTMLElement, Element: window.Element, Node: window.Node, Event: window.Event,
  HashChangeEvent: window.HashChangeEvent, CustomEvent: window.CustomEvent, MouseEvent: window.MouseEvent,
  KeyboardEvent: window.KeyboardEvent, getComputedStyle: window.getComputedStyle,
  requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 0), cancelAnimationFrame: (id) => clearTimeout(id),
  localStorage: window.localStorage, matchMedia: media,
  ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
  IntersectionObserver: class { constructor(cb) { this.cb = cb; } observe() { this.cb([{ isIntersecting: true }], this); } unobserve() {} disconnect() {} },
  scrollTo() {}, URL: window.URL, Notification: undefined,
});
for (const k of ["addEventListener", "removeEventListener", "dispatchEvent"]) {
  const fn = window[k].bind(window);
  Object.defineProperty(globalThis, k, { value: fn, configurable: true, writable: true });
}
for (const k of ["matchMedia", "scrollTo", "ResizeObserver", "IntersectionObserver"]) window[k] = globalThis[k];
Object.defineProperty(globalThis, "navigator", { value: window.navigator, configurable: true });

const DATA = process.env.DATA_DIR || path.join(root, "public", "data");
const fetchImpl = async (input) => {
  const url = typeof input === "string" ? input : input.url;
  const u = new URL(url, "https://example.test/playpulse/");
  const rel = decodeURIComponent(u.pathname).replace(/^\/playpulse\//, "").replace(/^\//, "");
  if (rel.startsWith("data/")) {
    try {
      return new Response(await readFile(path.join(DATA, rel.slice(5))), { status: 200 });
    } catch { return new Response("not found", { status: 404 }); }
  }
  return new Response("not found", { status: 404 });
};
globalThis.fetch = fetchImpl;
window.fetch = fetchImpl;

const errors = [];
const origError = console.error;
console.error = (...a) => { errors.push(a.map(String).join(" ")); origError(...a); };

const { boot } = await import(pathToFileURL(outfile).href);
const rootEl = document.getElementById("root");
const app = boot(rootEl);
const wait = (ms = 900) => new Promise((r) => setTimeout(r, ms));
const go = async (hash, ms) => { window.location.hash = "#" + hash; window.dispatchEvent(new window.HashChangeEvent("hashchange")); await wait(ms); };
const text = () => rootEl.textContent ?? "";
const click = async (el) => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await wait(300); };
const button = (label) => [...rootEl.querySelectorAll("button")].find((b) => b.textContent.includes(label));
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "✓" : "✗"} ${name}`); if (!ok) failed++; };

app.render();
await wait(6000);
const meta = JSON.parse(await readFile(path.join(DATA, "meta.json"), "utf8"));
check("默认加载全库", text().includes(`目录 ${(meta.total / 1e4).toFixed(1)} 万`));

await go("/game/730", 1500);
check("详情深链", text().includes("Counter-Strike 2") && text().includes("相似") || text().includes("喜欢"));
await click(button("收藏"));
check("收藏写入本机", JSON.parse(window.localStorage.getItem("pp.watch") || "[]").some((w) => w.id === 730));
await click(button("对比"));
check("加入对比", JSON.parse(window.localStorage.getItem("pp.compare") || "[]").includes(730));
await go("/shelf");
check("收藏页显示", text().includes("Counter-Strike 2"));
await go("/compare");
check("对比页显示", text().includes("Counter-Strike 2") && text().includes("好评率"));

await go("/library?price=free&rate=90", 1500);
check("组合筛选", text().includes("符合条件"));
await click(button("保存筛选"));
check("保存筛选", JSON.parse(window.localStorage.getItem("pp.saved") || "[]").length === 1);
await go("/rank?board=reviews");
check("评测总量榜", text().includes("Counter-Strike 2"));
// 回归：粘性表头的祖先不能是 overflow-hidden（否则表头会相对面板偏移 53px 压住第一行）
const head = rootEl.querySelector(".tbl-head");
const clipped = (() => {
  let el = head;
  while (el) { if (el.classList && el.classList.contains("overflow-hidden")) return true; el = el.parentElement; }
  return false;
})();
check("表头不被 overflow 裁剪", !!head && !clipped);
check("榜单行带名次", !!rootEl.querySelector('.tbl-row[data-flip="730"]'));

const input = rootEl.querySelector('input[aria-label="搜索游戏"]');
input.focus();
Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, "730");
input.dispatchEvent(new window.Event("input", { bubbles: true }));
await wait(500);
check("即时搜索", !!rootEl.querySelector('header a[href="#/game/730"]'));

// 纯数字 = AppID：不在目录里也能直接打开
Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, "9999999");
input.dispatchEvent(new window.Event("input", { bubbles: true }));
await wait(500);
check("AppID 直达入口", text().includes("打开 AppID 9999999"));

check("无控制台错误", errors.length === 0);
if (errors.length) console.log([...new Set(errors)].slice(0, 8).map((e) => e.slice(0, 300)).join("\n"));
await rm(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed} 项失败` : "\n交互测试通过");
process.exit(failed ? 1 : 0);
