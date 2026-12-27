import { useEffect, useMemo, useState } from "react";
import { board, delta, newGames, sb } from "./cloud";
import { adultHidden, getData, isAdult, mergeDelta, mergeNew, useData, type Game, type NewRow } from "./data";

/** 按间隔重复拉取；页面不可见时暂停。刷新时保留旧数据，避免闪烁 */
export function usePoll<T>(fn: () => Promise<T>, ms: number, deps: unknown[] = []) {
  const [state, set] = useState<{ data?: T; at: number; error: boolean }>({ at: 0, error: false });
  useEffect(() => {
    let alive = true;
    const run = () => {
      if (document.hidden) return;
      fn().then((data) => alive && set({ data, at: Date.now(), error: false }))
        .catch(() => alive && set((s) => ({ ...s, error: true })));
    };
    run();
    const t = setInterval(run, ms);
    document.addEventListener("visibilitychange", run);
    return () => { alive = false; clearInterval(t); document.removeEventListener("visibilitychange", run); };
  }, deps);
  return state;
}

export interface Ranked { g: Game; now: number; peak: number; base: number; change: number; series: [number, number][] }

/** 在线榜：云端采样（每分钟刷新）+ 目录里的官方热榜快照兜底 */
export function useBoard(hours: number) {
  const data = useData();
  const q = usePoll(() => board(hours), 60_000, [hours]);
  const ranks = useMemo(() => {
    const d = getData();
    const cloud = new Map((q.data?.rows ?? []).map((r) => [r.id, r]));
    const snap = new Map(d.meta.concurrent.map(([id, c, p]) => [id, { c, p }]));
    const out: Ranked[] = [];
    for (const id of new Set([...cloud.keys(), ...snap.keys()])) {
      const g = d.byId.get(id);
      if (!g || (adultHidden() && isAdult(g))) continue;
      const m = cloud.get(id);
      const series = m?.series ?? [];
      const now = m?.now ?? snap.get(id)!.c;
      const base = series.length > 1 ? series[0][1] : 0;
      out.push({ g, now, peak: Math.max(m?.peak ?? snap.get(id)?.p ?? 0, now), base, change: base > 0 ? (now - base) / base : 0, series });
    }
    return out.sort((a, b) => b.now - a.now);
  }, [q.data, data.games.length]);
  return { ranks, at: q.data?.at ?? 0, loading: !q.data && !q.error, error: q.error, source: q.data?.source };
}

/** 全站在线：云端采样 + 采集时附带的 48 小时曲线 */
export function useSite() {
  return usePoll(async () => {
    const since = new Date(Date.now() - 72 * 3600_000).toISOString();
    const { data, error } = await sb().from("pp_site_stats").select("ts,online,ingame").gte("ts", since).order("ts", { ascending: false }).limit(1000);
    const base = getData().meta.site;
    // 云端日汇总表偶尔会写入异常值（负数、量级不对的差值），这里只接受与本地快照同量级的样本，
    // 否则图表会出现 -139 万这种数字。
    const ok = (v: number, ref: number) => Number.isFinite(v) && v > 0 && (ref <= 0 || (v > ref * 0.35 && v < ref * 2.6));
    const cloud = error ? [] : (data ?? [])
      .reverse()
      .map((r: { ts: string; online: number; ingame: number }) => [Math.floor(Date.parse(r.ts) / 1000), r.online, r.ingame] as [number, number, number])
      .filter((c) => ok(c[1], base.online));
    const first = cloud[0]?.[0] ?? Infinity;
    const online: [number, number][] = [...base.series.filter((p) => p[0] < first), ...cloud.map((c) => [c[0], c[1]] as [number, number])];
    const ingame: [number, number][] = cloud.filter((c) => ok(c[2], base.ingame)).map((c) => [c[0], c[2]]);
    return { online, ingame, now: cloud.at(-1)?.[1] ?? base.online, playing: cloud.at(-1)?.[2] ?? base.ingame };
  }, 60_000, [getData().meta.updatedAt]);
}

let lastNew: NewRow[] = [];
/** 新游雷达：每 5 分钟拉一次，并并入目录 */
/** 全库爬取（06 号 SQL）启用时，把快照之后的新游与调价并进目录；全库分片加载完才合并，避免被分片覆盖 */
export function useCatalogDelta() {
  const d = useData();
  const ready = d.status === "ready" && d.loadedShards >= d.meta.shards.length;
  useEffect(() => {
    if (!ready || !d.meta.updatedAt) return;
    void delta(d.meta.updatedAt).then((rows) => { if (rows.length) mergeDelta(rows); });
  }, [ready, d.meta.updatedAt]);
}

export function useNewGames() {
  const data = useData();
  const q = usePoll(async () => {
    const rows = await newGames();
    if (rows) lastNew = rows;
    return rows;
  }, 300_000, []);
  useEffect(() => { if (data.status === "ready" && lastNew.length) mergeNew(lastNew); }, [q.at, data.status, data.loadedShards]);
  return { rows: q.data ?? (lastNew.length ? lastNew : null), loaded: q.at > 0 };
}
