import { useMemo, useState } from "react";
import { Columns, Spark } from "../components/charts";
import { Card, Delta, Empty, Grid, Kpi, Line, More, Panel, Seg, Skel, released, releaseText } from "../components/ui";
import { priceMoves, reviewMoves, useAsync } from "../lib/cloud";
import { F, loadChanges, useData, type ChangeKind, type Game } from "../lib/data";
import { useBoard, useNewGames } from "../lib/hooks";
import { ago, dateOf, num, setQuery, signed, today, useRoute, yuan } from "../lib/util";

type Tab = "today" | "new" | "soon" | "moves" | "changes";
const KINDS: [ChangeKind, string][] = [
  ["saleStart", "开始打折"], ["priceDown", "降价"], ["released", "新发售"], ["added", "新收录"], ["playersUp", "人气上升"], ["reviewsUp", "评测猛增"],
  ["ratingUp", "口碑上升"], ["ratingDown", "口碑下滑"], ["playersDown", "人气下降"], ["priceUp", "涨价"], ["saleEnd", "折扣结束"],
];

export default function Radar() {
  const data = useData();
  const route = useRoute();
  const tab = (route.q.get("tab") as Tab) || (route.parts[0] === "pulse" ? "moves" : "new");
  const cloud = useNewGames();
  const [days, setDays] = useState(30);
  const [sort, setSort] = useState<"hot" | "date" | "rate">("hot");
  const [cnOnly, setCn] = useState(false);
  const [tag, setTag] = useState(0);
  const [n, setN] = useState(30);
  const t = today();

  const base = useMemo(() => {
    let fresh = 0, week = 0, soon30 = 0;
    const perDay = new Array(30).fill(0) as number[];
    const tags = new Map<number, number>();
    for (const g of data.games) {
      if (released(g) && g.day > t - 30) {
        fresh++; perDay[29 - (t - g.day)]++;
        if (g.day > t - 7) week++;
        for (const x of g.tags.slice(0, 3)) tags.set(x, (tags.get(x) ?? 0) + 1);
      }
      if (g.flags & F.soon && g.day >= t && g.day <= t + 30) soon30++;
    }
    return { fresh, week, soon30, perDay, tags: [...tags].filter(([x]) => data.meta.tags[x]).sort((a, b) => b[1] - a[1]).slice(0, 14) };
  }, [data.games]);

  const list = useMemo(() => {
    const ok = (g: Game) => (!cnOnly || !!(g.flags & F.cnUI)) && (!tag || g.tags.includes(tag));
    if (tab === "soon") return data.games.filter((g) => g.flags & F.soon && g.day >= t && g.day <= t + 180 && ok(g)).sort((a, b) => a.day - b.day || b.count - a.count);
    const out = data.games.filter((g) => released(g) && g.day > t - days && ok(g));
    return out.sort(sort === "date" ? (a, b) => b.day - a.day || b.count - a.count : sort === "rate" ? (a, b) => b.wilson - a.wilson : (a, b) => b.count - a.count || b.day - a.day);
  }, [data.games, tab, days, sort, cnOnly, tag]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="m-0 text-[20px] font-extrabold">新游雷达</h1>
        <Seg value={tab} onChange={(v) => { setQuery({ tab: v }); setN(30); }} options={[["new", "新发售"], ["today", "云端刚发现"], ["soon", "即将推出"], ["moves", "实时异动"], ["changes", "目录变化"]]} />
        <span className="ml-auto flex items-center gap-1.5 text-[12.5px] text-mute"><i className="live-dot" />{cloud.rows?.length ? `云端追踪新品 ${cloud.rows.length} 款，每 30 分钟更新` : cloud.loaded ? "云端新游雷达未启用（执行 05 号 SQL）" : "连接云端…"}</span>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,2fr)]">
        <Kpi label="近 7 天发售" value={num(base.week)} color="var(--accent)" />
        <Kpi label="近 30 天发售" value={num(base.fresh)} />
        <Kpi label="未来 30 天定档" value={num(base.soon30)} />
        <Panel className="!py-1" ><Columns height={34} data={base.perDay.map((v, i) => ({ key: String(i), label: i % 7 === 1 ? new Date((t - 29 + i) * 86400000).toISOString().slice(5, 10) : "", value: v, hint: new Date((t - 29 + i) * 86400000).toISOString().slice(0, 10) }))} fmt={(v) => `${v} 款`} /></Panel>
      </div>

      {(tab === "new" || tab === "soon") && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {tab === "new" && <>
              <Seg value={days} onChange={(v) => { setDays(v); setN(30); }} options={[[3, "3 天"], [7, "7 天"], [30, "30 天"], [90, "90 天"]]} />
              <Seg value={sort} onChange={setSort} options={[["hot", "热度"], ["date", "最新"], ["rate", "口碑"]]} />
            </>}
            <button className={`tag border-0 ${cnOnly ? "tag-on" : ""}`} onClick={() => setCn(!cnOnly)}>支持中文</button>
            {base.tags.map(([x, c]) => <button key={x} className={`tag border-0 ${tag === x ? "tag-on" : ""}`} onClick={() => { setTag(tag === x ? 0 : x); setN(30); }}>{data.meta.tags[x]} <span className="num ml-1 opacity-60">{c}</span></button>)}
          </div>
          <Grid desc games={list.slice(0, n)} note={(g) => <>{releaseText(g)}{g.players > 0 ? ` · ${num(g.players)} 在线` : ""}</>} />
          <More total={list.length} shown={Math.min(n, list.length)} onMore={() => setN((x) => x + 30)} />
        </>
      )}
      {tab === "today" && <CloudNew rows={cloud.rows} />}
      {tab === "moves" && <Moves />}
      {tab === "changes" && <ChangesView />}
    </>
  );
}

function CloudNew({ rows }: { rows: ReturnType<typeof useNewGames>["rows"] }) {
  const data = useData();
  const [n, setN] = useState(30);
  if (!rows?.length) return <Empty title="云端还没有新品记录">在 Supabase 执行 05 号 SQL 后，定时任务每 30 分钟抓取一次 Steam 最新发售与热门预告。</Empty>;
  // 时间戳先算一遍：原来在比较函数里 Date.parse，每次比较都解析两次字符串
  const list = rows.map((r) => ({ r, t: Date.parse(r.first_seen) || 0 })).sort((a, b) => b.t - a.t || b.r.release - a.r.release).map((x) => x.r);
  return (
    <>
      <div className="wides">
        {list.slice(0, n).map((r) => { const g = data.byId.get(r.appid); return g && <Card key={r.appid} g={g} desc note={<>发现于 {ago(Date.parse(r.first_seen) / 1000)} · {releaseText(g)}</>} />; })}
      </div>
      <More total={list.length} shown={Math.min(n, list.length)} onMore={() => setN((x) => x + 30)} />
    </>
  );
}

function Moves() {
  const data = useData();
  const [hours, setHours] = useState(24);
  const { ranks, at, loading } = useBoard(hours);
  const prices = useAsync("pm", priceMoves);
  const reviews = useAsync("rm", reviewMoves);
  const list = ranks.filter((r) => r.base > 300 && r.series.length > 2);
  const up = [...list].sort((a, b) => b.change - a.change).slice(0, 12);
  const down = [...list].sort((a, b) => a.change - b.change).slice(0, 12);
  return (
    <>
      <div className="flex items-center gap-2"><Seg value={hours} onChange={setHours} options={[[6, "6 时"], [24, "24 时"], [168, "7 天"]]} /><span className="text-[12.5px] text-faint">{at ? `采样于 ${ago(at)}` : ""}</span></div>
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {([["在线涨幅最大", up], ["在线跌幅最大", down]] as const).map(([title, l]) => (
          <Panel key={title} title={title}>
            {loading ? <Skel h={300} /> : l.map((m, i) => <Line key={m.g.id} rank={i + 1} g={m.g} sub={<span className="num text-mute">{num(m.base)} → {num(m.now)}</span>} right={<span className="flex items-center gap-3"><Spark data={m.series.map((p) => p[1])} width={90} height={26} /><span className="w-16"><Delta v={m.change} /></span></span>} />)}
            {!loading && !l.length && <div className="py-6 text-center text-faint">采样积累中</div>}
          </Panel>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        <Panel title="追踪到的调价">
          {prices.data?.slice(0, 10).map((p) => data.byId.has(p.id) && <Line key={p.id} g={data.byId.get(p.id)!} sub={<span className="text-faint">{dateOf(p.ts)}</span>} right={<span className="num"><s className="text-faint">{yuan(p.prev)}</s> → <b style={{ color: p.now < p.prev ? "var(--up)" : "var(--down)" }}>{yuan(p.now)}</b></span>} />)}
          {!prices.data?.length && <div className="py-6 text-center text-faint">还没有记录到调价</div>}
        </Panel>
        <Panel title="评测增长最快">
          {reviews.data?.slice(0, 10).map((r) => data.byId.has(r.id) && <Line key={r.id} g={data.byId.get(r.id)!} right={<><b className="num text-up">{signed(r.added)}</b><div className="text-[12px] text-faint">{r.days} 天内</div></>} />)}
          {!reviews.data?.length && <div className="py-6 text-center text-faint">需要至少两天的记录</div>}
        </Panel>
      </div>
    </>
  );
}

function ChangesView() {
  const data = useData();
  const changes = useAsync("changes", loadChanges);
  const [kind, setKind] = useState<ChangeKind>("saleStart");
  const c = changes.data;
  const items = (c?.lists[kind] ?? []).map((i) => ({ i, g: data.byId.get(i.i) })).filter((x) => x.g).slice(0, 40);
  const fmt = (v: number) => (kind.startsWith("price") ? yuan(v) : kind.startsWith("rating") ? `${v}%` : num(v));
  if (changes.loading) return <Skel h={200} />;
  if (!c) return <Empty title="还没有增量数据">全库采集运行两次之后，这里会显示新上架、降价等变化。</Empty>;
  return (
    <>
      <div className="text-[12.5px] text-faint">{dateOf(c.from)} → {dateOf(c.to)} 两次全库采集对比</div>
      <div className="flex flex-wrap gap-1.5">{KINDS.map(([k, label]) => <button key={k} className={`tag border-0 ${kind === k ? "tag-on" : ""}`} onClick={() => setKind(k)}>{label} <b className="num ml-1">{c.counts[k] ?? 0}</b></button>)}</div>
      <div className="wides">{items.map(({ i, g }) => <Card key={i.i} g={g!} desc note={i.a != null && i.b != null ? <b className="num text-fg">{fmt(i.a)} → {fmt(i.b)}</b> : undefined} />)}</div>
      {!items.length && <Empty title="这一类没有变化" />}
    </>
  );
}
