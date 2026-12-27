/** 长期记录（观测峰值 / 记录最低价）与商店榜单。静态文件为主，Supabase 有更新的值时覆盖。 */
import { useEffect, useSyncExternalStore } from "react";
import { sb } from "./cloud";
import { loadExtra, type Game } from "./data";

/** SteamDB 公开的评分算法：评测越少，越向 50% 收缩。https://steamdb.info/blog/steamdb-rating/ */
export function dbRating(pct: number, count: number) {
  if (pct < 0 || !count) return 0;
  const s = pct / 100;
  return (s - (s - 0.5) * 2 ** -Math.log10(count + 1)) * 100;
}

export interface Records {
  since: number;
  at: number;
  /** appid → [峰值, 秒] */
  peaks: Record<string, [number, number]>;
  /** appid → [最低价（分）, 天, 当时折扣, 是否见过更高价] */
  lows: Record<string, [number, number, number, number]>;
}

let records: Records | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function loadRecords() {
  return (loading ??= (async () => {
    const r = await loadExtra<Records>("records.json");
    if (!r) { loading = null; return; }
    records = r;
    listeners.forEach((l) => l());
  })());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function useRecords() {
  useEffect(() => { void loadRecords(); }, []);
  return useSyncExternalStore(subscribe, () => records, () => records);
}

/** 当前是否处于“本站记录最低价”：必须正在打折，且记录期内见过更高的价格，避免刚开始记录时人人都是史低 */
export function atRecordLow(g: Game, r: Records | null) {
  const low = r?.lows[g.id];
  return !!low && !!low[3] && g.discount > 0 && g.price > 0 && g.price <= low[0];
}

export interface GameRecord {
  peak: [number, number] | null;
  low: { price: number; ts: number; discount: number; seenHigher: boolean } | null;
  /** [天, 当日观测峰值] */
  daily: [number, number][];
  /** [天, 价格分, 折扣] 价格变动点 */
  prices: [number, number, number][];
  since: number;
}

type Bucket = Record<string, { p: [number, number][]; c: [number, number, number][] }>;
export async function gameRecord(id: number): Promise<GameRecord> {
  const [, bucket, cloud] = await Promise.all([
    loadRecords(),
    loadExtra<Bucket>(`history/${id % 256}.json.gz`),
    Promise.resolve(sb().from("pp_records").select("peak,peak_at,low_price,low_at,low_discount,seen_higher").eq("appid", id).maybeSingle())
      .then((x) => (x.error ? null : (x.data as { peak: number | null; peak_at: string; low_price: number | null; low_at: string; low_discount: number; seen_higher: boolean } | null)))
      .catch(() => null),
  ]);
  const h = bucket?.[String(id)];
  const p = records?.peaks[id];
  const l = records?.lows[id];
  let peak = p ?? null;
  let low = l ? { price: l[0], ts: l[1] * 86400, discount: l[2], seenHigher: !!l[3] } : null;
  if (cloud?.peak && (!peak || cloud.peak > peak[0])) peak = [cloud.peak, Math.floor(Date.parse(cloud.peak_at) / 1000)];
  if (cloud?.low_price) {
    const c = { price: cloud.low_price, ts: Math.floor(Date.parse(cloud.low_at) / 1000), discount: cloud.low_discount, seenHigher: cloud.seen_higher };
    if (!low || c.price < low.price) low = c;
    else if (c.price === low.price) low.seenHigher ||= c.seenHigher;
  }
  return { peak, low, daily: h?.p ?? [], prices: h?.c ?? [], since: records?.since ?? 0 };
}

export interface Charts {
  at: number;
  /** rows: [appid, 名次, 上周名次（0=新上榜）, 连续周数, 名称] */
  cn: { start: number; rows: [number, number, number, number, string][] } | null;
  us: { start: number; rows: [number, number, number, number, string][] } | null;
  now: [number, string][];
  wishlist: [number, string][];
}
let charts: Promise<Charts | null> | null = null;
export function loadCharts() {
  if (!charts) {
    charts = loadExtra<Charts>("charts.json");
    void charts.then((c) => { if (!c) charts = null; });
  }
  return charts;
}
