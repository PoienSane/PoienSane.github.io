import { useEffect, useMemo, useState } from "react";
import { COLORS, CalendarHeat, ChartCard, dayKey } from "../components/charts";
import { IDownload, IPlay, IShare } from "../components/icons";
import { Btn, Card, GameImage, GameRow, Stat } from "../components/ui";
import { board, useData } from "../lib/data";
import { csv, date, monthLabel, num, pct, shortDate } from "../lib/format";
import { useStore } from "../lib/store";

const GENRES = ["射击", "角色扮演", "策略", "模拟", "生存", "开放世界"];

/** 条形竞赛：近 30 天累计评价数 */
function Race() {
  const { games } = useData();
  const data = useMemo(() => {
    const days = [...new Set(games.flatMap((g) => (g.dy ?? []).map((d) => d[0])))].sort((a, b) => a - b).slice(-30);
    const sums = new Map<number, number>();
    return days.map((t) => {
      for (const g of games) sums.set(g.id, (sums.get(g.id) ?? 0) + (g.dy?.find((d) => d[0] === t)?.slice(1).reduce((a, b) => a + b, 0) ?? 0));
      return { t, top: [...sums].sort((a, b) => b[1] - a[1]).slice(0, 8) };
    });
  }, [games]);
  const [i, setI] = useState(data.length - 1);
  const [playing, setPlaying] = useState(false);
  const { byId } = useData();
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setI((v) => { if (v >= data.length - 1) { setPlaying(false); return v; } return v + 1; }), 350);
    return () => clearInterval(t);
  }, [playing, data.length]);
  const frame = data[Math.min(i, data.length - 1)];
  if (!frame) return null;
  const max = frame.top[0]?.[1] || 1;
  return (
    <>
      <div className="mb-3 flex items-center gap-3">
        <Btn onClick={() => { if (i >= data.length - 1) setI(0); setPlaying(!playing); }}><IPlay size={14} />{playing ? "暂停" : "回放"}</Btn>
        <input type="range" min="0" max={data.length - 1} value={i} onChange={(e) => { setPlaying(false); setI(+e.target.value); }} aria-label="时间" />
        <b className="shrink-0">{shortDate(frame.t)}</b>
      </div>
      <div className="relative" style={{ height: frame.top.length * 40 }}>
        {[...frame.top].sort((a, b) => a[0] - b[0]).map(([id, v]) => {
          const g = byId.get(id)!, rank = frame.top.findIndex((x) => x[0] === id);
          return (
            <a key={id} href={`#/game/${id}`} className="absolute inset-x-0 flex h-9 items-center gap-2 transition-all duration-300" style={{ top: rank * 40 }}>
              <GameImage g={g} className="h-7 w-[60px] rounded" />
              <span className="relative min-w-0 flex-1 overflow-hidden rounded bg-surface2">
                <span className="block h-7 rounded transition-[width] duration-300" style={{ width: `${(v / max) * 100}%`, background: "color-mix(in srgb, var(--accent) 45%, transparent)" }} />
                <span className="absolute inset-0 flex items-center justify-between gap-2 px-2 text-xs"><span className="truncate">{g.n}</span><b>{num(v)}</b></span>
              </span>
            </a>
          );
        })}
      </div>
    </>
  );
}

/** 标签份额堆叠面积图 */
function TagStream() {
  const { games, cat } = useData();
  const [focus, setFocus] = useState<number | null>(null);
  const d = useMemo(() => {
    const months = [...new Set(games.flatMap((g) => (g.mo ?? []).map((m) => m[0])))].sort((a, b) => a - b).slice(-25, -1);
    const total = new Map<number, number>();
    const per = new Map<number, Map<number, number>>();
    for (const g of games) {
      const tags = g.tags.map((t) => t[0]).filter((t) => GENRES.includes(cat.tags[t]));
      for (const [t, u, dn] of g.mo ?? []) if (months.includes(t)) for (const tag of tags) {
        if (!per.has(tag)) per.set(tag, new Map());
        per.get(tag)!.set(t, (per.get(tag)!.get(t) ?? 0) + u + dn);
        total.set(tag, (total.get(tag) ?? 0) + u + dn);
      }
    }
    const top = [...total].sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x[0]);
    const rows = months.map((m) => {
      const vals = top.map((t) => per.get(t)!.get(m) ?? 0);
      const sum = vals.reduce((a, b) => a + b, 0) || 1;
      return { m, vals, share: vals.map((v) => v / sum) };
    });
    return { top, rows };
  }, [games, cat]);
  if (d.rows.length < 2) return null;
  const W = 800, H = 260, X = (i: number) => (i / (d.rows.length - 1)) * W;
  const colors = [...COLORS, "#e26d9a", "#7f8c9d"];
  const change = d.top.map((_, k) => d.rows[d.rows.length - 1].share[k] - d.rows[Math.max(0, d.rows.length - 13)].share[k]);
  const best = change.indexOf(Math.max(...change));
  return (
    <>
      <p className="mb-3 text-sub">过去一年，在六大热门标签中，<b className="text-ink">{cat.tags[d.top[best]]}</b> 的评价份额变化最积极（{change[best] >= 0 ? "+" : ""}{(change[best] * 100).toFixed(1)} 个百分点）。</p>
      <svg role="img" aria-label="标签评价份额趋势" viewBox={`0 0 ${W} ${H}`} className="block w-full" preserveAspectRatio="none" style={{ height: H }}>
        {d.top.map((tag, k) => {
          const at = (r: (typeof d.rows)[0], n: number) => H - r.share.slice(0, n).reduce((a, b) => a + b, 0) * H;
          const upper = d.rows.map((r, i) => `${X(i)},${at(r, k + 1)}`);
          const lower = d.rows.map((r, i) => `${X(i)},${at(r, k)}`).reverse();
          return <polygon key={tag} points={[...upper, ...lower].join(" ")} fill={colors[k]} opacity={focus == null || focus === k ? 0.8 : 0.15} onClick={() => setFocus(focus === k ? null : k)} className="cursor-pointer transition-opacity">
            <title>{cat.tags[tag]}</title>
          </polygon>;
        })}
      </svg>
      <div className="mt-1 flex justify-between text-xs text-faint"><span>{monthLabel(d.rows[0].m)}</span><span>{monthLabel(d.rows[d.rows.length - 1].m)}</span></div>
      <div className="mt-2 flex flex-wrap gap-3 text-xs">
        {d.top.map((t, k) => <button key={t} type="button" onClick={() => setFocus(focus === k ? null : k)} className="flex items-center gap-1.5 text-sub"><i className="size-2 rounded-full" style={{ background: colors[k] }} />{cat.tags[t]} {(d.rows[d.rows.length - 1].share[k] * 100).toFixed(0)}%</button>)}
      </div>
    </>
  );
}

export default function Insights() {
  const { games, cat, byId } = useData();
  const s = useStore();
  const [day, setDay] = useState<string>();
  const surge = board(games, "surge");
  const rising = surge.slice(0, 5);
  const movers = games.filter((g) => g.mr && g.lw && g.lw > 0).map((g) => ({ g, d: g.lw! - g.mr! })).sort((a, b) => b.d - a.d);
  const hidden = [...games].filter((g) => g.m.gem).sort((a, b) => b.m.potential - a.m.potential).slice(0, 8);
  const falling = surge.slice(-5).reverse();
  const byDay = new Map<string, number[]>();
  games.forEach((g) => g.rel && !g.soon && byDay.set(dayKey(g.rel), [...(byDay.get(dayKey(g.rel)) ?? []), g.id]));
  const newEntries = games.filter((g) => g.lw != null && g.lw < 0 && g.mr).length;
  const top = rising[0];

  const exportWeek = () => csv("playpulse-weekly.csv", [["名称", "热度变化", "本周排名", "上周排名", "在线"], ...surge.map((g) => [g.n, g.m.surge, g.mr, g.lw, g.ccu])]);
  const share = () => navigator.clipboard?.writeText(location.href).then(() => s.toast("链接已复制"), () => s.toast("复制失败"));
  const foot = <div className="mt-4 flex gap-2 border-t border-line pt-3"><Btn onClick={share}><IShare size={14} />分享</Btn><Btn onClick={exportWeek}><IDownload size={14} />下载数据</Btn></div>;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="py-4">
        <p className="text-xs text-faint">数据周报 · 截至 {date(cat.at)}</p>
        <h1 className="mt-1 text-3xl font-semibold leading-snug">{top ? <>《{top.n}》热度暴涨 {pct(top.m.surge)}</> : "本周 Steam 数据观察"}</h1>
        <p className="mt-2 max-w-2xl text-sub">
          {top && `近 7 天，《${top.n}》的日均评价数相对此前三周增长最快。`}
          {movers[0] && movers[0].d > 0 && `在 Steam 最多游玩榜上，《${movers[0].g.n}》较上周上升 ${movers[0].d} 位。`}
          {newEntries > 0 && `本周有 ${newEntries} 款游戏新进前 100。`}
        </p>
      </header>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="热度上升超 25%" value={surge.filter((g) => g.m.surge! > 0.25).length} sub="款游戏" />
        <Stat label="热度下降超 25%" value={surge.filter((g) => g.m.surge! < -0.25).length} sub="款游戏" />
        <Stat label="新进在线前 100" value={newEntries} sub="对比上周" />
      </div>
      <ChartCard name="race" title="谁在被热议：30 天评价竞赛"><Race />{foot}</ChartCard>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="热度上升最快">{rising.map((g, i) => <GameRow key={g.id} g={g} rank={i + 1} right={<b className="text-up">{pct(g.m.surge)}</b>} />)}</Card>
        <Card title="热度回落最多">{falling.map((g, i) => <GameRow key={g.id} g={g} rank={i + 1} right={<b className="text-down">{pct(g.m.surge)}</b>} />)}</Card>
      </div>
      <ChartCard name="tags" title="标签趋势：玩家在评价什么"><TagStream />{foot}</ChartCard>
      <Card title="发售日历">
        <CalendarHeat counts={new Map([...byDay].map(([k, v]) => [k, v.length]))} end={cat.at} picked={day} onPick={setDay} />
        <div className="mt-3">{day ? byDay.get(day)?.map((id) => <GameRow key={id} g={byId.get(id)!} sub={day + " 发售"} />) : <p className="text-xs text-faint">点击亮色方块查看当天发售的游戏（仅含已追踪游戏）。</p>}</div>
      </Card>
      <Card title="被低估榜：高口碑、低热度、正在上升">
        <div className="grid gap-x-6 md:grid-cols-2">{hidden.map((g) => <GameRow key={g.id} g={g} right={<><b>{Math.round(g.m.rate! * 100)}%</b><br /><span className="text-xs text-faint">在线 {num(g.ccu)}</span></>} />)}</div>
        {foot}
      </Card>
    </div>
  );
}
