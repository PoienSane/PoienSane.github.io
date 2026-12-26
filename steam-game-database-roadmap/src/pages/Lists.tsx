import { Share2, Timer } from "lucide-react";
import { useEffect, useMemo } from "react";
import { F, deckOf, isNew, loadAll, useLiveSeries, useData, type Game } from "../lib/data";
import { ago, cn, countdown, dateOfDay, go, median, num, setQuery, share, toast, today, useNow, useRoute, yuan } from "../lib/util";
import { Bars, Donut, HBars, LineChart, Scatter, Spark, type Dot, type Series } from "../components/charts";
import { FilterBar, GameList, applyFilters, sortGames, useFilters, type SortKey } from "../components/games";
import { Empty, PageHead, Section, Seg, Stat, Tabs } from "../components/ui";

const useSort = (): [SortKey, (k: SortKey) => void] => [
  (useRoute().q.get("sort") as SortKey) || "rank",
  (k) => setQuery({ sort: k === "rank" ? null : k }),
];
const ShareBtn = () => (
  <button className="btn !h-8" onClick={() => void share({ title: document.title })}><Share2 size={12} />分享视图</button>
);

// ---------- 榜单 ----------
type Tab = "online" | "weekly" | "rising" | "new" | "top" | "cnlove" | "gem" | "evergreen" | "soon";
const TABS: [Tab, string][] = [
  ["online", "实时在线"], ["weekly", "周榜热玩"], ["rising", "飙升"], ["new", "新游"], ["top", "好评"],
  ["cnlove", "中文区好评"], ["gem", "冷门佳作"], ["evergreen", "长青"], ["soon", "即将发售"],
];
const DESC: Record<Tab, string> = {
  online: "按当前在线人数排序（覆盖 Steam 热门榜和评测数靠前的约 8000 款）。",
  weekly: "Steam 官方周度最热玩榜，变化为相对上周的名次。",
  rising: "周榜中名次上升和新上榜的游戏。",
  new: "近期发售，按评测数排序。",
  top: "至少 500 条评测，按 Wilson 95% 下界排序，避免小样本虚高。",
  cnlove: "简体中文评测至少 300 条，按中文区好评率排序。",
  gem: "好评率 93%+ 且评测 100–3000 条的游戏。",
  evergreen: "发售超过 5 年、当前仍有大量玩家。",
  soon: "尚未发售的游戏（载入全库后更完整）。",
};

export function Rank() {
  const data = useData();
  const route = useRoute();
  const tab = (route.q.get("tab") as Tab) || "online";
  const span = Number(route.q.get("span") || 30);
  const f = useFilters();
  const [sort, setSort] = useSort();
  const change = useMemo(() => new Map(data.meta.mostPlayed.map(([id, rank, last]) => [id, last > 0 ? last - rank : null])), [data.meta]);
  useEffect(() => { if (tab === "soon" || tab === "evergreen") void loadAll(); }, [tab]);

  const base = useMemo(() => {
    const { games, meta, byId } = data;
    const t = today();
    const get = (ids: number[]) => ids.map((i) => byId.get(i)).filter(Boolean) as Game[];
    switch (tab) {
      case "online": return games.filter((g) => g.players >= 0).sort((a, b) => b.players - a.players);
      case "weekly": return get(meta.mostPlayed.map((r) => r[0]));
      case "rising": return get(meta.mostPlayed.filter((r) => r[2] <= 0 || r[2] > r[1]).sort((a, b) => (b[2] <= 0 ? 999 : b[2] - b[1]) - (a[2] <= 0 ? 999 : a[2] - a[1])).map((r) => r[0]));
      case "new": return games.filter((g) => isNew(g, span) && g.count > 0).sort((a, b) => b.count - a.count);
      case "top": return games.filter((g) => g.count >= 500).sort((a, b) => b.wilson - a.wilson);
      case "cnlove": return games.filter((g) => g.cnCount >= 300).sort((a, b) => b.cnPct - a.cnPct || b.cnCount - a.cnCount);
      case "gem": return games.filter((g) => g.pct >= 93 && g.count >= 100 && g.count <= 3000).sort((a, b) => b.wilson - a.wilson);
      case "evergreen": return games.filter((g) => g.day > 0 && g.day < t - 1825 && g.players >= 0).sort((a, b) => b.players - a.players);
      case "soon": return games.filter((g) => g.flags & F.soon).sort((a, b) => (a.day || 1e9) - (b.day || 1e9));
    }
  }, [data.games, tab, span]);

  const list = useMemo(() => sortGames(applyFilters(base, f), sort), [base, route.q.toString(), sort]);
  const top = list.slice(0, 12);
  const tracking = useMemo(() => (tab === "online" || tab === "weekly" || tab === "rising" || tab === "new" ? top.slice(0, 6).map((g) => g.id) : []), [tab, top.map((g) => g.id).join(",")]);
  const live = useLiveSeries(tracking, 60000);
  const withLive = useMemo(() => {
    if (!Object.keys(live.series).length) return list;
    return list.map((g) => (live.series[g.id]?.length ? { ...g, players: live.series[g.id][live.series[g.id].length - 1][1] } : g));
  }, [list, live.tick]);
  const liveTop = withLive.slice(0, 12);
  const metric = (g: Game) => (tab === "top" || tab === "gem" ? Math.round(g.wilson * 1000) / 10 : tab === "cnlove" ? g.cnPct : tab === "new" ? g.count : Math.max(0, g.players));
  const fmt = tab === "top" || tab === "gem" || tab === "cnlove" ? (v: number) => `${v}%` : num;
  const series: Series[] = tracking
    .map((id, i) => {
      const g = data.byId.get(id);
      return { name: g?.name ?? String(id), data: live.series[id] ?? [], color: `var(--c${(i % 6) + 1})` };
    })
    .filter((x) => x.data.length > 1);
  const changes = tracking.map((id) => {
    const arr = live.series[id] ?? [];
    return { id, g: data.byId.get(id), first: arr[0]?.[1], last: arr[arr.length - 1]?.[1], n: arr.length };
  });
  const covered = data.loadedShards >= data.meta.shards.length;

  return (
    <>
      <PageHead title="榜单" sub={DESC[tab]}>
        {tab === "new" && <Seg value={String(span) as "7" | "30" | "90"} onChange={(v) => setQuery({ span: v === "30" ? null : v })} items={[["7", "7 天"], ["30", "30 天"], ["90", "90 天"]]} />}
        <span className="chip !h-8" title="当前可用的目录范围">
          {covered ? "全库" : "热门库"} {num(data.games.length)} / {num(data.meta.total)} 款
        </span>
        {!covered && <button className="btn !h-8" onClick={() => void loadAll()}>{data.loadingAll ? "载入中…" : "载入全库"}</button>}
        <ShareBtn />
      </PageHead>
      <Tabs items={TABS} value={tab} onChange={(v) => setQuery({ tab: v === "online" ? null : v, sort: null })} />

      {tracking.length > 0 && (
        <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Section
            title="实时在线曲线"
            sub={`前 ${tracking.length} 名 · 停留期间每分钟向 Steam 官方取一次在线人数，首个点是最近一次采集值${live.at ? ` · ${ago(live.at)}更新` : ""}${live.err ? " · 接口暂时没响应，正在重试" : ""}`}
            extra={<span className="chip !h-6" data-on="true"><i className="live-dot" />LIVE</span>}
            dense
          >
            {series.length ? (
              <LineChart series={series} height={220} name={`rank-live-${tab}`} live xFormat={(t) => new Date(t * 1000).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })} />
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-mute">
                  <span>曲线正在积累：每个点就是一次刷新，多停留几分钟就能看出走势。</span>
                  <span className="text-faint">{live.at ? `最近一次 ${ago(live.at)}` : live.err ? "Steam 在线接口这次没响应，会自动重试" : "首次拉取中…"}</span>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {tracking.slice(0, 3).map((id) => {
                    const g = data.byId.get(id);
                    if (!g) return null;
                    return (
                      <div key={id} className="rounded-md border border-line p-2">
                        <div className="truncate text-[12.5px] text-mute">{g.name}</div>
                        <div className="mt-0.5 flex items-baseline gap-2">
                          <span className="metric">{num(live.series[id]?.at(-1)?.[1] ?? g.players)}</span>
                          <Spark data={data.meta.trends[id]} w={64} h={20} area />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </Section>
          <Section title="实时变化" sub="本次停留期间的在线人数变化" dense>
            {changes.filter((c) => c.g).length ? (
              <ul className="divide-y divide-line">
                {changes.filter((c) => c.g).map((c) => {
                  const delta = c.first != null && c.last != null ? c.last - c.first : null;
                  return (
                    <li key={c.id} className="flex items-center gap-2 py-1">
                      <button className="min-w-0 flex-1 truncate text-left text-[13px] hover:text-accent" onClick={() => go(`/game/${c.id}`)}>{c.g!.name}</button>
                      <span className="shrink-0 tabular-nums text-[12.5px]">{c.last != null ? num(c.last) : "—"}</span>
                      <span className={cn("w-14 shrink-0 text-right text-[11.5px]", delta == null || delta === 0 ? "text-faint" : delta > 0 ? "text-good" : "text-bad")}>
                        {delta == null ? `${c.n} 点` : delta === 0 ? "持平" : `${delta > 0 ? "+" : ""}${num(delta)}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : <Empty compact title="正在拉取" hint="Steam 官方接口有时会限流，稍后会自己重试。" />}
          </Section>
        </div>
      )}

      {tab !== "soon" && liveTop.length > 2 && (
        <Section title={`前 ${Math.min(12, liveTop.length)} 名${tracking.length ? "（实时）" : ""}`} sub={tab === "top" || tab === "gem" ? "Wilson 修正好评率（%）" : tab === "cnlove" ? "中文区好评率（%）" : tab === "new" ? "评测数" : "当前在线"} dense>
          <Bars
            height={160}
            format={fmt}
            data={liveTop.map((g, i) => ({ label: `#${i + 1}`, value: metric(g), hint: g.name, onClick: () => go(`/game/${g.id}`) }))}
          />
        </Section>
      )}

      <FilterBar search />
      <GameList
        games={withLive}
        sort={sort}
        onSort={setSort}
        name={`rank-${tab}`}
        extra={
          tab === "weekly" || tab === "rising"
            ? (g) => {
                const c = change.get(g.id);
                return c == null ? "新上榜（上周未进榜）" : c === 0 ? "名次持平" : `较上周 ${c > 0 ? "↑" : "↓"} ${Math.abs(c)} 名`;
              }
            : tab === "cnlove"
              ? (g) => `中文区 ${g.cnPct}% · ${num(g.cnCount)} 条中文评测`
              : tab === "soon"
                ? (g) => (g.day ? `预计 ${dateOfDay(g.day)} 发售` : "发售日期未定")
                : tracking.length
                  ? (g) => `实时在线 ${num(g.players)}${live.at ? ` · ${ago(live.at)}更新` : ""}`
                  : undefined
        }
      />
    </>
  );
}

// ---------- 折扣 ----------
function SaleTicker({ end }: { end: number }) {
  const now = useNow(1000);
  return <span className="inline-flex items-center gap-1 text-gold"><Timer size={12} />{countdown(end - now / 1000)}</span>;
}

export function Deals() {
  const data = useData();
  const route = useRoute();
  const f = useFilters();
  const [sort, setSort] = useSort();
  const tab = (route.q.get("tab") as "best" | "deep" | "ending" | "cheap") || "best";

  const list = useMemo(() => {
    const now = Date.now() / 1000;
    let on = data.games.filter((g) => g.discount > 0 && g.price >= 0);
    on = applyFilters(on, f);
    if (tab === "deep") on = on.filter((g) => g.discount >= 75 && g.count >= 50);
    if (tab === "ending") on = on.filter((g) => g.discountEnd > now && g.discountEnd < now + 5 * 86400);
    if (tab === "cheap") on = on.filter((g) => g.price > 0 && g.price <= 2000);
    if (sort === "rank") return on.sort((a, b) => b.value + Math.log10(b.count + 1) * 6 - a.value - Math.log10(a.count + 1) * 6);
    return sortGames(on, sort);
  }, [data.games, route.q.toString(), sort, tab]);

  const stats = useMemo(() => {
    let save = 0;
    let deep = 0;
    let good = 0;
    let ending = 0;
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
  const scatterDots = useMemo<Dot[]>(() => {
    const pool = list.filter((g) => g.pct >= 0 && g.count >= 30);
    const step = Math.max(1, Math.floor(pool.length / 260));
    return pool
      .filter((_, i) => i % step === 0)
      .slice(0, 260)
      .map((g) => ({ id: g.id, x: g.pct, y: g.discount, r: Math.max(2, Math.min(9, Math.log10(g.count + 1) * 1.7)), color: g.pct >= 90 ? "var(--good)" : g.pct >= 75 ? "var(--c3)" : "var(--c1)", label: g.name }));
  }, [list]);
  const ending = useMemo(() => {
    const now = new Date();
    const base = Math.floor(now.getTime() / 86400000);
    return Array.from({ length: 7 }, (_, i) => {
      const day = base + i;
      const n = list.filter((g) => g.discountEnd > 0 && Math.floor((g.discountEnd * 1000) / 86400000) === day).length;
      return [i === 0 ? "今天" : i === 1 ? "明天" : new Date(day * 86400000).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" }), n] as [string, number];
    });
  }, [list]);
  const nextEnd = useMemo(() => {
    const now = Date.now() / 1000;
    const m = new Map<number, number>();
    list.forEach((g) => g.discountEnd > now && m.set(g.discountEnd, (m.get(g.discountEnd) || 0) + 1));
    return [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [list]);
  const tagDiscount = useMemo(() => {
    const m = new Map<number, number[]>();
    list.filter((g) => g.count >= 100).forEach((g) => g.tags.slice(0, 2).forEach((t) => m.set(t, [...(m.get(t) || []), g.discount])));
    return [...m]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 6)
      .map(([t, a]) => ({
        label: `${data.meta.tags[t] ?? t} · ${a.length} 款`,
        value: a.reduce((x, y) => x + y, 0) / a.length,
        onClick: () => setQuery({ tag: String(t) }),
      }));
  }, [list, data.meta]);

  return (
    <>
      <PageHead title="折扣" sub="默认按「入手分 + 热度」排序：口碑好、折扣深、价格低的排在前面。">
        {nextEnd && <span className="chip !h-8">最近一批结束 <SaleTicker end={nextEnd} /></span>}
        <span className="chip !h-8">{data.loadedShards >= data.meta.shards.length ? "全库" : "热门库"} {num(data.games.length)} / {num(data.meta.total)} 款</span>
        {data.loadedShards < data.meta.shards.length && <button className="btn !h-8" onClick={() => void loadAll()}>{data.loadingAll ? "载入中…" : "载入全库"}</button>}
        <ShareBtn />
      </PageHead>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="当前筛选" value={list.length.toLocaleString()} sub="款打折中" />
        <Stat label="平均折扣" value={`-${stats.avg}%`} sub={`平均省 ${yuan(Math.round(stats.save))}`} />
        <Stat label="高口碑 90%+" value={num(stats.good)} sub="且 100+ 评测" />
        <Stat label="48 小时内结束" value={num(stats.ending)} sub={`${num(stats.deep)} 款 -75% 以上`} />
      </div>
      <div className="grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Section title="折扣力度分布" sub="点击柱子按最低折扣筛选" dense>
          <Bars
            height={132}
            data={bands.map(([label, lo, hi]) => ({
              label: `${label}%`,
              value: list.filter((g) => g.discount >= lo && g.discount <= hi).length,
              on: f.disc === lo,
              onClick: () => setQuery({ disc: f.disc === lo ? null : String(lo) }),
            }))}
          />
        </Section>
        <Section title="打折最多的标签" dense>
          <HBars format={(v) => `${Math.round(v)}%`} data={tagDiscount} />
        </Section>
      </div>
      <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Section title="口碑 × 折扣" sub="横轴好评率，纵轴折扣力度，点越大评测越多；框选可以直接筛掉一半噪声" dense>
          <Scatter
            height={240}
            xLabel="好评率 %"
            yLabel="折扣 %"
            dots={scatterDots}
            onClick={(id) => go(`/game/${id}`)}
            onBrush={(ids) => { if (ids.length) toast(`已选中 ${ids.length} 款，可在下方列表继续筛选`); }}
          />
        </Section>
        <Section title="折扣结束时间" sub="未来 7 天每天有多少款折扣到期" dense>
          <Bars
            height={140}
            data={ending.map(([label, n]) => ({ label, value: n }))}
          />
          <p className="mt-1 text-[12px] text-mute">折扣结束后价格通常回到原价，收藏后可以在到价时收到提醒。</p>
        </Section>
      </div>
      <Tabs
        items={[["best", "值得入手"], ["deep", "骨折好评"], ["ending", "即将结束"], ["cheap", "20 元以内"]]}
        value={tab}
        onChange={(t) => setQuery({ tab: t === "best" ? null : t, sort: null })}
      />
      <FilterBar search disc />
      <GameList
        games={list}
        sort={sort}
        onSort={setSort}
        name="deals"
        extra={(g) => {
          const left = g.discountEnd - Date.now() / 1000;
          return `入手分 ${g.value}${left > 0 && left < 86400 * 3 ? ` · ${countdown(left)} 后结束` : ""}`;
        }}
      />
    </>
  );
}

// ---------- 游戏库 ----------
export function Library() {
  const data = useData();
  const route = useRoute();
  const f = useFilters();
  const [sort, setSort] = useSort();
  useEffect(() => { void loadAll(); }, []);

  const list = useMemo(() => sortGames(applyFilters(data.games, f), sort === "rank" ? "count" : sort), [data.games, route.q.toString(), sort]);
  const pctLoaded = Math.min(100, Math.round((data.games.length / Math.max(1, data.meta.total)) * 100));
  const os = useMemo(() => {
    let win = 0, mac = 0, linux = 0, cn = 0, audio = 0, deck = 0, pad = 0, free = 0;
    for (const g of list) {
      if (g.flags & F.win) win++;
      if (g.flags & F.mac) mac++;
      if (g.flags & F.linux) linux++;
      if (g.flags & F.cnUI) cn++;
      if (g.flags & F.cnAudio) audio++;
      if (deckOf(g) === 3) deck++;
      if (g.flags & F.pad) pad++;
      if (g.flags & F.free) free++;
    }
    return { win, mac, linux, cn, audio, deck, pad, free };
  }, [list]);
  const rate = (n: number) => (list.length ? (n / list.length) * 100 : 0);
  const overview = useMemo(() => {
    const withPct = list.filter((g) => g.pct >= 0);
    const paid = list.filter((g) => g.price > 0);
    const tagCount = new Map<number, number>();
    for (const g of list) for (const t of g.tags.slice(0, 3)) tagCount.set(t, (tagCount.get(t) || 0) + 1);
    const topTags = [...tagCount]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([t, n], i) => ({ label: data.meta.tags[t] ?? String(t), value: n, color: `var(--c${(i % 6) + 1})`, onClick: () => setQuery({ tag: String(t) }) }));
    return {
      rating: withPct.length ? median(withPct.map((g) => g.pct)) : 0,
      price: paid.length ? median(paid.map((g) => g.price)) : 0,
      online: list.reduce((a, g) => a + Math.max(0, g.players), 0),
      fresh: list.filter((g) => isNew(g, 30)).length,
      sale: list.filter((g) => g.discount > 0).length,
      topTags,
    };
  }, [list, data.meta]);

  return (
    <>
      <PageHead title="游戏库" sub={`全库 ${num(data.meta.total)} 款 Steam 游戏全部可筛选：搜索、价格、好评、中文、Deck、平台、发售年份，条件会写进地址栏。`}>
        {data.loadedShards < data.meta.shards.length && (
          <button className="btn !h-8" disabled={data.loadingAll} onClick={() => void loadAll()}>
            {data.loadingAll ? `载入中 ${data.loadedShards}/${data.meta.shards.length}` : "载入全库"}
          </button>
        )}
        <ShareBtn />
      </PageHead>
      {pctLoaded < 100 && (
        <div className="card flex flex-wrap items-center gap-2 px-2.5 py-2 text-[12px]">
          <span className="text-mute">{data.loadingAll ? "正在载入长尾游戏" : "已载入"} {num(data.games.length)} / {num(data.meta.total)}</span>
          <span className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-raise">
            <span className="block h-full rounded-full bg-accent transition-all" style={{ width: `${pctLoaded}%` }} />
          </span>
          {!data.loadingAll && <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={() => void loadAll()}>继续载入</button>}
        </div>
      )}
      <FilterBar search disc />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="当前结果" value={num(list.length)} sub={`占全库 ${data.meta.total ? ((list.length / data.meta.total) * 100).toFixed(1) : 0}%`} />
        <Stat label="中位好评" value={`${Math.round(overview.rating)}%`} sub="有评测的游戏" />
        <Stat label="中位价格" value={overview.price ? yuan(Math.round(overview.price)) : "—"} sub="付费游戏中位" />
        <Stat label="在线合计" value={num(overview.online)} sub="当前 Steam 在线" />
        <Stat label="近 30 天新游" value={num(overview.fresh)} sub="按发售日" />
        <Stat label="正在打折" value={`${list.length ? Math.round((overview.sale / list.length) * 100) : 0}%`} sub={`${num(overview.sale)} 款`} />
      </div>
      <div className="grid gap-2.5 xl:grid-cols-3">
        <Section title="类型构成" sub="按当前结果里每款游戏的前 3 个标签统计" dense>
          {overview.topTags.length ? <Donut data={overview.topTags} size={168} center={num(list.length)} sub="款" /> : <Empty compact title="没有结果" />}
        </Section>
        <Section title="当前结果的支持情况" sub={`${list.length.toLocaleString()} 款`} dense>
          <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            <HBars format={(v) => `${v.toFixed(1)}%`} data={[
              { label: "简体中文", value: rate(os.cn) },
              { label: "中文配音", value: rate(os.audio) },
              { label: "Steam Deck 已验证", value: rate(os.deck) },
              { label: "完整手柄支持", value: rate(os.pad) },
              { label: "免费", value: rate(os.free) },
            ]} />
            <HBars format={(v) => `${v.toFixed(1)}%`} data={[
              { label: "Windows", value: rate(os.win), color: "var(--c2)" },
              { label: "macOS", value: rate(os.mac), color: "var(--c2)" },
              { label: "Linux / SteamOS", value: rate(os.linux), color: "var(--c2)" },
            ]} />
          </div>
        </Section>
        <Section title="历年发售数量" sub="点击柱子按年份筛选" dense>
          <Bars
            height={112}
            data={Object.entries(data.meta.yearly)
              .filter(([y]) => +y >= 2010)
              .sort((a, b) => +a[0] - +b[0])
              .map(([y, v]) => ({ label: y.slice(2), value: v, hint: `${y} 年 ${num(v)} 款`, on: f.year === +y, onClick: () => setQuery({ year: f.year === +y ? null : y }) }))}
          />
        </Section>
      </div>
      {!list.length && <div className="card"><Empty title="没有结果" hint="筛选条件太严格了，试试清空筛选。" /></div>}
      <GameList games={list} sort={sort === "rank" ? "count" : sort} onSort={setSort} name="library" />
    </>
  );
}
