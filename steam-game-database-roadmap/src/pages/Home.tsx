import { useEffect, useMemo, useRef, useState } from "react";
import { go, num } from "../lib/app";
import { useData, today, type Game } from "../lib/data";
import { siteHistory, useAsync } from "../lib/supabase";
import { CalendarHeat, LineChart, Spark, Treemap } from "../components/charts";
import { Delta, GameCard, GameImage, Rating, Section, Stat } from "../components/ui";
import { ICalendar, IFlame, ILeft, IPeople, IRight, ISpark, ITag, ITrend, IDiscover } from "../components/icons";

function MiniRank({ title, icon, rows, to }: { title: string; icon: React.ReactNode; to: string; rows: { g: Game; delta?: number | null; value: React.ReactNode }[] }) {
  const { meta } = useData();
  return (
    <Section title={title} icon={icon} extra={<a href={`#${to}`} className="flex items-center text-xs text-mute hover:text-accent">完整榜单<IRight size={14} /></a>}>
      <ol>
        {rows.map((r, i) => (
          <li key={r.g.id}>
            <button className="flex w-full items-center gap-2 border-t border-line/70 py-1.5 text-left hover:bg-raise" onClick={() => go(`/game/${r.g.id}`)}>
              <span className="w-5 shrink-0 text-center text-xs font-semibold text-faint">{i + 1}</span>
              <GameImage g={r.g} className="h-8 w-16" />
              <span className="min-w-0 flex-1 truncate" title={r.g.name}>{r.g.name}</span>
              {r.delta !== undefined && <span className="w-9 text-right"><Delta v={r.delta} /></span>}
              <span className="hidden 2xl:block"><Spark data={meta.trends[r.g.id]} w={56} h={22} /></span>
              <span className="w-16 text-right text-xs font-semibold">{r.value}</span>
            </button>
          </li>
        ))}
      </ol>
    </Section>
  );
}

export default function Home() {
  const data = useData();
  const { meta, games, byId } = data;
  const hist = useAsync("site", siteHistory);
  const scroller = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState<number | null>(null);
  const series = useMemo(() => {
    const m = new Map<number, number>(meta.site.series);
    hist.data?.forEach(([t, v]) => m.set(t, v));
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [meta, hist.data]);

  const d = useMemo(() => {
    const t = today();
    const online = meta.concurrent.map(([id, cur]) => ({ g: byId.get(id)!, value: num(cur) })).filter((r) => r.g).slice(0, 8);
    const rising = meta.mostPlayed
      .map(([id, rank, last]) => ({ g: byId.get(id)!, d: last > 0 ? last - rank : null, rank }))
      .filter((r) => r.g && (r.d === null || r.d > 0))
      .sort((a, b) => (b.d ?? 999) - (a.d ?? 999)).slice(0, 8)
      .map((r) => ({ g: r.g, delta: r.d, value: `第 ${r.rank}` }));
    const fresh = games.filter((g) => g.day > t - 30 && g.day <= t && g.count >= 20).sort((a, b) => b.count - a.count);
    const deals = games.filter((g) => g.discount >= 30 && g.count >= 1000 && g.pct >= 80).sort((a, b) => b.value + Math.log10(b.count) * 4 - a.value - Math.log10(a.count) * 4).slice(0, 18);
    // 每天固定的一组推荐
    const pick = (list: Game[]) => list[t % Math.max(1, Math.min(list.length, 40))];
    const picks = [
      { why: "高口碑冷门佳作", g: pick(games.filter((g) => g.pct >= 95 && g.count >= 300 && g.count <= 3000)) },
      { why: "本月新品口碑出众", g: pick(fresh.filter((g) => g.pct >= 90)) },
      { why: "半价以下且好评如潮", g: pick(games.filter((g) => g.discount >= 50 && g.pct >= 95 && g.count >= 2000)) },
      { why: "免费也能玩得尽兴", g: pick(games.filter((g) => g.flags & 32 && g.pct >= 90 && g.count >= 5000)) },
    ].filter((p) => p.g);
    const tagHeat = new Map<number, number>();
    games.slice(0, 3000).forEach((g) => g.players > 0 && g.tags.slice(0, 3).forEach((tg) => tagHeat.set(tg, (tagHeat.get(tg) || 0) + g.players)));
    const tags = [...tagHeat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16);
    return {
      online, rising, fresh, deals, picks, tags,
      freshGood: fresh.filter((g) => g.pct >= 90).length,
      big: games.filter((g) => g.discount >= 75).length,
    };
  }, [data.version]);

  const peak = Math.max(...series.map((p) => p[1]), meta.site.online);
  const low = Math.min(...series.map((p) => p[1]));
  const releases = Array.from({ length: 30 }, (_, i) => meta.calendar[today() - 29 + i] || 0);
  const picked = count ?? today() - 1;
  const onDay = games.filter((g) => g.day === picked).sort((a, b) => b.count - a.count).slice(0, 6);

  // 特卖倒计时：仅使用折扣接口给出的真实结束时间
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const ends = useMemo(() => {
    const m = new Map<number, number>();
    d.deals.concat(games.slice(0, 1500)).forEach((g) => g.discountEnd * 1000 > Date.now() && m.set(g.discountEnd, (m.get(g.discountEnd) || 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  }, [data.version]);
  const left = ends ? Math.max(0, ends[0] - now / 1000) : 0;

  return (
    <>
      <div className="card relative overflow-hidden">
        <div className="absolute inset-0 hidden grid-cols-3 sm:grid" aria-hidden>
          {d.online.slice(0, 3).map((r) => <GameImage key={r.g.id} g={r.g} className="h-full w-full !rounded-none" />)}
        </div>
        <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, var(--surface) 20%, color-mix(in srgb, var(--surface) 84%, transparent) 55%, color-mix(in srgb, var(--surface) 38%, transparent))" }} aria-hidden />
        <div className="relative max-w-xl p-5 sm:p-7">
          <span className="chip !h-6 bg-surface/70">Steam 全库 · {num(meta.total)} 款{meta.details ? ` · ${num(meta.details)} 款含详情与截图` : ""}</span>
          <h1 className="mt-3 text-2xl font-semibold leading-snug sm:text-3xl">下一款想玩的游戏，在这里找</h1>
          <p className="mt-2 leading-6 text-mute">实时在线、折扣好评与中文支持一张表看全：{num(meta.onSale)} 款正在打折，{num(meta.cn)} 款支持简体中文。</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a className="btn btn-primary" href="#/library">浏览全库</a>
            <a className="btn bg-surface/80" href="#/deals"><ITag size={16} />今日折扣</a>
            <a className="btn bg-surface/80" href="#/rank"><IFlame size={16} />热门榜单</a>
          </div>
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Section title="Steam 全站在线人数" icon={<IPeople />} info="数据来自 Steam 官方统计，近 48 小时为官方曲线；接入 Supabase 后会持续累积更长历史。"
          extra={<span className="text-2xl font-semibold">{num(series.at(-1)?.[1] ?? meta.site.online)}</span>}>
          <LineChart series={[{ name: "在线", data: series }]} height={280} ranges name="steam-online" />
        </Section>
        <div className="card grid grid-cols-2 [&>*]:flex [&>*]:flex-col [&>*]:justify-center [&>*]:border-line [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(odd)]:border-r">
          <Stat label="区间峰值" value={num(peak)} sub={`低谷 ${num(low)}`}><Spark data={series.filter((_, i) => i % 12 === 0).map((p) => p[1])} w={120} /></Stat>
          <Stat label="昨日发售" value={num(releases[28])} sub="款游戏"><Spark data={releases.slice(0, 29)} w={120} /></Stat>
          <Stat label="75% 以上折扣" value={num(d.big)} sub={<a href="#/deals?disc=75" className="hover:text-accent">查看大折扣</a>} />
          <Stat label="近 30 天好评新作" value={num(d.freshGood)} sub="好评率 90%+，20+ 评测" />
          <Stat label="支持中文" value={num(meta.cn)} sub={`占全库 ${Math.round((meta.cn / meta.total) * 100)}%`} />
          <Stat label="免费游戏" value={num(meta.free)} sub={<a href="#/library?free=1&sort=count" className="hover:text-accent">浏览免费游戏</a>} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <MiniRank title="在线榜" icon={<IFlame />} to="/rank?tab=online" rows={d.online} />
        <MiniRank title="周榜飙升" icon={<ITrend size={16} />} to="/rank?tab=rising" rows={d.rising} />
        <MiniRank title="新游热度" icon={<ISpark />} to="/rank?tab=new" rows={d.fresh.slice(0, 8).map((g) => ({ g, value: g.players > 0 ? num(g.players) : `${num(g.count)} 评` }))} />
      </div>

      <Section title="今天值得看" icon={<IDiscover />} info="每天固定一组，按规则从全库挑选">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {d.picks.map((p) => <GameCard key={p.why} g={p.g} sub={<span className="text-accent">{p.why}</span>} />)}
        </div>
      </Section>

      <Section title="今日折扣精选" icon={<ITag />} extra={
        <div className="flex">
          <button className="icon-btn" aria-label="向左" onClick={() => scroller.current?.scrollBy({ left: -600, behavior: "smooth" })}><ILeft /></button>
          <button className="icon-btn" aria-label="向右" onClick={() => scroller.current?.scrollBy({ left: 600, behavior: "smooth" })}><IRight /></button>
          <a href="#/deals" className="btn !h-8">全部折扣</a>
        </div>}>
        <div ref={scroller} className="no-scrollbar flex snap-x gap-3 overflow-x-auto pb-1">
          {d.deals.map((g) => <div key={g.id} className="w-60 shrink-0 snap-start"><GameCard g={g} sub={<span>入手分 <b className="text-fg">{g.value}</b></span>} /></div>)}
        </div>
      </Section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="热门标签" icon={<IFlame />} info="按热门游戏当前在线人数汇总（每款取前 3 个标签）。点击查看该标签游戏。">
          <Treemap height={230} data={d.tags.map(([t, v]) => ({ label: meta.tags[t] ?? String(t), value: v, onClick: () => go(`/library?tag=${t}&sort=players`) }))} />
        </Section>
        <Section title="发售日历" icon={<ICalendar />} info="近 12 个月全库每日发售数量。点击方块查看当天游戏。">
          <CalendarHeat data={meta.calendar} picked={picked} onPick={setCount} />
          <div className="mt-3 grid gap-1 sm:grid-cols-2">
            {onDay.map((g) => (
              <button key={g.id} className="flex min-w-0 items-center gap-2 rounded-lg p-1 text-left hover:bg-raise" onClick={() => go(`/game/${g.id}`)}>
                <GameImage g={g} className="h-8 w-16" /><span className="min-w-0 flex-1 truncate">{g.name}</span><Rating pct={g.pct} count={g.count} showCount={false} />
              </button>
            ))}
          </div>
          {!onDay.length && <div className="py-3 text-center text-xs text-faint">当天游戏在长尾分片中，前往“全库”加载后可见</div>}
        </Section>
      </div>

      {ends && (
        <div className="card flex flex-wrap items-center gap-x-6 gap-y-2 p-4">
          <span className="flex items-center gap-2 font-semibold"><ICalendar />当前特惠批次</span>
          <span className="text-xl font-semibold text-accent">{Math.floor(left / 86400)} 天 {new Date((left % 86400) * 1000).toISOString().slice(11, 19)}</span>
          <span className="text-xs text-mute">热门游戏中有 {ends[1]} 款折扣在 {new Date(ends[0] * 1000).toLocaleString("zh-CN")} 结束</span>
          <a href="#/deals?tab=ending" className="btn ml-auto">即将结束</a>
        </div>
      )}
    </>
  );
}
