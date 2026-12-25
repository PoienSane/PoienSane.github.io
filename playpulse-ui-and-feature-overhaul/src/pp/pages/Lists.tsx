"use client";
import { Share2 } from "lucide-react";
import { useEffect, useMemo } from "react";
import { F, isNew, loadAll, useData, type Game } from "../lib/data";
import { exportCSV, num, setQuery, share, today, useRoute, yuan } from "../lib/util";
import { Bars, HBars } from "../components/charts";
import { FilterBar, GameList, applyFilters, sortGames, useFilters, type SortKey } from "../components/games";
import { PageHead, Section, Seg, Stat, Tabs } from "../components/ui";

function useSort(): [SortKey, (k: SortKey) => void] {
  return [(useRoute().q.get("sort") as SortKey) || "rank", (k) => setQuery({ sort: k === "rank" ? null : k })];
}
const ShareBtn = () => <button className="btn" onClick={() => void share()}><Share2 size={13} />分享此视图</button>;

type Tab = "online" | "weekly" | "rising" | "new" | "top" | "cnlove" | "gem" | "evergreen" | "soon";
const TABS: [Tab, string][] = [["online", "实时在线"], ["weekly", "周榜热玩"], ["rising", "飙升"], ["new", "新游"], ["top", "好评"], ["cnlove", "中文区好评"], ["gem", "冷门佳作"], ["evergreen", "长青"], ["soon", "即将发售"]];
const DESC: Record<Tab, string> = {
  online: "按当前在线人数排序（覆盖 Steam 热门榜和评测数靠前的约 8000 款）。",
  weekly: "Steam 官方周度最热玩榜，变化为相对上周的名次。",
  rising: "周榜中名次上升和新上榜的游戏。",
  new: "近期发售，按评测数排序。",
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
  const f = useFilters();
  const [sort, setSort] = useSort();
  const change = useMemo(() => new Map(data.meta.mostPlayed.map(([id, rank, last]) => [id, last > 0 ? last - rank : null])), [data.meta]);
  useEffect(() => { if (tab === "soon") void loadAll(); }, [tab]);

  const base = useMemo(() => {
    const { games, meta, byId } = data;
    const t = today();
    const get = (ids: number[]) => ids.map((i) => byId.get(i)).filter(Boolean) as Game[];
    switch (tab) {
      case "online": return games.filter((g) => g.players >= 0).sort((a, b) => b.players - a.players).slice(0, 500);
      case "weekly": return get(meta.mostPlayed.map((r) => r[0]));
      case "rising": return get(meta.mostPlayed.filter((r) => r[2] <= 0 || r[2] > r[1]).sort((a, b) => (b[2] <= 0 ? 999 : b[2] - b[1]) - (a[2] <= 0 ? 999 : a[2] - a[1])).map((r) => r[0]));
      case "new": return games.filter((g) => isNew(g, span) && g.count > 0).sort((a, b) => b.count - a.count).slice(0, 500);
      case "top": return games.filter((g) => g.count >= 500).sort((a, b) => b.wilson - a.wilson).slice(0, 500);
      case "cnlove": return games.filter((g) => g.cnCount >= 300).sort((a, b) => b.cnPct - a.cnPct || b.cnCount - a.cnCount).slice(0, 500);
      case "gem": return games.filter((g) => g.pct >= 93 && g.count >= 100 && g.count <= 3000).sort((a, b) => b.wilson - a.wilson).slice(0, 500);
      case "evergreen": return games.filter((g) => g.day > 0 && g.day < t - 1825 && g.players >= 0).sort((a, b) => b.players - a.players).slice(0, 500);
      case "soon": return games.filter((g) => g.flags & F.soon).sort((a, b) => (a.day || 1e9) - (b.day || 1e9)).slice(0, 2000);
    }
  }, [data.games, tab, span]);

  const list = useMemo(() => sortGames(applyFilters(base, f), sort), [base, route.q.toString(), sort]);
  const top = list.slice(0, 12);
  const metric = tab === "top" || tab === "gem" ? (g: Game) => Math.round(g.wilson * 1000) / 10 : tab === "cnlove" ? (g: Game) => g.cnPct : tab === "new" ? (g: Game) => g.count : (g: Game) => Math.max(0, g.players);

  return (
    <>
      <PageHead title="榜单" sub={DESC[tab]}>
        {tab === "new" && <Seg value={String(span) as "7" | "30" | "90"} onChange={(v) => setQuery({ span: v === "30" ? null : v })} items={[["7", "7 天"], ["30", "30 天"], ["90", "90 天"]]} />}
        <ShareBtn />
      </PageHead>
      <Tabs items={TABS} value={tab} onChange={(v) => setQuery({ tab: v === "online" ? null : v, sort: null })} />
      {tab !== "soon" && top.length > 2 && (
        <Section title="前 12 对比" sub={tab === "top" || tab === "gem" ? "Wilson 修正好评率" : tab === "cnlove" ? "中文区好评率" : tab === "new" ? "评测数" : "当前在线"}>
          <Bars height={230} format={tab === "top" || tab === "gem" || tab === "cnlove" ? (v) => `${v}%` : num}
            data={top.map((g, i) => ({ label: `#${i + 1}`, value: metric(g), hint: g.name, onClick: () => { location.hash = `/game/${g.id}`; } }))} />
        </Section>
      )}
      <FilterBar search />
      <GameList games={list} sort={sort} onSort={setSort} name={`rank-${tab}`}
        extra={tab === "weekly" || tab === "rising" ? (g) => { const c = change.get(g.id); return c == null ? "新上榜" : c === 0 ? "名次持平" : `${c > 0 ? "↑" : "↓"} ${Math.abs(c)} 名`; }
          : tab === "cnlove" ? (g) => `中文区 ${g.cnPct}% · ${num(g.cnCount)} 评` : undefined} />
    </>
  );
}

export function Deals() {
  const data = useData();
  const route = useRoute();
  const f = useFilters();
  const [sort, setSort] = useSort();
  const list = useMemo(() => {
    const on = data.games.filter((g) => g.discount > 0 && g.price >= 0);
    const l = applyFilters(on, f);
    return sort === "rank" ? l.sort((a, b) => b.value + Math.log10(b.count + 1) * 6 - a.value - Math.log10(a.count + 1) * 6) : sortGames(l, sort);
  }, [data.games, route.q.toString()]);
  const stats = useMemo(() => {
    let save = 0, deep = 0, good = 0, ending = 0;
    const soon = Date.now() / 1000 + 86400 * 2;
    for (const g of list) {
      if (g.original > g.price) save += g.original - g.price;
      if (g.discount >= 75) deep++;
      if (g.pct >= 90 && g.count >= 100) good++;
      if (g.discountEnd && g.discountEnd < soon && g.discountEnd * 1000 > Date.now()) ending++;
    }
    return { avg: list.length ? Math.round(list.reduce((a, g) => a + g.discount, 0) / list.length) : 0, save: list.length ? save / list.length : 0, deep, good, ending };
  }, [list]);
  const bands: [string, number, number][] = [["1–20", 1, 20], ["21–40", 21, 40], ["41–60", 41, 60], ["61–74", 61, 74], ["75–89", 75, 89], ["90+", 90, 100]];
  return (
    <>
      <PageHead title="折扣" sub="默认按“入手分 + 热度”排序：口碑好、折扣深、价格低的排在前面。">
        <ShareBtn />
      </PageHead>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="当前筛选" value={list.length.toLocaleString()} sub="款打折中" />
        <Stat label="平均折扣" value={`-${stats.avg}%`} sub={`人均省 ${yuan(Math.round(stats.save))}`} />
        <Stat label="高口碑 90%+" value={num(stats.good)} sub="且 100+ 评测" />
        <Stat label="48 小时内结束" value={num(stats.ending)} sub={`${num(stats.deep)} 款 -75% 以上`} />
      </div>
      <Section title="折扣力度分布" sub="点击柱子筛选该力度以上">
        <Bars height={180} data={bands.map(([label, lo, hi]) => ({ label: label + "%", value: list.filter((g) => g.discount >= lo && g.discount <= hi).length, on: f.disc === lo, onClick: () => setQuery({ disc: f.disc === lo ? null : String(lo) }) }))} />
      </Section>
      <FilterBar search disc />
      <GameList games={list} sort={sort} onSort={setSort} name="deals" extra={(g) => `入手分 ${g.value}${g.discountEnd * 1000 > Date.now() ? ` · ${new Date(g.discountEnd * 1000).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })} 结束` : ""}`} />
    </>
  );
}

export function LibraryPage() {
  const data = useData();
  const route = useRoute();
  const f = useFilters();
  const [sort, setSort] = useSort();
  const list = useMemo(() => sortGames(applyFilters(data.games, f), sort), [data.games, route.q.toString()]);
  const os = useMemo(() => {
    let win = 0, mac = 0, linux = 0, cn = 0, audio = 0, deck = 0, pad = 0;
    for (const g of list) {
      if (g.flags & F.win) win++;
      if (g.flags & F.mac) mac++;
      if (g.flags & F.linux) linux++;
      if (g.flags & F.cnUI) cn++;
      if (g.flags & F.cnAudio) audio++;
      if (((g.flags >> 7) & 3) === 3) deck++;
      if (g.flags & F.pad) pad++;
    }
    return { win, mac, linux, cn, audio, deck, pad };
  }, [list]);
  const pct = (n: number) => (list.length ? (n / list.length) * 100 : 0);
  return (
    <>
      <PageHead title="游戏库" sub={`${num(data.meta.total)} 款 Steam 游戏。默认载入热门库 ${num(data.meta.coreCount)} 款，长尾游戏按需加载。`}>
        {data.loadedShards < data.meta.shards.length && <button className="btn" disabled={data.loadingAll} onClick={() => void loadAll()}>{data.loadingAll ? `加载中 ${data.loadedShards}/${data.meta.shards.length}` : "加载全库"}</button>}
        <button className="btn" onClick={() => exportCSV("playpulse-library.csv", [["AppID", "名称", "评测数", "好评率", "价格(元)"], ...list.slice(0, 20000).map((g) => [g.id, g.name, g.count, g.pct, g.price / 100])])}>导出筛选结果</button>
        <ShareBtn />
      </PageHead>
      <FilterBar search disc />
      <Section title="当前结果的支持情况" sub={`${list.length.toLocaleString()} 款`}>
        <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          <HBars format={(v) => `${v.toFixed(1)}%`} data={[{ label: "简体中文", value: pct(os.cn) }, { label: "中文配音", value: pct(os.audio) }, { label: "Steam Deck 已验证", value: pct(os.deck) }, { label: "完整手柄支持", value: pct(os.pad) }]} />
          <HBars format={(v) => `${v.toFixed(1)}%`} data={[{ label: "Windows", value: pct(os.win), color: "var(--c2)" }, { label: "macOS", value: pct(os.mac), color: "var(--c2)" }, { label: "Linux / SteamOS", value: pct(os.linux), color: "var(--c2)" }]} />
        </div>
      </Section>
      <GameList games={list} sort={sort} onSort={setSort} name="library" />
    </>
  );
}
