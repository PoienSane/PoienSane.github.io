import { useEffect, useMemo, useState } from "react";
import { PALETTE, Spark, TimeChart } from "../components/charts";
import { Actions, Card, Delta, Grid, Head, Img, Kpi, Line, Live, Panel, Price, Rail, Score, Seg, Shot, Skel, released, releaseText } from "../components/ui";
import { useAsync } from "../lib/cloud";
import { loadCharts } from "../lib/extra";
import { F, loadChanges, loadInfo, useData, type ChangeKind, type Game, type Info } from "../lib/data";
import { useBoard, useSite, type Ranked } from "../lib/hooks";
import { recent, watchlist } from "../lib/user";
import { ago, dateOf, num, today } from "../lib/util";

function Spotlight({ list }: { list: Ranked[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [info, setInfo] = useState<Info | null>(null);
  const [shot, setShot] = useState(-1);
  const data = useData();
  const cur = list[i % list.length];
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => { setI((x) => (x + 1) % list.length); setShot(-1); }, 7000);
    return () => clearTimeout(t);
  }, [i, paused, list.length]);
  // 切换焦点游戏时取消上一次请求的回填，否则上一款的简介/截图会盖到新游戏上
  useEffect(() => {
    setInfo(null);
    if (!cur) return;
    let alive = true;
    void loadInfo(cur.g.id).then((x) => { if (alive) setInfo(x); });
    return () => { alive = false; };
  }, [cur?.g.id]);
  if (!cur) return <Skel h={430} />;
  const g = cur.g;
  const picture = shot >= 0 && info?.shots[shot] ? info.shots[shot] : "";
  return (
    <div className="panel flex min-w-0 flex-col overflow-hidden" onMouseEnter={() => setPaused(true)} onMouseLeave={() => { setPaused(false); setShot(-1); }}>
      <a href={`#/game/${g.id}`} className="on-image relative block min-h-[260px] flex-1 overflow-hidden bg-black text-white sm:min-h-[340px]">
        <div key={g.id} className="fade absolute inset-0">
          {picture ? <Shot src={picture} alt="" small={false} eager className="h-full w-full object-cover" /> : <Img g={g} kind="hero" preferred={info?.hero || undefined} eager className="kenburns h-full w-full" />}
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-3">
          <h1 className="m-0 truncate text-[24px] font-extrabold leading-tight sm:text-[28px]">{g.name}</h1>
          <p className="clamp2 m-0 mt-0.5 max-w-3xl text-[13.5px] text-white/80">{info?.desc}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span><b className="num text-[20px] text-up"><Live value={cur.now} /></b> <span className="text-white/60">在线</span></span>
            <Score g={g} label /><Price g={g} />
            <span className="flex gap-1 max-md:hidden">{g.tags.slice(0, 4).map((t) => data.meta.tags[t] && <span key={t} className="rounded bg-white/15 px-1.5 text-[12.5px]">{data.meta.tags[t]}</span>)}</span>
            <Actions g={g} text />
          </div>
        </div>
      </a>
      {info && info.shots.length > 1 && (
        <div className="hidden auto-cols-fr grid-flow-col gap-1 p-1 sm:grid">
          {info.shots.slice(0, 6).map((s, k) => (
            <button key={s} onMouseEnter={() => setShot(k)} aria-label={`截图 ${k + 1}`} className="aspect-video overflow-hidden rounded border-0 bg-raise p-0" style={{ outline: shot === k ? "2px solid var(--accent)" : "none" }}>
              <Shot src={s} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      <div className="no-bar grid grid-flow-col gap-px overflow-x-auto border-t border-line bg-line" style={{ gridAutoColumns: "minmax(104px,1fr)" }}>
        {list.map((x, n) => (
          <button key={x.g.id} onClick={() => { setI(n); setShot(-1); }} onMouseEnter={() => { setI(n); setShot(-1); }} aria-pressed={n === i % list.length} className="relative border-0 bg-panel p-1" title={x.g.name}>
            <Img g={x.g} className="aspect-[616/353] w-full rounded" />
            {n === i % list.length && <span key={`${i}-${paused}`} className="absolute bottom-0 left-0 h-[2px] w-full bg-accent" style={paused ? undefined : { animation: "progress 7s linear both" }} />}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Home() {
  const data = useData();
  const site = useSite();
  const { ranks, at, loading } = useBoard(24);
  const [newTab, setNewTab] = useState<"new" | "soon" | "gem">("new");
  const t = today();
  const lists = useMemo(() => {
    const g = data.games;
    const top = (f: (x: Game) => boolean, s: (a: Game, b: Game) => number, n: number) => g.filter(f).sort(s).slice(0, n);
    return {
      deals: top((x) => x.discount >= 40 && x.price > 0 && x.count > 3000 && x.pct >= 85, (a, b) => b.wilson * b.discount * Math.log10(b.count) - a.wilson * a.discount * Math.log10(a.count), 12),
      best: top((x) => x.count > 5000, (a, b) => b.wilson - a.wilson, 8),
      fresh: top((x) => released(x) && x.day > t - 30 && x.count >= 20, (a, b) => b.count - a.count, 12),
      gem: top((x) => released(x) && x.count >= 80 && x.count < 1500 && x.pct >= 95 && x.day > t - 365, (a, b) => b.wilson - a.wilson, 12),
      soon: top((x) => !!(x.flags & F.soon) && x.day >= t, (a, b) => a.day - b.day || b.count - a.count, 12),
      upcoming: top((x) => !!(x.flags & F.soon) && x.day >= t && x.day <= t + 30, (a, b) => a.day - b.day, 8),
      discounts: top((x) => x.discount >= 75 && x.count > 20000, (a, b) => b.count - a.count, 8),
      newCount: g.reduce((n, x) => n + (released(x) && x.day > t - 30 ? 1 : 0), 0),
    };
  }, [data.games]);
  const recentIds = recent.use();
  // 这里必须缓存：每次渲染都 .map 出新数组会让下面的 forYou 全表扫描每帧重算
  const recents = useMemo(() => recentIds.map((id) => data.byId.get(id)).filter((x): x is Game => !!x), [recentIds, data.byId]);
  // 按收藏 + 最近浏览的口味（前三个标签的偏好度）推荐，冷启动时不显示
  const own = watchlist.use();
  const forYou = useMemo(() => {
    const seed = [...own.map((w) => data.byId.get(w.id)), ...recents].filter((g): g is Game => !!g);
    if (seed.length < 2) return [];
    const weight = new Map<number, number>();
    seed.forEach((g) => g.tags.slice(0, 3).forEach((t) => weight.set(t, (weight.get(t) ?? 0) + 1)));
    const top = [...weight].sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => x[0]);
    const skip = new Set(seed.map((g) => g.id));
    return data.games
      .filter((g) => !skip.has(g.id) && g.count > 500 && g.pct >= 80 && g.tags.filter((t) => top.includes(t)).length >= 2)
      .sort((a, b) => b.wilson * Math.log10(b.count + 10) - a.wilson * Math.log10(a.count + 10))
      .slice(0, 12);
  }, [own, recents, data.games]);
  const movers = useMemo(() => ranks.filter((m) => m.base > 800 && m.series.length > 2).sort((a, b) => b.change - a.change), [ranks]);
  // 类型入口：一次遍历同时统计款数并挑一张封面，避免 12 次全表扫描
  const genres = useMemo(() => {
    const want = [19, 122, 9, 599, 597, 701, 1662, 3959, 1667, 1695, 4182, 492];
    const counts = new Map<number, number>(want.map((t) => [t, 0]));
    const cover = new Map<number, Game>();
    for (const g of data.games) {
      for (const t of g.tags) {
        if (!counts.has(t)) continue;
        counts.set(t, counts.get(t)! + 1);
        if (!cover.has(t) && g.pct > 75 && g.players > 0) cover.set(t, g);
      }
    }
    return want.map((tag) => ({ tag, g: cover.get(tag), n: counts.get(tag) ?? 0 })).filter((x) => x.g && data.meta.tags[x.tag]);
  }, [data.games]);

  const changes = useAsync("changes", loadChanges);
  const charts = useAsync("charts", loadCharts);
  const sellers = (charts.data?.cn?.rows ?? []).slice(0, 12);
  const wishes = (charts.data?.wishlist ?? []).map(([id]) => data.byId.get(id)).filter((x): x is Game => !!x).slice(0, 12);
  const ch = changes.data;
  const KINDS: [ChangeKind, string][] = [["saleStart", "开始打折"], ["priceDown", "降价"], ["released", "新发售"], ["reviewsUp", "评测猛增"], ["playersUp", "人气上升"]];
  const inc = useMemo(() => KINDS.map(([k, label]) => ({ k, label, n: ch?.counts[k] ?? 0 })).filter((x) => x.n > 0), [ch]);
  const top = ranks.slice(0, 6);
  const online = site.data?.online ?? data.meta.site.series;
  const full = (v: number) => v.toLocaleString("zh-CN");

  return (
    <>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Steam 当前在线" value={<Live value={site.data?.now ?? data.meta.site.online} fmt={full} />} color="var(--up)" sub="每分钟刷新" chart={<Spark data={online.slice(-48).map((p) => p[1])} width={80} height={32} />} />
        <Kpi label="游戏中人数" value={<Live value={site.data?.playing ?? data.meta.site.ingame} fmt={full} />} sub="正在运行游戏的账号" />
        <Kpi label="目录游戏总数" value={<Live value={data.games.length} fmt={full} />} sub={data.loadedShards < data.meta.shards.length ? `加载中，共 ${full(data.meta.total)}` : <a href="#/library">全部可搜索、筛选 →</a>} />
        <Kpi label="近 30 天新发售" value={full(lists.newCount)} sub={<a href="#/new">新游雷达 →</a>} color="var(--accent)" />
        <Kpi label="正在打折" value={full(data.meta.onSale)} sub={<a href="#/deals">去特惠页 →</a>} />
        <Kpi label="支持中文" value={full(data.meta.cn)} sub={`占目录 ${((data.meta.cn / (data.meta.total || 1)) * 100).toFixed(1)}%`} />
      </div>

      {inc.length > 0 && ch && (
        <div className="panel flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1.5 text-[12.5px]">
          <b className="text-accent">采集增量</b>
          <span className="text-faint">{dateOf(ch.from)} → {dateOf(ch.to)}</span>
          {inc.map(({ k, label, n }) => (
            <a key={k} href={`#/new?tab=changes`} className="tag border-0">{label} <b className="num ml-1 text-fg">{num(n)}</b></a>
          ))}
          <a className="ml-auto text-accent hover:underline" href="#/new?tab=changes">全部变化 →</a>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-[minmax(0,1fr)_510px]">
        <Spotlight list={ranks.slice(0, 7)} />
        <Panel title={<span className="flex items-center gap-2"><i className="live-dot" />实时在线前 10</span>} extra={<>{at ? <span>采样于 {ago(at)}</span> : loading ? (ranks.length ? "热榜快照" : "连接中…") : "热榜快照"}<a className="text-accent" href="#/rank">完整榜单 →</a></>}>
          <div className="flex flex-1 flex-col justify-between">
            {ranks.slice(0, 10).map((r, i) => (
              <Line key={r.g.id} rank={i + 1} g={r.g} sub={<><span className="text-faint">峰值 <span className="num">{num(r.peak)}</span></span>{r.series.length > 1 && <Delta v={r.change} />}</>}
                right={<div className="flex items-center gap-2">{r.series.length > 2 && <Spark data={r.series.map((p) => p[1])} width={54} height={26} />}<b className="num w-[62px] text-[15px]"><Live value={r.now} /></b></div>} />
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
        <Panel title="全站在线 · 近几天" extra="北京时间">
          {online.length > 1 ? <TimeChart area zero={false} height={210} series={[{ name: "在线用户", color: PALETTE[0], data: online }]} /> : <Skel h={210} />}
        </Panel>
        <Panel title="头部游戏在线走势 · 24 小时">
          {ranks.some((r) => r.series.length > 1) ? <TimeChart height={190} series={top.map((r, k) => ({ name: r.g.name, color: PALETTE[k], data: r.series }))} /> : <div className="grid h-[210px] place-items-center text-faint">{loading ? "正在读取云端采样…" : "云端采样积累中"}</div>}
        </Panel>
        <Panel title="24 小时涨幅榜" extra={<a href="#/rank?board=rising">更多 →</a>}>
          {movers.slice(0, 5).map((m, i) => (
            <Line key={m.g.id} rank={i + 1} g={m.g} sub={<span className="num text-mute">{num(m.base)} → {num(m.now)}</span>} right={<Delta v={m.change} />} />
          ))}
          {!movers.length && <div className="grid flex-1 place-items-center text-faint">{loading ? "读取中…" : "采样满一段时间后显示"}</div>}
        </Panel>
      </div>

      {sellers.length > 0 && (
        <>
          <Head title="本周热销 · 国区" more="/charts" />
          <Rail min={216}>
            {sellers.map(([id, rank, last, weeks, name]) => {
              const g = data.byId.get(id);
              if (!g) return <a key={id} href={`#/game/${id}`} className="card justify-center p-3 text-center text-mute">#{rank} {name}</a>;
              return <Card key={id} g={g} rank={rank} note={!last ? (weeks > 1 ? "本周回榜" : "本周新上榜") : last === rank ? `连续 ${weeks} 周 · 名次持平` : `较上周 ${last > rank ? "▲" : "▼"}${Math.abs(last - rank)} · 连续 ${weeks} 周`} />;
            })}
          </Rail>
        </>
      )}
      {wishes.length > 0 && (
        <>
          <Head title="万众期待" more="/charts?tab=wishlist" />
          <Rail min={216}>{wishes.map((g, i) => <Card key={g.id} g={g} rank={i + 1} note={releaseText(g)} />)}</Rail>
        </>
      )}

      <Head title="新游雷达" more="/new">
        <Seg value={newTab} onChange={setNewTab} options={[["new", "近期热门新作"], ["soon", "即将发售"], ["gem", "冷门佳作"]]} />
      </Head>
      <Grid desc games={newTab === "new" ? lists.fresh : newTab === "gem" ? lists.gem : lists.soon} note={newTab === "soon" ? releaseText : undefined} />

      <Head title="好评大作正在打折" more="/deals" />
      <Grid desc games={lists.deals} />

      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-3">
        <Panel title="口碑殿堂" extra={<a href="#/rank?board=rated">更多 →</a>}>
          {lists.best.map((g, i) => <Line key={g.id} rank={i + 1} g={g} />)}
        </Panel>
        <Panel title="骨折大作（75% 起）" extra={<a href="#/deals">更多 →</a>}>
          {lists.discounts.map((g, i) => <Line key={g.id} rank={i + 1} g={g} />)}
        </Panel>
        <Panel title="30 天内发售日历" extra={<a href="#/new?tab=soon">更多 →</a>}>
          {lists.upcoming.map((g) => <Line key={g.id} g={g} sub={<span className="text-mute">{releaseText(g)} · 还有 {g.day - t} 天</span>} />)}
          {!lists.upcoming.length && <div className="py-6 text-center text-faint">暂无带确切日期的条目</div>}
        </Panel>
      </div>

      <Head title="按类型逛" />
      <div className="grid grid-cols-3 gap-2 md:grid-cols-4 xl:grid-cols-6">
        {genres.map(({ tag, g, n }) => (
          <a key={tag} href={`#/library?tags=${tag}`} className="group relative h-[84px] overflow-hidden rounded-lg text-white">
            <Img g={g!} className="h-full w-full transition duration-500 group-hover:scale-110" />
            <span className="absolute inset-0 bg-gradient-to-r from-black/85 to-black/20" />
            <span className="absolute bottom-1.5 left-2.5"><b className="block text-[16px]">{data.meta.tags[tag]}</b><span className="num text-[12.5px] text-white/70">{num(n)} 款</span></span>
          </a>
        ))}
      </div>

      {forYou.length > 0 && (
        <>
          <Head title="按你的口味推荐" more="/shelf">
            <span className="text-[12.5px] text-faint">来自收藏与最近浏览的标签偏好</span>
          </Head>
          <Rail>{forYou.slice(0, 10).map((g) => <Card key={g.id} g={g} />)}</Rail>
        </>
      )}

      {recents.length > 0 && (<><Head title="最近浏览" /><div className="wides">{recents.slice(0, 6).map((g) => <Card key={g.id} g={g} />)}</div></>)}
    </>
  );
}
