import { useSyncExternalStore } from "react";

// ---------- 格式化 ----------
export function num(n: number) {
  if (n == null || n < 0) return "—";
  if (settings.get().unit === "km") {
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
    return String(Math.round(n));
  }
  if (n >= 1e8) return (n / 1e8).toFixed(2) + "亿";
  if (n >= 1e4) return (n / 1e4).toFixed(n >= 1e6 ? 0 : 1) + "万";
  return Math.round(n).toLocaleString("zh-CN");
}
export const yuan = (cents: number) => (cents < 0 ? "—" : cents === 0 ? "免费" : `¥${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`);
export const dateOfDay = (day: number) => (day ? new Date(day * 86400000).toISOString().slice(0, 10) : "—");
export const dateOf = (sec: number) => new Date(sec * 1000).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" });
export function ago(sec: number) {
  const m = Math.max(0, Math.round((Date.now() / 1000 - sec) / 60));
  if (m < 60) return `${m} 分钟前`;
  if (m < 1440) return `${Math.round(m / 60)} 小时前`;
  return `${Math.round(m / 1440)} 天前`;
}

// ---------- 持久化状态 ----------
function store<T>(key: string, init: T) {
  let value: T = init;
  try {
    const raw = localStorage.getItem(key);
    if (raw) value = Array.isArray(init) ? JSON.parse(raw) : { ...init, ...JSON.parse(raw) };
  } catch { /* 忽略损坏数据 */ }
  const ls = new Set<() => void>();
  return {
    get: () => value,
    set(next: T | ((p: T) => T)) {
      value = typeof next === "function" ? (next as (p: T) => T)(value) : next;
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* 隐私模式 */ }
      ls.forEach((l) => l());
    },
    subscribe: (l: () => void) => (ls.add(l), () => void ls.delete(l)),
    use(): T {
      return useSyncExternalStore(this.subscribe, this.get);
    },
  };
}

export interface Watch { id: number; target?: number; at: number; price: number }
export interface Saved { name: string; hash: string }
export const settings = store("pp.settings", { theme: "system" as "system" | "dark" | "light", dense: false, unit: "cn" as "cn" | "km" });
export const watchlist = store<Watch[]>("pp.watch", []);
export const compare = store<number[]>("pp.compare", []);
export const saved = store<Saved[]>("pp.saved", []);

// ---------- Toast ----------
export interface Toast { id: number; text: string; undo?: () => void }
export const toasts = store<Toast[]>("pp.toast", []);
toasts.set([]);
let tid = 0;
export function toast(text: string, undo?: () => void) {
  const id = ++tid;
  toasts.set((t) => [...t.slice(-2), { id, text, undo }]);
  setTimeout(() => toasts.set((t) => t.filter((x) => x.id !== id)), 4000);
}

export function toggleWatch(id: number, price: number) {
  const before = watchlist.get();
  const has = before.some((w) => w.id === id);
  watchlist.set(has ? before.filter((w) => w.id !== id) : [...before, { id, at: Date.now(), price }]);
  toast(has ? "已取消关注" : "已关注", () => watchlist.set(before));
}
export function toggleCompare(id: number) {
  const c = compare.get();
  if (c.includes(id)) compare.set(c.filter((x) => x !== id));
  else if (c.length >= 4) toast("最多同时对比 4 款游戏");
  else compare.set([...c, id]);
}

export function downloadFile(name: string, content: string | Blob, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function exportCSV(name: string, rows: (string | number)[][]) {
  const body = rows.map((r) => r.map((c) => `"${String(c).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`).join(",")).join("\n");
  downloadFile(name, "\ufeff" + body, "text/csv");
}
export async function share() {
  try {
    await navigator.clipboard.writeText(location.href);
    toast("链接已复制");
  } catch {
    toast("复制失败，请手动复制地址栏链接");
  }
}

// ---------- Hash 路由 ----------
export interface Route { path: string; parts: string[]; q: URLSearchParams }
let cache: { h: string; r: Route } | null = null;
export function parseRoute(): Route {
  const h = location.hash.slice(1) || "/";
  if (cache?.h === h) return cache.r;
  const [path, query] = h.split("?");
  cache = { h, r: { path, parts: path.split("/").filter(Boolean), q: new URLSearchParams(query) } };
  return cache.r;
}
export const useRoute = () =>
  useSyncExternalStore((l) => (addEventListener("hashchange", l), () => removeEventListener("hashchange", l)), parseRoute);
export function go(to: string) {
  const vt = (document as Document & { startViewTransition?: (cb: () => void) => void }).startViewTransition;
  if (vt && !matchMedia("(prefers-reduced-motion: reduce)").matches) vt.call(document, () => (location.hash = to));
  else location.hash = to;
}
/** 把筛选条件写进 URL（不新增历史记录） */
export function setQuery(patch: Record<string, string | null>) {
  const r = parseRoute();
  const q = new URLSearchParams(r.q);
  for (const [k, v] of Object.entries(patch)) v ? q.set(k, v) : q.delete(k);
  const s = q.toString();
  history.replaceState(history.state, "", `#${r.path}${s ? "?" + s : ""}`);
  dispatchEvent(new HashChangeEvent("hashchange"));
}
