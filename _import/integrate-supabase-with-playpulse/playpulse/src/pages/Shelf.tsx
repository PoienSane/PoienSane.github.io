import { useState } from "react";
import { Donut, PALETTE } from "../components/charts";
import { Empty, Head, Kpi, Panel, Seg, Wide } from "../components/ui";
import { useSession } from "../lib/cloud";
import { useData } from "../lib/data";
import { STATUS, STATUS_ORDER, clearWatch, recent, watchStatus, watchSummary, watchlist, type Status } from "../lib/user";
import { num, signed, yuan } from "../lib/util";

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

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="m-0 text-[20px] font-extrabold">我的收藏</h1>
        <a className="text-[13px] text-mute hover:text-accent" href="#/settings">{session ? `已同步：${session.user.email ?? "已登录"}` : "数据保存在本机 · 登录可云同步 →"}</a>
        {list.length > 0 && <button className="btn btn-sm ml-auto" onClick={clearWatch}>清空</button>}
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
