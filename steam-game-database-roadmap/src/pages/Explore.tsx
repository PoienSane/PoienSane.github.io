import { Dices, Scale, Search, Share2, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { F, deckOf, loadAll, search, useData, type Game } from "../lib/data";
import { MAX_COMPARE, compare, rememberSearch, searches, watchlist } from "../lib/user";
import { cn, go, median, num, setQuery, share, toast, useRoute, yuan } from "../lib/util";
import { Bars, HBars, LineChart, Scatter, type Dot } from "../components/charts";
import { FilterBar, GameCard, GameList, GameRow, Preview, applyFilters, sortGames, useFilters, type SortKey } from "../components/games";
import { Empty, PageHead, Section, Seg, Stat } from "../components/ui";

const MOODS: [string, Record<string, string>][] = [
  ["高口碑佳作", { pct: "95", min: "1000" }],
  ["30 元以内淘金", { price: "0-30", pct: "90", min: "100" }],
  ["大折扣好评", { disc: "75", pct: "90" }],
  ["Deck 掌机友好", { deck: "v", pct: "85", min: "1000" }],
  ["中文配音沉浸", { cn: "audio", pct: "85", min: "1000" }],
  ["免费开玩", { free: "1", pct: "80", min: "5000" }],
  ["双人同屏", { tag: "3843", pct: "80" }],
  ["剧情驱动", { tag: "1742", pct: "85" }],
];
const CLEAR = { q: null, tag: null, pct: null, min: null, price: null, disc: null, cn: null, deck: null, os: null, free: null, year: null, pad: null, vr: null, sale: null };

// ---------- 选游台 ----------
export function Discover() {
  const data = useData();
  const route = useRoute();
  const f = useFilters();
  const view = (route.q.get("view") as "chart" | "list") || "chart";
  const sort = (route.q.get("sort") as SortKey) || "rank";
  const [brush, setBrush] = useState<number[]>([]);
  const [preview, setPreview] = useState<Game | null>(null);
  const [picks, setPicks] = useState<Game[]>([]);
  const watched = watchlist.use();

  const list = useMemo(() => applyFilters(data.games.filter((g) => g.count >= 50), f).sort((a, b) => b.count - a.count), [data.games, route.q.toString()]);
  const dots = useMemo<Dot[]>(() => {
    const step = Math.max(1, Math.floor(list.length / 700));
    return list
      .filter((_, i) => i < 160 || i % step === 0)
      .slice(0, 800)
      .map((g) => {
        const spread = ((((g.id * 2654435761) >>> 0) / 4294967295) - 0.5) * 1.2;
        return {
          id: g.id,
          x: Math.max(30, Math.min(99.9, g.pct + spread)),
          y: g.count,
          r: g.players > 0 ? Math.max(3, Math.min(14, Math.log10(g.players + 1) ** 2 / 2)) : 3,
          color: g.discount >= 50 ? "var(--c3)" : g.pct >= 90 && g.count < 3000 ? "var(--c2)" : "var(--c1)",
          label: `${g.name} · 好评 ${g.pct}% · ${num(g.count)} 评测 · ${yuan(g.price)}`,
        };
      });
  }, [list]);
  const dist = Array.from({ length: 10 }, (_, i) => {
    const lo = 50 + i * 5;
    return {
      label: `${lo}`,
      value: list.filter((g) => g.pct >= lo && g.pct < lo + (i === 9 ? 6 : 5)).length,
      on: f.pct === lo,
      onClick: () => setQuery({ pct: f.pct === lo ? null : String(lo) }),
    };
  });

  const lucky = () => {
    const skip = new Set(watched.map((w) => w.id));
    const pool = list.filter((g) => g.wilson > 0.75 && !skip.has(g.id));
    if (!pool.length) return toast("当前条件下没有合适的候选，放宽一些筛选试试", undefined, "warn");
    const out = new Set<Game>();
    const weights = pool.map((g) => g.wilson ** 4);
    const total = weights.reduce((a, b) => a + b, 0);
    for (let n = 0; n < 60 && out.size < Math.min(3, pool.length); n++) {
      let r = Math.random() * total;
      out.add(pool[weights.findIndex((w) => (r -= w) <= 0)] ?? pool[0]);
    }
    setPicks([...out]);
  };

  return (
    <>
      <PageHead title="选游台" sub="用条件收窄范围，在图上框选，或者让它替你抽三款。">
        <button className="btn !h-8" onClick={() => void share({ title: "PlayPulse · 选游台" })}><Share2 size={12} />分享条件</button>
        <button className="btn btn-primary !h-8" onClick={lucky}><Dices size={13} />帮我抽 3 款</button>
      </PageHead>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
        {MOODS.map(([label, q]) => {
          const on = Object.entries(q).every(([k, v]) => route.q.get(k) === v);
          return (
            <button key={label} className={cn("btn !h-8 shrink-0 !text-[11.5px]", on && "!border-accent/60 !text-accent")} onClick={() => setQuery({ ...CLEAR, ...(on ? {} : q) })}>
              <Sparkles size={12} />{label}
            </button>
          );
        })}
      </div>
      <FilterBar search disc />
      {picks.length > 0 && (
        <Section
          title="抽到了这几款"
          extra={
            <>
              <button className="btn !h-7 !px-2 !text-[11px]" onClick={lucky}>换一批</button>
              <button className="btn !h-7 !px-2 !text-[11px]" onClick={() => { compare.set(picks.map((p) => p.id).slice(0, MAX_COMPARE)); go("/compare"); }}><Scale size={12} />对比它们</button>
              <button className="icon-btn !h-7 !w-7" aria-label="关闭" onClick={() => setPicks([])}><X size={14} /></button>
            </>
          }
          dense
        >
          <div className="grid gap-2 sm:grid-cols-3">{picks.map((g) => <div key={g.id} className="rise"><GameCard g={g} /></div>)}</div>
        </Section>
      )}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="符合条件" value={list.length.toLocaleString()} sub="款（50+ 评测）" />
        <Stat label="中位好评率" value={list.length ? `${Math.round(median(list.map((g) => g.pct)))}%` : "—"} />
        <Stat label="中位价格" value={list.length ? yuan(Math.round(median(list.filter((g) => g.price >= 0).map((g) => g.price)))) : "—"} />
        <Stat label="打折中" value={num(list.filter((g) => g.discount > 0).length)} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Seg value={view} onChange={(v) => setQuery({ view: v === "chart" ? null : v })} items={[["chart", "气泡图"], ["list", "列表"]]} />
        <span className="text-[11px] text-faint">气泡大小 = 当前在线；黄色为 50%+ 折扣，青色为高分小众</span>
      </div>
      {view === "chart" ? (
        <>
          <Section title="好评率 × 评测数" info="纵轴为对数；按住拖动可框选。框选后可对比或批量查看。" dense>
            <Scatter height={420} dots={dots} onClick={(id) => setPreview(data.byId.get(id) ?? null)} onBrush={setBrush} />
            {brush.length > 0 && (
              <div className="rise mt-2 border-t border-line pt-2">
                <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-mute">
                  框选了 {brush.length} 款
                  <button className="btn !h-7 !px-2 !text-[11px]" onClick={() => { compare.set(brush.slice(0, MAX_COMPARE)); go("/compare"); }}><Scale size={12} />对比前 {Math.min(MAX_COMPARE, brush.length)} 款</button>
                  <button className="btn-ghost !h-7" onClick={() => setBrush([])}><X size={12} />取消框选</button>
                </div>
                <div className="grid max-h-64 gap-x-3 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
                  {brush.slice(0, 60).map((id) => data.byId.get(id)).map((g) => g && <GameRow key={g.id} g={g} sub={`${g.pct}% · ${num(g.count)}`} right={yuan(g.price)} actions />)}
                </div>
              </div>
            )}
          </Section>
          <Section title="好评率分布" info="点击柱子设置最低好评率" dense>
            <Bars height={120} data={dist} />
          </Section>
        </>
      ) : (
        <GameList games={sortGames(list, sort)} sort={sort} onSort={(k) => setQuery({ sort: k === "rank" ? null : k })} name="discover" />
      )}
      <Preview g={preview} close={() => setPreview(null)} />
    </>
  );
}

// ---------- 市场洞察 ----------
export function Insights() {
  const data = useData();
  const [scope, setScope] = useState<"100" | "1000" | "10000">("100");
  const games = useMemo(() => data.games.filter((g) => g.count >= Number(scope)), [data.games, scope]);
  const s = useMemo(() => {
    const year = new Date().getUTCFullYear();
    const years = Array.from({ length: 14 }, (_, i) => year - 13 + i);
    const of = (g: Game) => new Date(g.day * 86400000).getUTCFullYear();
    const byYear = new Map<number, Game[]>(years.map((y) => [y, []]));
    games.forEach((g) => g.day && byYear.get(of(g))?.push(g));
    const bands: [string, number, number][] = [["免费", 0, 0], ["¥1–30", 1, 3000], ["¥31–70", 3001, 7000], ["¥71–150", 7001, 15000], ["¥151–300", 15001, 30000], ["¥300+", 30001, 1e9]];
    const price = bands.map(([label, lo, hi]) => {
      const l = games.filter((g) => g.price >= lo && g.price <= hi);
      return { label, n: l.length, pct: median(l.map((g) => g.pct)), heat: median(l.map((g) => g.count)), value: median(l.map((g) => g.value)) };
    });
    const tier = [
      { label: "好评如潮 95%+", value: games.filter((g) => g.pct >= 95).length },
      { label: "特别好评 80–94%", value: games.filter((g) => g.pct >= 80 && g.pct < 95).length },
      { label: "多半好评 70–79%", value: games.filter((g) => g.pct >= 70 && g.pct < 80).length },
      { label: "褒贬不一 40–69%", value: games.filter((g) => g.pct >= 40 && g.pct < 70).length },
      { label: "差评 <40%", value: games.filter((g) => g.pct >= 0 && g.pct < 40).length },
    ];
    const support = years.map((y) => [y, byYear.get(y)!] as const);
    const rate = (l: Game[], fn: (g: Game) => unknown) => (l.length ? (l.filter(fn).length / l.length) * 100 : 0);
    return {
      price, tier,
      yearN: support.map(([y, l]) => [y, l.length] as [number, number]),
      cn: support.map(([y, l]) => [y, rate(l, (g) => g.flags & F.cnUI)] as [number, number]),
      audio: support.map(([y, l]) => [y, rate(l, (g) => g.flags & F.cnAudio)] as [number, number]),
      deck: support.map(([y, l]) => [y, rate(l, (g) => deckOf(g) >= 2)] as [number, number]),
      rating: support.map(([y, l]) => [y, median(l.map((g) => g.pct))] as [number, number]),
      medPrice: support.map(([y, l]) => [y, median(l.filter((g) => g.price > 0).map((g) => g.original || g.price)) / 100] as [number, number]),
    };
  }, [games]);
  const total = games.length;
  const mono = (d: [number, number][]) => [{ name: "", data: d.length ? d : [] }];

  return (
    <>
      <PageHead title="市场洞察" sub="从热门库里看发售节奏、定价、中文支持与口碑的长期变化（每款游戏只算一次，按发售年份分组）。">
        <Seg value={scope} onChange={setScope} items={[["100", "100+ 评测"], ["1000", "1000+"], ["10000", "1 万+"]]} />
      </PageHead>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="样本" value={num(total)} sub="款游戏" />
        <Stat label="中位好评率" value={`${Math.round(median(games.map((g) => g.pct)))}%`} />
        <Stat label="中位评测数" value={num(Math.round(median(games.map((g) => g.count))))} />
        <Stat label="付费游戏中位价" value={yuan(Math.round(median(games.filter((g) => g.price > 0).map((g) => g.original || g.price))))} sub="按原价计" />
      </div>
      <div className="grid gap-3 xl:grid-cols-2">
        <Section title="价格带与口碑" sub="每个价格区间的中位好评率、评测数与入手分" dense>
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px]">
              <thead className="text-left text-faint">
                <tr><th className="py-1 font-normal">价格带</th><th className="py-1 text-right font-normal">款数</th><th className="py-1 text-right font-normal">中位好评</th><th className="py-1 text-right font-normal">中位评测</th><th className="py-1 text-right font-normal">中位入手分</th></tr>
              </thead>
              <tbody>
                {s.price.map((p) => (
                  <tr key={p.label} className="border-t border-line/70">
                    <td className="py-1">{p.label}</td>
                    <td className="py-1 text-right">{num(p.n)}</td>
                    <td className="py-1 text-right">{p.n ? `${Math.round(p.pct)}%` : "—"}</td>
                    <td className="py-1 text-right">{p.n ? num(Math.round(p.heat)) : "—"}</td>
                    <td className="py-1 text-right">{p.n ? Math.round(p.value) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
        <Section title="好评档位分布" sub="按 Steam 官方档位分组的款数" dense>
          <HBars data={s.tier.map((t) => ({ label: t.label, value: t.value, onClick: () => go(`/library?min=100`) }))} />
        </Section>
        <Section title="每年发售数量" sub="样本库内按发售年份统计" dense>
          <LineChart height={168} series={mono(s.yearN)} name="yearly" />
        </Section>
        <Section title="中文支持率随年份变化" sub="支持简中 / 中文配音的比例（%）" dense>
          <LineChart height={168} name="cn" series={[{ name: "支持简中", data: s.cn }, { name: "含中文配音", data: s.audio, color: "var(--c2)" }]} />
        </Section>
        <Section title="口碑中位数随年份" sub="发售年份 → 中位好评率（%）" dense>
          <LineChart height={168} name="rating" series={mono(s.rating)} />
        </Section>
        <Section title="原价中位数随年份" sub="发售年份 → 中位原价（元）" dense>
          <LineChart height={168} name="price" series={mono(s.medPrice)} />
        </Section>
      </div>
    </>
  );
}

// ---------- 标签 ----------
export function Tags() {
  const data = useData();
  const [sort, setSort] = useState<"count" | "rating" | "players" | "price">("count");
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const stat = new Map<number, { id: number; name: string; n: number; p: number[]; pl: number; price: number[]; disc: number }>();
    for (const g of data.games) {
      for (const t of g.tags.slice(0, 5)) {
        const name = data.meta.tags[t];
        if (!name) continue;
        let s = stat.get(t);
        if (!s) stat.set(t, (s = { id: t, name, n: 0, p: [], pl: 0, price: [], disc: 0 }));
        s.n++;
        if (g.pct >= 0) s.p.push(g.pct);
        s.pl += Math.max(0, g.players);
        if (g.price > 0) s.price.push(g.price);
        if (g.discount > 0) s.disc++;
      }
    }
    const list = [...stat.values()].map((s) => ({
      ...s,
      rating: s.p.length ? median(s.p) : 0,
      med: s.price.length ? median(s.price) : 0,
      saleShare: s.n ? (s.disc / s.n) * 100 : 0,
    }));
    const key = (a: typeof list[number], b: typeof list[number]) =>
      sort === "count" ? b.n - a.n : sort === "rating" ? b.rating - a.rating || b.n - a.n : sort === "players" ? b.pl - a.pl : a.med - b.med;
    return list.sort(key).filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()));
  }, [data.games, data.meta, sort, q]);

  return (
    <>
      <PageHead title="标签" sub="每个标签覆盖多少款游戏、口碑如何、价格中位数与打折比例。点击标签直接筛选游戏库。">
        <Seg value={sort} onChange={setSort} items={[["count", "款数"], ["rating", "口碑"], ["players", "在线"], ["price", "低价"]]} />
      </PageHead>
      <div className="card px-2.5 py-2">
        <label className="relative block max-w-xs">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input className="input !h-8 !pl-7 !text-[12px]" placeholder="搜索标签" value={q} onChange={(e) => setQ(e.target.value)} aria-label="搜索标签" />
        </label>
      </div>
      <Section title={`共 ${rows.length} 个标签`} dense>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[430px] text-[12px]">
            <thead className="text-left text-faint">
              <tr>
                <th className="py-1 font-normal">标签</th>
                <th className="py-1 text-right font-normal">款数</th>
                <th className="py-1 text-right font-normal">中位好评</th>
                <th className="py-1 text-right font-normal">在线合计</th>
                <th className="py-1 text-right font-normal">中位价格</th>
                <th className="py-1 text-right font-normal">打折比例</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 300).map((s) => (
                <tr key={s.id} className="row-hover cursor-pointer border-t border-line/70" onClick={() => go(`/library?tag=${s.id}&sort=pct`)}>
                  <td className="py-1"><span className="hover:text-accent">{s.name}</span></td>
                  <td className="py-1 text-right">{num(s.n)}</td>
                  <td className="py-1 text-right">{s.rating ? `${Math.round(s.rating)}%` : "—"}</td>
                  <td className="py-1 text-right">{num(s.pl)}</td>
                  <td className="py-1 text-right">{s.med ? yuan(Math.round(s.med)) : "—"}</td>
                  <td className="py-1 text-right">{s.saleShare.toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <Empty compact title="没有这个标签" hint="试试更短的关键词。" />}
      </Section>
    </>
  );
}

// ---------- 搜索页（可分享的深链接） ----------
export function SearchPage() {
  const route = useRoute();
  const data = useData();
  const q = route.q.get("q") || "";
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  useEffect(() => { if (q) rememberSearch(q); }, [q]);
  // 输入即搜：停顿 220ms 后把关键词写进 URL（后退键也能回到上一个关键词）
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = text.trim();
      if (next !== q) setQuery({ q: next || null });
    }, 220);
    return () => clearTimeout(timer);
  }, [text]);
  const hits = useMemo(() => (q ? search(q, 60) : []), [q, data.version]);
  const history = searches.use();
  const pool = data.games.length;

  return (
    <>
      <PageHead title="搜索" sub={q ? `“${q}” 找到 ${hits.length} 个结果` : "输入游戏名、拼音首字母或 AppID。结果会优先显示有评测的热门游戏。"}>
        <button className="btn !h-8" onClick={() => void share({ title: `搜索 ${q}` })}><Share2 size={12} />分享</button>
      </PageHead>
      <form className="card flex items-center gap-2 px-2.5 py-2" onSubmit={(e) => { e.preventDefault(); setQuery({ q: text.trim() || null }); }}>
        <Search size={14} className="text-faint" />
        <input autoFocus className="h-8 flex-1 bg-transparent text-[13px] outline-none" placeholder="例如：艾尔登法环 / elden / 黑神话 / 730" value={text} onChange={(e) => setText(e.target.value)} aria-label="搜索游戏" />
        {text && <button type="button" className="icon-btn !h-7 !w-7" aria-label="清空" onClick={() => { setText(""); setQuery({ q: null }); }}><X size={13} /></button>}
        <button className="btn btn-primary !h-8">搜索</button>
      </form>
      {!q ? (
        <>
          {history.length > 0 && (
            <Section title="最近搜索" dense extra={<button className="text-[11px] text-mute hover:text-accent" onClick={() => searches.set([])}>清除</button>}>
              <div className="flex flex-wrap gap-1.5">
                {history.map((h) => <button key={h} className="chip hover:!text-accent" onClick={() => setQuery({ q: h })}>{h}</button>)}
              </div>
            </Section>
          )}
          <Section title="可以试试" dense>
            <div className="flex flex-wrap gap-1.5">
              {["艾尔登法环", "黑神话", "双人成行", "星露谷", "空洞骑士", "文明", "elden ring", "730"].map((k) => (
                <button key={k} className="chip hover:!text-accent" onClick={() => setQuery({ q: k })}>{k}</button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-faint">当前索引 {num(pool)} 款{data.loadedShards < data.meta.shards.length ? "（热门库；" : "（全库）"}{data.loadedShards < data.meta.shards.length && <button className="text-accent hover:underline" onClick={() => void loadAll()}>载入全库以搜索长尾游戏</button>}</p>
          </Section>
        </>
      ) : !hits.length ? (
        <div className="card">
          <Empty
            title="没有找到匹配的游戏"
            hint={data.loadedShards < data.meta.shards.length ? "当前只搜索了热门库。长尾游戏需要先载入全库。" : "换个拼写，或使用英文名 / AppID 试试。"}
            action={
              <>
                {data.loadedShards < data.meta.shards.length && <button className="btn btn-primary" disabled={data.loadingAll} onClick={() => void loadAll()}>{data.loadingAll ? "载入中…" : "载入全库再搜"}</button>}
                <button className="btn" onClick={() => setQuery({ q: null })}>清空</button>
              </>
            }
          />
        </div>
      ) : (
        <Section title={`结果 ${hits.length}`} dense>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {hits.map((g) => <GameCard key={g.id} g={g} />)}
          </div>
        </Section>
      )}
    </>
  );
}
