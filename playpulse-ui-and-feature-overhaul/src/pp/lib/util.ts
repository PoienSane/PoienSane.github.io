"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

export const cn = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

// ---------- 持久化状态 ----------
export function store<T>(key: string | null, init: T) {
  let value: T = init;
  if (key && typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(init)) value = (Array.isArray(parsed) ? parsed : init) as T;
        else if (init && typeof init === "object") value = { ...init, ...parsed };
        else value = parsed;
      }
    } catch {
      /* 忽略损坏数据 */
    }
  }
  const ls = new Set<() => void>();
  const get = () => value;
  const subscribe = (l: () => void) => {
    ls.add(l);
    return () => void ls.delete(l);
  };
  return {
    get,
    set(next: T | ((p: T) => T)) {
      value = typeof next === "function" ? (next as (p: T) => T)(value) : next;
      if (key) {
        try {
          localStorage.setItem(key, JSON.stringify(value));
        } catch {
          /* 隐私模式 */
        }
      }
      ls.forEach((l) => l());
    },
    subscribe,
    use: (): T => useSyncExternalStore(subscribe, get, () => init),
  };
}

// ---------- 设置 ----------
export const settings = store("pp.settings", {
  theme: "system" as "system" | "dark" | "light",
  unit: "cn" as "cn" | "km",
  accent: "indigo" as "indigo" | "teal" | "rose" | "amber",
  view: "list" as "list" | "grid",
  motion: true,
});

// ---------- 格式化 ----------
export function num(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n < 0) return "—";
  if (settings.get().unit === "km") {
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
    return String(Math.round(n));
  }
  if (n >= 1e8) return (n / 1e8).toFixed(2) + " 亿";
  if (n >= 1e4) return (n / 1e4).toFixed(n >= 1e6 ? 0 : 1) + " 万";
  return Math.round(n).toLocaleString("zh-CN");
}
export const signed = (n: number, f: (v: number) => string = num) => (n > 0 ? "+" : n < 0 ? "−" : "±") + f(Math.abs(n));
export const yuan = (cents: number) =>
  cents < 0 ? "—" : cents === 0 ? "免费" : `¥${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
export const dateOfDay = (day: number) => (day ? new Date(day * 86400000).toISOString().slice(0, 10) : "—");
export const dateOf = (sec: number) => new Date(sec * 1000).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" });
export const timeOf = (sec: number) =>
  new Date(sec * 1000).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Shanghai" });
export const today = () => Math.floor(Date.now() / 86400000);
export function ago(sec: number) {
  const m = Math.round((Date.now() / 1000 - sec) / 60);
  if (m < 1) return "刚刚";
  if (m < 60) return `${m} 分钟前`;
  if (m < 1440) return `${Math.round(m / 60)} 小时前`;
  return `${Math.round(m / 1440)} 天前`;
}

// ---------- Toast ----------
export interface Toast {
  id: number;
  text: string;
  undo?: () => void;
}
export const toasts = store<Toast[]>(null, []);
let tid = 0;
export function toast(text: string, undo?: () => void) {
  const id = ++tid;
  toasts.set((t) => [...t.slice(-2), { id, text, undo }]);
  setTimeout(() => toasts.set((t) => t.filter((x) => x.id !== id)), 4200);
}

// ---------- Hash 路由（兼容原版链接） ----------
export interface Route {
  path: string;
  parts: string[];
  q: URLSearchParams;
}
const EMPTY: Route = { path: "/", parts: [], q: new URLSearchParams() };
let cache: { h: string; r: Route } | null = null;
export function parseRoute(): Route {
  const h = location.hash.slice(1) || "/";
  if (cache?.h === h) return cache.r;
  const [path, query] = h.split("?");
  cache = { h, r: { path, parts: path.split("/").filter(Boolean), q: new URLSearchParams(query) } };
  return cache.r;
}
const onHash = (l: () => void) => {
  addEventListener("hashchange", l);
  return () => removeEventListener("hashchange", l);
};
export const useRoute = () => useSyncExternalStore(onHash, parseRoute, () => EMPTY);
export function go(to: string) {
  location.hash = to;
}
/** 把筛选条件写进 URL（不新增历史记录） */
export function setQuery(patch: Record<string, string | null>) {
  const r = parseRoute();
  const q = new URLSearchParams(r.q);
  for (const [k, v] of Object.entries(patch)) {
    if (v) q.set(k, v);
    else q.delete(k);
  }
  const s = q.toString();
  history.replaceState(history.state, "", `#${r.path}${s ? "?" + s : ""}`);
  dispatchEvent(new HashChangeEvent("hashchange"));
}

// ---------- 导出 / 分享 ----------
export function downloadFile(name: string, content: string | Blob, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function exportCSV(name: string, rows: (string | number)[][]) {
  const body = rows
    .map((r) => r.map((c) => `"${String(c).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  downloadFile(name, "\ufeff" + body, "text/csv");
  toast(`已导出 ${name}`);
}
export async function copyText(text: string, ok = "已复制") {
  try {
    await navigator.clipboard.writeText(text);
    toast(ok);
  } catch {
    toast("复制失败，请手动复制");
  }
}
export const share = () => copyText(location.href, "链接已复制，可以直接分享");

export function useNow(ms = 1000) {
  const [n, set] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => set(Date.now()), ms);
    return () => clearInterval(i);
  }, [ms]);
  return n;
}
