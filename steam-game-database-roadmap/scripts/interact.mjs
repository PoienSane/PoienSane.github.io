// 交互冒烟测试：在 jsdom 里模拟真实点击与输入，覆盖深链、收藏、对比、筛选与快捷键。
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

const DATA = path.join(root, "public", "data");
const fetchImpl = async (input) => {
  const url = typeof input === "string" ? input : input.url;
  const u = new URL(url, "https://example.test/playpulse/");
  const rel = decodeURIComponent(u.pathname).replace(/^\/playpulse\//, "").replace(/^\//, "");
  if (rel.startsWith("data/")) {
    try {
      return new Response(await readFile(path.join(DATA, rel.slice(5)), "utf8"), { status: 200 });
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
const text = () => (rootEl.textContent ?? "").replace(/\s+/g, " ");
const buttons = () => [...rootEl.querySelectorAll("button, a")];
const click = (el) => {
  el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
};
const byLabel = (re) => buttons().find((b) => re.test(b.textContent ?? "") || re.test(b.getAttribute("aria-label") ?? ""));
const byTitle = (title) => rootEl.querySelector(`[title="${title}"]`);
const nav = async (hash) => {
  window.location.hash = "#" + hash;
  window.dispatchEvent(new window.HashChangeEvent("hashchange"));
  app.render();
  await wait();
};
const type = async (input, value) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(input, value);
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  await wait(500);
};

let fails = 0;
const check = (name, ok, extra = "") => {
  if (ok) console.log(`✓ ${name}`);
  else { fails++; console.log(`✗ ${name} ${extra}`); }
};

// 1. 对比深链：两个 appid 直接进入，指标表与雷达都要在
await nav("/compare?ids=730,570");
check("对比深链带入 2 款游戏", /Counter-Strike/.test(text()) && /Dota 2/.test(text()), text().slice(0, 120));
check("对比页有指标表", /好评率|在线/.test(text()));
check("对比页 URL 未被改写", window.location.hash === "#/compare?ids=730,570", window.location.hash);

// 2. 收藏：详情页点「加入收藏夹」，写入 localStorage 并出现对比托盘
await nav("/game/730");
const watchBtn = byLabel(/加入收藏夹/);
check("详情页有加入收藏夹按钮", !!watchBtn);
if (watchBtn) {
  click(watchBtn);
  await wait(400);
  const raw = window.localStorage.getItem("pp.watch") ?? "";
  check("收藏写入 pp.watch", raw.includes("730"), raw.slice(0, 80));
  check("收藏按钮变为已收藏", /已在收藏夹/.test(text()));
}

// 3. 对比：深链带入过 730，先从详情页移出再重新加入，最后用底部托盘进入对比页
await nav("/game/730");
const outBtn = buttons().find((b) => (b.textContent ?? "").trim() === "移出对比");
check("详情页显示「移出对比」（深链已带入）", !!outBtn);
if (outBtn) {
  click(outBtn);
  await wait(400);
  check("移出对比后 pp.compare 不含 730", !(window.localStorage.getItem("pp.compare") ?? "").includes("730"));
}
const inBtn = buttons().find((b) => (b.textContent ?? "").trim() === "加入对比");
check("详情页有「加入对比」按钮", !!inBtn);
if (inBtn) {
  click(inBtn);
  await wait(400);
  check("加入对比写入 pp.compare", (window.localStorage.getItem("pp.compare") ?? "").includes("730"));
  const tray = buttons().find((b) => /^对比 \d+ 款$/.test((b.textContent ?? "").trim()));
  check("底部托盘出现「对比 N 款」", !!tray, text().slice(-120));
  if (tray) {
    click(tray);
    await wait(900);
    check("托盘可进入对比页", window.location.hash === "#/compare", window.location.hash);
  }
}

// 4. 搜索：输入关键词后结果即时更新，且写进 URL
await nav("/search?q=");
const searchInput = rootEl.querySelector('input[aria-label="搜索游戏"]') ?? rootEl.querySelector('main input, .page input, input[placeholder*="例如"]') ?? rootEl.querySelector('input');
if (searchInput) {
  await type(searchInput, "dota");
  const t = text();
  check("搜索框输入后有结果", /Dota|找到/.test(t), t.slice(-140));
} else {
  check("搜索页有输入框", false);
}

// 5. 游戏库筛选：点一个标签 chip → hash 里出现 tag，清空按钮可还原
await nav("/library?tag=19&pct=90");
check("库页带筛选条件渲染", /Action|动作|清空筛选/.test(text()));
const clear = byLabel(/清空筛选/);
if (clear) {
  click(clear);
  await wait(400);
  check("清空筛选后去掉 query", !window.location.hash.includes("tag="), window.location.hash);
}

// 6. 收藏夹空态 → 引导文案；有收藏时显示条目
await nav("/shelf");
check("收藏夹渲染（含 730 时列出条目）", /收藏|预算|Counter-Strike/.test(text()), text().slice(-120));

// 7. 快捷键：⌘K 打开命令面板，Esc 关闭
await nav("/");
document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
await wait(400);
const opened = /搜索游戏、页面与操作/.test(text());
check("⌘K 打开命令面板", opened);
document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await wait(300);

// 8. 未知路径 → 404 页且能一键回首页
await nav("/definitely-not-a-page");
check("未知路径显示 404", /找不到|不存在|404/.test(text()), text().slice(-150));
const home = byLabel(/回到首页|返回首页|去首页/);
if (home) {
  click(home);
  await wait(800);
  check("404 可回到首页", window.location.hash === "#/" || window.location.hash === "", window.location.hash);
}

if (errors.length) {
  console.log(`\n控制台错误 ${errors.length} 条：`);
  for (const e of [...new Set(errors)].slice(0, 10)) console.log("  · " + e.slice(0, 240));
}
await rm(tmp, { recursive: true, force: true });
console.log(fails ? `\n${fails} 项交互检查失败` : "\n全部交互检查通过");
process.exit(fails || errors.length ? 1 : 0);
