import { createContext, useContext } from "react";
import seedJson from "../data/seed.json";
import { supabase } from "./supabase";
import type { Catalog, G, Game, Metrics, Triple } from "./types";

export const seed = seedJson as unknown as Catalog;
const CDN = "https://shared.akamai.steamstatic.com/store_item_assets/";
const CDN2 = "https://shared.fastly.steamstatic.com/store_item_assets/";
export const asset = (p?: string) => (p ? CDN + p : "");
export const assetAlt = (src: string) => src.replace(CDN, CDN2);
export const iconUrl = (g: Game) =>
  g.ic ? `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${g.id}/${g.ic}.jpg` : "";
export const storeUrl = (id: number) => `https://store.steampowered.com/app/${id}/`;

export function wilson(pos: number, n: number) {
  if (!n) return 0;
  const z = 1.96, p = pos;
  return (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / (1 + (z * z) / n);
}

export function changeOver(h: [number, number][], seconds: number): number | null {
  if (h.length < 2) return null;
  const last = h[h.length - 1];
  const target = last[0] - seconds;
  let best: [number, number] | null = null;
  for (const p of h) if (!best || Math.abs(p[0] - target) < Math.abs(best[0] - target)) best = p;
  if (!best || Math.abs(best[0] - target) > 7200 || !best[1]) return null;
  return last[1] / best[1] - 1;
}

/** 在已排序数组中的百分位（0-100） */
function ranker(values: number[]) {
  const s = [...values].sort((a, b) => a - b);
  return (v: number) => {
    let lo = 0, hi = s.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (s[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return s.length > 1 ? Math.round((lo / (s.length - 1)) * 100) : 50;
  };
}
const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v));

/** Steam 对新游戏按周返回评价直方图，这里统一归并到自然月 */
function byMonth(list?: Triple[]): Triple[] | undefined {
  if (!list) return undefined;
  const m = new Map<number, Triple>();
  for (const [t, up, down] of list) {
    const d = new Date((t + 8 * 3600) * 1000);
    const k = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;
    const cur = m.get(k) ?? [k, 0, 0];
    m.set(k, [k, cur[1] + up, cur[2] + down]);
  }
  return [...m.values()].sort((a, b) => a[0] - b[0]);
}

export function enrich(cat: Catalog): G[] {
  const pre = cat.games.map((raw) => {
    const g: Game = { ...raw, mo: byMonth(raw.mo) };
    const rate = g.rv && g.rv[0] ? g.rv[1] / 100 : null;
    const reviews = g.rv?.[0] ?? 0;
    const dy = g.dy ?? [];
    const up = dy.reduce((a, d) => a + d[1], 0);
    const down = dy.reduce((a, d) => a + d[2], 0);
    const r30 = up + down;
    let surge: number | null = null;
    if (dy.length >= 21 && r30 >= 100) {
      // 去掉可能未统计完的最后一天
      const full = dy.slice(0, -1);
      const sum = (x: typeof dy) => x.reduce((a, d) => a + d[1] + d[2], 0) / Math.max(1, x.length);
      const base = sum(full.slice(0, -7));
      if (base > 0) surge = sum(full.slice(-7)) / base - 1;
    }
    const prices = g.ph.map((p) => p[1]);
    const low = prices.length ? Math.min(...prices) : null;
    const high = prices.length ? Math.max(...prices, g.pr?.[1] ?? 0) : null;
    const tracked = g.ph.length ? (cat.at - g.ph[0][0]) / 86400 : 0;
    const pos = tracked >= 30 && low != null && high != null && high > low && g.pr ? (g.pr[0] - low) / (high - low) : null;
    return {
      g, rate, reviews, r30, surge, low, high, pos,
      wilson: rate == null ? 0 : wilson(rate, reviews),
      rate30: r30 >= 20 ? up / r30 : null,
      days: g.rel && !g.soon ? Math.floor((cat.at - g.rel) / 86400) : null,
      chg24: changeOver(g.h, 86400),
      cost: g.free ? 0 : (g.pr?.[0] ?? 999999),
      act: reviews ? r30 / reviews : 0,
    };
  });
  const rHeat = ranker(pre.map((p) => p.g.ccu ?? 0));
  const rQual = ranker(pre.map((p) => p.wilson));
  const rCost = ranker(pre.map((p) => p.cost));
  const rAct = ranker(pre.map((p) => p.act));
  return pre.map((p) => {
    const g = p.g;
    const heat = rHeat(g.ccu ?? 0);
    const quality = rQual(p.wilson);
    const trend = clamp(50 + (p.surge ?? 0) * 60);
    const off = g.pr?.[2] ?? 0;
    const priceScore = g.free ? 70 : p.pos != null ? (1 - p.pos) * 100 : clamp(30 + off * 0.9);
    const m: Metrics = {
      rate: p.rate, reviews: p.reviews, wilson: p.wilson, r30: p.r30, rate30: p.rate30, surge: p.surge,
      chg24: p.chg24, days: p.days, low: p.low, high: p.high, pos: p.pos,
      worth: Math.round(p.wilson * 100 * 0.4 + priceScore * 0.35 + trend * 0.25),
      heat, quality,
      value: Math.round(quality * 0.6 + (100 - rCost(p.cost)) * 0.3 + off * 0.1),
      activity: rAct(p.act),
      life: Math.round(clamp(Math.log10((p.days ?? 0) + 1) * 18 + trend * 0.35)),
      stage: g.soon ? "即将推出" : p.days != null && p.days < 60 ? "新发" : (p.surge ?? 0) > 0.25 ? "上升" : (p.surge ?? 0) < -0.25 ? "降温" : "稳定",
      potential: Math.round(quality * ((100 - heat) / 100) * (trend / 50)),
      gem: p.wilson >= 0.9 && p.reviews >= 500 && heat < 55,
    };
    return { ...g, m };
  });
}

export interface DataState {
  cat: Catalog;
  games: G[];
  byId: Map<number, G>;
  source: "seed" | "cloud";
  dbReady: boolean | null;
  live: number | null;
}
export const DataCtx = createContext<DataState>(null as unknown as DataState);
export const useData = () => useContext(DataCtx);
export const tagName = (cat: Catalog, id: number) => cat.tags[String(id)] ?? "";
export const tagsOf = (cat: Catalog, g: Game, n = 3) => g.tags.slice(0, n).map((t) => tagName(cat, t[0])).filter(Boolean);

type LivePart = { at: number; site: Catalog["site"]; g: Record<string, Partial<Game>> };
const loaded: Record<string, { stamp: string; data: unknown }> = {};

/** 从 Supabase 读取更新的快照；表不存在时静默返回内置数据。同一版本只下载一次，节省免费版流量。 */
export async function loadCloud(): Promise<{ cat: Catalog | null; ready: boolean }> {
  const meta = await supabase.from("snapshots").select("id,updated_at");
  if (meta.error) return { cat: null, ready: false };
  const changed = (meta.data ?? []).filter((r) => Date.parse(r.updated_at) / 1000 > seed.at + 60 && loaded[r.id]?.stamp !== r.updated_at);
  if (!changed.length) return { cat: null, ready: true };
  const { data } = await supabase.from("snapshots").select("id,data,updated_at").in("id", changed.map((r) => r.id));
  for (const r of data ?? []) loaded[r.id] = { stamp: r.updated_at, data: r.data };
  const full = loaded.catalog?.data as Catalog | undefined;
  const live = loaded.live?.data as LivePart | undefined;
  let cat: Catalog = full && full.at > seed.at ? full : seed;
  if (live && live.at > cat.at) cat = { ...cat, at: live.at, site: live.site, games: cat.games.map((g) => ({ ...g, ...live.g[g.id] })) };
  return { cat: cat === seed ? null : cat, ready: true };
}

export function similar(games: G[], g: G, n = 8) {
  const total = g.tags.reduce((a, t) => a + t[1], 0) || 1;
  const mine = new Map(g.tags.map((t) => [t[0], t[1] / total]));
  return games
    .filter((o) => o.id !== g.id)
    .map((o) => {
      const sum = o.tags.reduce((a, t) => a + t[1], 0) || 1;
      let overlap = 0;
      const common: number[] = [];
      for (const [id, w] of o.tags)
        if (mine.has(id)) {
          overlap += Math.min(mine.get(id)!, w / sum);
          common.push(id);
        }
      const price = g.pr && o.pr ? 1 - Math.min(1, Math.abs(g.pr[1] - o.pr[1]) / 20000) : 0;
      return { g: o, common, score: overlap * 0.75 + o.m.wilson * 0.18 + price * 0.07 };
    })
    .filter((x) => x.common.length >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, n);
}

// 拼音首字母（借助浏览器中文排序规则，无需词库）
const bounds = "阿八嚓哒妸发旮哈讥咔垃痳拏噢妑七呥扨它穵夕丫帀";
const letters = "abcdefghjklmnopqrstwxyz";
const coll = new Intl.Collator("zh-CN");
const initials = (s: string) =>
  [...s].map((c) => {
    if (!/[\u4e00-\u9fa5]/.test(c)) return /[a-z0-9]/i.test(c) ? c.toLowerCase() : "";
    for (let i = bounds.length - 1; i >= 0; i--) if (coll.compare(c, bounds[i]) >= 0) return letters[i];
    return "";
  }).join("");
const cache = new Map<number, string>();
export function search(games: G[], q: string, n = 8) {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  return games
    .map((g) => {
      let py = cache.get(g.id);
      if (py == null) cache.set(g.id, (py = initials(g.n)));
      const names = [g.n.toLowerCase(), (g.en ?? "").toLowerCase()];
      const score = String(g.id) === s ? 5 : names.some((x) => x.startsWith(s)) ? 4 : names.some((x) => x.includes(s)) ? 3 : py.startsWith(s) ? 2 : s.length > 1 && py.includes(s) ? 1 : 0;
      return { g, score };
    })
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score || (b.g.ccu ?? 0) - (a.g.ccu ?? 0))
    .slice(0, n)
    .map((x) => x.g);
}

export type Board = "online" | "sellers" | "surge" | "fresh" | "rated" | "gems" | "evergreen";
export const BOARDS: { id: Board; label: string; note: string }[] = [
  { id: "online", label: "在线", note: "按当前同时在线人数排序" },
  { id: "sellers", label: "热销", note: "Steam 商店热销榜顺序（中国区）" },
  { id: "surge", label: "飙升", note: "近 7 天日均评价数相对此前三周的增幅（需 30 天内至少 100 条评价）" },
  { id: "fresh", label: "新游", note: "发售 90 天内，按在线人数排序" },
  { id: "rated", label: "好评", note: "Wilson 置信下界排序，至少 1000 条评价" },
  { id: "gems", label: "冷门佳作", note: "Wilson 下界不低于 90%、评价不少于 500、热度位于后半段" },
  { id: "evergreen", label: "长青", note: "发售超过 2 年，按在线人数排序" },
];
export function board(games: G[], b: Board): G[] {
  const by = (f: (g: G) => number, list = games) => [...list].sort((a, z) => f(z) - f(a));
  switch (b) {
    case "online": return by((g) => g.ccu ?? 0);
    case "sellers": return by((g) => -(g.ts_ ?? 0), games.filter((g) => g.ts_));
    case "surge": return by((g) => g.m.surge!, games.filter((g) => g.m.surge != null && !g.soon));
    case "fresh": return by((g) => g.ccu ?? 0, games.filter((g) => g.m.days != null && g.m.days <= 90));
    case "rated": return by((g) => g.m.wilson, games.filter((g) => g.m.reviews >= 1000));
    case "gems": return by((g) => g.m.wilson, games.filter((g) => g.m.gem));
    case "evergreen": return by((g) => g.ccu ?? 0, games.filter((g) => (g.m.days ?? 0) > 730));
  }
}

const utc = (s: string) => Date.parse(s) / 1000;
/** 来自 Steamworks 官方活动文档的已公布日期 */
export const SALES = [
  { name: "冬季特卖 2026", start: utc("2026-12-17T18:00Z"), end: utc("2027-01-04T18:00Z"), major: true },
  { name: "春季特卖 2027", start: utc("2027-03-18T17:00Z"), end: utc("2027-03-25T17:00Z"), major: true },
  { name: "新品节 6 月", start: utc("2027-06-14T17:00Z"), end: utc("2027-06-21T17:00Z"), major: false },
  { name: "夏季特卖 2027", start: utc("2027-06-24T17:00Z"), end: utc("2027-07-08T17:00Z"), major: true },
];
