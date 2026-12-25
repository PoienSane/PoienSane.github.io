"use client";
import { Download, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { clearCache, movers, priceMoves, reviewMoves, useAsync, type Mover } from "../lib/cloud";
import { loadAll, loadChanges, useData, type ChangeItem, type ChangeKind } from "../lib/data";
import { watchlist } from "../lib/user";
import { ago, cn, exportCSV, num, setQuery, signed, timeOf, useRoute, yuan } from "../lib/util";
import { Bars, ChartEmpty, Donut, LineChart, Spark } from "../components/charts";
import { GameRow } from "../components/games";
import { Delta, Empty, PageHead, Section, Seg, Skeleton, Stat, Tabs, useMore } from "../components/ui";

const KINDS: [ChangeKind, string, string][] = [
  ["added", "新收录", "var(--c1)"],
  ["released", "新发售", "var(--c6)"],
  ["priceDown", "降价", "var(--c2)"],
  ["priceUp", "涨价", "var(--c4)"],
  ["saleStart", "开始打折", "var(--c3)"],
  ["saleEnd", "折扣结束", "var(--c5)"],
  ["playersUp", "在线上升", "var(--c2)"],
  ["playersDown", "在线下降", "var(--c4)"],
  ["reviewsUp", "评测激增", "var(--c1)"],
  ["ratingUp", "口碑回升", "var(--c2)"],
  ["ratingDown", "口碑下滑", "var(--c4)"],
];

function describe(k: ChangeKind, x: ChangeItem) {
  const a = x.a ?? 0, b = x.b ?? 0;
  if (k === "priceDown" || k === "priceUp") return { main: `${yuan(a)} → ${yuan(b)}`, delta: <span className={b < a ? "text-good" : "text-bad"}>{signed(Math.round(((b - a) / (a || 1)) * 100), String)}%</span> };
  if (k === "playersUp" || k === "playersDown") return { main: `${num(a)} → ${num(b)}`, delta: <Delta v={b - a} f={num} /> };
  if (k === "reviewsUp") return { main: `${num(b)} 评测`, delta: <span className="text-good">+{num(b - a)}</span> };
  if (k === "ratingUp" || k === "ratingDown") return { main: `${a}% → ${b}%`, delta: <Delta v={b - a} f={(n) => `${n}pt`} /> };
  if (k === "saleStart") return { main: yuan(x.p), delta: <span className="text-good">-{x.d}%</span> };
  if (k === "saleEnd") return { main: yuan(x.p), delta: <span className="text-faint">原 -{a}%</span> };
  return { main: yuan(x.p), delta: <span className="text-faint">{x.pc >= 0 ? `${x.pc}% 好评` : "暂无评测"}</span> };
}

function Crawl() {
  const route = useRoute();
  const data = useData();
  const res = useAsync("changes", loadChanges);
  const watch = watchlist.use();
  const [mine, setMine] = useState(false);
  const [sort, setSort] = useState<"default" | "pop" | "rate">("default");
  const tab = (route.q.get("tab") as ChangeKind) || "priceDown";
  const c = res.data;
  const list = useMemo(() => {
    let l = c?.lists[tab] ?? [];
    if (mine) {
      const ids = new Set(watch.map((w) => w.id));
      l = l.filter((x) => ids.has(x.i));
    }
    if (sort === "pop") l = [...l].sort((a, b) => b.c - a.c);
    if (sort === "rate") l = [...l].sort((a, b) => b.pc - a.pc || b.c - a.c);
    return l;
  }, [c, tab, mine, sort, watch]);
  const more = useMore(list.length, 40, tab + sort + mine);

  if (res.loading) return <><Skeleton h={120} /><Skeleton h={400} /></>;
  if (!c) return <div className="card"><Empty title="还没有增量数据" hint="下一次运行采集脚本后，会自动生成 data/changes.json。" /></div>;

  const down = c.lists.priceDown;
  const buckets = [[0, 10], [10, 25], [25, 40], [40, 55], [55, 70], [70, 101]].map(([lo, hi]) => ({
    label: hi > 100 ? `${lo}%+` : `${lo}–${hi}%`,
    value: down.filter((x) => { const p = ((x.a! - x.b!) / (x.a || 1)) * 100; return p >= lo && p < hi; }).length,
  }));
  const hours = Math.max(1, Math.round((c.to - c.from) / 3600));

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([["目录总量", "total"], ["打折游戏", "onSale"], ["支持简中", "cn"], ["全站在线", "online"]] as const).map(([label, k]) => (
          <Stat key={k} label={label} value={num(c.totals[k][1])} delta={c.totals[k][1] - c.totals[k][0]} sub={`上次 ${num(c.totals[k][0])}`} />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="变化构成" sub={`${timeOf(c.from)} → ${timeOf(c.to)}（${hours} 小时）`}>
          <Donut sub="项变化" data={KINDS.slice(0, 6).map(([k, label, color]) => ({ label, color, value: c.counts[k], onClick: () => setQuery({ tab: k }) }))} />
        </Section>
        <Section title="降价幅度分布" sub="本次降价的游戏按降幅分组">
          <Bars data={buckets} height={220} />
        </Section>
      </div>
      {c.runs.length > 1 && (
        <Section title="历次更新走势" sub="每次采集产生的变化量">
          <LineChart height={240} name="历次增量" series={[
            { name: "新收录", data: c.runs.map((r) => [r.at, r.added]) },
            { name: "降价", data: c.runs.map((r) => [r.at, r.priceDown]) },
            { name: "开始打折", data: c.runs.map((r) => [r.at, r.saleStart]) },
          ]} />
        </Section>
      )}
      <Section>
        <Tabs value={tab} onChange={(v) => setQuery({ tab: v })} items={KINDS.map(([k, label]) => [k, <span key={k}>{label}<span className="ml-1 text-[11px] text-faint">{num(c.counts[k])}</span></span>])} />
        <div className="my-3 flex flex-wrap items-center gap-2">
          <Seg value={sort} onChange={setSort} items={[["default", "按变化"], ["pop", "按热度"], ["rate", "按好评"]]} />
          <button className={cn("btn", mine && "!border-accent/50 !text-accent")} aria-pressed={mine} onClick={() => setMine((v) => !v)}>只看我的收藏</button>
          <button className="btn ml-auto" onClick={() => exportCSV(`playpulse-${tab}.csv`, [["AppID", "名称", "变化前", "变化后", "现价(元)", "折扣%", "好评%", "评测数"], ...list.map((x) => {
            const money = tab === "priceDown" || tab === "priceUp";
            return [x.i, x.n, x.a == null ? "" : money ? x.a / 100 : x.a, x.b == null ? "" : money ? x.b / 100 : x.b, x.p < 0 ? "" : x.p / 100, x.d, x.pc < 0 ? "" : x.pc, x.c];
          })])}><Download size={13} />CSV</button>
        </div>
        {!list.length ? <Empty title={mine ? "收藏的游戏本次没有这类变化" : "本次没有这类变化"} /> : (
          <div className="-mx-2 grid gap-x-4 lg:grid-cols-2">
            {list.slice(0, more.n).map((x) => {
              const d = describe(tab, x);
              return (
                <GameRow key={x.i} g={{ id: x.i, name: x.n, header: x.h }} sub={`${x.c ? `${num(x.c)} 评测` : "暂无评测"}${x.pc >= 0 ? ` · ${x.pc}%` : ""}`}
                  right={<span className="block"><span className="block">{d.main}</span><span className="block text-[11px]">{d.delta}</span></span>} />
              );
            })}
          </div>
        )}
        {!more.done && <div className="mt-3 text-center"><button className="btn" onClick={more.more}>显示更多（共 {list.length}）</button></div>}
        {c.counts[tab] > (c.lists[tab]?.length ?? 0) && <p className="mt-3 text-center text-[11px] text-faint">这一类共 {c.counts[tab].toLocaleString()} 项，此处保留热度最高的 {c.lists[tab].length} 项。</p>}
      </Section>
      {data.status === "ready" && null}
    </>
  );
}

function MoverList({ list }: { list: Mover[] }) {
  const { byId } = useData();
  return (
    <div className="-mx-2">
      {list.map((m, i) => (
        <GameRow key={m.id} index={i} g={byId.get(m.id) ?? { id: m.id, name: `AppID ${m.id}`, header: "" }} sub={`${num(m.base)} → ${num(m.now)}`}
          right={
            <span className="flex items-center gap-3">
              <span className="hidden sm:inline"><Spark data={m.series.map((p) => p[1])} w={72} h={24} /></span>
              <span className={cn("inline-block w-16", m.delta >= 0 ? "text-good" : "text-bad")}>{signed(Math.round(m.ratio * 100), String)}%</span>
            </span>
          } />
      ))}
    </div>
  );
}

function Cloud() {
  const data = useData();
  const [hours, setHours] = useState<"6" | "24" | "72" | "168">("24");
  const [by, setBy] = useState<"ratio" | "delta">("ratio");
  const [tick, setTick] = useState(0);
  const res = useAsync(`movers${hours}-${tick}`, () => movers(Number(hours)));
  const price = useAsync(`pricemoves-${tick}`, priceMoves);
  const review = useAsync(`reviewmoves-${tick}`, reviewMoves);
  const m = res.data;

  useEffect(() => {
    const ids = [...(m?.list.map((x) => x.id) ?? []), ...(price.data?.map((x) => x.id) ?? [])];
    if (data.status === "ready" && ids.some((id) => !data.byId.has(id))) void loadAll();
  }, [m, price.data, data.status]);

  const sorted = useMemo(() => {
    const l = (m?.list ?? []).filter((x) => x.base >= 50);
    const key = (x: Mover) => (by === "ratio" ? x.ratio : x.delta);
    const s = [...l].sort((a, b) => key(b) - key(a));
    return { up: s.filter((x) => x.delta > 0).slice(0, 10), down: s.filter((x) => x.delta < 0).reverse().slice(0, 10) };
  }, [m, by]);

  const total = useMemo(() => {
    // 只统计在每个时间点都有记录的游戏，避免覆盖数变化造成假波动
    const sums = new Map<number, [number, number]>();
    for (const x of m?.list ?? []) for (const [t, v] of x.series) {
      const cur = sums.get(t) ?? [0, 0];
      sums.set(t, [cur[0] + v, cur[1] + 1]);
    }
    const max = Math.max(0, ...[...sums.values()].map((v) => v[1]));
    return [...sums].filter(([, v]) => v[1] >= max * 0.9).map(([t, v]) => [t, v[0]] as [number, number]).sort((a, b) => a[0] - b[0]);
  }, [m]);

  if (res.loading) return <><Skeleton h={120} /><Skeleton h={400} /></>;
  if (!m) return <div className="card"><Empty title="暂时连不上 Supabase" hint="检查网络，或在“数据状态”页查看数据库是否已初始化。" action={<button className="btn" onClick={() => { clearCache(); setTick((t) => t + 1); }}>重试</button>} /></div>;
  const span = m.to && m.from ? Math.max(1, Math.round((m.to - m.from) / 3600)) : 0;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Seg value={hours} onChange={setHours} items={[["6", "6 小时"], ["24", "24 小时"], ["72", "3 天"], ["168", "7 天"]]} />
        <span className="text-xs text-faint">{m.samples.toLocaleString()} 条样本 · {m.list.length} 款 · 实际跨度约 {span} 小时{m.to ? ` · 最新 ${ago(m.to)}` : ""}</span>
        <button className="btn ml-auto" onClick={() => { clearCache(); setTick((t) => t + 1); }}><RefreshCw size={13} />刷新</button>
      </div>
      {!m.list.length ? (
        <div className="card"><Empty title="这个时间段还没有采样" hint="数据库每 30 分钟采集一次在线人数，稍后再来看。" /></div>
      ) : (
        <>
          <Section title="追踪游戏合计在线" info="追踪名单中所有游戏当前在线之和。">
            <LineChart height={260} name="追踪合计在线" series={[{ name: "合计在线", data: total }]} />
          </Section>
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-medium">在线异动</h2>
            <span className="ml-auto"><Seg value={by} onChange={setBy} items={[["ratio", "按幅度"], ["delta", "按人数"]]} /></span>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Section title={<span className="text-good">上升最快</span>}>{sorted.up.length ? <MoverList list={sorted.up} /> : <ChartEmpty height={120} />}</Section>
            <Section title={<span className="text-bad">回落最多</span>}>{sorted.down.length ? <MoverList list={sorted.down} /> : <ChartEmpty height={120} />}</Section>
          </div>
        </>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="云端记录到的价格变动">
          {price.data?.length ? (
            <div className="-mx-2">
              {price.data.slice(0, 12).map((p) => (
                <GameRow key={p.id} g={data.byId.get(p.id) ?? { id: p.id, name: `AppID ${p.id}`, header: "" }} sub={timeOf(p.ts)}
                  right={<span>{yuan(p.prev)} → <span className={p.now < p.prev ? "text-good" : "text-bad"}>{yuan(p.now)}</span></span>} />
              ))}
            </div>
          ) : <Empty title="还没有价格变动" hint="只有价格发生变化时才写入新记录。" />}
        </Section>
        <Section title="评测增长" sub="近 14 天云端日快照">
          {review.data?.length ? (
            <div className="-mx-2">
              {review.data.slice(0, 12).map((r, i) => (
                <GameRow key={r.id} index={i} g={data.byId.get(r.id) ?? { id: r.id, name: `AppID ${r.id}`, header: "" }} sub={`好评 ${r.pct}%${r.dp ? `（${signed(r.dp, String)}）` : ""} · ${r.days} 天`}
                  right={<span className="text-good">{signed(r.added)}</span>} />
              ))}
            </div>
          ) : <Empty title="还需要至少两天的记录" hint="评测快照每天一条，明天起会出现增长排行。" />}
        </Section>
      </div>
    </>
  );
}

export default function Pulse() {
  const route = useRoute();
  const source = route.q.get("source") === "cloud" ? "cloud" : "crawl";
  return (
    <>
      <PageHead title="增量动态" sub="只看变化的部分：每次爬取新增了什么、谁降价了、谁在涨热度。">
        <Seg value={source} onChange={(v) => setQuery({ source: v === "cloud" ? "cloud" : null })} items={[["crawl", "爬取增量"], ["cloud", "云端实时"]]} />
      </PageHead>
      {source === "crawl" ? <Crawl /> : <Cloud />}
    </>
  );
}
