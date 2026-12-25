"use client";
import { ArrowRight, ChevronLeft, ChevronRight, Dices, Timer } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { siteHistory, useAsync } from "../lib/cloud";
import { F, isNew, loadChanges, useData, type Changes, type Game } from "../lib/data";
import { recent } from "../lib/user";
import { ago, cn, go, num, signed, today, useNow } from "../lib/util";
import { CalendarHeat, LineChart, Spark, Treemap, type Series } from "../components/charts";
import { Actions, GameCard, GameImage, GameRow, Price, Rating } from "../components/games";
import { Delta, Section, Seg, Stat } from "../components/ui";

const More = ({ to, label = "查看全部" }: { to: string; label?: string }) => (
  <a href={`#${to}`} className="flex items-center gap-1 text-xs text-mute hover:text-accent">{label}<ArrowRight size={13} /></a>
);

function Hero({ list }: { list: { why: string; g: Game }[] }) {
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (hold || list.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % list.length), 6000);
    return () => clearInterval(t);
  }, [hold, list.length]);
  const cur = list[i % Math.max(1, list.length)];
  if (!cur) return null;
  const g = cur.g;
  return (
    <div className="card relative overflow-hidden" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <div className="grid md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <button className="relative order-1 min-h-[180px] overflow-hidden md:order-2" onClick={() => go(`/game/${g.id}`)} aria-label={g.name}>
          <GameImage key={g.id} g={g} kind="hero" className="fade-in absolute inset-0 h-full w-full !rounded-none" />
          <span className="absolute inset-0 hidden bg-gradient-to-r from-[var(--surface)] to-transparent to-35% md:block" />
        </button>
        <div key={g.id} className="rise order-2 flex min-w-0 flex-col justify-center gap-3 p-6 sm:p-8 md:order-1">
          <span className="text-xs text-accent">今日推荐 · {cur.why}</span>
          <h1 className="line-clamp-2 text-2xl font-semibold leading-snug tracking-tight sm:text-[32px]">{g.name}</h1>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px]">
            <Rating pct={g.pct} count={g.count} />
            <Price g={g} />
            {g.players > 0 && <span className="text-mute">{num(g.players)} 人在玩</span>}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <a className="btn btn-primary" href={`#/game/${g.id}`}>查看详情</a>
            <a className="btn" href="#/discover"><Dices size={14} />帮我挑</a>
            <Actions g={g} />
          </div>
          <div className="mt-2 flex gap-1.5">
            {list.map((x, k) => (
              <button key={x.why} aria-label={x.why} onClick={() => setI(k)} className={cn("h-1 rounded-full transition-all", k === i % list.length ? "w-7 bg-accent" : "w-3 bg-line-strong")} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ChangeStrip({ c }: { c: Changes }) {
  const items: [string, number, string, string][] = [
    ["新收录", c.counts.added, "added", "var(--c1)"],
    ["降价", c.counts.priceDown, "priceDown", "var(--c2)"],
    ["涨价", c.counts.priceUp, "priceUp", "var(--c4)"],
    ["开始打折", c.counts.saleStart, "saleStart", "var(--c3)"],
    ["折扣结束", c.counts.saleEnd, "saleEnd", "var(--c5)"],
    ["新发售", c.counts.released, "released", "var(--c6)"],
  ];
  return (
    <Section title="本次爬取增量" sub={`${ago(c.to)}更新 · 与 ${Math.max(1, Math.round((c.to - c.from) / 3600))} 小时前的快照比较`} extra={<More to="/pulse" label="增量动态" />}>
      <div className="grid grid-cols-3 gap-2 lg:grid-cols-6">
        {items.map(([label, n, tab, color]) => (
          <a key={tab} href={`#/pulse?tab=${tab}`} className="lift rounded-xl border border-line p-3">
            <div className="flex items-center gap-1.5 text-xs text-mute"><i className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />{label}</div>
            <div className="mt-1 text-xl font-semibold tracking-tight">{n.toLocaleString()}</div>
          </a>
        ))}
      </div>
    </Section>
  );
}

function MiniRank({ title, to, rows }: { title: string; to: string; rows: { g: Game; delta?: number | null; value: ReactNode }[] }) {
  const trends = useData().meta.trends;
  return (
    <Section title={title} extra={<More to={to} label="完整榜单" />}>
      <div className="-mx-2">
        {rows.map((r, i) => (
          <GameRow key={r.g.id} g={r.g} index={i} right={
            <span className="flex items-center gap-2">
              {r.delta !== undefined && <span className="w-8"><Delta v={r.delta} /></span>}
              <span className="hidden 2xl:inline"><Spark data={trends[r.g.id]} w={48} h={20} /></span>
              <span className="inline-block w-16">{r.value}</span>
            </span>
          } />
        ))}
      </div>
    </Section>
  );
}

export default function Home() {
  const data = useData();
  const { meta, games, byId } = data;
  const hist = useAsync("site", siteHistory);
  const changes = useAsync("changes", loadChanges);
  const scroller = useRef<HTMLDivElement>(null);
  const [day, setDay] = useState<number | null>(null);
  const [mode, setMode] = useState<"online" | "compare" | "long">("online");
  const now = useNow();

  const series = useMemo(() => {
    const m = new Map<number, number>(meta.site.series);
    hist.data?.online.forEach(([t, v]) => m.set(t, v));
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [meta, hist.data]);

  const chart = useMemo<Series[]>(() => {
    if (mode === "compare") {
      const last = series.at(-1)?.[0] ?? 0;
      const cur = series.filter((p) => p[0] > last - 86400);
      const prev = series.filter((p) => p[0] > last - 2 * 86400 && p[0] <= last - 86400).map((p) => [p[0] + 86400, p[1]] as [number, number]);
      return [{ name: "最近 24 小时", data: cur }, { name: "前一天同期", data: prev, dashed: true, color: "var(--faint)" }];
    }
    if (mode === "long") {
      const m = new Map<number, number>();
      for (const [t, v] of series) {
        const d = Math.floor(t / 86400) * 86400;
        m.set(d, Math.max(m.get(d) || 0, v));
      }
      hist.data?.daily.forEach(([t, v]) => m.set(t, Math.max(m.get(t) || 0, v)));
      return [{ name: "每日峰值", data: [...m].sort((a, b) => a[0] - b[0]) }];
    }
    const ingame = hist.data?.ingame ?? [];
    return [{ name: "在线用户", data: series }, ...(ingame.length > 5 ? [{ name: "游戏中", data: ingame, color: "var(--c2)" }] : [])];
  }, [series, mode, hist.data]);

  const d = useMemo(() => {
    const t = today();
    const online = meta.concurrent.map(([id, cur]) => ({ g: byId.get(id)!, value: num(cur) })).filter((r) => r.g).slice(0, 8);
    const rising = meta.mostPlayed
      .map(([id, rank, last]) => ({ g: byId.get(id)!, d: last > 0 ? last - rank : null, rank }))
      .filter((r) => r.g && (r.d === null || r.d > 0))
      .sort((a, b) => (b.d ?? 999) - (a.d ?? 999))
      .slice(0, 8)
      .map((r) => ({ g: r.g, delta: r.d, value: `第 ${r.rank}` }));
    const fresh = games.filter((g) => isNew(g) && g.count >= 20).sort((a, b) => b.count - a.count);
    const deals = games.filter((g) => g.discount >= 30 && g.count >= 1000 && g.pct >= 80).sort((a, b) => b.value + Math.log10(b.count) * 4 - a.value - Math.log10(a.count) * 4).slice(0, 18);
    const pick = (list: Game[]) => list[t % Math.max(1, Math.min(list.length, 40))];
    const picks = [
      { why: "高口碑冷门佳作", g: pick(games.filter((g) => g.pct >= 95 && g.count >= 300 && g.count <= 3000)) },
      { why: "本月新品口碑出众", g: pick(fresh.filter((g) => g.pct >= 90)) },
      { why: "半价以下且好评如潮", g: pick(games.filter((g) => g.discount >= 50 && g.pct >= 95 && g.count >= 2000)) },
      { why: "免费也能玩得尽兴", g: pick(games.filter((g) => g.flags & F.free && g.pct >= 90 && g.count >= 5000)) },
    ].filter((p) => p.g);
    const heat = new Map<number, number>();
    games.slice(0, 3000).forEach((g) => g.players > 0 && g.tags.slice(0, 3).forEach((tg) => heat.set(tg, (heat.get(tg) || 0) + g.players)));
    const tags = [...heat].sort((a, b) => b[1] - a[1]).slice(0, 18);
    const ends = new Map<number, number>();
    games.slice(0, 2000).forEach((g) => g.discountEnd * 1000 > Date.now() && ends.set(g.discountEnd, (ends.get(g.discountEnd) || 0) + 1));
    return {
      online, rising, fresh, deals, picks, tags,
      sale: [...ends].sort((a, b) => b[1] - a[1])[0],
      freshGood: fresh.filter((g) => g.pct >= 90).length,
      big: games.filter((g) => g.discount >= 75).length,
    };
  }, [games, meta]);

  const online = series.at(-1)?.[1] ?? meta.site.online;
  const dayAgo = series.length ? series.reduce((best, p) => (Math.abs(p[0] - (series.at(-1)![0] - 86400)) < Math.abs(best[0] - (series.at(-1)![0] - 86400)) ? p : best), series[0]) : null;
  const delta = dayAgo && series.at(-1)![0] - dayAgo[0] > 80000 ? online - dayAgo[1] : null;
  const releases = Array.from({ length: 30 }, (_, i) => meta.calendar[today() - 29 + i] || 0);
  const picked = day ?? today() - 1;
  const onDay = useMemo(() => games.filter((g) => g.day === picked).sort((a, b) => b.count - a.count).slice(0, 8), [games, picked]);
  const rec = recent.use().map((id) => byId.get(id)).filter(Boolean).slice(0, 8) as Game[];
  const left = d.sale ? Math.max(0, d.sale[0] - now / 1000) : 0;

  return (
    <>
      <Hero list={d.picks} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Steam 当前在线" value={num(online)} sub={delta != null ? `较昨日同期 ${signed(delta)}` : "官方实时统计"}><Spark data={series.filter((_, i) => i % 6 === 0).map((p) => p[1])} w={120} color="var(--c1)" /></Stat>
        <Stat label="收录游戏" value={num(meta.total)} sub={`${num(meta.cn)} 款支持简中`} onClick={() => go("/library")} />
        <Stat label="正在打折" value={num(meta.onSale)} sub={`${num(d.big)} 款热门游戏 -75% 以上`} onClick={() => go("/deals")} />
        <Stat label="近 30 天好评新作" value={num(d.freshGood)} sub="好评 90%+，20+ 评测" onClick={() => go("/rank?tab=new")} />
        <Stat label="昨日发售" value={num(releases[28])} sub="款游戏"><Spark data={releases.slice(0, 29)} w={120} color="var(--c2)" /></Stat>
      </div>

      {d.sale && left > 0 && d.sale[1] > 20 && (
        <a href="#/deals?sort=disc" className="card lift flex flex-wrap items-center gap-3 px-5 py-3 text-[13px]">
          <Timer size={16} className="text-accent" />
          <span>{d.sale[1]} 款热门折扣将在同一时间结束</span>
          <span className="ml-auto font-mono text-accent">{Math.floor(left / 86400)} 天 {String(Math.floor((left % 86400) / 3600)).padStart(2, "0")}:{String(Math.floor((left % 3600) / 60)).padStart(2, "0")}:{String(Math.floor(left % 60)).padStart(2, "0")}</span>
        </a>
      )}

      <Section title="Steam 全站在线" info="官方近 48 小时曲线，叠加你的 Supabase 持续采集的历史。拖动图表可框选放大，双击还原。"
        extra={<Seg value={mode} onChange={setMode} items={[["online", "实时"], ["compare", "昨日对比"], ["long", "每日峰值"]]} />}>
        <LineChart key={mode} series={chart} height={340} ranges={mode === "online"} name="Steam 在线人数" />
      </Section>

      {changes.data && <ChangeStrip c={changes.data} />}

      <div className="grid gap-5 xl:grid-cols-3">
        <MiniRank title="实时在线" to="/rank?tab=online" rows={d.online} />
        <MiniRank title="周榜飙升" to="/rank?tab=rising" rows={d.rising} />
        <MiniRank title="新游热度" to="/rank?tab=new" rows={d.fresh.slice(0, 8).map((g) => ({ g, value: g.players > 0 ? num(g.players) : `${num(g.count)} 评` }))} />
      </div>

      <section>
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-[15px] font-medium">折扣精选</h2>
          <div className="ml-auto flex items-center gap-1">
            <button className="icon-btn" aria-label="向左" onClick={() => scroller.current?.scrollBy({ left: -700, behavior: "smooth" })}><ChevronLeft size={17} /></button>
            <button className="icon-btn" aria-label="向右" onClick={() => scroller.current?.scrollBy({ left: 700, behavior: "smooth" })}><ChevronRight size={17} /></button>
            <More to="/deals" />
          </div>
        </div>
        <div ref={scroller} className="no-scrollbar -my-2 flex snap-x gap-4 overflow-x-auto py-2">
          {d.deals.map((g) => <div key={g.id} className="w-60 shrink-0 snap-start [&>article]:h-full"><GameCard g={g} sub={`入手分 ${g.value}`} /></div>)}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="热门标签" info="按热门游戏当前在线人数汇总（每款取前 3 个标签）。点击查看标签分析。" extra={<More to="/tags" label="标签分析" />}>
          <Treemap height={300} data={d.tags.map(([t, v]) => ({ label: meta.tags[t] ?? String(t), value: v, note: `${num(v)} 在线`, onClick: () => go(`/tags?tag=${t}`) }))} />
        </Section>
        <Section title="发售日历" info="全库每日发售数量，点击方块查看当天游戏。" sub={`${new Date(picked * 86400000).toISOString().slice(0, 10)} · ${num(meta.calendar[picked] || 0)} 款`}>
          <CalendarHeat data={meta.calendar} picked={picked} onPick={setDay} />
          <div className="mt-2 grid gap-x-3 sm:grid-cols-2">
            {onDay.map((g) => <GameRow key={g.id} g={g} right={g.pct >= 0 ? `${g.pct}%` : ""} />)}
            {!onDay.length && <p className="py-4 text-xs text-faint">热门库中没有当天发售的游戏。</p>}
          </div>
        </Section>
      </div>

      {rec.length > 0 && (
        <Section title="最近浏览" extra={<button className="text-xs text-faint hover:text-bad" onClick={() => recent.set([])}>清除</button>}>
          <div className="-m-2 grid sm:grid-cols-2 xl:grid-cols-4">{rec.map((g) => <GameRow key={g.id} g={g} sub={g.players > 0 ? `${num(g.players)} 在线` : undefined} />)}</div>
        </Section>
      )}
    </>
  );
}
