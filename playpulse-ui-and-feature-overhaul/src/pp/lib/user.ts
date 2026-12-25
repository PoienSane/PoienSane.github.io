"use client";
import { store, toast } from "./util";

export type Status = "wish" | "own" | "playing" | "done" | "paused";
export const STATUS: Record<Status, string> = { wish: "想买", own: "已拥有", playing: "在玩", done: "已通关", paused: "搁置" };

export interface Watch {
  id: number;
  target?: number;
  at: number;
  price: number;
  status?: Status;
  note?: string;
  /** 上次在收藏夹里看到时的快照，用于展示增量 */
  snap?: { price: number; players: number; count: number; at: number };
}
export interface Saved {
  name: string;
  hash: string;
}
export interface CompareSet {
  name: string;
  ids: number[];
}

// 沿用原版的存储键，老数据直接可用
export const watchlist = store<Watch[]>("pp.watch", []);
export const compare = store<number[]>("pp.compare", []);
export const saved = store<Saved[]>("pp.saved", []);
export const sets = store<CompareSet[]>("pp.sets", []);
export const recent = store<number[]>("pp.recent", []);
export const seenNotes = store<string[]>("pp.seen", []);
export const MAX_COMPARE = 6;

export function toggleWatch(id: number, price: number) {
  const before = watchlist.get();
  const has = before.some((w) => w.id === id);
  watchlist.set(has ? before.filter((w) => w.id !== id) : [...before, { id, at: Date.now(), price, status: "wish" }]);
  toast(has ? "已从收藏夹移除" : "已加入收藏夹", () => watchlist.set(before));
}
export const patchWatch = (id: number, patch: Partial<Watch>) =>
  watchlist.set((l) => l.map((w) => (w.id === id ? { ...w, ...patch } : w)));

export function toggleCompare(id: number) {
  const c = compare.get();
  if (c.includes(id)) compare.set(c.filter((x) => x !== id));
  else if (c.length >= MAX_COMPARE) toast(`最多同时对比 ${MAX_COMPARE} 款游戏`);
  else {
    compare.set([...c, id]);
    toast(`已加入对比（${c.length + 1}/${MAX_COMPARE}）`);
  }
}
export const visit = (id: number) => recent.set((r) => [id, ...r.filter((x) => x !== id)].slice(0, 24));
