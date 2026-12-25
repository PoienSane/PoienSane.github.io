import { useEffect, useMemo, useState } from "react";
import { cn } from "../utils/cn";
import { compare, dateOfDay, exportCSV, go, num, saved, setQuery, toast, toggleCompare, useRoute, yuan } from "../lib/app";
import { F, completeHist, loadAll, loadStaticDetail, today, useData, type Game } from "../lib/data";
import { live, useAsync } from "../lib/supabase";
import { FilterBar, GameList, applyFilters, sortGames, useFilters, type SortKey } from "../components/list";
import { Bars, CalendarHeat, COLORS, HBars, LineChart, Radar, Scatter } from "../components/charts";
import { Empty, GameCard, GameImage, Price, Rating, Section, Tabs } from "../components/ui";
import { Preview, ShareButton } from "../components/Layout";
import { ICalendar, IClose, IDice, IDownload, IInsight, IScatter, ITable, IThumb, IFlame, ICompare, ISpark, IGrid } from "../components/icons";

export function Discover() {
  const data = useData();
  const route = useRoute();
  const f = useFilters();
  const view = route.q.get("view") || "chart";
  const sort = (route.q.get("sort") as SortKey) || "rank";
  const [preview, setPreview] = useState<Game | null>(null);
  const [brush, setBrush] = useState<number[]>([]);
  const [limit, setLimit] = useState(48);
  useEffect(() => setLimit(48), [route.q.toString()]);
  const list = useMemo(() => applyFilters(data.games.filter((g) => g.count >= 50), f).sort((a, b) => b.count - a.count), [data.version, route.q.toString()]);
  const stats = useMemo(() => {
    let rated = 0, total = 0, highlyRated = 0;
    for (const game of list) if (game.pct >= 0) { rated++; total += game.pct; if (game.pct >= 90) highlyRated++; }
    return { average: rated ? Math.round(total / rated) : 0, highlyRated };
  }, [list]);
  const sortedList = useMemo(() => sortGames(list, sort), [list, sort]);
  // 散点抽样：热门全取，长尾等距抽样
  const dots = useMemo(() => {
    const step = Math.max(1, Math.floor(list.length / 900));
    return list.filter((_, i) => i < 150 || i % step === 0).map((g) => {
      // Ratings are integer percentages in Steam's catalogue. Deterministic sub-point spread keeps
      // equal scores from drawing a single opaque stripe without changing the displayed true rating.
      const spread = ((((g.id * 2654435761) >>> 0) / 4294967295) - 0.5) * 1.6;
      const plottedRate = Math.max(30, Math.min(99.9, g.pct + spread));
      return {
        id: g.id, x: plottedRate, y: g.count,
        r: g.players > 0 ? Math.max(3, Math.min(16, Math.log10(g.players + 1) ** 2 / 2)) : 3, color: g.pct >= 90 && g.count < 2000 ? "var(--c2)" : "var(--accent)",
        label: `${g.name} · 好评 ${g.pct}% · ${num(g.count)} 评测${g.players >= 0 ? ` · 在线 ${num(g.players)}` : ""} · ${yuan(g.price)}`,
      };
    });
  }, [list]);
  const dist = Array.from({ length: 10 }, (_, i) => {
    const lo = 50 + i * 5;
    return { label: `${lo}`, value: list.filter((g) => g.pct >= lo && g.pct < lo + (i === 9 ? 6 : 5)).length, on: f.pct === lo, onClick: () => setQuery({ pct: String(lo) }) };
  });
  const lucky = () => {
    const pool = list.filter((g) => g.wilson > 0.8);
    if (!pool.length) return toast("当前条件下没有合适的候选");
    const weights = pool.map((g) => g.wilson ** 4 / Math.log10(g.count + 10));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    setPreview(pool[weights.findIndex((w) => (r -= w) <= 0)] ?? pool[0]);
  };
  const mine = saved.use();
  return (
    <>
      <section className="relative isolate overflow-hidden rounded-2xl border border-line bg-surface p-5 sm:p-7">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 -z-10 size-80 rounded-full bg-accent/15 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute bottom-[-7rem] right-[22%] -z-10 size-64 rounded-full bg-c2/10 blur-3xl" />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <span className="text-[11px] font-semibold uppercase tracking-[.2em] text-accent">PLAYPULSE · DISCOVER</span>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">发现下一款，真正适合你的游戏</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-mute">从 Steam 全库里找高口碑、值得入手或正在升温的作品。分布图会轻微错开相同整数评分，悬停仍显示 Steam 原始好评率。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={lucky}><IDice size={16} />给我一个惊喜</button>
            <button className="btn" onClick={() => { const name = data.meta.tags[f.tag[0]] ?? `方案 ${mine.length + 1}`; saved.set([...mine, { name, hash: location.hash }]); toast("筛选方案已保存"); }}>保存筛选方案</button>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-4">
          {[["当前结果", list.length.toLocaleString()], ["平均好评", `${stats.average}%`], ["高口碑 90%+", stats.highlyRated.toLocaleString()], ["数据覆盖", data.loadingAll ? "全库载入中" : `${data.games.length.toLocaleString()} / ${data.meta.total.toLocaleString()}`]].map(([label, value]) => <div key={label}><div className="text-xs text-faint">{label}</div><div className="mt-1 text-lg font-semibold tabular-nums">{value}</div></div>)}
        </div>
      </section>
      <FilterBar showSearch showDisc />
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-2">
        <span className="mr-auto px-1 text-xs text-mute">{list.length.toLocaleString()} 款符合条件</span>
        {mine.map((s, i) => <span key={i} className="chip !h-[34px]"><a href={s.hash}>{s.name}</a><button aria-label="删除方案" onClick={() => saved.set(mine.filter((_, k) => k !== i))}><IClose size={12} /></button></span>)}
        <div className="flex flex-wrap gap-1">
          <select className="field !h-[30px]" aria-label="游戏排序" value={sort} onChange={(e) => setQuery({ sort: e.target.value })}>
            {[["rank", "默认排序"], ["value", "值得入手"], ["players", "当前在线"], ["count", "评测热度"], ["pct", "Wilson 好评"], ["price", "价格"], ["discount", "折扣"], ["date", "发售时间"]].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <button className="chip" data-on={view === "chart"} onClick={() => setQuery({ view: null })}><IScatter size={14} />分布图</button>
          <button className="chip" data-on={view === "grid"} onClick={() => setQuery({ view: "grid" })}><IGrid size={14} />游戏卡片</button>
          <button className="chip" data-on={view === "list"} onClick={() => setQuery({ view: "list" })}><ITable size={14} />数据表</button>
          <button className="chip" onClick={() => void loadAll()} disabled={data.loadingAll || data.games.length >= data.meta.total}>{data.loadingAll ? "载入中…" : data.games.length >= data.meta.total ? "已加载全库" : "载入全库"}</button>
        </div>
      </div>
      <Section title={`好评率分布 · ${list.length.toLocaleString()} 款`} icon={<IThumb />} info="点击柱子设置最低好评率"><Bars data={dist} height={56} /></Section>
      {view === "chart" ? (
        <Section title="好评率 × 评测数" icon={<IScatter size={16} />} info="纵轴为评测数（对数）。气泡大小代表当前在线，未采集在线数据的用最小气泡。">
          {dots.length ? <Scatter dots={dots} onClick={(id) => setPreview(data.byId.get(id)!)} onBrush={setBrush} /> : <Empty title="没有符合条件的游戏" action={<button className="btn" onClick={() => (location.hash = "/discover")}>放宽筛选</button>} />}
          {brush.length > 0 && (
            <div className="fade mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-mute">框选了 {brush.length} 款：</span>
              {brush.slice(0, 8).map((id) => <button key={id} className="chip" onClick={() => go(`/game/${id}`)}>{data.byId.get(id)?.name}</button>)}
              <button className="btn" onClick={() => { compare.set([...new Set([...compare.get(), ...brush])].slice(0, 4)); toast("已加入对比（最多 4 款）"); }}><ICompare />加入对比</button>
              <button className="icon-btn" aria-label="清除框选" onClick={() => setBrush([])}><IClose /></button>
            </div>
          )}
        </Section>
      ) : view === "grid" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{sortedList.slice(0, limit).map((g) => <GameCard key={g.id} g={g} sub={<span className="text-xs text-mute">潜力 {g.value} · {g.players > 0 ? `${num(g.players)} 在线` : `${num(g.count)} 条评测`}</span>} />)}</div>
          {limit < list.length && <div className="text-center"><button className="btn" onClick={() => setLimit((n) => n + 48)}>再看 48 款</button></div>}
        </>
      ) : <GameList games={sortedList} sort={sort} onSort={(k) => setQuery({ sort: k })} name="discover" onPreview={setPreview} />}
      {preview && <Preview g={preview} close={() => setPreview(null)} />}
    </>
  );
}

export function Compare() {
  const data = useData();
  const route = useRoute();
  const stored = compare.use();
  const fromUrl = (route.q.get("ids") || "").split(",").map(Number).filter(Boolean).slice(0, 4);
  useEffect(() => { if (fromUrl.length) compare.set(fromUrl); else if (stored.length) setQuery({ ids: stored.join(",") }); }, []);
  useEffect(() => { if (stored.length || route.q.has("ids")) setQuery({ ids: stored.join(",") || null }); }, [stored]);
  const games = stored.map((i) => data.byId.get(i)).filter(Boolean) as Game[];
  useEffect(() => { if (games.length < stored.length && data.status === "ready") void loadAll(); }, [data.status, stored.length]);
  const [metric, setMetric] = useState<"rate" | "count">("count");
  const [diff, setDiff] = useState(false);
  const det = useAsync(stored.length ? `cmp${stored.join(",")}` : null, () =>
    Promise.all(stored.map(async (id) => (await loadStaticDetail(id))?.hist ?? (await live<{ hist: [number, number, number][] }>(id, "histogram"))?.hist ?? [])));
  const [q, setQ] = useState("");
  const hits = q ? data.games.filter((g) => g.lower.includes(q.toLowerCase()) && !stored.includes(g.id)).sort((a, b) => b.count - a.count).slice(0, 6) : [];

  const series = games.map((g, i) => ({
    name: g.name,
    data: completeHist(det.data?.[i]).slice(-36).map((r) => [r[0], metric === "count" ? r[1] + r[2] : r[1] + r[2] ? (r[1] / (r[1] + r[2])) * 100 : 0] as [number, number]).filter((p) => p[1] > 0),
  }));
  const axes = ["热度", "口碑", "性价比", "活跃度", "长线"];
  const radar = games.map((g, i) => {
    const h = completeHist(det.data?.[i]);
    const last = h.slice(-3).reduce((a, r) => a + r[1] + r[2], 0) / 3;
    const avg = h.reduce((a, r) => a + r[1] + r[2], 0) / (h.length || 1);
    return { name: g.name, values: [
      g.players > 0 ? Math.min(100, (Math.log10(g.players) / 6) * 100) : Math.min(100, (Math.log10(g.count + 1) / 7) * 100),
      g.wilson * 100, g.value, avg ? Math.min(100, (last / avg) * 60) : 0, g.day ? Math.min(100, ((today() - g.day) / 3650) * 100) : 0,
    ] };
  });
  const rows: [string, (g: Game) => number, (g: Game) => string, "max" | "min" | null][] = [
    ["当前价格", (g) => (g.price < 0 ? Infinity : g.price), (g) => yuan(g.price), "min"],
    ["折扣", (g) => g.discount, (g) => (g.discount ? `-${g.discount}%` : "无"), "max"],
    ["当前在线", (g) => g.players, (g) => num(g.players), "max"],
    ["好评率", (g) => g.pct, (g) => (g.pct < 0 ? "—" : `${g.pct}%`), "max"],
    ["中文区好评", (g) => g.cnPct, (g) => (g.cnPct < 0 ? "—" : `${g.cnPct}%`), "max"],
    ["评测数", (g) => g.count, (g) => num(g.count), "max"],
    ["入手分", (g) => g.value, (g) => String(g.value), "max"],
    ["发售日", (g) => g.day, (g) => dateOfDay(g.day), null],
    ["简体中文", (g) => (g.flags & F.cnUI ? 1 : 0), (g) => (g.flags & F.cnAudio ? "配音+文本" : g.flags & F.cnUI ? "文本" : "无"), null],
    ["手柄", (g) => (g.flags & F.pad ? 1 : 0), (g) => (g.flags & F.pad ? "支持" : "—"), null],
  ];
  const shown = diff ? rows.filter((r) => new Set(games.map(r[2])).size > 1) : rows;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-semibold">游戏对比</h1>
        <div className="flex gap-2"><ShareButton /><button className="btn" disabled={!games.length} onClick={() => exportCSV("compare.csv", [["对比项", ...games.map((g) => g.name)], ...rows.map((r) => [r[0], ...games.map(r[2])])])}><IDownload />导出</button></div></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {games.map((g, i) => (
          <div key={g.id} className="card relative overflow-hidden border-t-2" style={{ borderTopColor: COLORS[i] }}>
            <button className="icon-btn !absolute right-1 top-1 z-10 bg-surface/90" aria-label="移除" onClick={() => toggleCompare(g.id)}><IClose /></button>
            <button className="block w-full text-left" onClick={() => go(`/game/${g.id}`)}><GameImage g={g} className="aspect-[460/215] w-full rounded-none" /><div className="truncate p-2 font-semibold">{g.name}</div></button>
          </div>
        ))}
        {games.length < 4 && (
          <div className="card border-dashed p-3">
            <input className="field w-full" placeholder="添加游戏…" value={q} onFocus={() => void loadAll()} onChange={(e) => setQ(e.target.value)} />
            {hits.map((g) => <button key={g.id} className="mt-1 flex w-full items-center gap-2 rounded p-1 text-left hover:bg-raise" onClick={() => { toggleCompare(g.id); setQ(""); }}><GameImage g={g} className="h-7 w-14" /><span className="truncate text-xs">{g.name}</span></button>)}
          </div>
        )}
      </div>
      {!games.length ? (
        <div className="card"><Empty title="还没有选择游戏" hint="在上方搜索添加，或从任意列表点击对比图标。" action={<button className="btn btn-primary" onClick={() => compare.set(data.meta.concurrent.filter((r) => data.byId.has(r[0])).slice(0, 3).map((r) => r[0]))}>对比当前在线前三</button>} /></div>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Section title="评测走势对比" icon={<IInsight />} extra={<div className="flex gap-1">{([["count", "评测量"], ["rate", "好评率"]] as const).map(([k, l]) => <button key={k} className="chip" data-on={metric === k} onClick={() => setMetric(k)}>{l}</button>)}</div>}>
              <LineChart name="compare" series={series} height={280} format={metric === "rate" ? (v) => `${Math.round(v)}%` : num} />
            </Section>
            <Section title="综合雷达" info="热度：在线对数；口碑：Wilson 下界；性价比：入手分；活跃度：近 3 期评测量相对历史均值；长线：发售年限（10 年封顶）">
              <Radar axes={axes} series={radar} />
              <div className="flex flex-wrap justify-center gap-3 text-xs">{games.map((g, i) => <span key={g.id} className="flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: COLORS[i] }} />{g.name}</span>)}</div>
            </Section>
          </div>
          <Section title="逐项对比" extra={<label className="flex items-center gap-1.5 text-xs text-mute"><input type="checkbox" checked={diff} onChange={(e) => setDiff(e.target.checked)} />只看不同点</label>}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px]">
                <tbody>
                  {shown.map(([label, val, fmt, best]) => {
                    const vals = games.map(val);
                    const top = best === "max" ? Math.max(...vals) : best === "min" ? Math.min(...vals) : null;
                    const max = Math.max(...vals.filter(isFinite), 1);
                    return (
                      <tr key={label} className="border-t border-line">
                        <th className="w-28 py-2 text-left font-normal text-mute">{label}</th>
                        {games.map((g, i) => (
                          <td key={g.id} className={cn("px-2 py-2", games.length > 1 && vals[i] === top && "font-semibold text-accent")}>
                            {fmt(g)}
                            {best && isFinite(vals[i]) && vals[i] > 0 && <span className="mt-1 block h-1 rounded-full" style={{ width: `${(vals[i] / max) * 100}%`, background: COLORS[i] }} />}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}
    </>
  );
}

export function Insights() {
  const data = useData();
  const route = useRoute();
  const tab = route.q.get("tab") || "week";
  const [day, setDay] = useState(today() - 1);
  useEffect(() => { if (tab !== "week") void loadAll(); }, [tab]);
  const d = useMemo(() => {
    const { games, meta, byId } = data;
    const movers = meta.mostPlayed.filter((r) => r[2] > 0 && byId.has(r[0])).map((r) => ({ g: byId.get(r[0])!, d: r[2] - r[1] })).sort((a, b) => b.d - a.d);
    const newest = meta.mostPlayed.filter((r) => r[2] <= 0 && byId.has(r[0])).map((r) => byId.get(r[0])!);
    const t = today();
    const years = Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - 7 + i);
    const tagYear = new Map<number, number[]>();
    for (const g of games) {
      if (!g.day || g.count < 10) continue;
      const i = years.indexOf(new Date(g.day * 86400000).getUTCFullYear());
      if (i < 0) continue;
      for (const tg of g.tags.slice(0, 3)) {
        if (!tagYear.has(tg)) tagYear.set(tg, years.map(() => 0));
        tagYear.get(tg)![i]++;
      }
    }
    const generic = new Set([492, 19, 21, 597, 4182, 599, 9, 122]); // 过宽的通用标签
    const trends = [...tagYear.entries()].filter(([k]) => !generic.has(k)).sort((a, b) => b[1].reduce((x, y) => x + y) - a[1].reduce((x, y) => x + y)).slice(0, 4);
    const rel = games.filter((g) => g.count >= 100 && g.pct >= 0);
    const bands = ([["免费", 0, 0], ["¥1-30", 1, 3000], ["¥30-70", 3001, 7000], ["¥70-150", 7001, 15000], ["¥150+", 15001, 1e9]] as const).map(([label, a, b]) => {
      const l = rel.filter((g) => { const p = g.discount ? g.original : g.price; return p >= a && p <= b; });
      return { label: `${label} · ${l.length} 款`, value: l.length ? l.reduce((s, g) => s + g.pct, 0) / l.length : 0 };
    });
    const gems = games.filter((g) => g.pct >= 95 && g.count >= 200 && g.count <= 2000 && g.day > t - 730).sort((a, b) => b.wilson - a.wilson).slice(0, 12);
    return { movers, newest, years, trends, bands, gems };
  }, [data.version]);
  const onDay = data.games.filter((g) => g.day === day).sort((a, b) => b.count - a.count).slice(0, 14);
  const top = d.movers[0];
  const conc = data.meta.concurrent.filter((r) => data.byId.has(r[0])).slice(0, 10);
  const total10 = conc.reduce((a, r) => a + r[1], 0);

  return (
    <>
      <h1 className="text-xl font-semibold">洞察</h1>
      <Tabs items={[["week", "本周周报"], ["tags", "标签趋势"], ["price", "价格与口碑"], ["calendar", "发售日历"]]} value={tab} onChange={(t) => setQuery({ tab: t })} />
      {tab === "week" && (
        <>
          <article className="card p-5">
            <h2 className="text-2xl font-semibold">{top && top.d > 0 ? `${top.g.name} 本周上升 ${top.d} 位` : "本周榜单格局稳定"}</h2>
            <p className="mt-2 max-w-3xl leading-7 text-mute">当前 Steam 在线 {num(data.meta.site.online)}，其中 {num(data.meta.site.ingame)} 人正在游戏。在线前十的游戏合计 {num(total10)} 人。周榜中有 {d.newest.length} 款新面孔{d.newest[0] ? `，包括《${d.newest[0].name}》` : ""}。</p>
            <div className="mt-4 grid grid-cols-3 gap-4 border-t border-line pt-4">
              {[["在线前十占在线用户", `${Math.round((total10 / (data.meta.site.online || 1)) * 100)}%`], ["新上榜", d.newest.length], ["上升游戏", d.movers.filter((m) => m.d > 0).length]].map(([l, v]) => <div key={l}><div className="text-3xl font-semibold">{v}</div><div className="text-xs text-mute">{l}</div></div>)}
            </div>
          </article>
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="当前在线前十" icon={<IFlame />}>
              <HBars data={conc.map((r) => ({ label: data.byId.get(r[0])!.name, value: r[1], onClick: () => go(`/game/${r[0]}`) }))} />
            </Section>
            <Section title="名次上升最多" icon={<ISpark />}>
              <HBars format={(v) => `+${v}`} data={d.movers.filter((m) => m.d > 0).slice(0, 10).map((m) => ({ label: m.g.name, value: m.d, color: "var(--up)", onClick: () => go(`/game/${m.g.id}`) }))} />
            </Section>
          </div>
          <Section title="被低估的新作" icon={<IThumb />} info="两年内发售、好评 95%+、评测 200–2000">
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {d.gems.map((g) => <button key={g.id} onClick={() => go(`/game/${g.id}`)} className="flex min-w-0 items-center gap-3 rounded-lg p-1.5 text-left hover:bg-raise"><GameImage g={g} className="h-11 w-24" /><span className="min-w-0 flex-1"><span className="block truncate">{g.name}</span><Rating pct={g.pct} count={g.count} /></span><Price g={g} className="text-xs" /></button>)}
            </div>
          </Section>
        </>
      )}
      {tab === "tags" && (
        <Section title="热门玩法标签的年度发售量" icon={<IInsight />} info="统计评测数 10+ 的游戏；每款取前 3 个标签。当年数据尚未完整。点击图例可开关。">
          <LineChart name="tags" zero height={340} series={d.trends.map(([t, v]) => ({ name: data.meta.tags[t] ?? String(t), data: d.years.map((y, i) => [Date.UTC(y, 6, 1) / 1000, v[i]] as [number, number]) }))} />
          <div className="mt-3 flex gap-2"><ShareButton /><button className="btn" onClick={() => exportCSV("tag-trends.csv", [["年份", ...d.trends.map(([t]) => data.meta.tags[t])], ...d.years.map((y, i) => [y, ...d.trends.map((x) => x[1][i])])])}><IDownload />下载数据</button></div>
        </Section>
      )}
      {tab === "price" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="原价区间与平均好评率" icon={<IThumb />} info="评测数 100+ 的游戏"><HBars data={d.bands} format={(v) => `${v.toFixed(1)}%`} /></Section>
          <Section title="历年发售数量" icon={<ICalendar />}>
            <Bars height={200} data={Object.entries(data.meta.yearly).filter(([y]) => +y >= 2010 && +y <= new Date().getFullYear()).map(([y, v]) => ({ label: y, value: v }))} />
          </Section>
        </div>
      )}
      {tab === "calendar" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Section title="近一年发售日历" icon={<ICalendar />} className="self-start"><CalendarHeat data={data.meta.calendar} picked={day} onPick={setDay} /></Section>
          <Section title={`${dateOfDay(day)} 发售 ${data.meta.calendar[day] || 0} 款`}>
            {onDay.map((g) => <button key={g.id} onClick={() => go(`/game/${g.id}`)} className="flex w-full items-center gap-2 border-t border-line py-1.5 text-left hover:bg-raise"><GameImage g={g} className="h-8 w-16" /><span className="min-w-0 flex-1 truncate">{g.name}</span><Price g={g} className="text-xs" /></button>)}
            {!onDay.length && <Empty title={data.loadingAll ? "载入中…" : "当天没有发售记录"} />}
          </Section>
        </div>
      )}
    </>
  );
}
