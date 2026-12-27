import { useMemo, useState } from "react";
import { Columns, Donut, HBars, Heat, PALETTE, TimeChart, Treemap, type Pt } from "../components/charts";
import { Kpi, Panel, Seg, released } from "../components/ui";
import TagGalaxy from "../components/TagGalaxy";
import { F, deckOf, loadDevs, useData, yearOf, type Game } from "../lib/data";
import { useAsync } from "../lib/cloud";
import { go, median, num, setQuery, today, useRoute } from "../lib/util";

export default function Insights() {
  const data = useData();
  const route = useRoute();
  const tag = Number(route.q.get("tag") ?? 0);
  const [devSort, setDevSort] = useState<"reviews" | "games" | "rating">("reviews");
  const [focus, setFocus] = useState(tag);
  const devs = useAsync<Record<string, number[]>>("devs", loadDevs);
  const games = useMemo(() => (tag ? data.games.filter((g) => g.tags.includes(tag)) : data.games), [data.games, tag]);

  const stats = useMemo(() => {
    const thisYear = new Date().getUTCFullYear();
    const years = Array.from({ length: thisYear - 2009 }, (_, i) => 2010 + i);
    const per = new Map(years.map((y) => [y, { n: 0, free: 0, cn: 0, prices: [] as number[], win: 0, mac: 0, linux: 0, hit: 0 }]));
    const t = today();
    const cal = new Map<number, number>();
    const priceBins = [0, 1, 1000, 2000, 3000, 5000, 7000, 10000, 15000, 20000, 30000];
    const price = priceBins.map(() => 0);
    const score = Array(20).fill(0) as number[];
    const vol = [0, 1, 10, 50, 100, 500, 1000, 5000, 10000, 50000, 100000];
    const volume = vol.map(() => 0);
    // 价格带 × 好评档：看哪个价位口碑更稳
    const PB = [0, 1, 3000, 7000, 15000, 25000];
    const matrix = Array.from({ length: 6 }, () => Array(6).fill(0) as number[]);
    const deck = [0, 0, 0, 0];
    let out = 0, noReview = 0, soon = 0, reviews = 0;
    const paid: number[] = [];
    for (const g of games) {
      if (g.flags & F.soon) soon++;
      reviews += g.count;
      const y = per.get(yearOf(g));
      if (released(g)) {
        out++;
        if (g.count < 10) noReview++;
        if (y) {
          y.n++;
          if (g.price === 0) y.free++; else if (g.price > 0) y.prices.push(g.original || g.price);
          if (g.flags & F.cnUI) y.cn++;
          if (g.flags & F.win) y.win++;
          if (g.flags & F.mac) y.mac++;
          if (g.flags & F.linux) y.linux++;
          if (g.count >= 1000) y.hit++;
        }
        if (g.day > t - 364) cal.set(g.day, (cal.get(g.day) ?? 0) + 1);
      }
      if (g.price >= 0) { let i = priceBins.length - 1; while (g.price < priceBins[i]) i--; price[i]++; if (g.price > 0) paid.push(g.price); }
      if (g.count >= 10 && g.pct >= 0) score[Math.min(19, Math.floor(g.pct / 5))]++;
      if (g.price >= 0 && g.count >= 50 && g.pct >= 0) {
        let p = PB.length - 1; while (g.price < PB[p]) p--;
        matrix[g.pct >= 95 ? 0 : g.pct >= 90 ? 1 : g.pct >= 80 ? 2 : g.pct >= 70 ? 3 : g.pct >= 40 ? 4 : 5][p]++;
      }
      let v = vol.length - 1; while (g.count < vol[v]) v--; volume[v]++;
      deck[deckOf(g)]++;
    }
    return { matrix, years, per, cal, price, priceBins, score, volume, vol, deck, out, noReview, soon, reviews, medPrice: median(paid) };
  }, [games]);

  const tagStats = useMemo(() => {
    const m = new Map<number, { n: number; pcts: number[]; rev: number }>();
    for (const g of data.games) for (const t of g.tags) {
      let e = m.get(t);
      if (!e) m.set(t, (e = { n: 0, pcts: [], rev: 0 }));
      e.n++; e.rev += g.count;
      if (g.count >= 50) e.pcts.push(g.pct);
    }
    return [...m].filter(([t, e]) => data.meta.tags[t] && e.pcts.length >= 30).map(([t, e]) => ({ t, n: e.n, rev: e.rev, pct: median(e.pcts) })).sort((a, b) => b.n - a.n);
  }, [data.games]);

  const devStats = useMemo(() => {
    if (!devs.data) return [];
    const out: { name: string; games: number; reviews: number; rating: number; top: number }[] = [];
    for (const [name, ids] of Object.entries(devs.data)) {
      let reviews = 0, ratedReviews = 0, positive = 0, best: Game | undefined;
      for (const id of ids) {
        const g = data.byId.get(id);
        if (!g || (tag && !g.tags.includes(tag))) continue;
        reviews += g.count;
        if (g.count > 0 && g.pct >= 0) { ratedReviews += g.count; positive += (g.count * g.pct) / 100; }
        if (!best || g.count > best.count) best = g;
      }
      if (best && reviews >= 5000) out.push({ name, games: ids.length, reviews, rating: ratedReviews ? Math.round((positive / ratedReviews) * 100) : 0, top: best.id });
    }
    return out.sort((a, b) => b[devSort] - a[devSort] || b.reviews - a.reviews).slice(0, 20);
  }, [devs.data, data.games, devSort, tag]);

  const yr = (f: (v: NonNullable<ReturnType<typeof stats.per.get>>) => number) => stats.years.map((y) => ({ key: String(y), label: `${y % 100}`, value: f(stats.per.get(y)!) }));
  const line = (f: (v: NonNullable<ReturnType<typeof stats.per.get>>) => number): Pt[] => stats.years.filter((y) => stats.per.get(y)!.n > 5).map((y) => [Date.UTC(y, 6, 1) / 1000, f(stats.per.get(y)!)]);
  const t = today();
  const start = t - 363 - ((new Date((t - 363) * 86400000).getUTCDay() + 6) % 7);
  const yen = (c: number) => (c === 0 ? "免费" : c === 1 ? "<10" : `${c / 100}`);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="page-title">数据洞察</h1>
        <span className="text-mute">基于 {num(games.length)} 款游戏实时计算</span>
        <select className="input ml-auto" value={tag} onChange={(e) => setQuery({ tag: e.target.value })} aria-label="按类型查看">
          <option value={0}>全部类型</option>
          {tagStats.map((s) => <option key={s.t} value={s.t}>{data.meta.tags[s.t]}（{num(s.n)}）</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <Kpi label="游戏总数" value={games.length.toLocaleString("zh-CN")} />
        <Kpi label="累计评测" value={num(stats.reviews)} />
        <Kpi label="付费游戏中位价" value={stats.medPrice > 0 ? `¥${(stats.medPrice / 100).toFixed(0)}` : "暂无"} sub={stats.medPrice > 0 ? "按当前已知价格统计" : "当前筛选下没有可比的付费价格"} />
        <Kpi label="不足 10 评测" value={`${((stats.noReview / (stats.out || 1)) * 100).toFixed(0)}%`} sub="已发售作品中" color="var(--down)" />
        <Kpi label="待发售" value={num(stats.soon)} />
      </div>

      <Panel title="类型星图" extra="供给 × 口碑 × 热度">
        <TagGalaxy stats={tagStats} selected={focus || tag} onSelect={setFocus} onApply={(t) => { setFocus(t); setQuery({ tag: t }); scrollTo({ top: 0, behavior: "smooth" }); }} />
      </Panel>

      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="类型版图" extra="面积 = 游戏数 · 绿色口碑高、红色偏低 · 点击按类型重算">
          <Treemap height={330} onPick={(c) => setQuery({ tag: c.key })} data={tagStats.slice(0, 40).map((s) => ({ key: String(s.t), label: data.meta.tags[s.t], value: s.n, sub: `${num(s.n)} 款 · 中位 ${Math.round(s.pct)}%`, color: `hsl(${Math.max(0, Math.min(1, (s.pct - 66) / 20)) * 135} 48% 33%)` }))} />
        </Panel>
        <Panel title="价格带 × 好评档" extra="≥50 评测 · 每列内占比">
          <div className="grid flex-1 gap-1 text-[12.5px]" style={{ gridTemplateColumns: "48px repeat(6,minmax(0,1fr))", gridTemplateRows: "auto repeat(6,minmax(34px,1fr))" }}>
            <span />{["免费", "<¥30", "¥30+", "¥70+", "¥150+", "¥250+"].map((x) => <span key={x} className="text-center text-faint">{x}</span>)}
            {["95%+", "90%+", "80%+", "70%+", "40%+", "<40%"].map((row, r) => [
              <span key={row} className="self-center text-faint">{row}</span>,
              ...stats.matrix[r].map((v, c) => {
                const col = stats.matrix.reduce((a, m) => a + m[c], 0) || 1;
                return <span key={`${r}-${c}`} className="num grid place-items-center rounded" title={`${num(v)} 款`} style={{ background: `color-mix(in srgb, var(--accent) ${Math.min(85, (v / col) * 190)}%, var(--raise))` }}>{((v / col) * 100).toFixed(0)}%</span>;
              }),
            ])}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
        <Panel title="每年发售数量"><Columns data={yr((v) => v.n)} onPick={(b) => go(`/library?year=${b.key}${tag ? `&tags=${tag}` : ""}`)} /></Panel>
        <Panel title="每年出圈作品（评测 ≥1000）"><Columns color="var(--up)" data={yr((v) => v.hit)} /></Panel>
        <Panel title="中文支持率与免费占比" extra="按发售年份">
          <TimeChart height={200} max={100} fmt={(v) => `${v.toFixed(0)}%`} series={[{ name: "支持中文", color: PALETTE[0], data: line((v) => (v.cn / v.n) * 100) }, { name: "免费", color: PALETTE[1], data: line((v) => (v.free / v.n) * 100) }]} />
        </Panel>
        <Panel title="付费游戏中位原价" extra="按发售年份（元）">
          <TimeChart height={200} area fmt={(v) => `¥${v.toFixed(0)}`} series={[{ name: "中位价", color: PALETTE[2], data: line((v) => median(v.prices) / 100) }]} />
        </Panel>
        <Panel title="价格分布" extra="元"><Columns data={stats.price.map((v, i) => ({ label: yen(stats.priceBins[i]), value: v }))} /></Panel>
        <Panel title="好评率分布" extra="≥10 评测"><Columns color="var(--up)" data={stats.score.map((v, i) => ({ label: `${i * 5}%`, value: v }))} /></Panel>
        <Panel title="评测数量分布" extra="长尾有多长"><Columns color={PALETTE[4]} data={stats.volume.map((v, i) => ({ label: `${num(stats.vol[i])}`, value: v, hint: "评测数起点" }))} /></Panel>
        <Panel title="平台支持率" extra="按发售年份">
          <TimeChart height={180} max={100} fmt={(v) => `${v.toFixed(0)}%`} series={[{ name: "Windows", color: PALETTE[1], data: line((v) => (v.win / v.n) * 100) }, { name: "macOS", color: PALETTE[4], data: line((v) => (v.mac / v.n) * 100) }, { name: "Linux", color: PALETTE[0], data: line((v) => (v.linux / v.n) * 100) }]} />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="近一年发售日历" extra="颜色越亮当天上架越多">
          <Heat size={11} cols={53} colLabel={(c) => { const d = new Date((start + c * 7) * 86400000); return d.getUTCDate() <= 7 ? `${d.getUTCMonth() + 1}月` : ""; }} rowLabels={["一", "", "三", "", "五", "", "日"]} cells={[...stats.cal].filter(([d]) => d >= start && d <= t).map(([d, v]) => ({ r: (d - start) % 7, c: Math.floor((d - start) / 7), v, title: `${new Date(d * 86400000).toISOString().slice(0, 10)}：${v} 款` }))} />
        </Panel>
        <Panel title="Steam Deck 兼容性"><Donut data={[{ label: "已验证", value: stats.deck[3], color: "var(--up)" }, { label: "可运行", value: stats.deck[2], color: "var(--accent)" }, { label: "不支持", value: stats.deck[1], color: "var(--down)" }, { label: "未测试", value: stats.deck[0], color: "var(--line)" }]} /></Panel>
      </div>

      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-3">
        <Panel title="数量最多的类型"><HBars data={tagStats.slice(0, 20).map((s) => ({ key: String(s.t), label: data.meta.tags[s.t], value: s.n }))} onPick={(b) => setQuery({ tag: b.key! })} /></Panel>
        <Panel title="口碑最好的类型" extra="中位好评"><HBars color="var(--up)" fmt={(v) => `${v.toFixed(0)}%`} data={[...tagStats].filter((s) => s.n > 300).sort((a, b) => b.pct - a.pct).slice(0, 20).map((s) => ({ key: String(s.t), label: data.meta.tags[s.t], value: s.pct }))} onPick={(b) => setQuery({ tag: b.key! })} /></Panel>
        <Panel title="开发商榜" extra={<Seg value={devSort} onChange={setDevSort} options={[["reviews", "声量"], ["games", "产量"], ["rating", "口碑"]]} />}>
          <HBars color={PALETTE[1]} fmt={devSort === "rating" ? (v) => `${v}%` : num} data={devStats.map((d) => ({ key: d.name, label: d.name, value: d[devSort] }))} onPick={(b) => go(`/game/${devStats.find((d) => d.name === b.key)!.top}`)} />
          {!devStats.length && <div className="py-4 text-center text-faint">{devs.loading ? "读取开发商索引…" : "没有符合条件的开发商"}</div>}
        </Panel>
      </div>
    </>
  );
}
