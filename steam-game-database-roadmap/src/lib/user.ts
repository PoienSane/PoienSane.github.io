import { store, toast } from "./util";

export type Status = "wish" | "own" | "playing" | "done" | "paused";
export const STATUS: Record<Status, string> = { wish: "想买", own: "已拥有", playing: "在玩", done: "已通关", paused: "搁置" };
export const STATUS_ORDER: Status[] = ["wish", "playing", "own", "done", "paused"];

export interface Watch {
  id: number;
  /** 目标价（分）。达到后提醒 */
  target?: number;
  at: number;
  /** 收藏时的价格（分），用来判断“比收藏时便宜” */
  price: number;
  status?: Status;
  note?: string;
  /** 上次在收藏夹里看到时的快照，用于展示增量 */
  snap?: { price: number; players: number; count: number; at: number };
}
export interface SavedView {
  name: string;
  hash: string;
  at?: number;
}
export interface CompareSet {
  name: string;
  ids: number[];
  at?: number;
}

// 沿用旧版存储键，老数据直接可用
export const watchlist = store<Watch[]>("pp.watch", []);
export const compare = store<number[]>("pp.compare", []);
export const saved = store<SavedView[]>("pp.saved", []);
export const sets = store<CompareSet[]>("pp.sets", []);
export const recent = store<number[]>("pp.recent", []);
export const seenNotes = store<string[]>("pp.seen", []);
export const searches = store<string[]>("pp.searches", []);
/** 收藏夹预算规划使用的预算（分） */
export const budget = store<number>(null, 0);
export const MAX_COMPARE = 6;

export function toggleWatch(id: number, price: number) {
  const before = watchlist.get();
  const has = before.some((w) => w.id === id);
  watchlist.set(has ? before.filter((w) => w.id !== id) : [{ id, at: Date.now(), price, status: "wish" }, ...before]);
  toast(has ? "已从收藏夹移除" : "已加入收藏夹", () => watchlist.set(before));
}
export const patchWatch = (id: number, patch: Partial<Watch>) =>
  watchlist.set((l) => l.map((w) => (w.id === id ? { ...w, ...patch } : w)));
export const removeWatch = (id: number) => {
  const before = watchlist.get();
  watchlist.set(before.filter((w) => w.id !== id));
  toast("已移除", () => watchlist.set(before));
};
export const clearWatch = () => {
  const before = watchlist.get();
  watchlist.set([]);
  toast(`已清空 ${before.length} 项收藏`, () => watchlist.set(before));
};
export const watchStatus = (w: Watch): Status => w.status ?? "wish";

export function toggleCompare(id: number) {
  const c = compare.get();
  if (c.includes(id)) {
    compare.set(c.filter((x) => x !== id));
    toast("已移出对比");
  } else if (c.length >= MAX_COMPARE) toast(`最多同时对比 ${MAX_COMPARE} 款`, undefined, "warn");
  else {
    compare.set([...c, id]);
    toast(`已加入对比（${c.length + 1}/${MAX_COMPARE}）`);
  }
}
export const visit = (id: number) => recent.set((r) => [id, ...r.filter((x) => x !== id)].slice(0, 24));
export const rememberSearch = (q: string) => {
  const s = q.trim();
  if (s.length < 1) return;
  searches.set((l) => [s, ...l.filter((x) => x !== s)].slice(0, 12));
};

/** 收藏夹统计：想买清单的总价、省下多少、到价提醒数量 */
export function watchSummary(list: Watch[], priceOf: (id: number) => number | undefined, originalOf: (id: number) => number | undefined) {
  let total = 0;
  let original = 0;
  let onSale = 0;
  let reached = 0;
  let free = 0;
  for (const w of list) {
    if (watchStatus(w) !== "wish") continue;
    const p = priceOf(w.id);
    const o = originalOf(w.id);
    if (p == null || p < 0) continue;
    total += p;
    original += p === 0 ? 0 : Math.max(p, o ?? p);
    if (p === 0) free++;
    if (w.target != null && p <= w.target) reached++;
    if (o != null && o > p) onSale++;
  }
  return { total, saved: Math.max(0, original - total), onSale, reached, free, count: list.length };
}
