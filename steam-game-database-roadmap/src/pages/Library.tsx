import { LayoutGrid, List, RotateCcw, SlidersHorizontal, Star } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Columns } from "../components/charts";
import { Actions, Cover, Line, More, Panel, Wide, released } from "../components/ui";
import { F, deckOf, search, useData, yearOf, type Game } from "../lib/data";
import { saved } from "../lib/user";
import { cn, exportCSV, num, setQuery, today, toast, useDebounced, useRoute } from "../lib/util";

export const SORTS: [string, string, (a: Game, b: Game) => number][] = [
  ["hot", "热门（评测数）", (a, b) => b.count - a.count],
  ["players", "在线人数", (a, b) => b.players - a.players || b.count - a.count],
  ["rating", "口碑（加权）", (a, b) => b.wilson - a.wilson],
  ["new", "最新发售", (a, b) => b.day - a.day],
  ["old", "最早发售", (a, b) => (a.day || 1e9) - (b.day || 1e9)],
  ["cheap", "价格从低到高", (a, b) => (a.price < 0 ? 1e12 : a.price) - (b.price < 0 ? 1e12 : b.price) || b.count - a.count],
  ["dear", "价格从高到低", (a, b) => b.price - a.price],
  ["off", "折扣力度", (a, b) => b.discount - a.discount || b.count - a.count],
  ["value", "入手分", (a, b) => b.value - a.value || b.count - a.count],
];
export const PRICE: [string, string, (g: Game) => boolean][] = [
  ["free", "免费", (g) => g.price === 0], ["0-20", "¥20 内", (g) => g.price > 0 && g.price <= 2000], ["20-50", "¥20-50", (g) => g.price > 2000 && g.price <= 5000],
  ["50-100", "¥50-100", (g) => g.price > 5000 && g.price <= 10000], ["100-200", "¥100-200", (g) => g.price > 10000 && g.price <= 20000], ["200+", "¥200+", (g) => g.price > 20000],
];
/** 价格分档：直接算下标，比每个游戏跑一遍 6 个闭包快得多 */
const priceBin = (g: Game) =>
  g.price === 0 ? 0 : g.price < 0 ? -1 : g.price <= 2000 ? 1 : g.price <= 5000 ? 2 : g.price <= 10000 ? 3 : g.price <= 20000 ? 4 : 5;
const VIEWS = ["cover", "wide", "list"] as const;
type View = (typeof VIEWS)[number];
const RATES: [number, string][] = [[0, "不限"], [70, "70%+"], [80, "80%+"], [90, "90%+"], [95, "95%+"]];
const REVIEWS: [number, string][] = [[0, "不限"], [10, "10+"], [100, "100+"], [1000, "1千+"], [10000, "1万+"]];
const FLAGS: [string, string, (g: Game) => boolean][] = [
  ["cn", "中文", (g) => !!(g.flags & F.cnUI)], ["dub", "中文配音", (g) => !!(g.flags & F.cnAudio)], ["sale", "打折中", (g) => g.discount > 0],
  ["deck", "Deck 验证", (g) => deckOf(g) === 3], ["pad", "手柄", (g) => !!(g.flags & F.pad)], ["mac", "Mac", (g) => !!(g.flags & F.mac)],
  ["linux", "Linux", (g) => !!(g.flags & F.linux)], ["vr", "VR", (g) => !!(g.flags & F.vr)], ["soon", "即将发售", (g) => !!(g.flags & F.soon)], ["out", "已发售", released],
  ["adult", "成人 18+", (g) => !!(g.flags & F.adult)],
];

export default function Library() {
  const data = useData();
  const route = useRoute();
  const qs = useDebounced(route.q.toString(), 120);
  const q = new URLSearchParams(qs);
  const text = q.get("q") ?? "";
  const tags = (q.get("tags") ?? "").split(",").filter(Boolean).map(Number);
  const flags = (q.get("f") ?? "").split(",").filter(Boolean);
  const price = q.get("price") ?? "";
  const rate = Number(q.get("rate") ?? 0);
  const min = Number(q.get("min") ?? 0);
  const year = Number(q.get("year") ?? 0);
  const sort = q.get("sort") ?? (text ? "match" : "hot");
  const [view, setView] = useState<View>(() => {
    const v = localStorage.getItem("pp.libview");
    // 校验存储值：旧版本 / 手工写入的非法值会让三种视图都不渲染，页面空白
    return v && (VIEWS as readonly string[]).includes(v) ? (v as View) : "cover";
  });
  const [n, setN] = useState(60);
  const [allTags, setAllTags] = useState(false);
  const [tagQ, setTagQ] = useState("");
  const [drawer, setDrawer] = useState(false);
  const views = saved.use();
  useEffect(() => setN(60), [qs]);
  useEffect(() => localStorage.setItem("pp.libview", view), [view]);

  const { rows, total, all, facets } = useMemo(() => {
    const base = text ? search(text, 3000) : data.games;
    const pf = PRICE.find((p) => p[0] === price)?.[2];
    const ff = FLAGS.filter((f) => flags.includes(f[0])).map((f) => f[2]);
    const out = base.filter((g) =>
      (!pf || pf(g)) && (!rate || (g.pct >= rate && g.count >= 10)) && g.count >= min && (!year || yearOf(g) === year) &&
      tags.every((t) => g.tags.includes(t)) && ff.every((f) => f(g)));
    const tagCount = new Map<number, number>();
    const years = new Map<number, number>();
    const prices = PRICE.map(() => 0);
    const scores = Array(10).fill(0) as number[];
    for (const g of out) {
      for (const t of g.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
      const y = yearOf(g);
      if (y) years.set(y, (years.get(y) ?? 0) + 1);
      const p = priceBin(g);
      if (p >= 0) prices[p]++;
      if (g.pct >= 0 && g.count >= 10) scores[Math.min(9, Math.floor(g.pct / 10))]++;
    }
    const cmp = SORTS.find((s) => s[0] === sort)?.[2];
    // 整表排一次即可：继续加载只是 slice，不再重算（原来每次换筛选 / 加载都要整表排序）
    const rows = cmp ? [...out].sort(cmp) : out;
    return { rows, total: out.length, all: out, facets: { tags: [...tagCount].sort((a, b) => b[1] - a[1]), years, prices, scores } };
  }, [data.games, qs]);

  const toggle = (key: "tags" | "f", list: (string | number)[], v: string | number) => setQuery({ [key]: (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]).join(",") });
  const tagList = facets.tags.filter(([t]) => data.meta.tags[t] && !tags.includes(t) && data.meta.tags[t].toLowerCase().includes(tagQ.toLowerCase())).slice(0, allTags || tagQ ? 120 : 24);
  const maxYear = new Date().getUTCFullYear();
  const active = [text, price, rate, min, year, tags.length, flags.length].filter(Boolean).length;

  const filters = (
    <div className="space-y-3">
      <div><div className="mb-1 text-[13px] text-faint">价格</div><div className="flex flex-wrap gap-1">{PRICE.map(([k, label]) => <button key={k} className={cn("tag border-0", price === k && "tag-on")} onClick={() => setQuery({ price: price === k ? "" : k })}>{label}</button>)}</div></div>
      <div><div className="mb-1 text-[13px] text-faint">好评率</div><div className="flex flex-wrap gap-1">{RATES.map(([v, label]) => <button key={v} className={cn("tag border-0", rate === v && "tag-on")} onClick={() => setQuery({ rate: v })}>{label}</button>)}</div></div>
      <div><div className="mb-1 text-[13px] text-faint">评测数量</div><div className="flex flex-wrap gap-1">{REVIEWS.map(([v, label]) => <button key={v} className={cn("tag border-0", min === v && "tag-on")} onClick={() => setQuery({ min: v })}>{label}</button>)}</div></div>
      <div><div className="mb-1 text-[13px] text-faint">特性</div><div className="flex flex-wrap gap-1">{FLAGS.map(([k, label]) => <button key={k} className={cn("tag border-0", flags.includes(k) && "tag-on")} onClick={() => toggle("f", flags, k)}>{label}</button>)}</div></div>
      <div>
        <div className="mb-1 flex items-center justify-between text-[13px] text-faint">类型标签（可多选）<button className="border-0 bg-transparent p-0 text-accent" onClick={() => setAllTags(!allTags)}>{allTags ? "收起" : "更多"}</button></div>
        <input className="input mb-1.5 !h-8 w-full text-[13px]" placeholder="查找标签…" value={tagQ} onChange={(e) => setTagQ(e.target.value)} />
        <div className="flex flex-wrap gap-1">
          {tags.map((t) => <button key={t} className="tag tag-on border-0" onClick={() => toggle("tags", tags, t)}>{data.meta.tags[t] ?? t} ×</button>)}
          {tagList.map(([t, c]) => <button key={t} className="tag border-0" onClick={() => toggle("tags", tags, t)}>{data.meta.tags[t]}<span className="num ml-1 text-faint">{num(c)}</span></button>)}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="m-0 text-[20px] font-extrabold">游戏库</h1>
        <span className="text-mute">符合条件 <b className="num text-[18px] text-accent">{num(total)}</b> / {num(data.games.length)} 款</span>
        <input className="input w-44" placeholder="名称内筛选" value={route.q.get("q") ?? ""} onChange={(e) => setQuery({ q: e.target.value })} />
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <button className="btn lg:hidden" onClick={() => setDrawer(!drawer)}><SlidersHorizontal size={14} />筛选{active ? ` ${active}` : ""}</button>
          <select className="input" value={sort} onChange={(e) => setQuery({ sort: e.target.value })} aria-label="排序">
            {text && <option value="match">匹配度</option>}
            {SORTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <span className="inline-flex gap-1">
            {([["cover", LayoutGrid, "封面"], ["wide", Star, "大图详情"], ["list", List, "紧凑列表"]] as const).map(([v, Icon, label]) => <button key={v} title={label} aria-label={label} className={cn("btn !px-2", view === v && "btn-on")} onClick={() => setView(v)}><Icon size={15} /></button>)}
          </span>
          {total > 0 && (
            <button className="btn" title="把当前筛选结果导出为 CSV" onClick={() => {
              const list = all.slice(0, 20000);
              exportCSV(`playpulse-${today()}-${list.length}.csv`, [
                ["名称", "AppID", "发售日", "好评率%", "评测数", "现价(分)", "原价(分)", "折扣%", "在线", "标签"],
                ...list.map((g) => [g.name, g.id, g.day ? new Date(g.day * 86400000).toISOString().slice(0, 10) : "", g.pct, g.count, g.price, g.original, g.discount, g.players, g.tags.map((t) => data.meta.tags[t] ?? t).join("|")]),
              ]);
              toast(`已导出 ${num(list.length)} 款`);
            }}>导出 CSV</button>
          )}
          {active > 0 && (
            <>
              <button className="btn" onClick={() => { const name = [...tags.map((t) => data.meta.tags[t]), text, price].filter(Boolean).join(" ") || `筛选 ${views.length + 1}`; saved.set((l) => [{ name, hash: location.hash, at: Date.now() }, ...l.filter((x) => x.name !== name)].slice(0, 12)); toast("已保存筛选"); }}>保存筛选</button>
              <button className="btn" onClick={() => (location.hash = "#/library")}><RotateCcw size={14} />重置</button>
            </>
          )}
        </span>
      </div>
      {views.length > 0 && <div className="flex flex-wrap gap-1.5">{views.map((v) => <span key={v.name} className="tag gap-1.5"><a href={v.hash}>{v.name}</a><button className="border-0 bg-transparent p-0 text-faint" aria-label="删除" onClick={() => saved.set((l) => l.filter((x) => x.name !== v.name))}>×</button></span>)}</div>}

      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-[270px_minmax(0,1fr)]">
        <aside className={cn("panel self-start p-3 lg:sticky lg:top-[calc(var(--hdr)+8px)] lg:block lg:max-h-[calc(100vh-var(--hdr)-16px)] lg:overflow-y-auto", !drawer && "hidden")}>{filters}</aside>
        <div className="min-w-0 space-y-3">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <Panel><div className="text-[13px] font-bold">发售年份</div><Columns height={72} data={Array.from({ length: 14 }, (_, i) => { const y = maxYear - 13 + i; return { key: String(y), label: `${y % 100}`, value: facets.years.get(y) ?? 0 }; })} onPick={(b) => setQuery({ year: year === Number(b.key) ? "" : b.key! })} active={(b) => !year || Number(b.key) === year} /></Panel>
            <Panel><div className="text-[13px] font-bold">价格分布</div><Columns height={72} data={PRICE.map(([k, label], i) => ({ key: k, label: label.replace("¥", ""), value: facets.prices[i] }))} onPick={(b) => setQuery({ price: price === b.key ? "" : b.key! })} active={(b) => !price || b.key === price} /></Panel>
            <Panel><div className="text-[13px] font-bold">好评率分布（≥10 评测）</div><Columns height={72} color="var(--up)" data={facets.scores.map((v, i) => ({ label: `${i * 10}`, value: v }))} onPick={(_, i) => setQuery({ rate: i * 10 })} active={(_, i) => !rate || i * 10 >= rate - 9} /></Panel>
          </div>
          {(active > 0 || year > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-faint">
              <span>已选</span>
              {text && <button className="tag tag-on border-0" onClick={() => setQuery({ q: "" })}>“{text}” ×</button>}
              {tags.map((t) => <button key={t} className="tag tag-on border-0" onClick={() => toggle("tags", tags, t)}>{data.meta.tags[t] ?? t} ×</button>)}
              {flags.map((f) => <button key={f} className="tag tag-on border-0" onClick={() => toggle("f", flags, f)}>{FLAGS.find((x) => x[0] === f)?.[1] ?? f} ×</button>)}
              {price && <button className="tag tag-on border-0" onClick={() => setQuery({ price: "" })}>{PRICE.find((x) => x[0] === price)?.[1] ?? price} ×</button>}
              {rate > 0 && <button className="tag tag-on border-0" onClick={() => setQuery({ rate: 0 })}>好评 {rate}%+ ×</button>}
              {min > 0 && <button className="tag tag-on border-0" onClick={() => setQuery({ min: 0 })}>评测 {min}+ ×</button>}
              {year > 0 && <button className="tag tag-on border-0" onClick={() => setQuery({ year: "" })}>{year} 年 ×</button>}
              <button className="ml-1 text-accent hover:underline" onClick={() => (location.hash = "#/library")}>全部清除</button>
            </div>
          )}
          {view === "cover" && <div className="wides">{rows.slice(0, n).map((g) => <Cover key={g.id} g={g} />)}</div>}
          {view === "wide" && <div className="wides">{rows.slice(0, n).map((g) => <Wide key={g.id} g={g} desc />)}</div>}
          {view === "list" && <div className="panel p-1">{rows.slice(0, n).map((g) => <Line key={g.id} g={g} right={<span className="flex items-center gap-3"><span className="num text-[13px] text-mute max-sm:hidden">{g.day && g.day <= today() ? new Date(g.day * 86400000).getUTCFullYear() : "未发售"}{g.players > 0 ? ` · ${num(g.players)} 在线` : ""}</span><Actions g={g} /></span>} />)}</div>}
          <More total={total} shown={Math.min(n, total)} onMore={() => setN((x) => x + 60)} />
        </div>
      </div>
    </>
  );
}
