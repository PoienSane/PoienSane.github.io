/** 历史记录面板：本站累积观测到的峰值在线与价格变动。只展示真实采到的点，不插值、不推算。 */
import { ExternalLink } from "lucide-react";
import { useAsync } from "../lib/cloud";
import type { Game } from "../lib/data";
import { dbRating, gameRecord } from "../lib/extra";
import { dateOf, num, yuan } from "../lib/util";
import { PALETTE, TimeChart, type Pt } from "./charts";
import { Panel, Skel } from "./ui";

export default function RecordPanel({ g }: { g: Game }) {
  const rec = useAsync(`record-${g.id}`, () => gameRecord(g.id));
  const r = rec.data;
  const low = r?.low ?? null;
  const rating = dbRating(g.pct, g.count);
  const prices = r?.prices ?? [];
  const cells: [string, string, string, string?][] = [
    ["观测峰值在线", r?.peak ? num(r.peak[0]) : "—", r?.peak ? dateOf(r.peak[1]) : "尚未采到在线数据"],
    ["记录最低价", low ? yuan(low.price) : "—", low ? `${dateOf(low.ts)}${low.discount ? ` · -${low.discount}%` : ""}` : "还没见过打折", "var(--gold)"],
    ["距最低价", low && g.price > 0 ? (g.price <= low.price ? "持平" : `+${yuan(g.price - low.price)}`) : "—", low && g.price > 0 ? (g.price <= low.price ? (low.seenHigher ? "当前就是记录低点" : "记录期内未变过价") : "可以再等等") : "无法比较", low && g.price > 0 && g.price <= low.price ? "var(--up)" : undefined],
    ["综合评分", rating ? rating.toFixed(2) : "—", "按评测量向 50% 收缩（SteamDB 公开算法）"],
  ];
  return (
    <Panel id="records" title="历史记录" extra={<>{r?.since ? <span>本站记录起于 {dateOf(r.since)}，随每次采集累积</span> : null}<a className="inline-flex items-center gap-1 text-accent" href={`https://steamdb.info/app/${g.id}/charts/`} target="_blank" rel="noreferrer">在 SteamDB 查更早历史<ExternalLink size={11} /></a></>}>
      {rec.loading ? <Skel h={200} /> : (
        <>
          <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-4">
            {cells.map(([k, v, s, c]) => (
              <div key={k} className="rounded-lg bg-raise px-3 py-2">
                <div className="text-[12px] text-faint">{k}</div>
                <div className="num text-[20px] font-bold leading-snug" style={{ color: c }}>{v}</div>
                <div className="truncate text-[12px] text-faint" title={s}>{s}</div>
              </div>
            ))}
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <h3 className="m-0 mb-1 text-[13.5px]">逐日观测峰值</h3>
              {(r?.daily.length ?? 0) > 1
                ? <TimeChart height={170} area series={[{ name: "当日峰值", color: PALETTE[1], data: r!.daily.map(([d, v]) => [d * 86400, v] as Pt) }]} />
                : <div className="grid h-[120px] place-items-center rounded-lg border border-dashed border-line px-3 text-center text-[13px] text-faint">{r?.daily.length ? "目前只有 1 天的记录，明天起会连成曲线。" : "这款游戏还不在在线采样范围内。"}</div>}
            </div>
            <div className="min-w-0">
              <h3 className="m-0 mb-1 text-[13.5px]">价格变动记录</h3>
              {prices.length ? (
                <div className="max-h-[180px] overflow-auto rounded-lg border border-line">
                  {[...prices].reverse().map(([d, p, off], i, all) => {
                    const before = all[i + 1]?.[1];
                    return (
                      <div key={`${d}-${p}`} className="flex items-center gap-2 border-b border-line px-2.5 py-1 text-[13px] last:border-0">
                        <span className="num text-faint">{dateOf(d * 86400)}</span>
                        {off > 0 && <span className="num rounded-[3px] bg-[var(--off)] px-1 text-[11.5px] font-bold text-[var(--off-ink)]">-{off}%</span>}
                        <span className="ml-auto text-[12px]">{before != null && before !== p && <span className={p < before ? "text-up" : "text-down"}>{p < before ? "降价" : "涨价"}</span>}</span>
                        <b className="num w-16 text-right">{yuan(p)}</b>
                      </div>
                    );
                  })}
                </div>
              ) : <div className="grid h-[120px] place-items-center rounded-lg border border-dashed border-line px-3 text-center text-[13px] text-faint">记录期内还没有观察到折扣或调价。</div>}
            </div>
          </div>
        </>
      )}
    </Panel>
  );
}
