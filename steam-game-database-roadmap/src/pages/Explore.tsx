import { Dices, Scale, Search, Share2, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { F, deckOf, isNew, loadAll, search, useData, yearOf, type Game } from "../lib/data";
import { MAX_COMPARE, compare, rememberSearch, searches, watchlist } from "../lib/user";
import { cn, go, median, num, setQuery, share, toast, useRoute, yuan } from "../lib/util";
import { Bars, Donut, HBars, LineChart, Scatter, StackBars, Treemap, type Dot } from "../components/charts";
import { FilterBar, GameCard, GameList, GameRow, Preview, applyFilters, sortGames, useFilters, type SortKey } from "../components/games";
import { Empty, PageHead, Section, Seg, Stat } from "../components/ui";

const MOODS: [string, Record<string, string>][] = [
  ["高口碑佳作", { pct: "95", min: "1000" }],
  ["30 元以内淘金", { price: "0-30", pct: "90", min: "100" }],
  ["大折扣好评", { disc: "75", pct: "90" }],
  ["Deck 掌机友好", { deck: "v", pct: "85", min: "1000" }],
  ["中文配音沉浸", { cn: "audio", pct: "85", min: "1000" }],
  ["免费开玩", { free: "1", pct: "80", min: "5000" }],
  ["双人同屏", { tag: "3843", pct: "80" }],
  ["剧情驱动", { tag: "1742", pct: "85" }],
];
const CLEAR = { q: null, tag: null, pct: null, min: null, price: null, disc: null, cn: null, deck: null, os: null, free: null, year: null, pad: null, vr: null, sale: null };

// ---------- 选游台 ----------
export function Discover() {
  const data = useData();
  const route = useRoute();
  const f = useFilters();
  const view = (route.q.get("view") as "chart" | "list") || "chart";
  const sort = (route.q.get("sort") as SortKey) || "rank";
  const [brush, setBrush] = useState<number[]>([]);
  const [preview, setPreview] = useState<Game | null>(null);
  const [picks, setPicks] = useState<Game[]>([]);
  const watched = watchlist.use();

  const list = useMemo(() => applyFilters(data.games.filter((g) => g.count >= 50), f).sort((a, b) => b.count - a.count), [data.games, route.q.toString()]);
  const dots = useMemo<Dot[]>(() => {
    const step = Math.max(1, Math.floor(list.length / 700));
    return list
      .filter((_, i) => i < 160 || i % step === 0)
      .slice(0, 800)
      .map((g) => {
        const spread = ((((g.id * 2654435761) >>> 0) / 4294967295) - 0.5) * 1.2;
        return {
          id: g.id,
          x: Math.max(30, Math.min(99.9, g.pct + spread)),
          y: g.count,
          r: g.players > 0 ? Math.max(3, Math.min(14, Math.log10(g.players + 1) ** 2 / 2)) : 3,
          color: g.discount >= 50 ? "var(--c3)" : g.pct >= 90 && g.count < 3000 ? "var(--c2)" : "var(--c1)",
          label: `${g.name} · 好评 ${g.pct}% · ${num(g.count)} 评测 · ${yuan(g.price)}`,
        };
      });
  }, [list]);
  const dist = Array.from({ length: 10 }, (_, i) => {
    const lo = 50 + i * 5;
    return {
      label: `${lo}`,
      value: list.filter((g) => g.pct >= lo && g.pct < lo + (i === 9 ? 6 : 5)).length,
      on: f.pct === lo,
      onClick: () => setQuery({ pct: f.pct === lo ? null : String(lo) }),
    };
  });

  const lucky = () => {
    const skip = new Set(watched.map((w) => w.id));
    const pool = list.filter((g) => g.wilson > 0.75 && !skip.has(g.id));
    if (!pool.length) return toast("当前条件下没有合适的候选，放宽一些筛选试试", undefined, "warn");
    const out = new Set<Game>();
    const weights = pool.map((g) => g.wilson ** 4);
    const total = weights.reduce((a, b) => a + b, 0);
    for (let n = 0; n < 60 && out.size < Math.min(3, pool.length); n++) {
      let r = Math.random() * total;
      out.add(pool[weights.findIndex((w) => (r -= w) <= 0)] ?? pool[0]);
    }
    setPicks([...out]);
  };

  return (
    <>
      <PageHead title="选游台" sub="用条件收窄范围，在图上框选，或者让它替你抽三款。">
        <button className="btn !h-8" onClick={() => void share({ title: "PlayPulse · 选游台" })}><Share2 size={12} />分享条件</button>
        <button className="btn btn-primary !h-8" onClick={lucky}><Dices size={13} />帮我抽 3 款</button>
      </PageHead>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
        {MOODS.map(([label, q]) => {
          const on = Object.entries(q).every(([k, v]) => route.q.get(k) === v);
          return (
            <button key={label} className={cn("btn !h-8 shrink-0 !text-[12px]", on && "!border-accent/60 !text-accent")} onClick={() => setQuery({ ...CLEAR, ...(on ? {} : q) })}>
              <Sparkles size={12} />{label}
            </button>
          );
        })}
      </div>
      <FilterBar search disc />
      {picks.length > 0 && (
        <Section
          title="抽到了这几款"
          extra={
            <>
              <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={lucky}>换一批</button>
              <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={() => { compare.set(picks.map((p) => p.id).slice(0, MAX_COMPARE)); go("/compare"); }}><Scale size={12} />对比它们</button>
              <button className="icon-btn !h-7 !w-7" aria-label="关闭" onClick={() => setPicks([])}><X size={14} /></button>
            </>
          }
          dense
        >
          <div className="grid gap-2 sm:grid-cols-3">{picks.map((g) => <div key={g.id} className="rise"><GameCard g={g} /></div>)}</div>
        </Section>
      )}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="符合条件" value={list.length.toLocaleString()} sub="款（50+ 评测）" />
        <Stat label="中位好评率" value={list.length ? `${Math.round(median(list.map((g) => g.pct)))}%` : "—"} />
        <Stat label="中位价格" value={list.length ? yuan(Math.round(median(list.filter((g) => g.price >= 0).map((g) => g.price)))) : "—"} />
        <Stat label="打折中" value={num(list.filter((g) => g.discount > 0).length)} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Seg value={view} onChange={(v) => setQuery({ view: v === "chart" ? null : v })} items={[["chart", "气泡图"], ["list", "列表"]]} />
        <span className="text-[11.5px] text-faint">气泡大小 = 当前在线；黄色为 50%+ 折扣，青色为高分小众</span>
      </div>
      {view === "chart" ? (
        <>
          <Section title="好评率 × 评测数" info="纵轴为对数；按住拖动可框选。框选后可对比或批量查看。" dense>
            <Scatter height={420} dots={dots} onClick={(id) => setPreview(data.byId.get(id) ?? null)} onBrush={setBrush} />
            {brush.length > 0 && (
              <div className="rise mt-2 border-t border-line pt-2">
                <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[12px] text-mute">
                  框选了 {brush.length} 款
                  <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={() => { compare.set(brush.slice(0, MAX_COMPARE)); go("/compare"); }}><Scale size={12} />对比前 {Math.min(MAX_COMPARE, brush.length)} 款</button>
                  <button className="btn-ghost !h-7" onClick={() => setBrush([])}><X size={12} />取消框选</button>
                </div>
                <div className="grid max-h-64 gap-x-3 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
                  {brush.slice(0, 60).map((id) => data.byId.get(id)).map((g) => g && <GameRow key={g.id} g={g} sub={`${g.pct}% · ${num(g.count)}`} right={yuan(g.price)} actions />)}
                </div>
              </div>
            )}
          </Section>
          <Section title="好评率分布" info="点击柱子设置最低好评率" dense>
            <Bars height={120} data={dist} />
          </Section>
        </>
      ) : (
        <GameList games={sortGames(list, sort)} sort={sort} onSort={(k) => setQuery({ sort: k === "rank" ? null : k })} name="discover" />
      )}
      <Preview g={preview} close={() => setPreview(null)} />
    </>
  );
}

// ---------- 市场洞察 ----------
export function Insights() {
  const data = useData();
  const [scope, setScope] = useState<"100" | "1000" | "10000">("100");
  const games = useMemo(() => data.games.filter((g) => g.count >= Number(scope)), [data.games, scope]);
  const s = useMemo(() => {
    const year = new Date().getUTCFullYear();
    const years = Array.from({ length: 14 }, (_, i) => year - 13 + i);
    const of = (g: Game) => new Date(g.day * 86400000).getUTCFullYear();
    const byYear = new Map<number, Game[]>(years.map((y) => [y, []]));
    games.forEach((g) => g.day && byYear.get(of(g))?.push(g));
    const bands: [string, number, number][] = [["免费", 0, 0], ["¥1–30", 1, 3000], ["¥31–70", 3001, 7000], ["¥71–150", 7001, 15000], ["¥151–300", 15001, 30000], ["¥300+", 30001, 1e9]];
    const price = bands.map(([label, lo, hi]) => {
      const l = games.filter((g) => g.price >= lo && g.price <= hi);
      return { label, n: l.length, pct: median(l.map((g) => g.pct)), heat: median(l.map((g) => g.count)), value: median(l.map((g) => g.value)) };
    });
    const tier = [
      { label: "好评如潮 95%+", value: games.filter((g) => g.pct >= 95).length },
      { label: "特别好评 80–94%", value: games.filter((g) => g.pct >= 80 && g.pct < 95).length },
      { label: "多半好评 70–79%", value: games.filter((g) => g.pct >= 70 && g.pct < 80).length },
      { label: "褒贬不一 40–69%", value: games.filter((g) => g.pct >= 40 && g.pct < 70).length },
      { label: "差评 <40%", value: games.filter((g) => g.pct >= 0 && g.pct < 40).length },
    ];
    const support = years.map((y) => [y, byYear.get(y)!] as const);
    const rate = (l: Game[], fn: (g: Game) => unknown) => (l.length ? (l.filter(fn).length / l.length) * 100 : 0);
    return {
      price, tier,
      yearN: support.map(([y, l]) => [y, l.length] as [number, number]),
      cn: support.map(([y, l]) => [y, rate(l, (g) => g.flags & F.cnUI)] as [number, number]),
      audio: support.map(([y, l]) => [y, rate(l, (g) => g.flags & F.cnAudio)] as [number, number]),
      deck: support.map(([y, l]) => [y, rate(l, (g) => deckOf(g) >= 2)] as [number, number]),
      pad: support.map(([y, l]) => [y, rate(l, (g) => g.flags & F.pad)] as [number, number]),
      rating: support.map(([y, l]) => [y, median(l.map((g) => g.pct))] as [number, number]),
      medPrice: support.map(([y, l]) => [y, median(l.filter((g) => g.price > 0).map((g) => g.original || g.price)) / 100] as [number, number]),
    };
  }, [games]);
  const total = games.length;
  const mono = (d: [number, number][]) => [{ name: "", data: d.length ? d : [] }];
  const extra = useMemo(() => {
    const bands = [
      { label: "不打折", lo: 0, hi: 0 },
      { label: "-1~25%", lo: 1, hi: 25 },
      { label: "-26~50%", lo: 26, hi: 50 },
      { label: "-51~75%", lo: 51, hi: 75 },
      { label: "-76%+", lo: 76, hi: 100 },
    ];
    const disc = bands.map((b) => ({ label: b.label, value: games.filter((g) => g.discount >= b.lo && g.discount <= b.hi).length }));
    const months = Array.from({ length: 12 }, (_, m) => ({ label: `${m + 1} 月`, value: games.filter((g) => g.day && new Date(g.day * 86400000).getUTCMonth() === m).length }));
    const buckets = [
      { label: "0–100", lo: 0, hi: 100 },
      { label: "100–1k", lo: 101, hi: 1000 },
      { label: "1k–1 万", lo: 1001, hi: 10000 },
      { label: "1 万–10 万", lo: 10001, hi: 100000 },
      { label: "10 万+", lo: 100001, hi: Infinity },
    ];
    const reviews = buckets.map((b) => ({ label: b.label, value: games.filter((g) => g.count >= b.lo && g.count <= b.hi).length }));
    const plat = [
      { label: "Windows", value: games.filter((g) => g.flags & F.win).length },
      { label: "macOS", value: games.filter((g) => g.flags & F.mac).length, color: "var(--c2)" },
      { label: "Linux / SteamOS", value: games.filter((g) => g.flags & F.linux).length, color: "var(--c2)" },
      { label: "Steam Deck 已验证", value: games.filter((g) => deckOf(g) === 3).length, color: "var(--c3)" },
      { label: "完整手柄支持", value: games.filter((g) => g.flags & F.pad).length, color: "var(--c5)" },
      { label: "VR", value: games.filter((g) => g.flags & F.vr).length, color: "var(--c6)" },
    ];
    const sample = games.filter((g) => g.pct >= 0 && g.count >= 30);
    const step = Math.max(1, Math.floor(sample.length / 240));
    const dots = sample.filter((_, i) => i % step === 0).slice(0, 240).map((g) => ({
      id: g.id, x: g.pct, y: Math.log10(g.count + 1) * 20, r: Math.max(2, Math.min(7, Math.log10(g.players + 2) * 1.6)), label: g.name,
      color: g.pct >= 90 ? "var(--good)" : g.pct >= 70 ? "var(--c3)" : "var(--bad)",
    }));
    return { disc, months, reviews, plat, dots };
  }, [games]);

  return (
    <>
      <PageHead title="市场洞察" sub="从热门库里看发售节奏、定价、中文支持与口碑的长期变化（每款游戏只算一次，按发售年份分组）。">
        <Seg value={scope} onChange={setScope} items={[["100", "100+ 评测"], ["1000", "1000+"], ["10000", "1 万+"]]} />
      </PageHead>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="样本" value={num(total)} sub="款游戏" />
        <Stat label="中位好评率" value={`${Math.round(median(games.map((g) => g.pct)))}%`} />
        <Stat label="中位评测数" value={num(Math.round(median(games.map((g) => g.count))))} />
        <Stat label="付费游戏中位价" value={yuan(Math.round(median(games.filter((g) => g.price > 0).map((g) => g.original || g.price))))} sub="按原价计" />
      </div>
      <Section title="Steam 全库每年发售数量" sub="全库目录口径；当年为未完整年份" dense>
        <Bars height={220} data={Object.entries(data.meta.yearly ?? {}).filter(([y]) => +y >= 2015).sort((a, b) => +a[0] - +b[0]).map(([y, v]) => ({ label: y.slice(2), value: v as number, hint: `${y} 年发售 ${num(v as number)} 款` }))} />
      </Section>
      <Section title="功能支持的普及" sub="按发售年份统计支持比例（样本库口径）" dense>
        <LineChart height={220} name="功能支持趋势" format={(v) => `${v.toFixed(0)}%`} xFormat={(y) => `${y}`} zero series={[{ name: "简体中文", data: s.cn }, { name: "Deck 可运行", data: s.deck }, { name: "手柄支持", data: s.pad }]} />
      </Section>
      <div className="grid gap-2.5 xl:grid-cols-2">
        <Section title="价格带与口碑" sub="每个价格区间的中位好评率、评测数与入手分" dense>
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead className="text-left text-faint">
                <tr><th className="py-1 font-normal">价格带</th><th className="py-1 text-right font-normal">款数</th><th className="py-1 text-right font-normal">中位好评</th><th className="py-1 text-right font-normal">中位评测</th><th className="py-1 text-right font-normal">中位入手分</th></tr>
              </thead>
              <tbody>
                {s.price.map((p) => (
                  <tr key={p.label} className="border-t border-line/70">
                    <td className="py-1">{p.label}</td>
                    <td className="py-1 text-right">{num(p.n)}</td>
                    <td className="py-1 text-right">{p.n ? `${Math.round(p.pct)}%` : "—"}</td>
                    <td className="py-1 text-right">{p.n ? num(Math.round(p.heat)) : "—"}</td>
                    <td className="py-1 text-right">{p.n ? Math.round(p.value) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
        <Section title="好评档位分布" sub="按 Steam 官方档位分组的款数" dense>
          <HBars data={s.tier.map((t) => ({ label: t.label, value: t.value, onClick: () => go(`/library?min=100`) }))} />
        </Section>
        <Section title="每年发售数量" sub="样本库内按发售年份统计" dense>
          <LineChart height={168} series={mono(s.yearN)} name="yearly" />
        </Section>
        <Section title="中文支持率随年份变化" sub="支持简中 / 中文配音的比例（%）" dense>
          <LineChart height={168} name="cn" series={[{ name: "支持简中", data: s.cn }, { name: "含中文配音", data: s.audio, color: "var(--c2)" }]} />
        </Section>
        <Section title="口碑中位数随年份" sub="发售年份 → 中位好评率（%）" dense>
          <LineChart height={168} name="rating" series={mono(s.rating)} />
        </Section>
        <Section title="原价中位数随年份" sub="发售年份 → 中位原价（元）" dense>
          <LineChart height={168} name="price" series={mono(s.medPrice)} />
        </Section>
        <Section title="折扣文化" sub="样本里当前处于各折扣区间的款数" dense>
          <Bars height={168} data={extra.disc} />
        </Section>
        <Section title="发售月份" sub="一年之中哪几个月新游最多" dense>
          <Bars height={168} data={extra.months.map((m) => ({ ...m, onClick: () => go(`/library?year=${new Date().getUTCFullYear()}`) }))} />
        </Section>
        <Section title="评测量分布" sub="按评测数分组：长尾有多长" dense>
          <Bars height={168} data={extra.reviews} />
        </Section>
        <Section title="平台与硬件支持" sub="各平台 / 外设的支持款数" dense>
          <HBars data={extra.plat} />
        </Section>
        <Section title="口碑 × 评测量" sub="点越高评测越多，越绿口碑越好；颜色区分 90%+ / 70%+ / 更低" dense>
          <Scatter height={240} dots={extra.dots} onClick={(id) => go(`/game/${id}`)} xLabel="好评率 %" yLabel="评测量（对数）" />
        </Section>
      </div>
    </>
  );
}

// ---------- 标签 ----------
export function Tags() {
  const data = useData();
  const [sort, setSort] = useState<"count" | "rating" | "players" | "price">("count");
  const [picked, setPicked] = useState<number[]>([]);
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const stat = new Map<number, { id: number; name: string; n: number; p: number[]; pl: number; price: number[]; disc: number }>();
    for (const g of data.games) {
      for (const t of g.tags.slice(0, 5)) {
        const name = data.meta.tags[t];
        if (!name) continue;
        let s = stat.get(t);
        if (!s) stat.set(t, (s = { id: t, name, n: 0, p: [], pl: 0, price: [], disc: 0 }));
        s.n++;
        if (g.pct >= 0) s.p.push(g.pct);
        s.pl += Math.max(0, g.players);
        if (g.price > 0) s.price.push(g.price);
        if (g.discount > 0) s.disc++;
      }
    }
    const list = [...stat.values()].map((s) => ({
      ...s,
      rating: s.p.length ? median(s.p) : 0,
      med: s.price.length ? median(s.price) : 0,
      saleShare: s.n ? (s.disc / s.n) * 100 : 0,
    }));
    const key = (a: typeof list[number], b: typeof list[number]) =>
      sort === "count" ? b.n - a.n : sort === "rating" ? b.rating - a.rating || b.n - a.n : sort === "players" ? b.pl - a.pl : a.med - b.med;
    return list.sort(key).filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()));
  }, [data.games, data.meta, sort, q]);

  const comps = picked.map((id) => rows.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r);
  const dims: [string, (c: (typeof comps)[number]) => number, (v: number) => string][] = [
    ["款数", (c) => c.n, num],
    ["口碑（中位好评）", (c) => Math.round(c.rating), (v) => `${v}%`],
    ["在线合计", (c) => c.pl, num],
    ["中位价格", (c) => Math.round(c.med), (v) => yuan(v)],
    ["打折比例", (c) => Math.round(c.saleShare), (v) => `${v}%`],
  ];

  return (
    <>
      <PageHead title="标签" sub="每个标签覆盖多少款游戏、口碑如何、价格中位数与打折比例。点击标签直接筛选游戏库。">
        <Seg value={sort} onChange={setSort} items={[["count", "款数"], ["rating", "口碑"], ["players", "在线"], ["price", "低价"]]} />
      </PageHead>
      <div className="card px-2.5 py-2">
        <label className="relative block max-w-xs">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input className="input !h-8 !pl-7 !text-[12.5px]" placeholder="搜索标签" value={q} onChange={(e) => setQ(e.target.value)} aria-label="搜索标签" />
        </label>
      </div>
      <Section title="标签版图" sub="面积 = 合计在线人数；点击进入标签页" dense>
        <Treemap height={280} data={[...rows].sort((a, b) => b.pl - a.pl).slice(0, 30).map((r) => ({ label: r.name, value: r.pl, note: `${num(r.pl)} 在线`, onClick: () => go(`/tag/${r.id}`) }))} />
      </Section>
      <Section title={`共 ${rows.length} 个标签`} dense>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[430px] text-[12.5px]">
            <thead className="text-left text-faint">
              <tr>
                <th className="py-1 font-normal"><span className="sr-only">对比</span></th>
                <th className="py-1 font-normal">标签</th>
                <th className="py-1 text-right font-normal">款数</th>
                <th className="py-1 text-right font-normal">中位好评</th>
                <th className="py-1 text-right font-normal">在线合计</th>
                <th className="py-1 text-right font-normal">中位价格</th>
                <th className="py-1 text-right font-normal">打折比例</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 300).map((s) => (
                <tr key={s.id} className="row-hover cursor-pointer border-t border-line/70" onClick={() => go(`/tag/${s.id}`)}>
                  <td className="py-1 pr-1" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" aria-label={`把 ${s.name} 加入标签对比`} checked={picked.includes(s.id)} onChange={() => setPicked((v) => (v.includes(s.id) ? v.filter((i) => i !== s.id) : v.length >= 4 ? (toast("最多比较 4 个标签", undefined, "warn"), v) : [...v, s.id]))} />
                  </td>
                  <td className="py-1"><span className="hover:text-accent">{s.name}</span></td>
                  <td className="py-1 text-right">{num(s.n)}</td>
                  <td className="py-1 text-right">{s.rating ? `${Math.round(s.rating)}%` : "—"}</td>
                  <td className="py-1 text-right">{num(s.pl)}</td>
                  <td className="py-1 text-right">{s.med ? yuan(Math.round(s.med)) : "—"}</td>
                  <td className="py-1 text-right">{s.saleShare.toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <Empty compact title="没有这个标签" hint="试试更短的关键词。" />}
      </Section>
      {comps.length > 1 && (
        <Section title="标签对比" sub="勾选表格左侧复选框可加入（最多 4 个），点「清除选择」全部去掉" dense extra={<button className="btn-ghost !h-7" onClick={() => setPicked([])}>清除选择</button>}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {dims.map(([label, get, fmt]) => (
              <div key={label}>
                <div className="mb-1.5 text-[11.5px] text-mute">{label}</div>
                <HBars format={fmt} data={comps.map((c, i) => ({ key: c.id, label: c.name, value: get(c), color: `var(--c${(i % 6) + 1})` }))} />
              </div>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

// ---------- 搜索页（可分享的深链接） ----------
export function SearchPage() {
  const route = useRoute();
  const data = useData();
  const q = route.q.get("q") || "";
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  useEffect(() => { if (q) rememberSearch(q); }, [q]);
  // 输入即搜：停顿 220ms 后把关键词写进 URL（后退键也能回到上一个关键词）
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = text.trim();
      if (next !== q) setQuery({ q: next || null });
    }, 220);
    return () => clearTimeout(timer);
  }, [text]);
  const hits = useMemo(() => (q ? search(q, 60) : []), [q, data.version]);
  const history = searches.use();
  const pool = data.games.length;

  return (
    <>
      <PageHead title="搜索" sub={q ? `“${q}” 找到 ${hits.length} 个结果` : "输入游戏名、拼音首字母或 AppID。结果会优先显示有评测的热门游戏。"}>
        <button className="btn !h-8" onClick={() => void share({ title: `搜索 ${q}` })}><Share2 size={12} />分享</button>
      </PageHead>
      <form className="card flex items-center gap-2 px-2.5 py-2" onSubmit={(e) => { e.preventDefault(); setQuery({ q: text.trim() || null }); }}>
        <Search size={14} className="text-faint" />
        <input autoFocus className="h-8 flex-1 bg-transparent text-[13.5px] outline-none" placeholder="例如：艾尔登法环 / elden / 黑神话 / 730" value={text} onChange={(e) => setText(e.target.value)} aria-label="搜索游戏" />
        {text && <button type="button" className="icon-btn !h-7 !w-7" aria-label="清空" onClick={() => { setText(""); setQuery({ q: null }); }}><X size={13} /></button>}
        <button className="btn btn-primary !h-8">搜索</button>
      </form>
      {!q ? (
        <>
          {history.length > 0 && (
            <Section title="最近搜索" dense extra={<button className="text-[11.5px] text-mute hover:text-accent" onClick={() => searches.set([])}>清除</button>}>
              <div className="flex flex-wrap gap-1.5">
                {history.map((h) => <button key={h} className="chip hover:!text-accent" onClick={() => setQuery({ q: h })}>{h}</button>)}
              </div>
            </Section>
          )}
          <Section title="可以试试" dense>
            <div className="flex flex-wrap gap-1.5">
              {["艾尔登法环", "黑神话", "双人成行", "星露谷", "空洞骑士", "文明", "elden ring", "730"].map((k) => (
                <button key={k} className="chip hover:!text-accent" onClick={() => setQuery({ q: k })}>{k}</button>
              ))}
            </div>
            <p className="mt-2 text-[11.5px] text-faint">当前索引 {num(pool)} 款{data.loadedShards < data.meta.shards.length ? "（热门库；" : "（全库）"}{data.loadedShards < data.meta.shards.length && <button className="text-accent hover:underline" onClick={() => void loadAll()}>载入全库以搜索长尾游戏</button>}</p>
          </Section>
        </>
      ) : !hits.length ? (
        <div className="card">
          <Empty
            title="没有找到匹配的游戏"
            hint={data.loadedShards < data.meta.shards.length ? "当前只搜索了热门库。长尾游戏需要先载入全库。" : "换个拼写，或使用英文名 / AppID 试试。"}
            action={
              <>
                {data.loadedShards < data.meta.shards.length && <button className="btn btn-primary" disabled={data.loadingAll} onClick={() => void loadAll()}>{data.loadingAll ? "载入中…" : "载入全库再搜"}</button>}
                <button className="btn" onClick={() => setQuery({ q: null })}>清空</button>
              </>
            }
          />
        </div>
      ) : (
        <Section title={`结果 ${hits.length}`} dense>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {hits.map((g) => <GameCard key={g.id} g={g} />)}
          </div>
        </Section>
      )}
    </>
  );
}

// ---------- 标签详情：一个标签就是一个小型市场报告 ----------
export function TagPage() {
  const route = useRoute();
  const id = Number(route.parts[1]);
  const data = useData();
  const name = data.meta.tags[id];
  const list = useMemo(() => data.games.filter((g) => g.tags.includes(id)), [data.games, id]);

  const s = useMemo(() => {
    const withPct = list.filter((g) => g.pct >= 0);
    const paid = list.filter((g) => g.price > 0);
    const year = new Date().getUTCFullYear();
    const years = Array.from({ length: 12 }, (_, i) => year - 11 + i);
    const byYear = years.map((y) => [y, list.filter((g) => yearOf(g) === y).length] as [number, number]);
    const bands: [string, number, number][] = [["免费", 0, 0], ["¥1–30", 1, 3000], ["¥31–70", 3001, 7000], ["¥71–150", 7001, 15000], ["¥151+", 15001, 1e9]];
    const price = bands.map(([label, lo, hi]) => ({ label, value: list.filter((g) => g.price >= lo && g.price <= hi).length }));
    const tier = [
      { label: "好评如潮 95%+", value: withPct.filter((g) => g.pct >= 95).length, color: "var(--good)" },
      { label: "特别好评 80–94%", value: withPct.filter((g) => g.pct >= 80 && g.pct < 95).length, color: "var(--c2)" },
      { label: "多半好评 70–79%", value: withPct.filter((g) => g.pct >= 70 && g.pct < 80).length, color: "var(--c3)" },
      { label: "褒贬不一 <70%", value: withPct.filter((g) => g.pct >= 0 && g.pct < 70).length, color: "var(--bad)" },
    ];
    const top = [...list].filter((g) => g.count >= 50).sort((a, b) => b.players - a.players || b.count - a.count).slice(0, 8);
    const best = [...list].filter((g) => g.count >= 100).sort((a, b) => b.wilson - a.wilson || b.count - a.count).slice(0, 8);
    const fresh = [...list].filter((g) => isNew(g, 120)).sort((a, b) => b.day - a.day).slice(0, 8);
    const deals = [...list].filter((g) => g.discount >= 25).sort((a, b) => b.value - a.value).slice(0, 8);
    const rel = new Map<number, number>();
    list.forEach((g) => g.tags.forEach((t) => t !== id && rel.set(t, (rel.get(t) || 0) + 1)));
    const related = [...rel].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t, n]) => ({ t, n, name: data.meta.tags[t] })).filter((x) => x.name);
    return {
      n: list.length,
      rating: withPct.length ? median(withPct.map((g) => g.pct)) : 0,
      online: list.reduce((a, g) => a + Math.max(0, g.players), 0),
      med: paid.length ? median(paid.map((g) => g.price)) : 0,
      sale: list.filter((g) => g.discount > 0).length,
      cn: list.filter((g) => g.flags & F.cnUI).length,
      deck: list.filter((g) => deckOf(g) >= 2).length,
      byYear, price, tier, top, best, fresh, deals, related,
      freshN: list.filter((g) => isNew(g, 30)).length,
    };
  }, [list, data.meta.tags, id]);

  if (!name) {
    return <div className="card"><Empty title="没有这个标签" hint={`标签 ${id} 不在目录里，可能已被 Steam 移除。`} action={<button className="btn btn-primary" onClick={() => go("/tags")}>全部标签</button>} /></div>;
  }

  return (
    <>
      <PageHead
        title={name}
        badge={<span className="chip !h-6">标签</span>}
        sub={`${num(s.n)} 款收录 · 中位好评 ${Math.round(s.rating)}% · 在线合计 ${num(s.online)} · 点击任意游戏查看详情`}
      >
        <button className="btn !h-8" onClick={() => void share({ title: `#${name}` })}><Share2 size={12} />分享</button>
        <button className="btn btn-primary !h-8" onClick={() => go(`/library?tag=${id}`)}>在游戏库里筛选</button>
      </PageHead>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
        <Stat label="收录款数" value={num(s.n)} sub={`近 30 天新增 ${num(s.freshN)}`} />
        <Stat label="中位好评" value={`${Math.round(s.rating)}%`} sub="有评测的游戏" />
        <Stat label="在线合计" value={num(s.online)} sub="当前 Steam 在线" />
        <Stat label="中位价格" value={s.med ? yuan(Math.round(s.med)) : "免费为主"} sub="按现价" />
        <Stat label="正在打折" value={`${s.n ? Math.round((s.sale / s.n) * 100) : 0}%`} sub={`${num(s.sale)} 款有折扣`} />
        <Stat label="中文 / Deck" value={`${s.n ? Math.round((s.cn / s.n) * 100) : 0}%`} sub={`Deck 可玩 ${s.n ? Math.round((s.deck / s.n) * 100) : 0}%`} />
      </div>

      <div className="grid gap-2.5 xl:grid-cols-3">
        <Section title="口碑构成" sub="按 Steam 官方档位分组" dense>
          <StackBars
            rows={[{ label: name, values: s.tier.map((t) => t.value) }]}
            keys={s.tier.map((t) => t.label)}
            colors={s.tier.map((t) => t.color)}
          />
          <div className="mt-2 grid grid-cols-2 gap-1 text-[12.5px]">
            {s.tier.map((t) => (
              <span key={t.label} className="flex items-center justify-between gap-2 rounded border border-line px-1.5 py-0.5">
                <span className="truncate text-mute">{t.label}</span>
                <b>{num(t.value)}</b>
              </span>
            ))}
          </div>
        </Section>
        <Section title="价格分布" sub="现价区间（含折扣）" dense>
          <Donut data={s.price.map((p, i) => ({ label: p.label, value: p.value, color: `var(--c${(i % 6) + 1})` }))} center={num(s.n)} sub="款" size={160} />
        </Section>
        <Section title="发售年份" sub="近 12 年每年收录数量" dense>
          <Bars height={168} data={s.byYear.map(([y, n]) => ({ label: String(y).slice(2), value: n, onClick: () => go(`/library?tag=${id}&year=${y}`) }))} />
        </Section>
      </div>

      <Section title="当前最热" sub="按当前在线人数排序" dense extra={<a className="text-[12px] text-mute hover:text-accent" href={`#/library?tag=${id}&sort=players`}>全部</a>}>
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {s.top.slice(0, 4).map((g) => <GameCard key={g.id} g={g} />)}
        </div>
      </Section>

      <div className="grid gap-2.5 xl:grid-cols-2">
        <Section title="口碑最好" sub="Wilson 修正后排序（至少 100 条评测）" dense extra={<a className="text-[12px] text-mute hover:text-accent" href={`#/library?tag=${id}&sort=wilson`}>全部</a>}>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {s.best.slice(0, 4).map((g) => <GameCard key={g.id} g={g} />)}
          </div>
        </Section>
        <Section title="最近发售" sub="近 120 天新作" dense extra={<a className="text-[12px] text-mute hover:text-accent" href={`#/library?tag=${id}&sort=new`}>全部</a>}>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {s.fresh.slice(0, 4).map((g) => <GameCard key={g.id} g={g} sub={`${g.day ? new Date(g.day * 86400000).toLocaleDateString("zh-CN") : ""} 发售`} />)}
          </div>
        </Section>
      </div>

      <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Section title="折扣中" sub="按入手分排序" dense extra={<a className="text-[12px] text-mute hover:text-accent" href={`#/deals?tag=${id}`}>全部折扣</a>}>
          {s.deals.length ? (
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {s.deals.slice(0, 6).map((g) => <GameCard key={g.id} g={g} sub={<span>入手分 <b className="text-fg">{g.value}</b> · 省 {yuan(g.original - g.price)}</span>} />)}
            </div>
          ) : <Empty compact title="这个标签目前没有折扣" hint="收藏几款，打折时会在通知里提醒。" />}
        </Section>
        <Section title="常一起出现" dense sub="同一款游戏里的其他标签">
          <div className="flex flex-wrap gap-1">
            {s.related.map((r) => (
              <button key={r.t} className="chip" onClick={() => go(`/tag/${r.t}`)}>{r.name}<span className="text-faint">{num(r.n)}</span></button>
            ))}
          </div>
          <p className="mt-2 text-[12.5px] leading-[1.55] text-mute">标签来自 Steam 官方分类。相关标签可以帮你沿着「同类」一路找下去，比如 类魂 → 黑暗奇幻 → 动作角色扮演。</p>
        </Section>
      </div>
    </>
  );
}
