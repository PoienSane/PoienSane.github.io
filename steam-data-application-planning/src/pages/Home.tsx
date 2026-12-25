import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarHeat, ChartCard, Spark, TimeChart, Treemap, dayKey } from "../components/charts";
import { ICalendar, IHot, ILeft, INew, IRight, ITag, ITrend, IPeople, IEye } from "../components/icons";
import { Card, Delta, GameCard, GameRow, IconBtn, Seg, Stat } from "../components/ui";
import { SALES, board, useData } from "../lib/data";
import { date, dateTime, num, pct, shortDate } from "../lib/format";
import { navigate } from "../lib/router";

const SKIP_TAGS = ["单人", "多人", "抢先体验", "免费开玩", "控制器", "合作"];

function SaleBar() {
  const [now, setNow] = useState(Date.now() / 1000);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t); }, []);
  const i = SALES.findIndex((s) => s.end > now);
  if (i < 0) return null;
  const s = SALES[i], on = now >= s.start, next = SALES[i + 1];
  const left = (on ? s.end : s.start) - now;
  const p = on ? (now - s.start) / (s.end - s.start) : 0;
  const hh = (v: number) => String(Math.floor(v)).padStart(2, "0");
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <span className="flex items-center gap-2 font-semibold"><ICalendar size={16} />{s.name}</span>
        <span className="text-sub">{on ? "进行中，距结束" : "距开始"} <b className="text-xl text-ink">{Math.floor(left / 86400)}</b> 天 <b className="text-ink">{hh((left % 86400) / 3600)}:{hh((left % 3600) / 60)}:{hh(left % 60)}</b></span>
        <span className="h-1.5 min-w-40 flex-1 rounded-full bg-surface2"><span className="block h-full rounded-full bg-accent" style={{ width: `${p * 100}%` }} /></span>
        {next && <span className="text-xs text-faint">下一个：{next.name}（{date(next.start)}）</span>}
      </div>
    </Card>
  );
}

export default function Home() {
  const { games, cat, byId } = useData();
  const [range, setRange] = useState<"24h" | "48h" | "all">("48h");
  const [day, setDay] = useState<string>();
  const scroller = useRef<HTMLDivElement>(null);

  const last = cat.site[cat.site.length - 1]?.[0] ?? cat.at;
  const series = cat.site.filter((p) => range === "all" || p[0] >= last - (range === "24h" ? 86400 : 172800));
  const peak = Math.max(0, ...series.map((p) => p[1]));
  const trough = Math.min(...series.map((p) => p[1]));

  const d = useMemo(() => {
    const released = games.filter((g) => g.rel && !g.soon);
    const byDay = new Map<string, number[]>();
    for (const g of released) {
      const k = dayKey(g.rel!);
      byDay.set(k, [...(byDay.get(k) ?? []), g.id]);
    }
    const tagSum = new Map<number, number>();
    for (const g of games) for (const [t] of g.tags.slice(0, 4)) tagSum.set(t, (tagSum.get(t) ?? 0) + (g.ccu ?? 0));
    const tree = [...tagSum].map(([id, value]) => ({ id, value, label: cat.tags[id] })).filter((x) => x.label && !SKIP_TAGS.includes(x.label)).sort((a, b) => b.value - a.value).slice(0, 14);
    const sale = games.filter((g) => g.pr && g.pr[2] >= 30).sort((a, b) => b.m.worth - a.m.worth).slice(0, 16);
    // 今天值得看：按日期固定轮换
    const seedN = Math.floor(cat.at / 86400);
    const pick = <T,>(l: T[], k: number) => l[(seedN + k) % Math.max(1, Math.min(12, l.length))];
    const picks = [
      { g: pick(board(games, "surge"), 0), why: "评价热度正在上升" },
      { g: pick(board(games, "gems"), 1), why: "高口碑冷门佳作" },
      { g: pick([...games].filter((g) => g.pr && g.pr[2] >= 50 && g.m.wilson > 0.85).sort((a, b) => b.pr![2] - a.pr![2]), 2), why: "大折扣且好评扎实" },
      { g: pick(games.filter((g) => g.m.days != null && g.m.days < 60 && g.m.wilson > 0.75).sort((a, b) => (b.ccu ?? 0) - (a.ccu ?? 0)), 3), why: "近期新作口碑不错" },
    ].filter((p, i, a) => p.g && a.findIndex((x) => x.g?.id === p.g.id) === i);
    return {
      byDay, tree, sale, picks,
      fresh30: games.filter((g) => g.m.days != null && g.m.days <= 30),
      newGood: games.filter((g) => g.m.days != null && g.m.days <= 90 && g.m.wilson >= 0.85),
    };
  }, [games, cat]);

  const counts = useMemo(() => new Map([...d.byDay].map(([k, v]) => [k, v.length])), [d]);
  const reviewDaily = useMemo(() => {
    const m = new Map<number, number>();
    for (const g of games) for (const [t, u, dn] of g.dy ?? []) m.set(t, (m.get(t) ?? 0) + u + dn);
    return [...m].sort((a, b) => a[0] - b[0]).slice(-31, -1).map((x) => x[1]);
  }, [games]);
  const boards = [
    { id: "online" as const, title: "在线榜", icon: <IHot size={16} />, value: (g: (typeof games)[0]) => <><b>{num(g.ccu)}</b><br />{g.lw && g.mr ? g.lw < 0 ? <span className="text-xs text-accent">NEW</span> : <Delta v={g.lw - g.mr} digits="rank" /> : null}</> },
    { id: "surge" as const, title: "飙升榜", icon: <ITrend size={16} />, value: (g: (typeof games)[0]) => <><b className="text-up">{pct(g.m.surge)}</b><br /><span className="text-xs text-faint">评价热度</span></> },
    { id: "fresh" as const, title: "新游热度榜", icon: <INew size={16} />, value: (g: (typeof games)[0]) => <><b>{num(g.ccu)}</b><br /><span className="text-xs text-faint">{g.m.days} 天前发售</span></> },
  ];

  return (
    <>
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <ChartCard name="steam-online" title="Steam 全站在线人数" icon={<IPeople size={16} />}
          table={[["时间", "在线"], ...series.map((p) => [dateTime(p[0]), p[1]])]}
          extra={<Seg value={range} onChange={setRange} items={[{ id: "24h", label: "24H" }, { id: "48h", label: "48H" }, { id: "all", label: "全部" }]} />}>
          <div className="mb-2 flex flex-wrap items-baseline gap-x-5">
            <span className="text-4xl font-semibold">{num(series[series.length - 1]?.[1])}</span>
            <span className="text-xs text-sub">区间峰值 {num(peak)} · 低谷 {num(trough)}</span>
          </div>
          <TimeChart height={260} series={[{ name: "在线用户", data: series }]} xFormat={range === "24h" ? (v) => dateTime(v).split(" ")[1] ?? "" : dateTime} />
        </ChartCard>
        <div className="grid grid-cols-2 gap-4">
          <Stat label="区间峰值" value={num(peak)} sub={`低谷 ${num(trough)}`}><Spark w={130} data={series.map((p) => p[1])} /></Stat>
          <Stat label="追踪游戏日评价" value={num(reviewDaily[reviewDaily.length - 1])} sub="近 30 天走势"><Spark w={130} data={reviewDaily} /></Stat>
          <Stat label="30 天内新游" value={d.fresh30.length} sub="已追踪游戏" />
          <Stat label="90 天内好评新作" value={d.newGood.length} sub="Wilson ≥ 85%" />
          <Stat label="折扣中" value={games.filter((g) => g.pr && g.pr[2] > 0).length} sub={`其中 75% 及以上 ${games.filter((g) => g.pr && g.pr[2] >= 75).length} 款`} />
          <Stat label="3 天内结束的折扣" value={games.filter((g) => g.pr && g.pr[2] > 0 && g.pr[3] > cat.at && g.pr[3] - cat.at < 3 * 86400).length} sub="抓紧时间" />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {boards.map((b) => (
          <Card key={b.id} title={b.title} icon={b.icon} extra={<a href={`#/rankings?tab=${b.id}`} className="flex items-center text-xs text-sub hover:text-ink">完整榜单<IRight size={14} /></a>}>
            {board(games, b.id).slice(0, 8).map((g, i) => <GameRow key={g.id} g={g} rank={i + 1} right={b.value(g)} />)}
          </Card>
        ))}
      </div>

      <Card title="今天值得看" icon={<IEye size={16} />}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{d.picks.map((p) => <GameCard key={p.g.id} g={p.g} note={p.why} />)}</div>
      </Card>

      <Card title="折扣精选" icon={<ITag size={16} />} extra={<div className="flex items-center">
        <IconBtn label="向左" onClick={() => scroller.current?.scrollBy({ left: -600, behavior: "smooth" })}><ILeft size={16} /></IconBtn>
        <IconBtn label="向右" onClick={() => scroller.current?.scrollBy({ left: 600, behavior: "smooth" })}><IRight size={16} /></IconBtn>
        <button type="button" onClick={() => navigate("/deals")} className="text-xs text-sub hover:text-ink">全部折扣</button>
      </div>}>
        <div ref={scroller} className="scrollbar-none flex snap-x gap-3 overflow-x-auto py-1">
          {d.sale.map((g) => <GameCard key={g.id} g={g} className="w-60 shrink-0 snap-start" />)}
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="标签热度" icon={<IHot size={16} />} extra={<span className="text-xs text-faint">面积 = 在线合计，点击筛选</span>}>
          <Treemap items={d.tree} height={240} onPick={(id) => navigate(`/discover?tags=${id}`)} />
        </Card>
        <Card title="发售日历" icon={<ICalendar size={16} />} extra={<span className="text-xs text-faint">近 12 个月，仅含已追踪游戏</span>}>
          <CalendarHeat counts={counts} end={cat.at} picked={day} onPick={setDay} />
          <div className="mt-3 max-h-36 overflow-y-auto">
            {day ? d.byDay.get(day)?.map((id) => <GameRow key={id} g={byId.get(id)!} sub={day} />) : (
              <>
                <p className="mb-1 text-xs text-faint">最近发售（点击方块查看某一天）</p>
                {[...d.fresh30].sort((a, b) => b.rel! - a.rel!).slice(0, 3).map((g) => <GameRow key={g.id} g={g} sub={shortDate(g.rel!) + " 发售"} />)}
              </>
            )}
          </div>
        </Card>
      </div>

      <SaleBar />
    </>
  );
}
