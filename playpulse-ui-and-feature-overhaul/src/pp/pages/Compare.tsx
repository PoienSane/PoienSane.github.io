"use client";
import { Crown, Download, Plus, Save, Search, Share2, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { appHistory, live, useAsync } from "../lib/cloud";
import { DECK, F, completeHist, deckOf, loadAll, loadStaticDetail, search, useData, type Game } from "../lib/data";
import { MAX_COMPARE, compare, sets } from "../lib/user";
import { cn, dateOfDay, exportCSV, num, setQuery, share, toast, today, useRoute, yuan } from "../lib/util";
import { COLORS, HBars, LineChart, Radar, type Series } from "../components/charts";
import { GameImage, GameRow } from "../components/games";
import { Empty, PageHead, Section, Seg, Skeleton } from "../components/ui";

function Adder() {
  const data = useData();
  const ids = compare.use();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const hits = useMemo(() => search(q, 8).filter((g) => !ids.includes(g.id)), [q, ids, data.version]);
  const add = (g?: Game) => {
    if (!g) return;
    if (ids.length >= MAX_COMPARE) return toast(`最多 ${MAX_COMPARE} 款`);
    compare.set([...ids, g.id]);
    setQ("");
  };
  return (
    <div className="relative">
      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
      <input className="input !h-10 !pl-9" placeholder={`搜索并添加游戏（${ids.length}/${MAX_COMPARE}）`} value={q} onChange={(e) => { setQ(e.target.value); setI(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
          if (e.key === "Enter" && !e.nativeEvent.isComposing) add(hits[i]);
          if (e.key === "Escape") setQ("");
        }} />
      {q && (
        <div className="absolute left-0 right-0 top-11 z-20 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
          {hits.map((g, k) => (
            <button key={g.id} className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left text-[13px]", k === i && "bg-raise")} onMouseEnter={() => setI(k)} onClick={() => add(g)}>
              <GameImage g={g} className="h-8 w-[68px]" /><span className="min-w-0 flex-1 truncate">{g.name}</span><Plus size={14} className="text-faint" />
            </button>
          ))}
          {!hits.length && <p className="px-3 py-3 text-xs text-faint">没有匹配的游戏。<button className="text-accent" onClick={() => void loadAll()}>在全库中查找</button></p>}
        </div>
      )}
    </div>
  );
}

interface Metric {
  label: string;
  value: (g: Game, i: number) => number | null;
  show: (v: number, g: Game) => ReactNode;
  best: "high" | "low";
}

export default function Compare() {
  const data = useData();
  const route = useRoute();
  const ids = compare.use();
  const mySets = sets.use();
  const [align, setAlign] = useState<"date" | "age">("date");
  const [metric, setMetric] = useState<"count" | "rate">("count");
  const [diff, setDiff] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [synced, setSynced] = useState(false);

  // URL ⇄ 对比栏
  useEffect(() => {
    const fromUrl = (route.q.get("ids") || "").split(",").map(Number).filter(Boolean).slice(0, MAX_COMPARE);
    if (fromUrl.length) compare.set(fromUrl);
    setSynced(true);
  }, []);
  useEffect(() => { if (synced) setQuery({ ids: ids.join(",") || null }); }, [ids, synced]);

  const games = ids.map((i) => data.byId.get(i)).filter(Boolean) as Game[];
  useEffect(() => { if (games.length < ids.length && data.status === "ready") void loadAll(); }, [data.status, ids]);

  const det = useAsync(ids.length ? `cmp${ids.join()}` : null, () => Promise.all(ids.map(async (id) => (await loadStaticDetail(id))?.hist ?? (await live<{ hist: [number, number, number][] }>(id, "histogram"))?.hist ?? [])));
  const cloud = useAsync(ids.length ? `cmpcloud${ids.join()}` : null, () => Promise.all(ids.map(appHistory)));
  const hists = games.map((g) => completeHist(det.data?.[ids.indexOf(g.id)]));
  const recentAvg = (i: number) => {
    const h = hists[i].slice(-3);
    return h.length ? h.reduce((a, r) => a + r[1] + r[2], 0) / h.length : null;
  };

  const metrics: Metric[] = [
    { label: "当前价格", value: (g) => (g.price < 0 ? null : g.price), show: (v) => yuan(v), best: "low" },
    { label: "折扣", value: (g) => g.discount, show: (v) => (v ? `-${v}%` : "无"), best: "high" },
    { label: "当前在线", value: (g) => (g.players < 0 ? null : g.players), show: (v) => num(v), best: "high" },
    { label: "评测总数", value: (g) => g.count, show: (v) => num(v), best: "high" },
    { label: "好评率", value: (g) => (g.pct < 0 ? null : g.pct), show: (v) => `${v}%`, best: "high" },
    { label: "中文区好评", value: (g) => (g.cnPct < 0 ? null : g.cnPct), show: (v) => `${v}%`, best: "high" },
    { label: "修正好评 (Wilson)", value: (g) => Math.round(g.wilson * 1000) / 10, show: (v) => `${v}%`, best: "high" },
    { label: "近三月月均评测", value: (_, i) => recentAvg(i), show: (v) => num(Math.round(v)), best: "high" },
    { label: "入手分", value: (g) => g.value, show: (v) => v, best: "high" },
    { label: "每元换评测热度", value: (g) => (g.price > 0 ? g.count / (g.price / 100) : null), show: (v) => num(Math.round(v)), best: "high" },
    { label: "发售日期", value: (g) => g.day || null, show: (v) => dateOfDay(v), best: "high" },
  ];
  const texts: [string, (g: Game) => string][] = [
    ["简体中文", (g) => (g.flags & F.cnAudio ? "文本 + 配音" : g.flags & F.cnUI ? "文本" : "不支持")],
    ["Steam Deck", (g) => DECK[deckOf(g)]],
    ["系统", (g) => [g.flags & F.win && "Win", g.flags & F.mac && "Mac", g.flags & F.linux && "Linux"].filter(Boolean).join(" / ")],
    ["手柄", (g) => (g.flags & F.pad ? "完整支持" : "—")],
  ];

  const bestIndex = (m: Metric) => {
    const vals = games.map((g, i) => m.value(g, i));
    const nums = vals.filter((v): v is number => v != null);
    if (nums.length < 2 || new Set(nums).size < 2) return -1;
    return vals.indexOf(m.best === "high" ? Math.max(...nums) : Math.min(...nums));
  };
  const wins = games.map((_, i) => metrics.filter((m) => m.label !== "发售日期" && bestIndex(m) === i).length);

  const maxOf = (f: (g: Game, i: number) => number) => Math.max(1, ...games.map(f));
  const radar = games.map((g, i) => ({
    name: g.name,
    values: [
      Math.log10(Math.max(1, g.players) + 1) / Math.log10(maxOf((x) => Math.max(1, x.players)) + 1),
      Math.max(0, (g.wilson - 0.4) / 0.6),
      g.price === 0 ? 1 : g.price > 0 ? Math.max(0.05, 1 - g.price / (maxOf((x) => x.price) * 1.15)) : 0,
      Math.log10((recentAvg(i) ?? 0) + 1) / Math.log10(maxOf((_, k) => recentAvg(k) ?? 0) + 1),
      Math.log10(g.count + 1) / Math.log10(maxOf((x) => x.count) + 1),
    ],
  }));

  const reviewSeries: Series[] = games.map((g, i) => {
    const h = align === "age" ? hists[i].slice(0, 36) : hists[i].slice(-36);
    return {
      name: g.name,
      color: COLORS[i],
      data: h.map((r, k) => [align === "age" ? k + 1 : r[0], metric === "count" ? r[1] + r[2] : r[1] + r[2] ? (r[1] / (r[1] + r[2])) * 100 : 0] as [number, number]),
    };
  });
  const playerSeries: Series[] = games.map((g, i) => ({ name: g.name, color: COLORS[i], data: cloud.data?.[ids.indexOf(g.id)]?.players ?? [] })).filter((s) => s.data.length > 1);
  const priceSeries: Series[] = games.map((g, i) => {
    const p = cloud.data?.[ids.indexOf(g.id)]?.price ?? [];
    return { name: g.name, color: COLORS[i], data: p.length ? [...p.map((x) => [x[0], x[1]] as [number, number]), [Math.floor(Date.now() / 1000), Math.max(0, g.price)] as [number, number]] : [] };
  }).filter((s) => s.data.length);

  const common = games.length > 1 ? games[0].tags.filter((t) => games.every((g) => g.tags.includes(t))) : [];
  const winner = (label: string) => {
    const m = metrics.find((x) => x.label === label)!;
    const k = bestIndex(m);
    return k >= 0 ? games[k].name : null;
  };

  const suggestions = useMemo(() => {
    const byTag = (tag: number) => data.games.filter((g) => g.tags.includes(tag) && g.players > 0).sort((a, b) => b.players - a.players).slice(0, 4);
    return [
      { name: "在线榜前四", list: data.meta.concurrent.slice(0, 4).map(([id]) => data.byId.get(id)).filter(Boolean) as Game[] },
      { name: "热门角色扮演", list: byTag(122) },
      { name: "热门策略", list: byTag(9) },
    ].filter((s) => s.list.length > 1);
  }, [data.games.length]);

  return (
    <>
      <PageHead title="对比" sub={`并排比较最多 ${MAX_COMPARE} 款游戏。高亮为该项最优，链接可直接分享。`}>
        {games.length > 0 && (
          <>
            {naming === null ? <button className="btn" onClick={() => setNaming(games.slice(0, 2).map((g) => g.name.slice(0, 8)).join(" vs "))}><Save size={13} />保存对比组</button> : (
              <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (!naming.trim()) return; sets.set((s) => [...s.filter((x) => x.name !== naming.trim()), { name: naming.trim(), ids }]); toast("对比组已保存"); setNaming(null); }}>
                <input autoFocus className="input w-44" value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setNaming(null)} />
                <button className="btn">保存</button>
              </form>
            )}
            <button className="btn" onClick={() => void share()}><Share2 size={13} />分享</button>
            <button className="btn" onClick={() => exportCSV("playpulse-compare.csv", [["指标", ...games.map((g) => g.name)], ...metrics.map((m) => [m.label, ...games.map((g, i) => { const v = m.value(g, i); return v == null ? "" : String(m.show(v, g)); })]), ...texts.map(([l, f]) => [l, ...games.map(f)])])}><Download size={13} />CSV</button>
            <button className="btn" onClick={() => { const before = ids; compare.set([]); toast("已清空", () => compare.set(before)); }}><Trash2 size={13} />清空</button>
          </>
        )}
      </PageHead>

      <Adder />

      {mySets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-faint">已保存</span>
          {mySets.map((s) => (
            <span key={s.name} className="chip">
              <button onClick={() => compare.set(s.ids)}>{s.name}</button>
              <button aria-label={`删除 ${s.name}`} className="text-faint hover:text-bad" onClick={() => { const before = sets.get(); sets.set((x) => x.filter((y) => y.name !== s.name)); toast("已删除对比组", () => sets.set(before)); }}><X size={11} /></button>
            </span>
          ))}
        </div>
      )}

      {!games.length ? (
        <div className="card">
          <Empty title="还没有要对比的游戏" hint="在上方搜索添加，或在任意列表中点击天平图标。也可以从下面的组合开始："
            action={suggestions.map((s) => <button key={s.name} className="btn" onClick={() => compare.set(s.list.map((g) => g.id))}>{s.name}</button>)} />
        </div>
      ) : (
        <>
          <Section extra={<label className="flex items-center gap-1.5 text-xs text-mute"><input type="checkbox" checked={diff} onChange={(e) => setDiff(e.target.checked)} />只看差异项</label>} title="指标对照">
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-[13px]" style={{ minWidth: 100 + games.length * 140 }}>
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 w-[130px] bg-surface max-sm:w-[92px]" />
                    {games.map((g, i) => (
                      <th key={g.id} className="px-2 pb-3 text-left align-top font-normal">
                        <div className="relative">
                          <a href={`#/game/${g.id}`}><GameImage g={g} className="aspect-[460/215] w-full" /></a>
                          <button className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/50 text-white" aria-label="移除" onClick={() => compare.set(ids.filter((x) => x !== g.id))}><X size={12} /></button>
                        </div>
                        <div className="mt-2 flex items-center gap-1.5"><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: COLORS[i] }} /><a href={`#/game/${g.id}`} className="truncate font-medium hover:text-accent">{g.name}</a></div>
                        <div className="mt-0.5 text-[11px] text-faint">{wins[i]} 项领先{wins[i] === Math.max(...wins) && wins[i] > 0 && <Crown size={11} className="ml-1 inline text-[var(--c3)]" />}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {metrics.map((m) => {
                    const vals = games.map((g, i) => m.value(g, i));
                    if (vals.every((v) => v == null) || (diff && new Set(vals).size < 2)) return null;
                    const best = m.label === "发售日期" ? -1 : bestIndex(m);
                    const max = Math.max(0, ...vals.map((v) => v ?? 0));
                    return (
                      <tr key={m.label} className="border-t border-line">
                        <td className="sticky left-0 z-10 bg-surface py-2.5 text-xs text-mute">{m.label}</td>
                        {games.map((g, i) => (
                          <td key={g.id} className="px-2 py-2.5">
                            <span className={cn(best === i && "rounded-md bg-accent/10 px-1.5 py-0.5 font-medium text-accent")}>{vals[i] == null ? <span className="text-faint">—</span> : m.show(vals[i]!, g)}</span>
                            {m.label !== "发售日期" && max > 0 && (
                              <div className="mt-1.5 h-[3px] rounded-full bg-raise"><div className="grow-x h-full rounded-full opacity-70" style={{ width: `${((vals[i] ?? 0) / max) * 100}%`, background: COLORS[i] }} /></div>
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                  {texts.map(([label, f]) => (diff && new Set(games.map(f)).size < 2 ? null : (
                    <tr key={label} className="border-t border-line">
                      <td className="sticky left-0 z-10 bg-surface py-2.5 text-xs text-mute">{label}</td>
                      {games.map((g) => <td key={g.id} className="px-2 py-2.5">{f(g)}</td>)}
                    </tr>
                  )))}
                  <tr className="border-t border-line">
                    <td className="py-2.5 align-top text-xs text-mute">标签</td>
                    {games.map((g) => (
                      <td key={g.id} className="px-2 py-2.5 align-top"><div className="flex flex-wrap gap-1">{g.tags.map((t) => data.meta.tags[t] && <span key={t} className={cn("chip", common.includes(t) && "!border-accent/40 !text-accent")}>{data.meta.tags[t]}</span>)}</div></td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </Section>

          {games.length > 1 && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Section title="综合雷达" info="各维度按本组内最大值归一化。热度=当前在线，活跃=近三月评测，沉淀=评测总量。">
                <Radar size={340} axes={["热度", "口碑", "价格", "活跃", "沉淀"]} series={radar} />
              </Section>
              <Section title="一句话结论">
                <ul className="space-y-3 text-[13px]">
                  {([["最受玩家认可", "修正好评 (Wilson)"], ["现在最热闹", "当前在线"], ["最省钱", "当前价格"], ["近期讨论最多", "近三月月均评测"], ["性价比首选", "入手分"]] as const).map(([q, label]) => (
                    <li key={q} className="flex items-baseline justify-between gap-4 border-b border-line pb-3"><span className="shrink-0 text-mute">{q}</span><span className="truncate font-medium">{winner(label) ?? "持平 / 数据不足"}</span></li>
                  ))}
                  <li className="flex items-baseline justify-between gap-4"><span className="shrink-0 text-mute">共同标签</span><span className="truncate">{common.map((t) => data.meta.tags[t]).filter(Boolean).join("、") || "没有"}</span></li>
                </ul>
              </Section>
            </div>
          )}

          <Section title="评测走势" sub={align === "age" ? "按发售后第 N 个月对齐，比较首发期表现" : "按自然月"}
            extra={<><Seg value={metric} onChange={setMetric} items={[["count", "评测量"], ["rate", "好评率"]]} /><Seg value={align} onChange={setAlign} items={[["date", "按日期"], ["age", "发售对齐"]]} /></>}>
            {det.loading ? <Skeleton h={340} /> : (
              <LineChart key={align + metric} height={340} area={false} name="评测走势" series={reviewSeries} format={metric === "rate" ? (v) => `${v.toFixed(0)}%` : num} normalizable={metric === "count"} xFormat={align === "age" ? (x) => `第 ${x} 月` : undefined} />
            )}
          </Section>

          <div className="grid gap-5 xl:grid-cols-2">
            <Section title="在线人数走势" sub="Supabase 近 30 天采样">
              {cloud.loading ? <Skeleton h={300} /> : playerSeries.length ? <LineChart height={300} ranges normalizable area={false} name="在线对比" series={playerSeries} /> : <Empty title="还没有采样数据" hint="打开详情页的游戏会进入追踪名单。" />}
            </Section>
            <Section title="价格走势" sub="本站记录">
              {cloud.loading ? <Skeleton h={300} /> : priceSeries.length ? <LineChart height={300} step zero area={false} name="价格对比" format={(v) => `¥${(v / 100).toFixed(0)}`} series={priceSeries} /> : <Empty title="还没有价格记录" />}
            </Section>
          </div>

          <Section title="好评与热度">
            <div className="grid gap-8 md:grid-cols-2">
              <HBars format={(v) => `${v}%`} data={games.map((g, i) => ({ key: g.id, label: g.name, value: Math.max(0, g.pct), color: COLORS[i] }))} />
              <HBars data={games.map((g, i) => ({ key: g.id, label: g.name, value: Math.max(0, g.players), color: COLORS[i] }))} />
            </div>
          </Section>

          {games.length < MAX_COMPARE && common.length + (games.length === 1 ? 1 : 0) > 0 && (
            <Section title="可以一起比较" sub="标签相近的热门游戏">
              <div className="-mx-2 grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
                {data.games.filter((x) => !ids.includes(x.id) && (common.length ? common : games[0].tags).filter((t) => x.tags.includes(t)).length >= Math.min(2, common.length || 2) && x.count > 5000).slice(0, 6).map((x) => (
                  <div key={x.id} className="flex items-center gap-1">
                    <div className="min-w-0 flex-1"><GameRow g={x} sub={`${x.pct}% · ${num(x.count)} 评测`} /></div>
                    <button className="icon-btn" aria-label="加入对比" onClick={() => compare.set([...ids, x.id])}><Plus size={15} /></button>
                  </div>
                ))}
              </div>
            </Section>
          )}
          <p className="text-[11px] text-faint">数据截至 {dateOfDay(today())}；价格为国区人民币。</p>
        </>
      )}
    </>
  );
}
