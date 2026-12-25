import { useEffect, useMemo, useState } from "react";
import { num, setQuery, useRoute } from "../lib/app";
import { F, loadAll, today, useData, type Game } from "../lib/data";
import { FilterBar, GameList, applyFilters, sortGames, useFilters, type SortKey } from "../components/list";
import { Bars, HBars } from "../components/charts";
import { Preview } from "../components/Layout";
import { Section, Tabs } from "../components/ui";
import { IHistory, ITag } from "../components/icons";

function useSort(): [SortKey, (k: SortKey) => void] {
  return [(useRoute().q.get("sort") as SortKey) || "rank", (k) => setQuery({ sort: k === "rank" ? null : k })];
}
function usePreview() {
  const [g, set] = useState<Game | null>(null);
  return { open: set, node: g && <Preview g={g} close={() => set(null)} /> };
}

type Tab = "online" | "weekly" | "rising" | "new" | "top" | "cnlove" | "gem" | "evergreen" | "soon";
const TABS: [Tab, string][] = [["online", "实时在线"], ["weekly", "周榜热玩"], ["rising", "飙升"], ["new", "新游"], ["top", "好评"], ["cnlove", "中文区口碑"], ["gem", "冷门佳作"], ["evergreen", "长青"], ["soon", "即将发售"]];
const DESC: Record<Tab, string> = {
  online: "按当前在线人数排序（覆盖 Steam 热门榜和评测数靠前的约 8000 款）。",
  weekly: "Steam 官方周度最热玩榜，变化为相对上周的名次。",
  rising: "周榜中名次上升和新上榜的游戏。",
  new: "发售 30 天内（可切换 90 天），按评测数排序。",
  top: "至少 500 条评测，按 Wilson 95% 下界排序，避免小样本虚高。",
  cnlove: "简体中文评测至少 300 条，按中文区好评率排序。",
  gem: "好评率 93%+ 且评测 100–3000 条的游戏。",
  evergreen: "发售超过 5 年、当前仍有大量玩家。",
  soon: "尚未发售的游戏（加载全库后更完整）。",
};
export function Rank() {
  const data = useData();
  const route = useRoute();
  const tab = (route.q.get("tab") as Tab) || "online";
  const span = Number(route.q.get("span") || 30);
  const bucket = route.q.get("bucket");
  const f = useFilters();
  const [sort, setSort] = useSort();
  const pv = usePreview();
  const change = useMemo(() => new Map(data.meta.mostPlayed.map(([id, rank, last]) => [id, last > 0 ? last - rank : null])), [data.meta]);
  useEffect(() => { if (tab === "soon") void loadAll(); }, [tab]);

  const base = useMemo(() => {
    const { games, meta, byId } = data;
    const t = today();
    const get = (ids: number[]) => ids.map((i) => byId.get(i)).filter(Boolean) as Game[];
    switch (tab) {
      case "online": return games.filter((g) => g.players >= 0).sort((a, b) => b.players - a.players);
      case "weekly": return get(meta.mostPlayed.map((r) => r[0]));
      case "rising": return get(meta.mostPlayed.filter((r) => r[2] <= 0 || r[2] > r[1]).sort((a, b) => (b[2] <= 0 ? 999 : b[2] - b[1]) - (a[2] <= 0 ? 999 : a[2] - a[1])).map((r) => r[0]));
      case "new": return games.filter((g) => g.day > t - span && g.day <= t && g.count > 0 && !(g.flags & F.soon)).sort((a, b) => b.count - a.count);
      case "top": return games.filter((g) => g.count >= 500).sort((a, b) => b.wilson - a.wilson);
      case "cnlove": return games.filter((g) => g.cnCount >= 300).sort((a, b) => b.cnPct - a.cnPct || b.cnCount - a.cnCount);
      case "gem": return games.filter((g) => g.pct >= 93 && g.count >= 100 && g.count <= 3000).sort((a, b) => b.wilson - a.wilson);
      case "evergreen": return games.filter((g) => g.day && g.day < t - 1825 && g.players >= 1000).sort((a, b) => b.players - a.players);
      case "soon": return games.filter((g) => g.flags & F.soon).sort((a, b) => (a.day || 1e9) - (b.day || 1e9));
    }
  }, [data.version, tab, span]);

  const weekly = tab === "weekly" || tab === "rising";
  const BUCKETS: [string, string, (d: number | null) => boolean][] = [
    ["new", "新上榜", (d) => d === null], ["up2", "大涨 >5", (d) => d !== null && d > 5], ["up1", "上升 1-5", (d) => d !== null && d > 0 && d <= 5],
    ["flat", "持平", (d) => d === 0], ["down1", "下降 1-5", (d) => d !== null && d < 0 && d >= -5], ["down2", "大跌 >5", (d) => d !== null && d < -5],
  ];
  const filtered = useMemo(() => {
    let l = applyFilters(base, f);
    const b = BUCKETS.find((x) => x[0] === bucket);
    if (b && weekly) l = l.filter((g) => b[2](change.has(g.id) ? change.get(g.id)! : null));
    return sortGames(l, sort);
  }, [base, route.q.toString()]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2"><h1 className="text-xl font-semibold">榜单</h1><span className="text-xs text-mute">{DESC[tab]}</span></div>
      <Tabs items={TABS} value={tab} onChange={(t) => setQuery({ tab: t, sort: null, bucket: null })} />
      <FilterBar />
      {weekly && (
        <Section title="本周名次变化分布" icon={<IHistory />} info="点击柱子筛选">
          <Bars height={60} format={(v) => `${v} 款`} data={BUCKETS.map(([k, l, test]) => ({
            label: l, value: base.filter((g) => test(change.get(g.id) ?? null)).length, on: bucket === k,
            color: k.startsWith("down") ? "var(--down)" : k === "flat" ? "var(--faint)" : "var(--up)", onClick: () => setQuery({ bucket: bucket === k ? null : k }),
          }))} />
        </Section>
      )}
      <GameList games={filtered} sort={sort} onSort={setSort} change={(g) => (change.has(g.id) ? change.get(g.id)! : weekly ? null : 0)} name={tab} onPreview={pv.open}
        toolbar={tab === "new" && [30, 90].map((n) => <button key={n} className="chip !h-7" data-on={span === n} onClick={() => setQuery({ span: String(n) })}>{n} 天</button>)} />
      {pv.node}
    </>
  );
}

export function Deals() {
  const data = useData();
  const route = useRoute();
  const tab = (route.q.get("tab") as "best" | "deep" | "ending" | "cheap") || "best";
  const f = useFilters();
  const [sort, setSort] = useSort();
  const pv = usePreview();
  const sale = useMemo(() => data.games.filter((g) => g.discount > 0), [data.version]);
  const list = useMemo(() => {
    const now = Date.now() / 1000;
    let l = sale;
    if (tab === "best") l = l.filter((g) => g.count >= 100).sort((a, b) => b.value + Math.log10(b.count) * 5 - a.value - Math.log10(a.count) * 5);
    if (tab === "deep") l = l.filter((g) => g.discount >= 75 && g.pct >= 85 && g.count >= 100).sort((a, b) => b.wilson - a.wilson);
    if (tab === "ending") l = l.filter((g) => g.discountEnd > now && g.discountEnd < now + 4 * 86400 && g.count >= 50).sort((a, b) => a.discountEnd - b.discountEnd || b.count - a.count);
    if (tab === "cheap") l = l.filter((g) => g.price > 0 && g.price <= 2000 && g.count >= 100).sort((a, b) => b.wilson - a.wilson);
    return sortGames(applyFilters(l, f), sort);
  }, [sale, route.q.toString()]);
  const dist = [[1, 25], [25, 50], [50, 75], [75, 90], [90, 101]].map(([a, b]) => ({
    label: b > 100 ? "90%+" : `${a === 1 ? 0 : a}-${b}%`, value: sale.filter((g) => g.discount >= a && g.discount < b).length,
    on: f.disc === a, onClick: () => setQuery({ disc: a > 1 ? String(a) : null }),
  }));
  const byTag = useMemo(() => {
    const m = new Map<number, number[]>();
    sale.filter((g) => g.count >= 100).forEach((g) => g.tags.slice(0, 2).forEach((t) => m.set(t, [...(m.get(t) || []), g.discount])));
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 6);
  }, [sale]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2"><h1 className="text-xl font-semibold">折扣</h1>
        <span className="text-xs text-mute">{data.loadedShards < data.meta.shards.length && <button className="text-accent" onClick={() => void loadAll()}>当前展示热门范围，点此载入全库 {num(data.meta.onSale)} 款折扣</button>}</span></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="折扣力度分布" icon={<ITag />} info="点击柱子按最低折扣筛选"><Bars data={dist} height={100} /></Section>
        <Section title="参与折扣最多的标签（平均折扣）" icon={<ITag />}>
          <HBars format={(v) => `${Math.round(v)}%`} data={byTag.map(([t, a]) => ({ label: `${data.meta.tags[t] ?? t} · ${a.length} 款`, value: a.reduce((x, y) => x + y, 0) / a.length, onClick: () => setQuery({ tag: String(t) }) }))} />
        </Section>
      </div>
      <Tabs items={[["best", "值得入手"], ["deep", "骨折好评"], ["ending", "即将结束"], ["cheap", "20 元以内"]]} value={tab} onChange={(t) => setQuery({ tab: t, sort: null })} />
      <FilterBar showSearch showDisc />
      <GameList games={list} sort={sort} onSort={setSort} name="deals" onPreview={pv.open} />
      {pv.node}
    </>
  );
}

export function Library() {
  const data = useData();
  const route = useRoute();
  const f = useFilters();
  const [sort, setSort] = useSort();
  const pv = usePreview();
  useEffect(() => { void loadAll(); }, []);
  const list = useMemo(() => sortGames(applyFilters(data.games, f), sort === "rank" ? "count" : sort), [data.version, route.q.toString()]);
  const total = data.meta.total;
  const pctLoaded = Math.min(100, Math.round((data.games.length / total) * 100));
  const years = useMemo(() => Object.entries(data.meta.yearly).filter(([y]) => +y >= 2008 && +y <= new Date().getFullYear()), [data.meta]);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2"><h1 className="text-xl font-semibold">Steam 全库</h1><span className="text-xs text-mute">收录 {total.toLocaleString()} 款游戏（已过滤纯成人内容）</span></div>
      {(data.loadingAll || pctLoaded < 99) && (
        <div className="card flex items-center gap-3 p-3 text-xs">
          <span className="text-mute">{data.loadingAll ? "正在载入长尾游戏" : data.status === "fallback" ? "数据文件不可用，仅显示内置样本" : "尚未载入全部"} {data.games.length.toLocaleString()} / {total.toLocaleString()}</span>
          <span className="h-1.5 flex-1 rounded-full bg-raise"><span className="block h-full rounded-full bg-accent transition-all" style={{ width: `${pctLoaded}%` }} /></span>
          {!data.loadingAll && <button className="btn" onClick={() => void loadAll()}>继续载入</button>}
        </div>
      )}
      <Section title="历年发售数量" icon={<IHistory />} info="点击柱子筛选年份">
        <Bars height={80} data={years.map(([y, v]) => ({ label: y, value: v, on: f.year === +y, onClick: () => setQuery({ year: f.year === +y ? null : y }) }))} />
      </Section>
      <FilterBar showSearch showDisc />
      <GameList games={list} sort={sort === "rank" ? "count" : sort} onSort={setSort} name="library" onPreview={pv.open} />
      {pv.node}
    </>
  );
}
