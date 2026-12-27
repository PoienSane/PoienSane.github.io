import { useEffect, useState, useSyncExternalStore } from "react";

export const cn = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

// ---------- 持久化状态 ----------
/**
 * 极简全局状态：同步读写 localStorage，配合 useSyncExternalStore 供组件订阅。
 * 读取时会与默认值合并，因此新增字段不会破坏老版本存下来的数据。
 */
export function store<T>(key: string | null, init: T) {
  let value: T = init;
  if (key && typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(init)) value = (Array.isArray(parsed) ? parsed : init) as T;
        else if (init && typeof init === "object" && parsed && typeof parsed === "object") value = { ...init, ...parsed };
        else value = parsed as T;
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
          /* 隐私模式 / 配额不足 */
        }
      }
      ls.forEach((l) => l());
    },
    subscribe,
    use(): T {
      return useSyncExternalStore(subscribe, get, () => init);
    },
  };
}

export type Density = "compact" | "cozy" | "roomy";
export type Accent = "blue" | "teal" | "violet" | "rose" | "amber" | "green";
export interface Settings {
  theme: "system" | "dark" | "light";
  unit: "cn" | "km";
  accent: Accent | "indigo";
  view: "list" | "grid";
  density: Density;
  motion: boolean;
  art: boolean;
  showTags: boolean;
  /** 是否显示成人内容（18+）。默认显示，关掉后目录里不再出现被 Steam 标记为成人内容的条目 */
  adult: boolean;
}
export const ACCENTS: [Accent, string, string][] = [
  ["blue", "海蓝", "#4ea1ff"],
  ["teal", "青碧", "#2ec4b6"],
  ["violet", "雾紫", "#a78bfa"],
  ["rose", "蔷薇", "#fb7185"],
  ["amber", "琥珀", "#f5b942"],
  ["green", "苔绿", "#48c78e"],
];
export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  unit: "cn",
  accent: "blue",
  view: "list",
  density: "compact",
  motion: true,
  art: true,
  showTags: true,
  adult: true,
};
export const settings = store<Settings>("pp.settings", DEFAULT_SETTINGS);
/** 强调色的历史值（旧版本存的是 indigo）统一映射到 blue */
export const accentOf = (s: Settings): Accent => (s.accent === "indigo" ? "blue" : s.accent);

/** 把偏好写到 <html data-*> 上，CSS 变量据此切换主题 / 强调色 / 密度 */
export function applyPrefs(s: Settings = settings.get()) {
  const root = document.documentElement;
  const light = s.theme === "light" || (s.theme === "system" && matchMedia("(prefers-color-scheme: light)").matches);
  root.dataset.theme = light ? "light" : "dark";
  root.dataset.accent = accentOf(s);
  root.dataset.density = s.density;
  root.dataset.motion = s.motion ? "on" : "off";
}

/** 行高 / 缩略图尺寸随密度变化，列表与卡片共用 */
export const density = (d: Density): { row: number; thumb: string; cardMin: number } =>
  d === "compact"
    ? { row: 48, thumb: "h-9 w-[70px]", cardMin: 200 }
    : d === "cozy"
      ? { row: 60, thumb: "h-11 w-[88px]", cardMin: 232 }
      : { row: 74, thumb: "h-14 w-[112px]", cardMin: 268 };

// ---------- 格式化 ----------
export function num(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n < 0) return "—";
  if (settings.get().unit === "km") {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + "K";
    return String(Math.round(n));
  }
  if (n >= 1e8) return (n / 1e8).toFixed(2) + " 亿";
  if (n >= 1e4) return (n / 1e4).toFixed(n >= 1e6 ? 0 : 1) + " 万";
  return Math.round(n).toLocaleString("zh-CN");
}
export const signed = (n: number, f: (v: number) => string = num) => (n > 0 ? "+" : n < 0 ? "−" : "±") + f(Math.abs(n));
export const pct = (n: number, digits = 0) => `${n.toFixed(digits)}%`;
export const yuan = (cents: number) => (cents < 0 ? "—" : cents === 0 ? "免费" : `¥${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`);
export const dateOfDay = (day: number) => (day ? new Date(day * 86400000).toISOString().slice(0, 10) : "—");
export const dateOf = (sec: number) => new Date(sec * 1000).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" });
export const dateShort = (sec: number) => new Date(sec * 1000).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric", timeZone: "Asia/Shanghai" });
export const timeOf = (sec: number) =>
  new Date(sec * 1000).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Shanghai" });
export const today = () => Math.floor(Date.now() / 86400000);
export function ago(sec: number) {
  if (!sec) return "未知";
  const m = Math.round((Date.now() / 1000 - sec) / 60);
  if (m < 1) return "刚刚";
  if (m < 60) return `${m} 分钟前`;
  if (m < 1440) return `${Math.round(m / 60)} 小时前`;
  if (m < 43200) return `${Math.round(m / 1440)} 天前`;
  return `${Math.round(m / 43200)} 个月前`;
}
/** 剩余时间：01:23:45 */
export function countdown(secondsLeft: number) {
  const s = Math.max(0, Math.floor(secondsLeft));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return d > 0 ? `${d} 天 ${pad(h)}:${pad(m)}` : `${pad(h)}:${pad(m)}:${pad(sec)}`;
}
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
/** 二分：小于 v 的元素个数（数组必须已升序） */
export function lowerBound(a: readonly number[], v: number) {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < v) lo = m + 1; else hi = m;
  }
  return lo;
}
/**
 * 0/1 背包：在预算内让总价值最大（收藏夹预算规划用，替代原来的贪心装箱）。
 * 价格按 ¥1 量化并截断容量上限，保证最坏情况下的时间/内存可控。
 */
export function knapsack<T>(items: readonly T[], cap: number, price: (x: T) => number, value: (x: T) => number): T[] {
  if (cap <= 0 || !items.length) return [];
  const W = Math.min(20000, Math.floor(cap / 100));
  if (W <= 0) return [];
  const n = Math.min(items.length, 160);
  const w = new Int32Array(n), v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    w[i] = Math.max(1, Math.ceil(price(items[i]) / 100));
    v[i] = Math.max(0, value(items[i]));
  }
  const dp = new Float64Array(W + 1);
  const take = new Uint8Array((n + 1) * (W + 1));
  for (let i = 0; i < n; i++) {
    const wi = w[i], vi = v[i], row = (i + 1) * (W + 1);
    for (let c = W; c >= wi; c--) {
      const cand = dp[c - wi] + vi;
      if (cand > dp[c]) { dp[c] = cand; take[row + c] = 1; }
    }
  }
  const out: T[] = [];
  let c = W;
  for (let i = n; i > 0; i--) {
    if (take[i * (W + 1) + c]) { out.push(items[i - 1]); c -= w[i - 1]; }
  }
  return out.reverse();
}
/**
 * 只要前 k 个时的取法：O(n) 插入到长度 ≤ k 的有序表，避免对十几万条做全排序。
 * cmp 返回负数表示 a 排在 b 前面（和 Array#sort 一致）。
 */
export function topBy<T>(arr: readonly T[], cmp: (a: T, b: T) => number, k: number): T[] {
  if (k <= 0 || !arr.length) return [];
  if (arr.length <= k) return [...arr].sort(cmp);
  const out: T[] = [];
  for (const x of arr) {
    if (out.length < k) {
      out.push(x);
      if (out.length === k) out.sort(cmp);
      continue;
    }
    if (cmp(x, out[k - 1]) >= 0) continue;
    let i = k - 1;
    while (i > 0 && cmp(x, out[i - 1]) < 0) { out[i] = out[i - 1]; i--; }
    out[i] = x;
  }
  return out;
}
export const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const hashCode = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};

// ---------- Toast ----------
export interface Toast {
  id: number;
  text: string;
  kind?: "ok" | "warn" | "bad";
  undo?: () => void;
}
export const toasts = store<Toast[]>(null, []);
let tid = 0;
export function toast(text: string, undo?: () => void, kind: Toast["kind"] = "ok") {
  const id = ++tid;
  toasts.set((t) => [...t.slice(-2), { id, text, undo, kind }]);
  setTimeout(() => toasts.set((t) => t.filter((x) => x.id !== id)), 4200);
}

// ---------- Hash 路由（兼容旧链接） ----------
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
  cache = { h, r: { path: path || "/", parts: (path || "").split("/").filter(Boolean), q: new URLSearchParams(query) } };
  return cache.r;
}
const onHash = (l: () => void) => {
  addEventListener("hashchange", l);
  return () => removeEventListener("hashchange", l);
};
export const useRoute = () => useSyncExternalStore(onHash, parseRoute, () => EMPTY);
export function go(to: string, replace = false) {
  const next = to.startsWith("#") ? to.slice(1) : to;
  // 只有「路径 + 查询串」都一致才算原地跳转；否则从 /library?q=x 回 /library 会清不掉筛选
  const r = parseRoute();
  const curQ = r.q.toString();
  const [np, nq = ""] = next.split("?");
  if (r.path === np && nq === curQ) return;
  if (replace) {
    history.replaceState(history.state, "", `#${next}`);
    dispatchEvent(new HashChangeEvent("hashchange"));
    return;
  }
  const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
  if (doc.startViewTransition && settings.get().motion && !matchMedia("(prefers-reduced-motion: reduce)").matches) doc.startViewTransition(() => (location.hash = next));
  else location.hash = next;
}
/** 把筛选条件写进 URL（不新增历史记录） */
export function setQuery(patch: Record<string, string | number | null | undefined>) {
  const r = parseRoute();
  const q = new URLSearchParams(r.q);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || v === "" || v === 0 || v === "0") q.delete(k);
    else q.set(k, String(v));
  }
  const s = q.toString();
  history.replaceState(history.state, "", `#${r.path}${s ? "?" + s : ""}`);
  dispatchEvent(new HashChangeEvent("hashchange"));
}
/** 当前路由的查询串（作为 useMemo 依赖使用） */
export const queryKey = () => {
  const r = parseRoute();
  return r.path + "?" + r.q.toString();
};

// ---------- 剪贴板 / 导出 / 分享 ----------
export function downloadFile(name: string, content: string | Blob, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
export function exportCSV(name: string, rows: (string | number | null | undefined)[][]) {
  const body = rows
    .map((r) => r.map((c) => `"${String(c ?? "").replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  downloadFile(name, "\ufeff" + body, "text/csv");
  toast(`已导出 ${name}`);
}
export async function copyText(text: string, ok = "已复制") {
  try {
    await navigator.clipboard.writeText(text);
    toast(ok);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      toast(ok);
      return true;
    } catch {
      toast("复制失败，请手动复制", undefined, "bad");
      return false;
    }
  }
}
export const absoluteLink = (hash = location.hash) => location.origin + location.pathname + (hash.startsWith("#") ? hash : "#" + hash);
export async function share(extra?: { title?: string; text?: string }) {
  const url = absoluteLink();
  if (navigator.share) {
    try {
      await navigator.share({ title: extra?.title ?? "PlayPulse", text: extra?.text, url });
      return;
    } catch {
      /* 用户取消则退回复制 */
    }
  }
  await copyText(url, "链接已复制");
}

// ---------- hooks ----------
export function useNow(ms = 1000) {
  const [n, set] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => {
      if (document.visibilityState === "visible") set(Date.now());
    }, ms);
    return () => clearInterval(i);
  }, [ms]);
  return n;
}
export function useMedia(q: string, initial = false) {
  const [on, set] = useState(() => (typeof matchMedia === "function" ? matchMedia(q).matches : initial));
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => set(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return on;
}
export const useIsMobile = () => useMedia("(max-width: 767px)");
export function useDebounced<T>(value: T, ms = 180) {
  const [v, set] = useState(value);
  useEffect(() => {
    // 注意：必须把最新的 value 传进去，写 set(v) 会闭包住旧值导致永远不更新
    const t = setTimeout(() => set(() => value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// ---------- 简易模糊匹配（搜索高亮用） ----------
export function fuzzyScore(text: string, q: string) {
  const t = text.toLowerCase();
  const s = q.toLowerCase().trim();
  if (!s) return 0;
  if (t === s) return 100;
  if (t.startsWith(s)) return 80;
  const at = t.indexOf(s);
  if (at >= 0) return 60 - Math.min(20, at);
  let i = 0;
  for (const c of t) if (c === s[i]) i++;
  return i === s.length ? 20 : 0;
}

/** 浏览器通知权限 */
export async function askNotify(): Promise<boolean> {
  if (typeof Notification === "undefined") return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false;
  try {
    return (await Notification.requestPermission()) === "granted";
  } catch {
    return false;
  }
}
export const notifySupported = () => typeof Notification !== "undefined";

/** localStorage 已用体积（近似） */
export function storageBytes() {
  let n = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      n += k.length + (localStorage.getItem(k)?.length ?? 0);
    }
  } catch {
    /* 隐私模式 */
  }
  return n * 2;
}
export const bytes = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`);
