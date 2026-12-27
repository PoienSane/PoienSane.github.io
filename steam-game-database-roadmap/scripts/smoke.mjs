// 无浏览器环境下的冒烟测试：用 jsdom 渲染每条路由，捕获渲染期错误与关键文案。
// 用法：node scripts/smoke.mjs [--keep]
// 数据通过把 fetch 映射到 public/data 里的真实文件来提供；Steam / Supabase 请求返回 404，
// 用来验证「接口不可用」时的降级路径同样不崩。
import { build } from "esbuild";
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = path.join(root, "node_modules", ".smoke");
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
  entryPoints: [entry],
  outfile,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2020",
  jsx: "automatic",
  define: { __BUILD__: '"smoke"', "process.env.NODE_ENV": '"development"' },
  loader: { ".json": "json" },
  plugins: [
    {
      name: "stub-css",
      setup(b) {
        b.onResolve({ filter: /\.css$/ }, (a) => ({ path: a.path, namespace: "stub-css" }));
        b.onLoad({ filter: /.*/, namespace: "stub-css" }, () => ({ contents: "", loader: "js" }));
      },
    },
  ],
  logLevel: "warning",
});

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: "https://example.test/playpulse/",
  pretendToBeVisual: true,
});
const { window } = dom;
Object.assign(globalThis, {
  window,
  document: window.document,
  location: window.location,
  history: window.history,
  HTMLElement: window.HTMLElement,
  Element: window.Element,
  Node: window.Node,
  Event: window.Event,
  HashChangeEvent: window.HashChangeEvent,
  CustomEvent: window.CustomEvent,
  MouseEvent: window.MouseEvent,
  KeyboardEvent: window.KeyboardEvent,
  getComputedStyle: window.getComputedStyle,
  requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 0),
  cancelAnimationFrame: (id) => clearTimeout(id),
  localStorage: window.localStorage,
  matchMedia: (q) => ({
    matches: false,
    media: q,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }),
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
  IntersectionObserver: class {
    constructor(cb) { this.cb = cb; }
    observe() { this.cb([{ isIntersecting: true }], this); }
    unobserve() {}
    disconnect() {}
  },
  scrollTo() {},
  Notification: undefined,
  URL: window.URL,
});
for (const k of ["addEventListener", "removeEventListener", "dispatchEvent"]) {
  const fn = window[k].bind(window);
  try { globalThis[k] = fn; } catch { /* ignore */ }
}
for (const k of ["matchMedia", "scrollTo", "ResizeObserver", "IntersectionObserver", "fetch"]) {
  try { window[k] = globalThis[k]; } catch { /* ignore */ }
}

const DATA = path.join(root, "public", "data");
const fileFor = (url) => {
  const u = new URL(url, "https://example.test/playpulse/");
  const rel = decodeURIComponent(u.pathname).replace(/^\/playpulse\//, "").replace(/^\//, "");
  if (!rel.startsWith("data/")) return null;
  return path.join(DATA, rel.slice(5));
};
const errors = [];
globalThis.fetch = async (input) => {
  const url = typeof input === "string" ? input : input.url;
  const file = fileFor(url);
  if (file) {
    try {
      const text = await readFile(file, "utf8");
      return new Response(text, { status: 200, headers: { "content-type": "application/json" } });
    } catch {
      return new Response("not found", { status: 404 });
    }
  }
  return new Response("not found", { status: 404 });
};
window.fetch = globalThis.fetch;
try { Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => {} }, configurable: true }); } catch { /* ignore */ }

const { boot } = await import(pathToFileURL(outfile).href);
const rootEl = document.getElementById("root");
const app = boot(rootEl);
const origError = console.error;
console.error = (...a) => {
  errors.push(a.map(String).join(" "));
  origError(...a);
};
process.on("unhandledRejection", (e) => errors.push(`[unhandledRejection] ${String(e)}`));

const routes = process.argv.includes("--routes") ? process.argv.slice(process.argv.indexOf("--routes") + 1) : [
  "/", "/rank", "/rank?board=live", "/rank?board=rising", "/rank?board=db", "/rank?board=record", "/rank?board=year",
  "/charts", "/charts?tab=us", "/charts?tab=wishlist", "/calendar", "/calendar?m=2026-03",
  "/new", "/new?tab=soon", "/new?tab=feed", "/new?tab=today", "/new?tab=moves", "/pulse",
  "/deals", "/deals?disc=50", "/deals?low=1", "/library", "/library?tag=19&pct=90", "/library?year=2020&sort=wilson",
  "/insights", "/insights?tab=tags", "/compare", "/compare?ids=730,570", "/shelf", "/settings", "/status", "/help",
  "/search?q=730", "/search?q=zzzz", "/discover", "/tags",
  "/game/730", "/game/570", "/game/999999999", "/nope", "/me", "/setup",
];

let failed = 0;
for (const route of routes) {
  window.location.hash = "#" + route;
  window.dispatchEvent(new window.HashChangeEvent("hashchange"));
  app.render();
  await new Promise((r) => setTimeout(r, Number(process.env.SMOKE_WAIT ?? 900)));
  const text = rootEl.textContent ?? "";
  const bad = /这个页面出错了|页面出错了/.test(text);
  const ok = text.length > 120;
  if (bad || !ok) {
    failed++;
    console.log(`✗ ${route}  ${bad ? "捕获到错误边界" : `渲染内容过少（${text.length}）`}`);
  } else {
    console.log(`✓ ${route}  ${text.length} 字符${process.env.SMOKE_DUMP ? "\n    " + text.replace(/\s+/g, " ").slice(0, Number(process.env.SMOKE_DUMP)) : ""}`);
  }
}
if (errors.length) {
  console.log(`\n控制台错误 ${errors.length} 条：`);
  for (const e of [...new Set(errors)].slice(0, 20)) console.log("  · " + e.slice(0, 300));
}
if (!process.argv.includes("--keep")) await rm(tmp, { recursive: true, force: true });
console.log(failed ? `\n${failed} 条路由失败` : "\n全部路由渲染正常");
process.exit(failed || errors.length ? 1 : 0);
