import { Bell, Download, Scale, Sparkles, Trash2, Upload, Wallet } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { loadAll, useData, type Game } from "../lib/data";
import { MAX_COMPARE, STATUS, STATUS_ORDER, clearWatch, compare, patchWatch, removeWatch, watchlist, watchStatus, type Status, type Watch } from "../lib/user";
import { askNotify, cn, dateOf, downloadFile, exportCSV, go, notifySupported, num, signed, toast, yuan } from "../lib/util";
import { Donut, HBars } from "../components/charts";
import { GameCard, GameImage, Rating } from "../components/games";
import { Empty, PageHead, Section, Seg, Stat, Tabs } from "../components/ui";

type Item = Watch & { g: Game };
type Sort = "added" | "price" | "disc" | "gap";

/** 0/1 背包：预算内让入手分 × 热度总和最大 */
function plan(items: Item[], budget: number) {
  const free = items.filter((x) => x.g.price === 0);
  const paid = items.filter((x) => x.g.price > 0).slice(0, 160);
  const cap = Math.min(20000, Math.floor(budget));
  if (cap <= 0) return free;
  const best = new Float64Array(cap + 1);
  const keep = paid.map(() => new Uint8Array(cap + 1));
  paid.forEach((x, i) => {
    const w = Math.ceil(x.g.price / 100);
    const v = x.g.value * (1 + Math.log10(x.g.count + 1) / 5);
    if (w > cap) return;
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
  const [sort, setSort] = useState<Sort>("added");
  const [budget, setBudget] = useState(300);
  const [planned, setPlanned] = useState<Item[] | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<number[]>([]);

  const items = useMemo(() => list.map((w) => ({ ...w, g: data.byId.get(w.id) })).filter((x): x is Item => !!x.g), [list, data.games]);
  useEffect(() => { if (data.status === "ready" && list.some((w) => !data.byId.has(w.id))) void loadAll(); }, [data.status, list.length]);

  // 记录本次看到的快照；展示的是与上一次（6 小时以前）的差异
  useEffect(() => {
    if (data.status !== "ready" || !items.length) return;
    const now = Date.now();
    if (!items.some((x) => !x.snap || now - x.snap.at > 6 * 3600000)) return;
    const t = setTimeout(
      () =>
        watchlist.set((l) =>
          l.map((w) => {
            const g = data.byId.get(w.id);
            return g && (!w.snap || now - w.snap.at > 6 * 3600000) ? { ...w, snap: { price: g.price, players: g.players, count: g.count, at: now } } : w;
          }),
        ),
      45000,
    );
    return () => clearTimeout(t);
  }, [data.status, items.length]);

  const wish = items.filter((x) => watchStatus(x) === "wish");
  const buyable = wish.filter((x) => x.g.price >= 0);
  const total = buyable.reduce((a, x) => a + x.g.price, 0);
  const original = buyable.reduce((a, x) => a + (x.g.discount ? x.g.original : x.g.price), 0);
  const onSale = buyable.filter((x) => x.g.discount > 0).length;
  const reached = wish.filter((x) => x.target != null && x.g.price >= 0 && x.g.price <= x.target).length;
  const counts = useMemo(() => {
    const m = new Map<Status | "all", number>([["all", items.length]]);
    for (const s of STATUS_ORDER) m.set(s, items.filter((x) => watchStatus(x) === s).length);
    return m;
  }, [items]);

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
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 8);
  }, [taste, data.games, list]);

  const shown = useMemo(() => {
    let l = items.filter((x) => (tab === "all" ? true : watchStatus(x) === tab));
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      l = l.filter((x) => x.g.lower.includes(s) || String(x.g.id) === s);
    }
    const cmp: Record<Sort, (a: Item, b: Item) => number> = {
      added: (a, b) => b.at - a.at,
      price: (a, b) => (a.g.price < 0 ? 1e12 : a.g.price) - (b.g.price < 0 ? 1e12 : b.g.price),
      disc: (a, b) => b.g.discount - a.g.discount,
      gap: (a, b) => {
        const gap = (x: Item) => (x.target != null && x.g.price >= 0 ? x.g.price - x.target : 1e12);
        return gap(a) - gap(b);
      },
    };
    return [...l].sort(cmp[sort]);
  }, [items, tab, sort, q]);

  const importFile = async (file?: File) => {
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      const rows: Watch[] = (Array.isArray(raw) ? raw : raw.watchlist ?? raw.watch).filter((x: Watch) => Number.isInteger(x?.id));
      if (!rows.length) throw new Error("empty");
      const before = watchlist.get();
      const per = new Map(before.map((w) => [w.id, w]));
      rows.forEach((r) => per.set(r.id, { ...per.get(r.id), ...r, id: r.id, at: r.at || Date.now(), price: r.price ?? -1 }));
      watchlist.set([...per.values()]);
      toast(`导入了 ${rows.length} 款收藏`, () => watchlist.set(before));
    } catch {
      toast("文件格式不对，需要本站导出的收藏备份 JSON", undefined, "warn");
    }
  };

  const bulk = (fn: (l: Watch[]) => Watch[], msg: string) => {
    const before = watchlist.get();
    watchlist.set(fn(before));
    toast(msg, () => watchlist.set(before));
    setSel([]);
  };

  const notify = async () => {
    if (!notifySupported()) return toast("这个浏览器不支持桌面通知", undefined, "warn");
    const ok = await askNotify();
    toast(ok ? "已开启浏览器提醒：到价与打折会弹出通知" : "未获得通知权限，可以在浏览器设置里允许", undefined, ok ? "ok" : "warn");
  };

  if (!list.length) {
    return (
      <>
        <PageHead title="收藏夹" sub="收藏想买的游戏，设置目标价；打折、到价或发售时会在通知里提醒。" />
        <div className="card">
          <Empty
            title="收藏夹还是空的"
            hint="在游戏列表里点书签图标即可收藏。收藏后可以标记「想买 / 在玩 / 已通关」，设置目标价，并记录为什么想玩。"
            action={
              <>
                <button className="btn btn-primary" onClick={() => go("/deals")}>看看折扣</button>
                <button className="btn" onClick={() => go("/rank")}>浏览榜单</button>
                <a className="btn" href="#/help">了解提醒规则</a>
              </>
            }
          />
        </div>
        <Section title="提醒是怎么算的" dense>
          <ul className="space-y-1 text-[12px] leading-[1.6] text-mute">
            <li>· 设了目标价：现价低于目标价时提醒，并显示差额。</li>
            <li>· 没设目标价：折扣 ≥ 50%、或比收藏时更便宜、或收藏的未发售游戏今天发售时提醒。</li>
            <li>· 标记为「已拥有 / 已通关」的游戏不会打扰你。</li>
            <li>· 所有数据优先保存在本机，登录 Supabase 后自动同步到云端。</li>
          </ul>
        </Section>
      </>
    );
  }

  return (
    <>
      <PageHead title="收藏夹" sub={`${items.length} 项 · ${onSale} 款正在打折 · ${reached} 款到达目标价`}>
        <button className="btn !h-8" onClick={notify}><Bell size={12} />开启浏览器提醒</button>
        <button
          className="btn !h-8"
          onClick={() =>
            exportCSV(`playpulse-shelf-${new Date().toISOString().slice(0, 10)}.csv`, [
              ["AppID", "名称", "状态", "现价(元)", "原价(元)", "目标价(元)", "折扣%", "好评%", "评测数", "笔记", "加入时间"],
              ...items.map((x) => [x.g.id, x.g.name, STATUS[watchStatus(x)], x.g.price < 0 ? "" : x.g.price / 100, x.g.original / 100, x.target != null ? x.target / 100 : "", x.g.discount, x.g.pct, x.g.count, x.note ?? "", new Date(x.at).toISOString().slice(0, 10)]),
            ])
          }
        >
          <Download size={12} />导出 CSV
        </button>
        <label className="btn !h-8 cursor-pointer"><Upload size={12} />导入备份<input type="file" accept="application/json" className="sr-only" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} /></label>
        <button className="btn !h-8" onClick={() => downloadFile("playpulse-shelf.json", JSON.stringify({ watch: list, at: Date.now() }, null, 2), "application/json")}>
          <Upload size={12} className="rotate-180" />备份 JSON
        </button>
        <button className="btn btn-bad !h-8" onClick={clearWatch}><Trash2 size={12} />清空</button>
      </PageHead>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Stat label="想买清单总价" value={yuan(total)} sub={`${wish.length} 款 · ${buyable.length} 款可购买`} />
        <Stat label="相比原价可省" value={yuan(Math.max(0, original - total))} tone="good" sub={`${onSale} 款正在打折`} />
        <Stat label="已到目标价" value={num(reached)} sub={reached ? "可以在通知里查看" : "还没有到达的"} />
        <Stat label="打折中" value={num(onSale)} sub={`平均折扣 ${onSale ? Math.round(buyable.filter((x) => x.g.discount > 0).reduce((a, x) => a + x.g.discount, 0) / onSale) : 0}%`} />
        <Stat label="已拥有 / 通关" value={num((counts.get("own") ?? 0) + (counts.get("done") ?? 0))} sub={`在玩 ${counts.get("playing") ?? 0} 款`} />
      </div>

      <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Section title="状态分布" dense>
          <div className="grid gap-2.5 sm:grid-cols-[180px_minmax(0,1fr)]">
            <Donut size={150} center={String(items.length)} sub="款" data={STATUS_ORDER.map((s, i) => ({ label: STATUS[s], value: counts.get(s) ?? 0, color: `var(--c${(i % 6) + 1})`, onClick: () => setTab(s) }))} />
            <div className="space-y-1.5">
              <HBars
                format={num}
                data={wish.filter((x) => x.g.price > 0).slice(0, 200).map((x) => ({ label: x.g.name, value: x.g.price, onClick: () => go(`/game/${x.g.id}`) })).sort((a, b) => b.value - a.value).slice(0, 5)}
              />
              <p className="text-[11px] text-faint">最贵的 5 款想买游戏；点击条形进入详情。</p>
            </div>
          </div>
        </Section>
        <Section title="预算规划" info="在预算内挑选「入手分 × 热度」总和最大的一组（0/1 背包，只看想买清单）。" dense extra={<Wallet size={13} className="text-faint" />}>
          <div className="flex items-center gap-2">
            <input className="range flex-1" type="range" min={0} max={2000} step={10} value={Math.min(2000, budget)} onChange={(e) => { setBudget(Number(e.target.value)); setPlanned(null); }} aria-label="预算" />
            <label className="flex shrink-0 items-center gap-1 text-[12px] text-mute">¥<input type="number" min={0} max={20000} className="input !h-7 w-20" value={budget} aria-label="预算金额（元）" onChange={(e) => { setBudget(Math.max(0, Number(e.target.value) || 0)); setPlanned(null); }} /></label>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <button className="btn btn-primary !h-7 !px-2 !text-[11.5px]" onClick={() => setPlanned(plan(wish, budget))}><Sparkles size={11} />算一组</button>
            {planned && <span className="text-[11.5px] text-mute">{planned.length} 款 · 合计 {yuan(planned.reduce((a, x) => a + Math.max(0, x.g.price), 0))}</span>}
          </div>
          {planned && (
            <div className="mt-1.5 space-y-0.5">
              {planned.slice(0, 8).map((x) => (
                <button key={x.g.id} className="row-hover flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left" onClick={() => go(`/game/${x.g.id}`)}>
                  <GameImage g={x.g} kind="thumb" className="h-6 w-11" />
                  <span className="min-w-0 flex-1 truncate text-[12px]">{x.g.name}</span>
                  <span className="text-[11.5px] text-mute">{yuan(x.g.price)}</span>
                </button>
              ))}
              {planned.length > 8 && <p className="text-[11px] text-faint">还有 {planned.length - 8} 款…</p>}
              <div className="flex items-center gap-1.5 pt-1">
                <button className="btn-ghost !h-7" onClick={() => { compare.set(planned.slice(0, MAX_COMPARE).map((x) => x.g.id)); go("/compare"); }}><Scale size={11} />对比前 {Math.min(MAX_COMPARE, planned.length)} 款</button>
                <button className="btn-ghost !h-7" onClick={() => setPlanned(null)}>收起</button>
              </div>
            </div>
          )}
        </Section>
      </div>

      <Tabs
        items={(["all", ...STATUS_ORDER] as (Status | "all")[]).map((s) => [s, <span key={s}>{s === "all" ? "全部" : STATUS[s]}<span className="ml-1 text-[10px] text-faint">{counts.get(s) ?? 0}</span></span>] as [Status | "all", ReactNode])}
        value={tab}
        onChange={setTab}
      />

      <div className="card flex flex-wrap items-center gap-1.5 px-2.5 py-2">
        <input className="input !h-8 max-w-56 flex-1 !text-[12.5px]" placeholder="在收藏夹里筛选" value={q} onChange={(e) => setQ(e.target.value)} aria-label="筛选收藏" />
        <Seg value={sort} onChange={(v) => setSort(v)} items={[["added", "最近加入"], ["gap", "最接近目标价"], ["disc", "折扣"], ["price", "价格"]]} />
        <span className="ml-auto text-[11.5px] text-faint">共 {shown.length} 项</span>
      </div>

      {sel.length > 0 && (
        <div className="card rise flex flex-wrap items-center gap-2 px-2.5 py-2 text-[12.5px]">
          <span className="text-mute">已选 {sel.length} 款</span>
          <select className="select !h-7 !text-[11.5px]" aria-label="批量改状态" value="" onChange={(e) => bulk((l) => l.map((w) => (sel.includes(w.id) ? { ...w, status: e.target.value as Status } : w)), "状态已更新")}>
            <option value="" disabled>改为…</option>
            {STATUS_ORDER.map((k) => <option key={k} value={k}>{STATUS[k]}</option>)}
          </select>
          <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={() => { compare.set(sel.slice(0, MAX_COMPARE)); go("/compare"); }}><Scale size={12} />对比所选</button>
          <button className="btn !h-7 !px-2 !text-[11.5px] !text-bad" onClick={() => bulk((l) => l.filter((w) => !sel.includes(w.id)), `已移除 ${sel.length} 款`)}><Trash2 size={12} />移除所选</button>
          <button className="btn-ghost !h-7 ml-auto" onClick={() => setSel([])}>取消选择</button>
        </div>
      )}

      <div className="card divide-y divide-line/70">
        {!shown.length && <Empty compact title="这个分组里没有游戏" hint="切换其它状态，或清空筛选。" />}
        {shown.map((x) => {
          const reach = x.target != null && x.g.price >= 0 && x.g.price <= x.target;
          return (
            <div key={x.g.id} className="flex flex-wrap items-center gap-2 px-2 py-1.5 sm:flex-nowrap">
              <input type="checkbox" className="shrink-0" aria-label={`选择 ${x.g.name}`} checked={sel.includes(x.g.id)} onChange={() => setSel((v) => (v.includes(x.g.id) ? v.filter((i) => i !== x.g.id) : [...v, x.g.id]))} />
              <button className="shrink-0" onClick={() => go(`/game/${x.g.id}`)} aria-label={x.g.name}>
                <GameImage g={x.g} kind="thumb" className="h-9 w-[68px]" />
              </button>
              <div className="min-w-0 flex-1">
                <button className="block max-w-full truncate text-left text-[13px] hover:text-accent" onClick={() => go(`/game/${x.g.id}`)}>{x.g.name}</button>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-faint">
                  <Rating pct={x.g.pct} count={x.g.count} />
                  <span>{yuan(x.g.price)}</span>
                  {x.target != null && <span className={cn(reach && "text-good")}>目标 {yuan(x.target)}</span>}
                  {x.snap && (
                    <>
                      {x.snap.price !== x.g.price && <span className={cn(x.g.price < x.snap.price ? "text-good" : "text-bad")}>价格 {signed((x.g.price - x.snap.price) / 100, (v) => `¥${v.toFixed(0)}`)}</span>}
                      {x.snap.players > 0 && x.g.players > 0 && <span>在线 {signed(x.g.players - x.snap.players)}</span>}
                      {x.snap.count > 0 && x.g.count !== x.snap.count && <span>评测 {signed(x.g.count - x.snap.count)}</span>}
                    </>
                  )}
                  <span className="hidden sm:inline">加入于 {dateOf(x.at / 1000)}</span>
                </div>
                {x.note && <p className="mt-0.5 line-clamp-1 text-[11px] text-mute">{x.note}</p>}
              </div>
              <select
                className="select !h-7 !text-[11.5px]"
                value={watchStatus(x)}
                aria-label="状态"
                onChange={(e) => patchWatch(x.g.id, { status: e.target.value as Status })}
              >
                {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}
              </select>
              <div className="flex items-center">
                <button className="icon-btn !h-7 !w-7" aria-label="详情与笔记" title="详情与笔记" onClick={() => go(`/game/${x.g.id}`)}><Scale size={13} /></button>
                <button className="icon-btn !h-7 !w-7 hover:!text-bad" aria-label="移除" title="移除" onClick={() => removeWatch(x.g.id)}><Trash2 size={13} /></button>
              </div>
            </div>
          );
        })}
      </div>
      {recos.length > 0 && (
        <Section title="按你的口味推荐" sub={`根据你收藏的标签（${taste.slice(0, 3).map(([t]) => data.meta.tags[t]).filter(Boolean).join("、")}）挑选的好评佳作，排除已收藏`} dense>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {recos.map((r) => <GameCard key={r.g.id} g={r.g} sub={r.why.length ? `因为你喜欢 ${r.why.map((t) => data.meta.tags[t]).filter(Boolean).join("、")}` : undefined} />)}
          </div>
        </Section>
      )}
      <p className="text-[11px] text-faint">收藏、状态与笔记默认只保存在本机；登录后与 Supabase 同步。用页面右上角「导入备份」可以把导出的 JSON 合并回来（同 AppID 以文件为准）。</p>
    </>
  );
}
