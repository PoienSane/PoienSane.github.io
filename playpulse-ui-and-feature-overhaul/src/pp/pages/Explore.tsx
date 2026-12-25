"use client";
import { Dices, Scale, Share2, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { F, deckOf, median, useData, type Game } from "../lib/data";
import { MAX_COMPARE, compare, watchlist } from "../lib/user";
import { cn, num, setQuery, share, toast, useRoute, yuan } from "../lib/util";
import { Bars, COLORS, Donut, HBars, LineChart, Scatter, Treemap } from "../components/charts";
import { FilterBar, GameCard, GameList, GameRow, Preview, applyFilters, sortGames, useFilters, type SortKey } from "../components/games";
import { Empty, PageHead, Section, Seg, Stat } from "../components/ui";

const MOODS: [string, Record<string, string>][] = [
  ["高口碑佳作", { pct: "95", min: "1000" }],
  ["30 元以内淘金", { price: "0-30", pct: "90", min: "100" }],
  ["大折扣好评", { disc: "75", pct: "90" }],
  ["Deck 掌机友好", { deck: "v", pct: "85", min: "1000" }],
  ["中文配音沉浸", { cn: "audio", pct: "85", min: "1000" }],
  ["免费开玩", { free: "1", pct: "80", min: "5000" }],
];
const CLEAR = { q: null, tag: null, pct: null, min: null, price: null, disc: null, cn: null, deck: null, os: null, free: null, year: null, pad: null, vr: null };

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
  const dots = useMemo(() => {
    const step = Math.max(1, Math.floor(list.length / 700));
    return list.filter((_, i) => i < 150 || i % step === 0).map((g) => {
      const spread = ((((g.id * 2654435761) >>> 0) / 4294967295) - 0.5) * 1.2;
      return {
        id: g.id, x: Math.max(30, Math.min(99.9, g.pct + spread)), y: g.count,
        r: g.players > 0 ? Math.max(3, Math.min(14, Math.log10(g.players + 1) ** 2 / 2)) : 3,
        color: g.discount >= 50 ? "var(--c3)" : g.pct >= 90 && g.count < 3000 ? "var(--c2)" : "var(--c1)",
        label: `${g.name} · 好评 ${g.pct}% · ${num(g.count)} 评测 · ${yuan(g.price)}`,
      };
    });
  }, [list]);
  const dist = Array.from({ length: 10 }, (_, i) => {
    const lo = 50 + i * 5;
    return { label: `${lo}`, value: list.filter((g) => g.pct >= lo && g.pct < lo + (i === 9 ? 6 : 5)).length, on: f.pct === lo, onClick: () => setQuery({ pct: f.pct === lo ? null : String(lo) }) };
  });

  const lucky = () => {
    const skip = new Set(watched.map((w) => w.id));
    const pool = list.filter((g) => g.wilson > 0.75 && !skip.has(g.id));
    if (!pool.length) return toast("当前条件下没有合适的候选，放宽一些试试");
    const out = new Set<Game>();
    const weights = pool.map((g) => g.wilson ** 4);
    const total = weights.reduce((a, b) => a + b, 0);
    for (let n = 0; n < 40 && out.size < Math.min(3, pool.length); n++) {
      let r = Math.random() * total;
      out.add(pool[weights.findIndex((w) => (r -= w) <= 0)] ?? pool[0]);
    }
    setPicks([...out]);
  };

  return (
    <>
      <PageHead title="选游台" sub="用条件收窄范围，在图上框选，或者让它替你抽三款。">
        <button className="btn" onClick={() => void share()}><Share2 size={13} />分享条件</button>
        <button className="btn btn-primary" onClick={lucky}><Dices size={14} />帮我抽 3 款</button>
      </PageHead>
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {MOODS.map(([label, q]) => {
          const on = Object.entries(q).every(([k, v]) => route.q.get(k) === v);
          return <button key={label} className={cn("btn shrink-0", on && "!border-accent !text-accent")} onClick={() => setQuery({ ...CLEAR, ...(on ? {} : q) })}><Sparkles size={13} />{label}</button>;
        })}
      </div>
      <FilterBar search disc />
      {picks.length > 0 && (
        <Section title="抽到了这几款" extra={<><button className="btn" onClick={lucky}>换一批</button><button className="btn" onClick={() => { compare.set(picks.map((p) => p.id)); location.hash = "/compare"; }}><Scale size={13} />对比它们</button><button className="icon-btn" aria-label="关闭" onClick={() => setPicks([])}><X size={15} /></button></>}>
          <div className="grid gap-4 sm:grid-cols-3">{picks.map((g) => <div key={g.id} className="rise"><GameCard g={g} /></div>)}</div>
        </Section>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="符合条件" value={list.length.toLocaleString()} sub="款（50+ 评测）" />
        <Stat label="中位好评率" value={`${Math.round(median(list.map((g) => g.pct)))}%`} />
        <Stat label="中位价格" value={list.length ? yuan(Math.round(median(list.filter((g) => g.price >= 0).map((g) => g.price)))) : "—"} />
        <Stat label="打折中" value={num(list.filter((g) => g.discount > 0).length)} />
      </div>
      <div className="flex"><Seg value={view} onChange={(v) => setQuery({ view: v === "chart" ? null : v })} items={[["chart", "气泡图"], ["list", "列表"]]} /></div>
      {view === "chart" ? (
        <>
          <Section title="好评率 × 评测数" info="纵轴为对数；气泡大小代表当前在线。黄色为 50% 以上折扣，青色为高分小众。按住拖动框选。">
            <Scatter height={520} dots={dots} onClick={(id) => setPreview(data.byId.get(id) ?? null)} onBrush={setBrush} />
            {brush.length > 0 && (
              <div className="rise mt-4 border-t border-line pt-3">
                <div className="mb-1 flex items-center gap-2 text-xs text-mute">框选了 {brush.length} 款
                  <button className="btn ml-auto" onClick={() => { compare.set(brush.slice(0, MAX_COMPARE)); location.hash = "/compare"; }}><Scale size={13} />对比前 {Math.min(MAX_COMPARE, brush.length)} 款</button>
                  <button className="icon-btn" aria-label="取消框选" onClick={() => setBrush([])}><X size={14} /></button>
                </div>
                <div className="grid max-h-80 gap-x-4 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
                  {brush.slice(0, 60).map((id) => data.byId.get(id)).map((g) => g && <GameRow key={g.id} g={g} sub={`${g.pct}% · ${num(g.count)}`} right={yuan(g.price)} />)}
                </div>
              </div>
            )}
          </Section>
          <Section title="好评率分布" info="点击柱子设置最低好评率"><Bars data={dist} height={170} /></Section>
        </>
      ) : <GameList games={sortGames(list, sort)} sort={sort} onSort={(k) => setQuery({ sort: k === "rank" ? null : k })} name="discover" />}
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
    const years = Array.from({ length: 12 }, (_, i) => year - 11 + i);
    const of = (g: Game) => new Date(g.day * 86400000).getUTCFullYear();
    const byYear = new Map<number, Game[]>(years.map((y) => [y, []]));
    games.forEach((g) => g.day && byYear.get(of(g))?.push(g));
    const bands: [string, number, number][] = [["免费", 0, 0], ["¥1–30", 1, 3000], ["¥31–70", 3001, 7000], ["¥71–150", 7001, 15000], ["¥151–300", 15001, 30000], ["¥300+", 30001, 1e9]];
    const price = bands.map(([label, lo, hi]) => {
      const l = games.filter((g) => g.price >= lo && g.price <= hi);
      return { label, n: l.length, pct: median(l.map((g) => g.pct)), heat: median(l.map((g) => g.count)) };
    });
    const tier = [
      { label: "好评如潮 95%+", value: games.filter((g) => g.pct >= 95).length },
      { label: "特别好评 80–94%", value: games.filter((g) => g.pct >= 80 && g.pct < 95).length },
      { label: "多半好评 70–79%", value: games.filter((g) => g.pct >= 70 && g.pct < 80).length },
      { label: "褒贬不一 40–69%", value: games.filter((g) => g.pct >= 40 && g.pct < 70).length },
      { label: "差评 <40%", value: games.filter((g) => g.pct >= 0 && g.pct < 40).length },
    ];
    const months = Array.from({ length: 12 }, (_, m) => ({ label: `${m + 1}月`, value: games.filter((g) => g.day && new Date(g.day * 86400000).getUTCMonth() === m && of(g) < year).length }));
    const rate = (l: Game[], f: (g: Game) => unknown) => (l.length ? (l.filter(f).length / l.length) * 100 : 0);
    const support = years.map((y) => [y, byYear.get(y)!] as const);
    const x = (y: number) => y;
    return {
      price, tier, months,
      release: Object.entries(data.meta.yearly).map(([y, v]) => ({ label: y.slice(2), value: v, hint: `${y} 年 ${v} 款` })).filter((d) => +d.label > (year - 2016) && +d.label <= year % 100),
      cn: support.map(([y, l]) => [x(y), rate(l, (g) => g.flags & F.cnUI)] as [number, number]),
      deck: support.map(([y, l]) => [x(y), rate(l, (g) => deckOf(g) >= 2)] as [number, number]),
      pad: support.map(([y, l]) => [x(y), rate(l, (g) => g.flags & F.pad)] as [number, number]),
      rating: support.map(([y, l]) => [x(y), median(l.map((g) => g.pct))] as [number, number]),
      medPrice: support.map(([y, l]) => [x(y), median(l.filter((g) => g.price > 0).map((g) => g.original || g.price))] as [number, number]),
    };
  }, [games, data.meta]);
  const yf = (y: number) => `${y}`;
  return (
    <>
      <PageHead title="市场洞察" sub="从热门库里看发售节奏、定价和口碑的长期变化。">
        <Seg value={scope} onChange={setScope} items={[["100", "100+ 评测"], ["1000", "1000+"], ["10000", "1 万+"]]} />
      </PageHead>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="样本" value={num(games.length)} sub="款游戏" />
        <Stat label="中位好评率" value={`${Math.round(median(games.map((g) => g.pct)))}%`} />
        <Stat label="中位评测数" value={num(Math.round(median(games.map((g) => g.count))))} />
        <Stat label="付费游戏中位价" value={games.length ? yuan(Math.round(median(games.filter((g) => g.price > 0).map((g) => g.price)))) : "—"} />
      </div>
      <Section title="近年 Steam 发售数量" sub="全库口径；当年为未完整年份"><Bars height={260} data={s.release} /></Section>
      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="口碑分层"><Donut size={200} sub="款" data={s.tier.map((t, i) => ({ ...t, color: ["var(--c1)", "var(--c2)", "var(--c6)", "var(--c3)", "var(--c4)"][i] }))} /></Section>
        <Section title="价格带分布"><Bars height={220} data={s.price.map((p) => ({ label: p.label, value: p.n }))} /></Section>
        <Section title="各价格带的中位好评率"><HBars format={(v) => `${Math.round(v)}%`} data={s.price.map((p) => ({ label: p.label, value: p.pct }))} /></Section>
        <Section title="各价格带的中位评测数"><HBars data={s.price.map((p) => ({ label: p.label, value: p.heat, color: "var(--c2)" }))} /></Section>
      </div>
      <Section title="功能支持的普及" sub="按发售年份统计支持比例">
        <LineChart height={320} area={false} name="功能支持趋势" format={(v) => `${v.toFixed(0)}%`} xFormat={yf} zero series={[{ name: "简体中文", data: s.cn }, { name: "Deck 可运行", data: s.deck }, { name: "手柄支持", data: s.pad }]} />
      </Section>
      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="中位好评率（按发售年）"><LineChart height={260} name="年份好评率" xFormat={yf} format={(v) => `${v.toFixed(0)}%`} series={[{ name: "中位好评率", data: s.rating, color: "var(--c2)" }]} /></Section>
        <Section title="中位原价（按发售年）"><LineChart height={260} name="年份价格" xFormat={yf} format={(v) => `¥${(v / 100).toFixed(0)}`} series={[{ name: "中位原价", data: s.medPrice, color: "var(--c3)" }]} /></Section>
      </div>
      <Section title="哪个月发售最多" sub="往年累计"><Bars height={220} data={s.months} /></Section>
    </>
  );
}

// ---------- 标签分析 ----------
type TagSort = "count" | "players" | "pct" | "price" | "disc" | "fresh";
export function Tags() {
  const data = useData();
  const route = useRoute();
  const tag = Number(route.q.get("tag")) || 0;
  const [sort, setSort] = useState<TagSort>("players");
  const [picked, setPicked] = useState<number[]>([]);
  const stats = useMemo(() => {
    const map = new Map<number, Game[]>();
    data.games.forEach((g) => g.count >= 50 && g.tags.forEach((t) => { let a = map.get(t); if (!a) map.set(t, (a = [])); a.push(g); }));
    const year = Date.now() / 86400000 - 365;
    return [...map]
      .filter(([t, l]) => l.length >= 40 && data.meta.tags[t])
      .map(([t, l]) => ({
        id: t, name: data.meta.tags[t], list: l, count: l.length,
        players: l.reduce((a, g) => a + Math.max(0, g.players), 0),
        pct: median(l.map((g) => g.pct)),
        price: median(l.filter((g) => g.price > 0).map((g) => g.price)),
        disc: (l.filter((g) => g.discount > 0).length / l.length) * 100,
        fresh: (l.filter((g) => g.day > year).length / l.length) * 100,
      }));
  }, [data.games, data.meta]);
  const sorted = useMemo(() => [...stats].sort((a, b) => b[sort] - a[sort]), [stats, sort]);
  const cur = stats.find((s) => s.id === tag);
  useEffect(() => { if (tag) setPicked((p) => (p.includes(tag) ? p : [tag, ...p].slice(0, 4))); }, [tag]);
  const show: Record<TagSort, (v: number) => string> = { count: num, players: num, pct: (v) => `${Math.round(v)}%`, price: (v) => `¥${(v / 100).toFixed(0)}`, disc: (v) => `${v.toFixed(0)}%`, fresh: (v) => `${v.toFixed(0)}%` };
  const labels: [TagSort, string][] = [["players", "在线"], ["count", "数量"], ["pct", "口碑"], ["price", "价格"], ["disc", "打折率"], ["fresh", "新品占比"]];
  const comps = picked.map((id) => stats.find((s) => s.id === id)).filter(Boolean) as typeof stats;
  const year = new Date().getUTCFullYear();

  return (
    <>
      <PageHead title="标签" sub="哪类游戏热闹、口碑好、价格低？点一个标签看它的全貌，最多同时比较 4 个。" />
      {cur && (
        <>
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold">{cur.name}</h2>
            <a className="btn" href={`#/library?tag=${cur.id}&sort=count`}>在游戏库中查看</a>
            <button className="icon-btn ml-auto" aria-label="关闭" onClick={() => setQuery({ tag: null })}><X size={16} /></button>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label="游戏数" value={num(cur.count)} />
            <Stat label="合计在线" value={num(cur.players)} />
            <Stat label="中位好评" value={`${Math.round(cur.pct)}%`} />
            <Stat label="付费中位价" value={show.price(cur.price)} />
            <Stat label="打折中" value={show.disc(cur.disc)} />
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <Section title="发售趋势" sub="该标签每年发售数量（热门库）">
              <Bars height={240} data={Array.from({ length: 10 }, (_, i) => year - 9 + i).map((y) => ({ label: String(y).slice(2), value: cur.list.filter((g) => new Date(g.day * 86400000).getUTCFullYear() === y).length, onClick: () => { location.hash = `/library?tag=${cur.id}&year=${y}`; } }))} />
            </Section>
            <Section title="当前最热">
              <div className="-mx-2">{[...cur.list].sort((a, b) => b.players - a.players).slice(0, 6).map((g, i) => <GameRow key={g.id} g={g} index={i} right={num(g.players)} />)}</div>
            </Section>
          </div>
          <Section title="该标签里的高分之选">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">{[...cur.list].filter((g) => g.count >= 500).sort((a, b) => b.wilson - a.wilson).slice(0, 8).map((g) => <GameCard key={g.id} g={g} />)}</div>
          </Section>
        </>
      )}
      <Section title="标签版图" sub="面积 = 合计在线人数">
        <Treemap height={340} data={[...stats].sort((a, b) => b.players - a.players).slice(0, 30).map((s) => ({ label: s.name, value: s.players, note: `${num(s.players)} 在线`, onClick: () => { setQuery({ tag: String(s.id) }); scrollTo({ top: 0, behavior: "smooth" }); } }))} />
      </Section>
      {comps.length > 1 && (
        <Section title="标签对比" extra={<button className="btn" onClick={() => setPicked([])}>清除选择</button>}>
          <div className="grid gap-8 sm:grid-cols-2 xl:grid-cols-3">
            {labels.map(([k, l]) => (
              <div key={k}>
                <div className="mb-2 text-xs text-mute">{l}</div>
                <HBars format={show[k]} data={comps.map((c, i) => ({ key: c.id, label: c.name, value: c[k], color: COLORS[i] }))} />
              </div>
            ))}
          </div>
        </Section>
      )}
      <Section title="全部标签" extra={<Seg value={sort} onChange={setSort} items={labels} />}>
        {!sorted.length ? <Empty title="暂无数据" /> : (
          <ul className="grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
            {sorted.slice(0, 90).map((s, i) => (
              <li key={s.id} className="flex items-center gap-2 border-b border-line py-2 text-[13px]">
                <input type="checkbox" aria-label={`对比 ${s.name}`} checked={picked.includes(s.id)} onChange={() => setPicked((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : p.length >= 4 ? (toast("最多比较 4 个标签"), p) : [...p, s.id]))} />
                <span className="w-6 text-[11px] text-faint">{i + 1}</span>
                <button className="min-w-0 flex-1 truncate text-left hover:text-accent" onClick={() => { setQuery({ tag: String(s.id) }); scrollTo({ top: 0, behavior: "smooth" }); }}>{s.name}</button>
                <span className="text-mute">{show[sort](s[sort])}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
