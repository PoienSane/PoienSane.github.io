import { ArrowRight, ChevronLeft, ChevronRight, Dices, Sparkles, Timer } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { siteHistory, useAsync } from "../lib/cloud";
import { F, isNew, loadChanges, useData, type Changes, type Game } from "../lib/data";
import { recent, watchlist } from "../lib/user";
import { ago, cn, countdown, dateOfDay, go, num, signed, today, useNow } from "../lib/util";
import { CalendarHeat, LineChart, Spark, Treemap, type Series } from "../components/charts";
import { Actions, GameCard, GameImage, GameRow, Price, Rating } from "../components/games";
import { Delta, Empty, Section, Seg, Stat } from "../components/ui";

const More = ({ to, label = "全部" }: { to: string; label?: string }) => (
  <a href={`#${to}`} className="flex items-center gap-0.5 text-[12px] text-mute hover:text-accent">{label}<ArrowRight size={12} /></a>
);

function Hero({ list }: { list: { why: string; g: Game }[] }) {
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  const tags = useData().meta.tags;
  useNow(30000);
  useEffect(() => {
    if (hold || list.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % list.length), 7000);
    return () => clearInterval(t);
  }, [hold, list.length]);
  const cur = list[i % Math.max(1, list.length)];
  if (!cur) return null;
  const g = cur.g;
  return (
    <div className="card relative overflow-hidden" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,46%)] lg:grid-cols-[minmax(0,1fr)_minmax(0,50%)]">
        <div key={g.id} className="rise flex min-w-0 flex-col justify-center gap-1.5 px-3.5 py-3 sm:px-5 sm:py-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded bg-accent/12 px-1.5 py-0.5 text-[11.5px] font-medium text-accent"><Sparkles size={11} />今日推荐</span>
            <span className="text-[12px] text-faint">{cur.why}</span>
          </div>
          <button className="line-clamp-2 text-left text-[22px] font-semibold leading-[1.15] tracking-tight hover:text-accent sm:text-[27px]" onClick={() => go(`/game/${g.id}`)}>{g.name}</button>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
            <Rating pct={g.pct} count={g.count} />
            <Price g={g} />
            {g.players > 0 && <span className="inline-flex items-center gap-1 text-mute"><i className="live-dot" />{num(g.players)} 人在玩</span>}
            {g.discount > 0 && g.discountEnd * 1000 > Date.now() && <span className="text-gold">折扣 {dateOfDay(Math.floor(g.discountEnd / 86400))} 结束</span>}
          </div>
          <div className="flex flex-wrap gap-1">
            {g.tags.slice(0, 5).map((t) => tags[t] && (
              <a key={t} href={`#/tag/${t}`} className="chip !h-6">{tags[t]}</a>
            ))}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <a className="btn btn-primary !h-8" href={`#/game/${g.id}`}>查看详情</a>
            <a className="btn !h-8" href="#/discover"><Dices size={13} />帮我挑</a>
            <Actions g={g} />
            <div className="ml-1 flex items-center gap-1">
              {list.map((x, k) => (
                <button
                  key={x.why}
                  aria-label={`推荐 ${x.why}`}
                  onClick={() => setI(k)}
                  className={cn("h-1 rounded-full transition-all", k === i % list.length ? "w-6 bg-accent" : "w-2 bg-line-strong hover:bg-faint")}
                />
              ))}
            </div>
          </div>
        </div>
        <button className="relative order-first min-h-[150px] overflow-hidden md:order-last md:min-h-[240px]" onClick={() => go(`/game/${g.id}`)} aria-label={g.name}>
          <GameImage key={g.id} g={g} kind="hero" rounded="rounded-none" scrim className="fade-in absolute inset-0 h-full w-full" sizes="(max-width: 768px) 100vw, 50vw" />
          <span className="on-media bottom-2 left-2 flex flex-wrap gap-1">
            {g.tags.slice(0, 2).map((t) => tags[t] && <span key={t} className="rounded bg-black/45 px-1.5 py-0.5 text-[11.5px] backdrop-blur-sm">{tags[t]}</span>)}
          </span>
        </button>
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
    <Section
      title="本次爬取增量"
      sub={`${ago(c.to)}更新 · 与 ${Math.max(1, Math.round((c.to - c.from) / 3600))} 小时前的快照比较`}
      extra={<More to="/pulse" label="增量动态" />}
      dense
    >
      <div className="grid grid-cols-3 gap-1.5 lg:grid-cols-6">
        {items.map(([label, n, tab, color]) => (
          <a key={tab} href={`#/pulse?tab=${tab}`} className="rounded-lg border border-line px-2 py-1.5 transition-colors hover:border-line-strong hover:bg-raise/60">
            <div className="flex items-center gap-1 text-[11px] text-mute"><i className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />{label}</div>
            <div className="text-[17px] font-semibold leading-6 tracking-tight">{n.toLocaleString()}</div>
          </a>
        ))}
      </div>
    </Section>
  );
}

function MiniRank({ title, to, rows, hint }: { title: string; to: string; rows: { g: Game; delta?: number | null; value: ReactNode }[]; hint?: string }) {
  const trends = useData().meta.trends;
  return (
    <Section title={title} extra={<More to={to} />} dense info={hint}>
      <div className="-mx-1">
        {rows.length ? rows.map((r, i) => (
          <GameRow
            key={r.g.id}
            g={r.g}
            index={i}
            right={
              <span className="flex items-center gap-1.5">
                {r.delta !== undefined && <span className="w-7 text-right"><Delta v={r.delta} /></span>}
                <span className="hidden 2xl:inline"><Spark data={trends[r.g.id]} w={44} h={18} /></span>
                <span className="inline-block w-14 text-right">{r.value}</span>
              </span>
            }
          />
        )) : <Empty compact title="暂无数据" />}
      </div>
    </Section>
  );
}

function SaleCountdown({ end }: { end: number }) {
  const now = useNow(1000);
  return <span className="inline-flex items-center gap-1 font-medium text-gold"><Timer size={12} />{countdown(end - now / 1000)}</span>;
}

export default function Home() {
  const data = useData();
  const { meta, games, byId } = data;
  const hist = useAsync("site", siteHistory);
  const changes = useAsync("changes", loadChanges);
  const scroller = useRef<HTMLDivElement>(null);
  const [day, setDay] = useState<number | null>(null);
  const [mode, setMode] = useState<"online" | "compare" | "long">("online");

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
    const deals = games
      .filter((g) => g.discount >= 30 && g.count >= 1000 && g.pct >= 80)
      .sort((a, b) => b.value + Math.log10(b.count) * 4 - a.value - Math.log10(a.count) * 4)
      .slice(0, 18);
    const pick = (list: Game[]) => list[t % Math.max(1, Math.min(list.length, 40))];
    const picks = [
      { why: "高口碑冷门佳作", g: pick(games.filter((g) => g.pct >= 95 && g.count >= 300 && g.count <= 3000)) },
      { why: "本月新品口碑出众", g: pick(fresh.filter((g) => g.pct >= 90)) },
      { why: "半价以下且好评如潮", g: pick(games.filter((g) => g.discount >= 50 && g.pct >= 95 && g.count >= 2000)) },
      { why: "免费也能玩得尽兴", g: pick(games.filter((g) => g.flags & F.free && g.pct >= 90 && g.count >= 5000)) },
    ].filter((p) => p.g);
    const heat = new Map<number, number>();
    games.slice(0, 3000).forEach((g) => g.players > 0 && g.tags.slice(0, 3).forEach((tg) => heat.set(tg, (heat.get(tg) || 0) + g.players)));
    const tags = [...heat].sort((a, b) => b[1] - a[1]).slice(0, 20);
    const ends = new Map<number, number>();
    games.slice(0, 2000).forEach((g) => g.discountEnd * 1000 > Date.now() && ends.set(g.discountEnd, (ends.get(g.discountEnd) || 0) + 1));
    return {
      online, rising, fresh, deals, picks, tags,
      sale: [...ends].sort((a, b) => b[1] - a[1])[0],
      freshGood: fresh.filter((g) => g.pct >= 90).length,
      big: games.filter((g) => g.discount >= 75).length,
      gems: games.filter((g) => g.pct >= 93 && g.count >= 100 && g.count <= 3000).length,
    };
  }, [games, meta]);

  const online = series.at(-1)?.[1] ?? meta.site.online;
  const dayAgo = series.length
    ? series.reduce((best, p) => (Math.abs(p[0] - (series.at(-1)![0] - 86400)) < Math.abs(best[0] - (series.at(-1)![0] - 86400)) ? p : best), series[0])
    : null;
  const delta = dayAgo && series.at(-1)! [0] - dayAgo[0] > 80000 ? online - dayAgo[1] : null;
  const releases = Array.from({ length: 30 }, (_, i) => meta.calendar[today() - 29 + i] || 0);
  const picked = day ?? today() - 1;
  const onDay = useMemo(() => games.filter((g) => g.day === picked).sort((a, b) => b.count - a.count).slice(0, 8), [games, picked]);
  const rec = (recent.use().map((id) => byId.get(id)).filter(Boolean) as Game[]).slice(0, 7);
  const watched = watchlist.use();
  // 根据收藏夹口味推荐：取收藏游戏里出现最多的标签，再挑这些标签下没收藏过的高口碑游戏
  const taste = useMemo(() => {
    if (watched.length < 2) return null;
    const mine = new Set(watched.map((w) => w.id));
    const tagsCount = new Map<number, number>();
    for (const w of watched) {
      const g = byId.get(w.id);
      if (!g) continue;
      for (const t of g.tags.slice(0, 3)) tagsCount.set(t, (tagsCount.get(t) || 0) + 1);
    }
    const topTags = [...tagsCount].sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (!topTags.length) return null;
    const score = (g: Game) => g.tags.reduce((a, t) => a + (tagsCount.get(t) || 0), 0);
    const list = games
      .filter((g) => !mine.has(g.id) && g.count >= 100 && g.pct >= 80 && g.tags.some((t) => tagsCount.has(t)))
      .sort((a, b) => score(b) * 2 + b.wilson * 6 - (score(a) * 2 + a.wilson * 6))
      .slice(0, 4);
    return list.length ? { list, names: topTags.map(([t]) => meta.tags[t]).filter(Boolean) } : null;
  }, [watched, games, byId, meta.tags]);

  return (
    <>
      <Hero list={d.picks} />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Stat label="Steam 当前在线" value={num(online)} sub={delta != null ? `较昨日同期 ${signed(delta)}` : "官方实时统计"}>
          <Spark data={series.filter((_, i) => i % 6 === 0).map((p) => p[1])} w={110} h={20} />
        </Stat>
        <Stat label="收录游戏" value={num(meta.total)} sub={`${num(meta.cn)} 款支持简中`} onClick={() => go("/library")} />
        <Stat label="正在打折" value={num(meta.onSale)} sub={`${num(d.big)} 款 -75% 以上`} onClick={() => go("/deals")} />
        <Stat label="30 天好评新作" value={num(d.freshGood)} sub={`近 30 天共 ${num(d.fresh.length)} 款新游`} onClick={() => go("/rank?tab=new")} />
        <Stat label="冷门佳作" value={num(d.gems)} sub="好评 93%+ 且 100–3000 评测" onClick={() => go("/rank?tab=gem")} />
      </div>

      {changes.data && <ChangeStrip c={changes.data} />}

      <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_336px]">
        <Section
          title="Steam 全站在线"
          info="数据来自 Steam 官方统计：近 48 小时为官方曲线，更长的历史来自 Supabase 采集；未连接数据库时只显示官方区间。"
          extra={<Seg value={mode} onChange={setMode} items={[["online", "实时"], ["compare", "对比昨日"], ["long", "每日峰值"]]} />}
          dense
        >
          <div className="mb-1 flex flex-wrap items-baseline gap-2">
            <span className="text-[24px] font-semibold tracking-tight">{num(online)}</span>
            <span className="text-[11.5px] text-faint">区间峰值 {num(Math.max(...series.map((p) => p[1]), online))} · 低谷 {num(Math.min(...series.map((p) => p[1]), online))}</span>
            {hist.loading && <span className="text-[11.5px] text-accent">同步云端历史…</span>}
          </div>
          <LineChart series={chart} height={196} ranges name={`steam-online-${mode}`} />
        </Section>
        <div className="grid grid-cols-2 gap-2 content-start">
          <Section title="发售节奏" dense className="col-span-2">
            <div className="mb-1 flex items-center justify-between text-[11.5px] text-faint">
              <span>近 30 天每日发售数量，点击查看当天</span>
              <span>{dateOfDay(picked)} · {num(games.filter((g) => g.day === picked).length)} 款</span>
            </div>
            <Spark data={releases} w={280} h={34} />
            <div className="mt-1.5 grid gap-0.5">
              {onDay.slice(0, 4).map((g) => (
                <button key={g.id} className="row-hover flex items-center gap-1.5 rounded px-1 py-0.5 text-left" onClick={() => go(`/game/${g.id}`)}>
                  <GameImage g={g} kind="thumb" className="h-6 w-11" />
                  <span className="min-w-0 flex-1 truncate text-[12px]">{g.name}</span>
                  <Rating pct={g.pct} count={g.count} showCount={false} className="text-[11px]" />
                </button>
              ))}
            </div>
          </Section>
          <Stat label="特卖倒计时" value={d.sale ? <SaleCountdown end={d.sale[0]} /> : "—"} sub={d.sale ? `${num(d.sale[1])} 款同期结束` : "暂无进行中的大批折扣"} onClick={() => go("/deals")} />
          <Stat label="昨日发售" value={num(releases[28] ?? 0)} sub={`款新游戏 · 今天 ${num(releases[29] ?? 0)} 款`} onClick={() => go("/rank?tab=new&span=7")} />
        </div>
      </div>

      <div className="grid gap-2.5 lg:grid-cols-3">
        <MiniRank title="实时在线榜" to="/rank?tab=online" rows={d.online} hint="按当前在线人数排序，覆盖热门榜与评测数靠前的约 8000 款。" />
        <MiniRank title="周榜飙升" to="/rank?tab=rising" rows={d.rising} hint="Steam 官方周榜中名次上升的游戏，Δ 为相对上周的名次变化。" />
        <MiniRank title="新游热度" to="/rank?tab=new" rows={d.fresh.slice(0, 8).map((g) => ({ g, value: g.players > 0 ? num(g.players) : `${num(g.count)} 评` }))} hint="发售 30 天内，按评测数排序。" />
      </div>

      <Section title="今天值得看" sub="每天固定一组，按规则从全库挑选" extra={<More to="/discover" label="选游台" />} dense>
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {d.picks.map((p) => (
            <GameCard key={p.why} g={p.g} sub={<span className="text-accent">{p.why}</span>} />
          ))}
        </div>
      </Section>

      <Section
        title="今日折扣精选"
        sub={`${num(meta.onSale)} 款正在打折 · 按入手分与热度排序`}
        extra={
          <div className="flex items-center">
            <button className="icon-btn !h-7 !w-7" aria-label="向左" onClick={() => scroller.current?.scrollBy({ left: -560, behavior: "smooth" })}><ChevronLeft size={14} /></button>
            <button className="icon-btn !h-7 !w-7" aria-label="向右" onClick={() => scroller.current?.scrollBy({ left: 560, behavior: "smooth" })}><ChevronRight size={14} /></button>
            <More to="/deals" label="全部折扣" />
          </div>
        }
        dense
      >
        <div ref={scroller} className="no-scrollbar flex snap-x gap-2 overflow-x-auto pb-0.5">
          {d.deals.map((g) => (
            <div key={g.id} className="w-[168px] shrink-0 snap-start"><GameCard g={g} sub={<span>入手分 <b className="text-fg">{g.value}</b></span>} /></div>
          ))}
        </div>
      </Section>

      <div className="grid gap-2.5 xl:grid-cols-2">
        <Section title="热门标签" info="按热门游戏当前在线人数汇总（每款取前 3 个标签），点击进入对应标签的游戏库。" dense>
          <Treemap height={196} data={d.tags.map(([t, v]) => ({ label: meta.tags[t] ?? String(t), value: v, onClick: () => go(`/library?tag=${t}&sort=players`) }))} />
        </Section>
        <Section title="发售日历" info="近 12 个月全库每日发售数量，点击方块查看当天游戏。" dense extra={<a href="#/rank?tab=new" className="text-[12px] text-mute hover:text-accent">新游榜</a>}>
          <CalendarHeat data={meta.calendar} picked={picked} onPick={setDay} />
          <div className="mt-2 grid gap-1 sm:grid-cols-2">
            {onDay.slice(0, 6).map((g) => (
              <button key={g.id} className="row-hover flex min-w-0 items-center gap-1.5 rounded px-1 py-0.5 text-left" onClick={() => go(`/game/${g.id}`)}>
                <GameImage g={g} kind="thumb" className="h-6 w-11" />
                <span className="min-w-0 flex-1 truncate text-[12px]">{g.name}</span>
                <Rating pct={g.pct} count={g.count} showCount={false} className="text-[11px]" />
              </button>
            ))}
            {!onDay.length && <span className="col-span-2 text-[11.5px] text-faint">这一天没有收录到发售的新游戏，换一天试试。</span>}
          </div>
        </Section>
      </div>

      {taste && (
        <Section title="根据你的收藏" sub={`你喜欢 ${taste.names.join("、")}，这几款应该合口味（收藏 ${watched.length} 项）`} extra={<More to="/shelf" label="收藏夹" />} dense>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {taste.list.map((g) => <GameCard key={g.id} g={g} />)}
          </div>
        </Section>
      )}

      {rec.length > 0 && (
        <Section title="继续看看" sub="最近浏览过的游戏" extra={<button className="text-[12px] text-mute hover:text-accent" onClick={() => recent.set([])}>清除记录</button>} dense>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
            {rec.map((g) => (
              <div key={g.id} className="w-[160px] shrink-0"><GameCard g={g} /></div>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}
