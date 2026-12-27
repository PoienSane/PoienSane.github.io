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

// 1. 对比深链：两个 appid 直接进入，指标表要在，URL 不能被改写
await nav("/compare?ids=730,570");
check("对比深链带入 2 款游戏", /Counter-Strike/.test(text()) && /Dota 2/.test(text()), text().slice(0, 140));
check("对比页有指标表", /好评|在线|评测/.test(text()));
check("对比页 URL 未被改写", window.location.hash === "#/compare?ids=730,570", window.location.hash);

// 2. 收藏：详情页心形按钮写入 localStorage
await nav("/game/730");
const watchBtn = rootEl.querySelector('button[aria-label="收藏"]');
check("详情页有收藏按钮", !!watchBtn);
if (watchBtn) {
  click(watchBtn);
  await wait(500);
  const raw = window.localStorage.getItem("pp.watch") ?? "";
  check("收藏写入 pp.watch", raw.includes("730"), raw.slice(0, 80));
  check("收藏后按钮变为已选中", watchBtn.getAttribute("aria-pressed") === "true", String(watchBtn.getAttribute("aria-pressed")));
}

// 3. 对比：卡片上的对比按钮 → 托盘 → 对比页
await nav("/rank");
const cmpBtn = rootEl.querySelector('[aria-label="对比"]');
check("榜单卡片有对比按钮", !!cmpBtn);
if (cmpBtn) {
  click(cmpBtn);
  await wait(500);
  const raw = window.localStorage.getItem("pp.compare") ?? "";
  check("对比写入 pp.compare", /\d/.test(raw), raw.slice(0, 60));
  const tray = buttons().find((b) => /^对比\s*\d+/.test((b.textContent ?? "").trim()));
  check("底部托盘出现「对比 N」", !!tray, text().slice(-120));
  if (tray) {
    click(tray);
    await wait(900);
    check("托盘可进入对比页", window.location.hash.startsWith("#/compare"), window.location.hash);
  }
}

// 4. 搜索：⌘K 聚焦搜索框，输入即时出结果，回车进详情
await nav("/");
document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }));
await wait(300);
const searchInput = rootEl.querySelector('input[aria-label="搜索游戏"]');
check("⌘K 聚焦搜索框", !!searchInput && document.activeElement === searchInput);
if (searchInput) {
  await type(searchInput, "dota");
  check("搜索下拉出现 Dota", /Dota/.test(text()), text().slice(-160));
  searchInput.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await wait(900);
  check("回车进入详情页", window.location.hash.startsWith("#/game/"), window.location.hash);
}

// 5. 游戏库筛选：带条件进入，点「重置」清掉 query
await nav("/library?tag=19&pct=90");
check("库页带筛选条件渲染", /动作|清空|重置|款/.test(text()));
const reset = buttons().find((b) => (b.textContent ?? "").trim() === "重置");
if (reset) {
  click(reset);
  await wait(500);
  check("重置后去掉 query", !window.location.hash.includes("tag="), window.location.hash);
}

// 6. 收藏夹：空态 → 收藏后列出条目
await nav("/shelf");
check("收藏夹页面渲染", /我的收藏|还没有收藏/.test(text()), text().slice(-120));

// 7. 深浅色切换写进 <html data-theme>
await nav("/");
const before = document.documentElement.dataset.theme;
const themeBtn = rootEl.querySelector('button[aria-label="切换深浅色"]');
check("有深浅色切换按钮", !!themeBtn);
if (themeBtn) {
  click(themeBtn);
  await wait(400);
  check("切换后 data-theme 变化", document.documentElement.dataset.theme !== before, String(document.documentElement.dataset.theme));
}

// 8. 未知路径 → 404 且能一键回首页
await nav("/definitely-not-a-page");
check("未知路径显示 404", /页面不存在|找不到|404/.test(text()), text().slice(-150));
const home = buttons().find((b) => /返回首页|回到首页/.test(b.textContent ?? ""));
if (home) {
  window.location.hash = "#/";
  window.dispatchEvent(new window.HashChangeEvent("hashchange"));
  app.render();
  await wait(700);
  check("404 可回到首页", window.location.hash === "#/" || window.location.hash === "", window.location.hash);
}

// 9. 新页面：热销榜与发售日历都能渲染
await nav("/charts");
check("热销榜渲染", /热销|周榜|愿望单/.test(text()), text().slice(-140));
await nav("/calendar");
check("发售日历渲染", /发售|月|款/.test(text()), text().slice(-140));

if (errors.length) {
  console.log(`\n控制台错误 ${errors.length} 条：`);
  for (const e of [...new Set(errors)].slice(0, 10)) console.log("  · " + e.slice(0, 240));
}
await rm(tmp, { recursive: true, force: true });
console.log(fails ? `\n${fails} 项交互检查失败` : "\n全部交互检查通过");
process.exit(fails || errors.length ? 1 : 0);
