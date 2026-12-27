import { Crown, Download, Plus, Save, Search, Share2, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { appHistory, live, useAsync } from "../lib/cloud";
import { DECK, completeHist, deckOf, loadAll, loadStaticDetail, search, useData, type Game } from "../lib/data";
import { MAX_COMPARE, compare, sets } from "../lib/user";
import { cn, dateOfDay, exportCSV, go, num, share, toast, today, useRoute, yuan } from "../lib/util";
import { HBars, LineChart, Radar, type Series } from "../components/charts";
import { GameImage, Price, Rating } from "../components/games";
import { Empty, PageHead, Section, Seg, Skeleton } from "../components/ui";

function Adder() {
  const data = useData();
  const ids = compare.use();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const hits = useMemo(() => search(q, 8).filter((g) => !ids.includes(g.id)), [q, ids, data.version]);
  const add = (g?: Game) => {
    if (!g) return;
    if (ids.length >= MAX_COMPARE) return toast(`最多 ${MAX_COMPARE} 款`, undefined, "warn");
    compare.set([...ids, g.id]);
    setQ("");
  };
  return (
    <div className="relative max-w-md">
      <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
      <input
        className="input !h-9 !pl-7"
        placeholder={`搜索并添加游戏（${ids.length}/${MAX_COMPARE}）`}
        value={q}
        onChange={(e) => { setQ(e.target.value); setI(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
          if (e.key === "Enter" && !e.nativeEvent.isComposing) add(hits[i]);
          if (e.key === "Escape") setQ("");
        }}
        aria-label="搜索要对比的游戏"
      />
      {q && (
        <div className="absolute left-0 right-0 top-10 z-20 rounded-xl border border-line bg-surface p-1 shadow-pop">
          {hits.map((g, k) => (
            <button key={g.id} className={cn("flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[12.5px]", k === i && "bg-raise")} onMouseEnter={() => setI(k)} onClick={() => add(g)}>
              <GameImage g={g} kind="thumb" className="h-7 w-12" /><span className="min-w-0 flex-1 truncate">{g.name}</span><Plus size={13} className="text-faint" />
            </button>
          ))}
          {!hits.length && (
            <p className="px-2 py-2 text-[12px] text-faint">
              没有匹配的游戏。
              <button className="ml-1 text-accent hover:underline" onClick={() => void loadAll()}>载入全库再搜</button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

interface Metric {
  label: string;
  tip?: string;
  value: (g: Game) => number | null;
  show: (g: Game) => ReactNode;
  best: "high" | "low" | "none";
}

const METRICS: Metric[] = [
  { label: "现价", value: (g) => (g.price < 0 ? null : g.price), show: (g) => <Price g={g} />, best: "low" },
  { label: "原价", value: (g) => (g.original > 0 ? g.original : null), show: (g) => yuan(g.original), best: "none" },
  { label: "折扣", value: (g) => g.discount, show: (g) => (g.discount > 0 ? <span className="text-good">-{g.discount}%</span> : "—"), best: "high" },
  { label: "好评率", value: (g) => (g.pct < 0 ? null : g.pct), show: (g) => <Rating pct={g.pct} count={g.count} showCount={false} />, best: "high" },
  { label: "评测数", value: (g) => g.count, show: (g) => num(g.count), best: "high" },
  { label: "当前在线", value: (g) => (g.players < 0 ? null : g.players), show: (g) => num(g.players), best: "high" },
  { label: "中文区好评", value: (g) => (g.cnCount > 0 ? g.cnPct : null), show: (g) => (g.cnCount > 0 ? `${g.cnPct}%` : "—"), best: "high" },
  { label: "入手分", tip: "口碑 60% + 折扣 25% + 价格门槛 15%", value: (g) => g.value, show: (g) => String(g.value), best: "high" },
  { label: "发售日期", value: (g) => g.day || null, show: (g) => (g.day > today() ? `即将 · ${dateOfDay(g.day)}` : dateOfDay(g.day)), best: "none" },
  { label: "简体中文", value: (g) => (g.flags & 8 ? (g.flags & 16 ? 2 : 1) : 0), show: (g) => (g.flags & 16 ? "配音" : g.flags & 8 ? "界面" : "不支持"), best: "high" },
  { label: "Steam Deck", value: (g) => deckOf(g), show: (g) => DECK[deckOf(g)], best: "high" },
  { label: "平台", value: null as unknown as (g: Game) => number | null, show: (g) => [g.flags & 1 && "Win", g.flags & 2 && "macOS", g.flags & 4 && "Linux"].filter(Boolean).join(" / ") || "—", best: "none" },
];

export default function Compare() {
  const data = useData();
  const route = useRoute();
  const ids = compare.use();
  const mySets = sets.use();
  const [saveName, setSaveName] = useState("");
  const [align, setAlign] = useState<"date" | "age">("date");
  const [metric, setMetric] = useState<"count" | "rate">("count");
  const [diffOnly, setDiffOnly] = useState(false);

  // 支持分享链接：#/compare?ids=730,570
  useEffect(() => {
    const raw = route.q.get("ids");
    if (!raw) return;
    const list = [...new Set(raw.split(",").map(Number).filter((n) => Number.isFinite(n) && n > 0))].slice(0, MAX_COMPARE);
    if (list.length && list.join(",") !== ids.join(",")) compare.set(list);
  }, [route.q.toString()]);
  useEffect(() => {
    if (ids.some((id) => !data.byId.has(id))) void loadAll();
  }, [ids.join(","), data.status]);

  const games = ids.map((id) => data.byId.get(id)).filter(Boolean) as Game[];
  const missing = ids.length - games.length;

  // 云端历史（在线/价格）：选了至少 2 款就自动读取，没配置数据库时安静地为空
  const histories = useAsync(games.length >= 2 ? `cmp-${games.map((g) => g.id).join("-")}` : null, async () => {
    return Promise.all(games.map((g) => appHistory(g.id).catch(() => null)));
  });
  // 评测直方图（静态详情优先，缺失时实时补一次）
  const detHist = useAsync(games.length >= 2 ? `cmpdet-${games.map((g) => g.id).join("-")}` : null, async () => {
    return Promise.all(
      games.map(async (g) => {
        const s = await loadStaticDetail(g.id).catch(() => null);
        if (s?.hist?.length) return s.hist;
        const l = await live<{ hist: [number, number, number][] }>(g.id, "histogram").catch(() => null);
        return l?.hist ?? [];
      }),
    );
  });

  const radar = useMemo(() => {
    if (games.length < 2) return null;
    const maxP = Math.max(...games.map((g) => g.players), 1);
    const maxC = Math.max(...games.map((g) => g.count), 1);
    const axes = ["好评", "评测热度", "当前在线", "折扣", "入手分"];
    return {
      axes,
      series: games.map((g, i) => ({
        name: g.name,
        color: `var(--c${(i % 6) + 1})`,
        values: [
          Math.max(0, g.pct),
          (g.count / maxC) * 100,
          (Math.max(0, g.players) / maxP) * 100,
          g.discount,
          g.value,
        ],
      })),
    };
  }, [games]);

  const shareUrl = `${location.origin}${location.pathname}#/compare?ids=${ids.join(",")}`;

  const bestOf = (m: Metric) => {
    if (!m.value || m.best === "none" || games.length < 2) return null;
    const vals = games.map((g) => m.value(g)).filter((v): v is number => v != null);
    if (vals.length < 2) return null;
    return m.best === "high" ? Math.max(...vals) : Math.min(...vals);
  };
  const winnerName = (label: string) => {
    const m = METRICS.find((x) => x.label === label);
    if (!m?.value) return null;
    const best = bestOf(m);
    if (best == null) return null;
    const hit = games.find((g) => m.value(g) === best);
    return hit?.name ?? null;
  };
  const rowKey = (m: Metric, g: Game) => (m.value ? String(m.value(g)) : [g.flags & 1 ? 1 : 0, g.flags & 2 ? 1 : 0, g.flags & 4 ? 1 : 0].join(""));
  const commonTags = games.length > 1 ? games[0].tags.filter((t) => games.every((g) => g.tags.includes(t))) : [];

  const playerSeries: Series[] = games
    .map((g, i) => ({ name: g.name, color: `var(--c${(i % 6) + 1})`, data: (histories.data?.[i]?.players ?? []) as [number, number][] }))
    .filter((s) => s.data.length > 1);
  const priceSeries: Series[] = games
    .map((g, i) => {
      const p = histories.data?.[i]?.price ?? [];
      const pts = p.map((x) => [x[0], x[1] / 100] as [number, number]);
      if (pts.length && g.price >= 0) pts.push([Math.floor(Date.now() / 1000), g.price / 100]);
      return { name: g.name, color: `var(--c${(i % 6) + 1})`, data: pts };
    })
    .filter((s) => s.data.length > 1);
  const reviewSeries: Series[] = games.map((g, i) => {
    const full = completeHist(detHist.data?.[i] ?? []);
    const h = (align === "age" ? full.slice(0, 36) : full.slice(-36)).filter((r) => r[1] + r[2] > 0);
    return {
      name: g.name,
      color: `var(--c${(i % 6) + 1})`,
      data: h.map((r, k) => [
        align === "age" ? k + 1 : r[0],
        metric === "count" ? r[1] + r[2] : (r[1] / (r[1] + r[2])) * 100,
      ] as [number, number]),
    };
  });
  const hasReview = reviewSeries.some((s) => s.data.length > 1);

  // 可以一起比较：与共同标签相近的热门游戏
  const suggestions = useMemo(() => {
    if (games.length < MAX_COMPARE && games.length >= 1) {
      const poolTags = commonTags.length ? commonTags : games[0].tags;
      return data.games
        .filter((x) => !ids.includes(x.id) && x.count > 5000 && poolTags.filter((t) => x.tags.includes(t)).length >= Math.min(2, poolTags.length || 2))
        .slice(0, 6);
    }
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games.length, ids.join(","), data.games]);

  if (!ids.length) {
    return (
      <>
        <PageHead title="对比" sub="最多同时对比 6 款游戏：价格、口碑、在线、中文支持与入手分一起看。">
          <button className="btn !h-8" onClick={() => void share({ title: "PlayPulse 对比" })}><Share2 size={12} />分享</button>
        </PageHead>
        <Section title="挑游戏开始对比" dense>
          <Adder />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {(() => {
              const pool = data.games.filter((g) => g.count >= 1000).slice(0, 400);
              const pick = [0, 1, 2, 3].map((k) => pool[(k * 97 + today()) % Math.max(1, pool.length)]).filter(Boolean);
              return pick.map((g) => (
                <button key={g.id} className="flex items-center gap-1.5 rounded-lg border border-line px-1.5 py-1 text-[12px] hover:border-accent/50" onClick={() => compare.set([...ids, g.id])}>
                  <GameImage g={g} kind="thumb" className="h-6 w-10" />{g.name}<Plus size={11} className="text-faint" />
                </button>
              ));
            })()}
          </div>
          {mySets.length > 0 && (
            <div className="mt-3 border-t border-line pt-2">
              <div className="mb-1 text-[11.5px] text-mute">我的对比组</div>
              <div className="flex flex-wrap gap-1.5">
                {mySets.map((s) => (
                  <span key={s.name} className="chip !h-7">
                    <button onClick={() => compare.set(s.ids.slice(0, MAX_COMPARE))}>{s.name}（{s.ids.length}）</button>
                    <button aria-label={`删除 ${s.name}`} className="text-faint hover:text-bad" onClick={() => sets.set((l) => l.filter((x) => x.name !== s.name))}><X size={10} /></button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </Section>
        <div className="card"><Empty icon={<Plus size={16} />} title="还没有选择游戏" hint="每个游戏页都有「加入对比」按钮，也可以在游戏库里勾选；对比栏会一直浮在底部。" action={<button className="btn btn-primary" onClick={() => go("/library")}>去游戏库挑</button>} /></div>
      </>
    );
  }

  return (
    <>
      <PageHead title="对比" sub={`${games.length} 款游戏${missing > 0 ? `（另有 ${missing} 款还在载入）` : ""} · 高亮为该行最优`}>
        <label className="flex items-center gap-1.5 text-[12px] text-mute">
          <input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} />只看差异项
        </label>
        <button className="btn !h-8" onClick={() => void share({ title: "PlayPulse 对比" })}><Share2 size={12} />分享对比</button>
        <button
          className="btn !h-8"
          onClick={() => exportCSV("playpulse-compare.csv", [
            ["名称", "AppID", "现价(元)", "原价(元)", "折扣%", "好评%", "评测数", "在线", "发售日", "Steam Deck", "入手分"],
            ...games.map((g) => [g.name, g.id, g.price < 0 ? "" : g.price / 100, g.original / 100, g.discount, g.pct, g.count, g.players, dateOfDay(g.day), DECK[deckOf(g)], g.value]),
          ])}
        >
          <Download size={12} />导出
        </button>
        <button className="btn !h-8" onClick={() => copyShare(shareUrl)}>复制链接</button>
        <button className="btn !h-8 !text-bad" onClick={() => { const before = compare.get(); compare.set([]); toast("已清空对比", () => compare.set(before)); }}><Trash2 size={12} />清空</button>
      </PageHead>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-[12.5px]">
            <thead>
              <tr className="border-b border-line">
                <th className="w-28 px-2 py-2 text-left font-normal text-faint">指标</th>
                {games.map((g) => (
                  <th key={g.id} className="min-w-[150px] px-2 py-1.5 text-left align-top font-normal">
                    <div className="flex items-start gap-1.5">
                      <button className="min-w-0 flex-1 text-left" onClick={() => go(`/game/${g.id}`)}>
                        <GameImage g={g} className="mb-1 aspect-[460/215] w-full max-w-[170px]" />
                        <span className="block truncate text-[13px] font-medium hover:text-accent" title={g.name}>{g.name}</span>
                      </button>
                      <button className="icon-btn !h-6 !w-6" aria-label={`移除 ${g.name}`} onClick={() => compare.set(ids.filter((x) => x !== g.id))}><X size={12} /></button>
                    </div>
                  </th>
                ))}
                {games.length < MAX_COMPARE && <th className="px-2 py-1.5 align-top"><div className="w-[150px]"><Adder /></div></th>}
              </tr>
            </thead>
            <tbody>
              {METRICS.map((m) => {
                if (diffOnly && games.length > 1 && new Set(games.map((g) => rowKey(m, g))).size < 2) return null;
                const best = bestOf(m);
                const max = m.value ? Math.max(0, ...games.map((g) => m.value(g) ?? 0)) : 0;
                return (
                  <tr key={m.label} className="border-b border-line/70 last:border-0">
                    <th className="px-2 py-1 text-left font-normal text-mute" title={m.tip}>{m.label}{m.tip && <span className="ml-1 text-[10px] text-faint">?</span>}</th>
                    {games.map((g) => {
                      const v = m.value ? m.value(g) : null;
                      const hit = best != null && v === best && m.best !== "none";
                      return (
                        <td key={g.id} className={cn("px-2 py-1", hit && "font-medium text-accent")}>
                          <span className="inline-flex items-center gap-1">{m.show(g)}{hit && <Crown size={11} />}</span>
                          {m.best !== "none" && max > 0 && v != null && (
                            <span className="mt-1 block h-[3px] w-16 max-w-full overflow-hidden rounded-full bg-raise">
                              <span className="grow-x block h-full rounded-full opacity-70" style={{ width: `${Math.min(100, (v / max) * 100)}%` }} />
                            </span>
                          )}
                        </td>
                      );
                    })}
                    {games.length < MAX_COMPARE && <td />}
                  </tr>
                );
              })}
              <tr>
                <th className="px-2 py-1.5 text-left font-normal text-mute">操作</th>
                {games.map((g) => (
                  <td key={g.id} className="px-2 py-1.5">
                    <div className="flex flex-wrap gap-1">
                      <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={() => go(`/game/${g.id}`)}>详情</button>
                      <a className="btn !h-7 !px-2 !text-[11.5px]" href={`https://store.steampowered.com/app/${g.id}`} target="_blank" rel="noreferrer">Steam</a>
                    </div>
                  </td>
                ))}
                {games.length < MAX_COMPARE && <td />}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-2.5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <Section title="五维雷达" sub="按当前对比组归一化" dense>
          {radar ? <Radar axes={radar.axes} series={radar.series} size={260} /> : <Skeleton h={200} />}
          <p className="mt-1 text-[11px] text-faint">评测热度与在线按组内最大值归一化，仅用于相对比较。</p>
        </Section>
        <Section title="在线曲线叠加" sub="Supabase 近 30 天采样" dense>
          {histories.loading ? <Skeleton h={200} /> : playerSeries.length ? (
            <LineChart height={220} area={false} ranges name="compare-players" series={playerSeries} />
          ) : (
            <Empty compact title="还没有在线历史" hint="打开任意一款的详情页后，它会进入追踪名单，采样会自动开始；在「数据状态」页可确认数据库是否已初始化。" />
          )}
        </Section>
      </div>

      {games.length > 1 && (
        <div className="grid gap-2.5 lg:grid-cols-2">
          <Section title="一句话结论" dense>
            <ul className="text-[13px]">
              {([["最受玩家认可", "好评率"], ["口碑最稳", "入手分"], ["现在最热闹", "当前在线"], ["最省钱", "现价"], ["折扣最深", "折扣"], ["评测最多", "评测数"]] as const).map(([q, label]) => (
                <li key={q} className="flex items-baseline justify-between gap-4 border-b border-line/70 py-2 last:border-0">
                  <span className="shrink-0 text-mute">{q}</span>
                  <span className="truncate font-medium">{winnerName(label) ?? "持平 / 数据不足"}</span>
                </li>
              ))}
              <li className="flex items-baseline justify-between gap-4 py-2">
                <span className="shrink-0 text-mute">共同标签</span>
                <span className="truncate">{commonTags.map((t) => data.meta.tags[t]).filter(Boolean).join("、") || "没有"}</span>
              </li>
            </ul>
          </Section>
          <Section title="好评与热度" dense>
            <div className="grid gap-4 md:grid-cols-2">
              <HBars format={(v) => `${v}%`} data={games.map((g, i) => ({ key: g.id, label: g.name, value: Math.max(0, g.pct), color: `var(--c${(i % 6) + 1})` }))} />
              <HBars data={games.map((g, i) => ({ key: g.id, label: g.name, value: Math.max(0, g.players), color: `var(--c${(i % 6) + 1})` }))} />
            </div>
          </Section>
        </div>
      )}

      {games.length > 1 && (
        <Section
          title="评测走势"
          sub={align === "age" ? "按发售后第 N 个月对齐，比较首发期表现" : "按自然月（Steam 评测直方图）"}
          dense
          extra={
            <>
              <Seg value={metric} onChange={setMetric} items={[["count", "评测量"], ["rate", "好评率"]]} />
              <Seg value={align} onChange={setAlign} items={[["date", "按日期"], ["age", "发售对齐"]]} />
            </>
          }
        >
          {detHist.loading ? <Skeleton h={260} /> : hasReview ? (
            <LineChart
              key={align + metric}
              height={300}
              area={false}
              name="compare-reviews"
              series={reviewSeries}
              format={metric === "rate" ? (v) => `${v.toFixed(0)}%` : num}
              normalizable={metric === "count"}
              xFormat={align === "age" ? (x) => `第 ${x} 月` : undefined}
            />
          ) : (
            <Empty compact title="暂时拿不到评测走势" hint="这几款的评测直方图还没有缓存到本地，稍后再试或打开任意一款详情页预热。" />
          )}
        </Section>
      )}

      {games.length > 1 && (histories.loading || priceSeries.length > 0) && (
        <Section title="价格走势" sub="本站数据库记录（国区人民币）；当前点为本次爬取价格" dense>
          {histories.loading ? <Skeleton h={220} /> : (
            <LineChart height={240} step zero area={false} name="compare-price" format={(v) => `¥${v.toFixed(0)}`} series={priceSeries} />
          )}
        </Section>
      )}

      {suggestions.length > 0 && (
        <Section title="可以一起比较" sub="标签相近的热门游戏" dense>
          <div className="grid gap-x-3 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
            {suggestions.map((g) => (
              <div key={g.id} className="flex items-center gap-1">
                <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => go(`/game/${g.id}`)}>
                  <GameImage g={g} kind="thumb" className="h-7 w-12 shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] hover:text-accent">{g.name}</span>
                    <span className="block text-[11px] text-faint">{g.pct}% · {num(g.count)} 评测</span>
                  </span>
                </button>
                <button className="icon-btn !h-7 !w-7" aria-label={`把 ${g.name} 加入对比`} onClick={() => compare.set([...ids, g.id])}><Plus size={13} /></button>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="保存 / 载入对比组" dense>
        <div className="flex flex-wrap items-end gap-2">
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              const name = saveName.trim();
              if (!name) return toast("给对比组起个名字", undefined, "warn");
              sets.set((l) => [...l.filter((x) => x.name !== name), { name, ids, at: Date.now() }]);
              setSaveName("");
              toast("对比组已保存");
            }}
          >
            <input className="input !h-8 !w-40" placeholder="给这组起个名字" value={saveName} onChange={(e) => setSaveName(e.target.value)} aria-label="对比组名称" />
            <button className="btn !h-8"><Save size={12} />保存当前</button>
          </form>
          {mySets.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {mySets.map((s) => (
                <span key={s.name} className="chip !h-7">
                  <button onClick={() => compare.set(s.ids.slice(0, MAX_COMPARE))}>{s.name}（{s.ids.length}）</button>
                  <button aria-label={`删除 ${s.name}`} className="text-faint hover:text-bad" onClick={() => sets.set((l) => l.filter((x) => x.name !== s.name))}><X size={10} /></button>
                </span>
              ))}
            </div>
          )}
        </div>
        <p className="mt-2 text-[11px] text-faint">分享链接形如 <code>#/compare?ids={ids.join(",")}</code>，打开后会自动还原这一组对比。</p>
      </Section>

      {games.length === 1 && (
        <div className="card"><Empty compact title="再选一款才能对比" hint="对比至少需要 2 款游戏。" action={<button className="btn btn-primary" onClick={() => go("/library")}>继续挑</button>} /></div>
      )}
      {missing > 0 && (
        <div className="card flex items-center gap-2 px-2.5 py-2 text-[12px] text-mute">
          <span>有 {missing} 款还没在本地目录中找到。</span>
          <button className="btn !h-7 !px-2 !text-[11.5px]" disabled={data.loadingAll} onClick={() => void loadAll()}>{data.loadingAll ? "载入中…" : "载入全库"}</button>
        </div>
      )}
      <p className="text-[11px] text-faint">对比中的价格与好评来自本次爬取快照；在线与价格走势来自数据库采集，缺失时不影响其余指标。</p>
    </>
  );
}

function copyShare(url: string) {
  navigator.clipboard?.writeText(url).then(
    () => toast("链接已复制"),
    () => toast("复制失败，请手动复制地址栏", undefined, "bad"),
  );
}
