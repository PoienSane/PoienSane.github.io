import { useState } from "react";
import { BarList } from "../components/charts";
import { IDownload, IGlobe } from "../components/icons";
import { Btn, Card, Chip, Empty, GameCard, GameRow, Tabs, isLow } from "../components/ui";
import { SALES, useData } from "../lib/data";
import { csv, date, dateTime, yuan } from "../lib/format";
import type { G } from "../lib/types";

type Tab = "today" | "low" | "best" | "ending" | "region";
const CUR: Record<string, [string, string]> = { US: ["美国", "USD"], JP: ["日本", "JPY"], RU: ["俄罗斯", "RUB"], BR: ["巴西", "BRL"], IN: ["印度", "INR"], UA: ["乌克兰", "UAH"], KZ: ["哈萨克斯坦", "KZT"], HK: ["中国香港", "HKD"] };

export default function Deals() {
  const { games, cat } = useData();
  const [tab, setTab] = useState<Tab>("today");
  const [off, setOff] = useState(0);
  const [max, setMax] = useState(400);
  const [rate, setRate] = useState(0);
  const [onlyZh, setZh] = useState(false);
  const [sort, setSort] = useState("worth");
  const [limit, setLimit] = useState(40);
  const now = Date.now() / 1000;

  const list = games.filter((g) => g.pr && g.pr[2] > 0 && g.pr[2] >= off && (max >= 400 || g.pr[0] <= max * 100) && (g.m.rate ?? 0) * 100 >= rate && (!onlyZh || g.zh > 0))
    .filter((g) => tab === "low" ? isLow(g) : tab === "best" ? g.pr![2] >= 50 && g.m.wilson >= 0.85 : tab === "ending" ? g.pr![3] > now : true);
  const sorts: Record<string, (a: G, b: G) => number> = {
    worth: (a, b) => b.m.worth - a.m.worth, off: (a, b) => b.pr![2] - a.pr![2], price: (a, b) => a.pr![0] - b.pr![0],
    rate: (a, b) => b.m.wilson - a.m.wilson, end: (a, b) => (a.pr![3] || 9e12) - (b.pr![3] || 9e12),
  };
  list.sort(sorts[tab === "ending" ? "end" : sort]);

  const cur = (code: string, v: number) => (cat.fx?.r[CUR[code][1]] ? v / cat.fx.r[CUR[code][1]] : Infinity);
  const gaps = games.filter((g) => g.pr && g.pr[0] > 2000).map((g) => {
    const best = Object.entries(g.reg).map(([c, v]) => ({ c, v: cur(c, v) })).sort((a, b) => a.v - b.v)[0];
    return best ? { g, ...best, gap: 1 - best.v / g.pr![0] } : null;
  }).filter(Boolean).sort((a, b) => b!.gap - a!.gap).slice(0, 25) as { g: G; c: string; v: number; gap: number }[];
  const wins = Object.keys(CUR).map((c) => ({ c, n: games.filter((g) => g.pr && g.reg[c] && Object.entries(g.reg).every(([k, v]) => cur(k, v) >= cur(c, g.reg[c])) && cur(c, g.reg[c]) < g.pr[0]).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-semibold">折扣</h1>
        <Btn onClick={() => csv("playpulse-deals.csv", [["名称", "现价", "原价", "折扣%", "好评率", "入手分", "截止"], ...list.map((g) => [g.n, g.pr![0] / 100, g.pr![1] / 100, g.pr![2], g.m.rate, g.m.worth, g.pr![3] ? dateTime(g.pr![3]) : ""])])}><IDownload size={14} />导出 CSV</Btn>
      </div>

      <Card>
        <ol className="scrollbar-none flex overflow-x-auto">
          {SALES.map((s) => {
            const state = now > s.end ? "已结束" : now >= s.start ? "进行中" : "即将开始";
            return (
              <li key={s.name} className="min-w-40 flex-1">
                <div className="flex items-center"><span className="size-2.5 rounded-full" style={{ background: state === "进行中" ? "var(--accent)" : "var(--faint)" }} /><span className="h-px flex-1 bg-line" /></div>
                <div className={state === "进行中" ? "mt-2 font-semibold" : "mt-2 text-sub"}>{s.name}</div>
                <div className="text-xs text-faint">{date(s.start)} 起 · {state}</div>
              </li>
            );
          })}
        </ol>
      </Card>

      <Tabs value={tab} onChange={(t) => { setTab(t); setLimit(40); }} items={[{ id: "today", label: "全部折扣" }, { id: "best", label: "高折扣高好评" }, { id: "low", label: "本站记录低价" }, { id: "ending", label: "即将结束" }, { id: "region", label: "地区价差" }]} />

      {tab === "region" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
          <Card title="哪个区最常是最低价" icon={<IGlobe size={16} />}>
            <BarList format={(v) => v + " 款"} items={wins.map((w, i) => ({ key: w.c, label: CUR[w.c][0], value: w.n, color: i ? "var(--accent)" : "var(--gold)" }))} />
            <p className="mt-3 text-xs text-faint">按 {date(cat.fx?.at)} 汇率换算。跨区购买可能违反 Steam 用户协议，此处仅作价格参考。</p>
          </Card>
          <Card title="价差最大的游戏">
            {gaps.map((x) => <GameRow key={x.g.id} g={x.g} sub={`国区 ${yuan(x.g.pr![0])} · ${CUR[x.c][0]}约 ${yuan(Math.round(x.v))}`} right={<b className="text-gold">低 {Math.round(x.gap * 100)}%</b>} />)}
          </Card>
        </div>
      ) : (
        <>
          <div className="grid gap-4 rounded-xl border border-line bg-surface p-4 text-xs sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto] lg:items-center">
            <label>折扣至少 <b>{off}%</b><input type="range" min="0" max="90" step="5" value={off} onChange={(e) => setOff(+e.target.value)} /></label>
            <label>价格上限 <b>{max >= 400 ? "不限" : "¥" + max}</b><input type="range" min="10" max="400" step="10" value={max} onChange={(e) => setMax(+e.target.value)} /></label>
            <label>好评率至少 <b>{rate}%</b><input type="range" min="0" max="95" step="5" value={rate} onChange={(e) => setRate(+e.target.value)} /></label>
            <Chip active={onlyZh} onClick={() => setZh(!onlyZh)}>仅支持简中</Chip>
            <select aria-label="排序" value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-lg border border-line bg-surface px-2 py-1">
              <option value="worth">按入手分</option><option value="off">按折扣</option><option value="price">按价格</option><option value="rate">按口碑</option><option value="end">按截止时间</option>
            </select>
          </div>
          <p className="text-xs text-faint">共 {list.length} 款{tab === "low" && `。低价记录始于 ${date(cat.start)}，记录越久越有参考价值。`}</p>
          {list.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
              {list.slice(0, limit).map((g) => <GameCard key={g.id} g={g} note={g.pr![3] > now ? `省 ${yuan(g.pr![1] - g.pr![0])} · 剩 ${Math.ceil((g.pr![3] - now) / 86400)} 天` : `省 ${yuan(g.pr![1] - g.pr![0])}`} />)}
            </div>
          ) : <Empty title="没有符合条件的折扣" action={<Btn onClick={() => { setOff(0); setMax(400); setRate(0); setZh(false); }}>放宽筛选</Btn>} />}
          {limit < list.length && <div className="text-center"><Btn onClick={() => setLimit(limit + 40)}>加载更多</Btn></div>}
        </>
      )}
    </>
  );
}
