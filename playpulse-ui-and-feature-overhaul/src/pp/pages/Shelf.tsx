"use client";
import { Bookmark, Download, Scale, Trash2, Upload, Wallet } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { loadAll, useData, type Game } from "../lib/data";
import { MAX_COMPARE, STATUS, compare, patchWatch, watchlist, type Status, type Watch } from "../lib/user";
import { cn, dateOf, downloadFile, exportCSV, num, signed, toast, yuan } from "../lib/util";
import { Donut, HBars } from "../components/charts";
import { GameCard, GameImage, Price, Rating } from "../components/games";
import { Empty, PageHead, Section, Seg, Stat, Tabs } from "../components/ui";

type Item = Watch & { g: Game };

/** 0/1 背包：预算内让入手分 × 口碑热度总和最大 */
function plan(items: Item[], budget: number) {
  const free = items.filter((x) => x.g.price === 0);
  const paid = items.filter((x) => x.g.price > 0).slice(0, 200);
  const cap = Math.min(20000, Math.floor(budget));
  const best = new Float64Array(cap + 1);
  const keep = paid.map(() => new Uint8Array(cap + 1));
  paid.forEach((x, i) => {
    const w = Math.ceil(x.g.price / 100);
    const v = x.g.value * (1 + Math.log10(x.g.count + 1) / 5);
    for (let c = cap; c >= w; c--) if (best[c - w] + v > best[c]) { best[c] = best[c - w] + v; keep[i][c] = 1; }
  });
  const out: Item[] = [];
  let c = cap;
  for (let i = paid.length - 1; i >= 0; i--) if (keep[i][c]) { out.push(paid[i]); c -= Math.ceil(paid[i].g.price / 100); }
  return [...out, ...free];
}

export default function Shelf() {
  const data = useData();
  const list = watchlist.use();
  const [tab, setTab] = useState<Status | "all">("all");
  const [sort, setSort] = useState<"added" | "price" | "disc" | "gap">("added");
  const [budget, setBudget] = useState(300);
  const [sel, setSel] = useState<number[]>([]);
  const items = useMemo(() => list.map((w) => ({ ...w, g: data.byId.get(w.id)! })).filter((x) => x.g), [list, data.games]);
  useEffect(() => { if (data.status === "ready" && list.some((w) => !data.byId.has(w.id))) void loadAll(); }, [data.status, list.length]);

  // 记录本次看到的快照；展示的是与上一次（6 小时以前）的差异
  useEffect(() => {
    if (data.status !== "ready" || !items.length) return;
    const now = Date.now();
    if (!items.some((x) => !x.snap || now - x.snap.at > 6 * 3600000)) return;
    const t = setTimeout(() => watchlist.set((l) => l.map((w) => {
      const g = data.byId.get(w.id);
      return g && (!w.snap || now - w.snap.at > 6 * 3600000) ? { ...w, snap: { price: g.price, players: g.players, count: g.count, at: now } } : w;
    })), 45000);
    return () => clearTimeout(t);
  }, [data.status, items.length]);

  const wish = items.filter((x) => !x.status || x.status === "wish");
  const buyable = wish.filter((x) => x.g.price >= 0);
  const total = buyable.reduce((a, x) => a + x.g.price, 0);
  const original = buyable.reduce((a, x) => a + (x.g.discount ? x.g.original : x.g.price), 0);
  const onSale = buyable.filter((x) => x.g.discount > 0).length;
  const reached = wish.filter((x) => x.target != null && x.g.price >= 0 && x.g.price <= x.target).length;
  const shown = items
    .filter((x) => tab === "all" || (x.status ?? "wish") === tab)
    .sort((a, b) => (sort === "added" ? b.at - a.at : sort === "price" ? a.g.price - b.g.price : sort === "disc" ? b.g.discount - a.g.discount : (a.target != null ? a.g.price - a.target : 1e9) - (b.target != null ? b.g.price - b.target : 1e9)));
  const chosen = useMemo(() => plan(buyable, budget), [list, data.games, budget]);
  const spent = chosen.reduce((a, x) => a + x.g.price, 0);

  const taste = useMemo(() => {
    const m = new Map<number, number>();
    items.forEach((x) => x.g.tags.forEach((t, i) => m.set(t, (m.get(t) || 0) + (5 - i))));
    return [...m].filter(([t]) => data.meta.tags[t]).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [items]);
  const recos = useMemo(() => {
    if (!taste.length) return [];
    const have = new Set(list.map((w) => w.id));
    const weight = new Map(taste);
    return data.games
      .filter((g) => !have.has(g.id) && g.count >= 500 && g.pct >= 85)
      .map((g) => ({ g, s: g.tags.reduce((a, t) => a + (weight.get(t) || 0), 0) * g.wilson ** 2 * (1 + g.discount / 200), why: g.tags.filter((t) => weight.has(t)).slice(0, 2) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 8);
  }, [taste, data.games]);

  const importFile = async (file?: File) => {
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      const rows: Watch[] = (Array.isArray(raw) ? raw : raw.watchlist).filter((x: Watch) => Number.isInteger(x?.id));
      const before = watchlist.get();
      const map = new Map(before.map((w) => [w.id, w]));
      rows.forEach((r) => map.set(r.id, { ...map.get(r.id), ...r, at: r.at || Date.now(), price: r.price ?? -1 }));
      watchlist.set([...map.values()]);
      toast(`导入了 ${rows.length} 款`, () => watchlist.set(before));
    } catch {
      toast("文件格式不对，需要本站导出的 JSON");
    }
  };

  const bulk = (fn: (l: Watch[]) => Watch[], msg: string) => {
    const before = watchlist.get();
    watchlist.set(fn(before));
    toast(msg, () => watchlist.set(before));
    setSel([]);
  };

  return (
    <>
      <PageHead title="收藏夹" sub="想买的、在玩的、通关的。设目标价、记笔记、按预算组合。登录后跨设备同步。">
        <button className="btn" onClick={() => downloadFile("playpulse-shelf.json", JSON.stringify(list, null, 2), "application/json")}><Download size={13} />备份</button>
        <label className="btn cursor-pointer"><Upload size={13} />导入<input type="file" accept="application/json" className="sr-only" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} /></label>
        <button className="btn" onClick={() => exportCSV("playpulse-shelf.csv", [["名称", "状态", "现价", "目标价", "笔记"], ...items.map((x) => [x.g.name, STATUS[x.status ?? "wish"], x.g.price / 100, x.target != null ? x.target / 100 : "", x.note ?? ""])])}>CSV</button>
      </PageHead>

      {!list.length ? (
        <div className="card">
          <Empty icon={<Bookmark size={18} />} title="收藏夹是空的" hint="在任意游戏旁点击书签图标即可加入。" action={<><a className="btn btn-primary" href="#/discover">去挑游戏</a><a className="btn" href="#/deals">看看折扣</a></>} />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="想买清单总价" value={yuan(total)} sub={`${buyable.length} 款`} />
            <Stat label="当前可省" value={original > total ? yuan(original - total) : "¥0"} sub={`${onSale} 款打折中`} />
            <Stat label="到达目标价" value={reached} sub={reached ? "可以下单了" : "还没有"} />
            <Stat label="收藏总数" value={items.length} sub={`${items.filter((x) => x.status === "done").length} 款已通关`} />
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <Section title={<><Wallet size={15} className="text-accent" />预算规划</>} info="在预算内从“想买”清单挑出入手分与热度总和最高的组合。">
              <div className="flex items-center gap-3">
                <input type="range" min={0} max={2000} step={10} value={Math.min(2000, budget)} onChange={(e) => setBudget(Number(e.target.value))} className="range flex-1" aria-label="预算" />
                <label className="flex items-center gap-1 text-xs text-mute">¥<input type="number" min={0} max={20000} className="input w-24" value={budget} onChange={(e) => setBudget(Math.max(0, Number(e.target.value)))} /></label>
              </div>
              <div className="mt-3 flex justify-between text-xs text-mute"><span>推荐 {chosen.length} 款，合计 {yuan(spent)}</span><span>结余 {yuan(Math.max(0, budget * 100 - spent))}</span></div>
              <div className="mt-2 h-1 rounded-full bg-raise"><div className="h-full rounded-full bg-accent transition-all" style={{ width: `${budget ? Math.min(100, spent / budget) : 0}%` }} /></div>
              <ul className="mt-3 max-h-52 space-y-1 overflow-y-auto">
                {chosen.map((x) => <li key={x.id} className="flex items-center gap-2 text-[13px]"><a className="min-w-0 flex-1 truncate hover:text-accent" href={`#/game/${x.id}`}>{x.g.name}</a><Price g={x.g} /></li>)}
              </ul>
            </Section>
            <Section title="我的口味" sub="根据收藏游戏的标签加权">
              <Donut size={160} sub="状态" center={String(items.length)} data={(Object.keys(STATUS) as Status[]).map((k) => ({ label: STATUS[k], value: items.filter((x) => (x.status ?? "wish") === k).length })).filter((d) => d.value)} />
              <div className="mt-5"><HBars format={(v) => String(v)} data={taste.slice(0, 5).map(([t, v]) => ({ key: t, label: data.meta.tags[t], value: v, onClick: () => { location.hash = `/tags?tag=${t}`; } }))} /></div>
            </Section>
          </div>

          <Tabs value={tab} onChange={setTab} items={[["all", `全部 ${items.length}`], ...(Object.keys(STATUS) as Status[]).map((k) => [k, `${STATUS[k]} ${items.filter((x) => (x.status ?? "wish") === k).length}`] as [Status, string])]} />
          <div className="flex flex-wrap items-center gap-2">
            <Seg value={sort} onChange={setSort} items={[["added", "最近加入"], ["price", "价格"], ["disc", "折扣"], ["gap", "接近目标价"]]} />
            {sel.length > 0 && (
              <div className="rise ml-auto flex flex-wrap items-center gap-2">
                <span className="text-xs text-mute">已选 {sel.length}</span>
                <select className="select !pr-3" aria-label="批量改状态" value="" onChange={(e) => bulk((l) => l.map((w) => (sel.includes(w.id) ? { ...w, status: e.target.value as Status } : w)), "状态已更新")}>
                  <option value="" disabled>改为…</option>
                  {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <button className="btn" onClick={() => { compare.set(sel.slice(0, MAX_COMPARE)); location.hash = "/compare"; }}><Scale size={13} />对比</button>
                <button className="btn !text-bad" onClick={() => bulk((l) => l.filter((w) => !sel.includes(w.id)), `已移除 ${sel.length} 款`)}><Trash2 size={13} />移除</button>
              </div>
            )}
          </div>
          <div className="card divide-y divide-line">
            {shown.map((x) => {
              const dp = x.snap && x.snap.price >= 0 && x.g.price >= 0 ? x.g.price - x.snap.price : 0;
              const dc = x.snap ? x.g.count - x.snap.count : 0;
              return (
                <div key={x.id} className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-3 p-3 md:grid-cols-[auto_auto_minmax(0,1fr)_130px_130px_120px]">
                  <input type="checkbox" aria-label={`选择 ${x.g.name}`} checked={sel.includes(x.id)} onChange={() => setSel((s) => (s.includes(x.id) ? s.filter((i) => i !== x.id) : [...s, x.id]))} />
                  <a href={`#/game/${x.id}`}><GameImage g={x.g} className="h-11 w-[94px]" /></a>
                  <div className="min-w-0">
                    <a href={`#/game/${x.id}`} className="block truncate text-[13px] hover:text-accent">{x.g.name}</a>
                    <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
                      <Rating pct={x.g.pct} count={x.g.count} showCount={false} />
                      <span>{dateOf(x.at / 1000)} 收藏</span>
                      {dp !== 0 && <span className={dp < 0 ? "text-good" : "text-bad"}>价格 {signed(dp, yuan)}</span>}
                      {dc > 0 && <span>评测 +{num(dc)}</span>}
                    </div>
                    <input className="mt-0.5 w-full bg-transparent text-xs text-mute outline-none placeholder:text-faint/60 focus:border-b focus:border-accent" placeholder="添加笔记…" defaultValue={x.note} onBlur={(e) => e.target.value !== (x.note ?? "") && patchWatch(x.id, { note: e.target.value })} />
                  </div>
                  <div className="col-start-3 text-[13px] md:col-start-auto md:text-right"><Price g={x.g} /></div>
                  <label className={cn("col-start-3 flex items-center gap-1 text-xs text-faint md:col-start-auto", x.target != null && x.g.price >= 0 && x.g.price <= x.target && "!text-good")}>
                    目标 ¥
                    <input type="number" min={0} className="input !h-7 w-20" defaultValue={x.target != null ? x.target / 100 : ""} placeholder="—" onBlur={(e) => { const v = e.target.value === "" ? undefined : Math.round(Number(e.target.value) * 100); if (v !== x.target) { patchWatch(x.id, { target: v }); toast("目标价已更新"); } }} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
                  </label>
                  <select className="select col-start-3 !pr-3 md:col-start-auto" aria-label="状态" value={x.status ?? "wish"} onChange={(e) => patchWatch(x.id, { status: e.target.value as Status })}>
                    {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </div>
              );
            })}
            {!shown.length && <Empty title="这个分类下还没有游戏" />}
          </div>
          {recos.length > 0 && (
            <Section title="按你的口味推荐" sub="好评 85%+、500+ 评测，排除已收藏">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-4">{recos.map((r) => <GameCard key={r.g.id} g={r.g} sub={`因为你喜欢 ${r.why.map((t) => data.meta.tags[t]).filter(Boolean).join("、")}`} />)}</div>
            </Section>
          )}
        </>
      )}
    </>
  );
}
