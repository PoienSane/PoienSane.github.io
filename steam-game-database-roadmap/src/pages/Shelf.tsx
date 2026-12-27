import { useMemo, useState } from "react";
import { Bell, BellRing, Wallet } from "lucide-react";
import { Donut, PALETTE } from "../components/charts";
import { Empty, Head, Kpi, Line, Panel, Seg, Wide } from "../components/ui";
import { useSession } from "../lib/cloud";
import { useData, type Game } from "../lib/data";
import { STATUS, STATUS_ORDER, budget, clearWatch, recent, watchStatus, watchSummary, watchlist, type Status } from "../lib/user";
import { askNotify, cn, knapsack, notifySupported, num, signed, toast, yuan } from "../lib/util";

export default function Shelf() {
  const data = useData();
  const list = watchlist.use();
  const session = useSession();
  const [filter, setFilter] = useState<Status | "all">("all");
  const rows = list.filter((w) => filter === "all" || watchStatus(w) === filter).map((w) => ({ w, g: data.byId.get(w.id) })).filter((x) => x.g);
  const sum = watchSummary(list, (id) => data.byId.get(id)?.price, (id) => data.byId.get(id)?.original || data.byId.get(id)?.price);
  const tags = new Map<number, number>();
  for (const w of list) for (const t of data.byId.get(w.id)?.tags ?? []) tags.set(t, (tags.get(t) ?? 0) + 1);
  const fav = [...tags].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const owned = new Set([...list.map((w) => w.id), ...recent.get()]);
  const favSet = new Set(fav.slice(0, 4).map((f) => f[0]));
  const picks = favSet.size ? data.games.filter((g) => !owned.has(g.id) && g.count > 1000 && g.pct >= 88 && g.tags.filter((t) => favSet.has(t)).length >= 3).sort((a, b) => b.wilson - a.wilson).slice(0, 8) : [];

  // 预算规划：在「想买」清单里按入手分贪心装箱，尽量把预算花在口碑好、折扣深的作品上
  const cap = budget.use();
  const plan = useMemo(() => {
    const pool = list
      .filter((w) => watchStatus(w) === "wish")
      .map((w) => ({ w, g: data.byId.get(w.id) }))
      .filter((x): x is { w: typeof list[number]; g: Game } => !!x.g && x.g.price > 0)
      .sort((a, b) => b.g.value - a.g.value || b.g.wilson - a.g.wilson);
    if (!cap) return { picks: [], total: 0, saved: 0, left: 0, all: pool.length, gain: 0 };
    // 贪心（按入手分依次装入）作为对照，DP 结果一定不差于它
    let left = cap;
    let greedy = 0;
    for (const x of pool) if (x.g.price <= left) { greedy += x.g.value; left -= x.g.price; }
    // 0/1 背包：同样预算下最大化总入手分
    const picks = knapsack(pool, cap, (x) => x.g.price, (x) => x.g.value).sort((a, b) => b.g.value - a.g.value);
    const total = picks.reduce((a, x) => a + x.g.price, 0);
    const saved = picks.reduce((a, x) => a + Math.max(0, (x.g.original || x.g.price) - x.g.price), 0);
    const gain = picks.reduce((a, x) => a + x.g.value, 0) - greedy;
    return { picks, total, saved, left: cap - total, all: pool.length, gain };
  }, [list, cap, data.games.length]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="m-0 text-[20px] font-extrabold">我的收藏</h1>
        <a className="text-[13px] text-mute hover:text-accent" href="#/settings">{session ? `已同步：${session.user.email ?? "已登录"}` : "数据保存在本机 · 登录可云同步 →"}</a>
        <span className="ml-auto flex items-center gap-1.5">
          {list.length > 0 && <Notify />}
          {list.length > 0 && <button className="btn btn-sm" onClick={clearWatch}>清空</button>}
        </span>
      </div>
      {!list.length ? <Empty title="还没有收藏">点任意游戏卡片上的心形按钮。收藏后可以设目标价、记状态和笔记。<div className="mt-3"><a className="btn btn-main" href="#/rank">去排行榜挑挑</a></div></Empty> : (
        <>
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="grid grid-cols-2 gap-2">
              <Kpi label="收藏" value={num(sum.count)} />
              <Kpi label="想买清单总价" value={yuan(sum.total) === "免费" ? "¥0" : yuan(sum.total)} sub={`打折已省 ${yuan(sum.saved) === "免费" ? "¥0" : yuan(sum.saved)}`} />
              <Kpi label="正在打折" value={num(sum.onSale)} color="var(--up)" />
              <Kpi label="达到目标价" value={num(sum.reached)} color="var(--accent)" />
            </div>
            <Panel title="你的口味"><Donut size={130} data={fav.map(([t, v], i) => ({ label: data.meta.tags[t] ?? String(t), value: v, color: PALETTE[i] }))} center={<span className="text-mute">标签</span>} /></Panel>
          </div>
          <Panel title={<span className="flex items-center gap-1.5"><Wallet size={15} />预算规划</span>} extra={<span className="text-[12.5px] text-faint">在「想买」里按入手分挑，尽量花完预算</span>}>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] text-mute">预算 ¥</span>
              <input className="input !h-8 w-24" inputMode="numeric" placeholder="0" value={cap ? cap / 100 : ""}
                onChange={(e) => { const v = Number(e.target.value.replace(/[^0-9.]/g, "")); budget.set(Number.isFinite(v) ? Math.round(v * 100) : 0); }} />
              {[50, 100, 200, 500].map((v) => <button key={v} className={`tag border-0 ${cap === v * 100 ? "tag-on" : ""}`} onClick={() => budget.set(cap === v * 100 ? 0 : v * 100)}>¥{v}</button>)}
              {cap > 0 && <button className="btn btn-sm ml-auto" onClick={() => budget.set(0)}>清除</button>}
            </div>
            {cap > 0 && (
              <div className="mt-2 space-y-1.5">
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-mute">
                  <span>可买 <b className="num text-fg">{plan.picks.length}</b> / {plan.all} 款</span>
                  <span>合计 <b className="num text-fg">{yuan(plan.total)}</b></span>
                  <span className="text-up">省 {yuan(plan.saved)}</span>
                  <span>剩余 <b className="num">{yuan(plan.left)}</b></span>
                  {plan.gain > 0 && <span className="text-accent" title="同样的预算，背包最优解比按分数顺次装箱多出来的总入手分">最优 +{plan.gain} 入手分</span>}
                </div>
                {plan.picks.length ? (
                  <div className="max-h-52 overflow-y-auto">
                    {plan.picks.map(({ g }) => <Line key={g.id} g={g} right={<span className="text-right"><b className="num">{yuan(g.price)}</b><div className="text-[11.5px] text-faint">入手分 {g.value}</div></span>} />)}
                  </div>
                ) : <p className="m-0 text-[13px] text-faint">预算还不够买清单里的任意一款，试着调高预算或等折扣。</p>}
              </div>
            )}
          </Panel>
          <Seg value={filter} onChange={setFilter} options={[["all", `全部 ${list.length}`], ...STATUS_ORDER.map((s) => [s, `${STATUS[s]} ${list.filter((w) => watchStatus(w) === s).length}`] as [Status, string])]} />
          <div className="wides">
            {rows.map(({ w, g }) => {
              const d = w.price >= 0 && g!.price >= 0 ? g!.price - w.price : 0;
              return <Wide key={w.id} g={g!} note={<>{STATUS[watchStatus(w)]}{w.target != null && ` · 目标 ${yuan(w.target)}`}{w.target != null && g!.price >= 0 && g!.price <= w.target && <b className="ml-1 text-up">已到价</b>}{d !== 0 && <span className={d < 0 ? "ml-1 text-up" : "ml-1 text-down"}>比收藏时 {signed(d / 100, (v) => `¥${v.toFixed(0)}`)}</span>}{w.note && <div className="truncate text-faint">{w.note}</div>}</>} />;
            })}
          </div>
        </>
      )}
      {picks.length > 0 && (<><Head title="按你的口味推荐" /><div className="wides">{picks.map((g) => <Wide key={g.id} g={g} desc />)}</div></>)}
    </>
  );
}

/** 到价提醒：需要浏览器授权；未授权时仍会在站内用提示条告知 */
function Notify() {
  const [on, setOn] = useState(() => notifySupported() && Notification.permission === "granted");
  if (!notifySupported()) return null;
  return (
    <button className={cn("btn btn-sm", on && "btn-on")} aria-pressed={on}
      onClick={async () => {
        const ok = await askNotify();
        setOn(ok);
        toast(ok ? "到价时会弹出浏览器通知" : "没有拿到通知权限，仍会在站内提示", undefined, ok ? "ok" : "warn");
      }}>
      {on ? <BellRing size={13} /> : <Bell size={13} />}{on ? "到价提醒已开启" : "开启到价提醒"}
    </button>
  );
}
