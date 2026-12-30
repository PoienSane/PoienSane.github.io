import { useState } from "react";
import Composer from "@/components/Composer";
import StartButton from "@/components/StartButton";
import { CN_FACTS, FACTS } from "@/lib/knowledge";
import { MODES, MOVES, sanitizeRules, type Rules } from "@/lib/modes";
import { SCHEMES } from "@/lib/engine";

const names = new Intl.DisplayNames(["zh-CN"], { type: "region" });
const META: Record<string, { index: string; color: string; ideal: string }> = {
  classic: { index: "01", color: "#2dd4bf", ideal: "第一次认识一个地区，或想自由比较多条线索。" },
  china: { index: "02", color: "#f59e0b", ideal: "熟悉省级地名、车牌和中国道路标线。" },
  blitz: { index: "03", color: "#fb7185", ideal: "训练第一反应，以及在短时间内避免过度思考。" },
  circle: { index: "04", color: "#a78bfa", ideal: "练习把不确定性换成诚实的置信半径。" },
  pilot: { index: "05", color: "#60a5fa", ideal: "让系统根据遗忘曲线和薄弱区域持续调整难度。" },
  survival: { index: "06", color: "#f97316", ideal: "挑战连续精度，而不是只追求单题高分。" },
};

export default function Play() {
  const [advanced, setAdvanced] = useState(false);
  const countries = Object.values(FACTS).map((f) => [f.code, names.of(f.code) ?? f.code, 0] as [string, string, number]);
  const provinces = CN_FACTS.map((f) => [f.key, 0] as [string, number]);
  const requested = typeof window === "undefined" ? null : new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("start");
  const initialRules: Partial<Rules> | undefined = requested === "weak" || requested === "review" || requested === "pilot" ? { selection: requested } : undefined;
  return <div className="mx-auto max-w-[1280px] px-4 py-8 pb-24 md:pb-8">
    <header className="mb-8 max-w-3xl">
      <div className="eyebrow">核心模式 · {MODES.length} 种，而不是一堆相似入口</div>
      <h1 className="my-3 text-4xl font-bold tracking-tight sm:text-5xl">少而深的训练场</h1>
      <p className="text-muted leading-7">每种模式都有独立的移动、计时、评分和训练目标。先把六种体验打磨好，再按需要组合规则。</p>
    </header>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {MODES.map((mode) => {
        const r = sanitizeRules(mode.rules), meta = META[mode.id];
        return <section key={mode.id} className="card flex flex-col p-5 transition-transform hover:-translate-y-1" style={{ borderTop: `2px solid ${meta.color}` }}>
          <div className="mb-4 flex items-center justify-between">
            <span className="num text-sm font-bold" style={{ color: meta.color }}>{meta.index}</span>
            <span className="chip">{mode.series}</span>
          </div>
          <h2 className="text-2xl font-bold">{mode.name}</h2>
          <p className="mt-2 min-h-12 text-sm leading-6 text-muted">{mode.blurb}</p>
          <dl className="my-5 grid grid-cols-2 gap-3 border-y border-line py-4 text-xs">
            <div><dt className="text-faint">轮数</dt><dd className="num mt-1 text-sm font-semibold">{r.rounds} 轮</dd></div>
            <div><dt className="text-faint">每轮</dt><dd className="mt-1 text-sm font-semibold">{r.time ? `${r.time} 秒` : "不限时"}</dd></div>
            <div><dt className="text-faint">移动</dt><dd className="mt-1 text-sm font-semibold">{MOVES[r.move]}</dd></div>
            <div><dt className="text-faint">评分</dt><dd className="mt-1 text-sm font-semibold">{SCHEMES[r.scheme].label}</dd></div>
          </dl>
          <p className="mb-5 flex-1 text-xs leading-5 text-faint"><span className="mr-2 text-brand">适合</span>{meta.ideal}</p>
          <StartButton body={{ modeId: mode.id }} className="btn btn-primary w-full">开始这套训练</StartButton>
        </section>;
      })}
    </div>
    <details className="card mt-8 overflow-hidden" open={advanced} onToggle={(e) => setAdvanced(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5">
        <span><span className="font-semibold">高级规则组合器</span><span className="ml-3 text-xs text-faint">保留自定义范围、视野和评分规则</span></span>
        <span className="text-brand">{advanced ? "收起" : "展开"}</span>
      </summary>
      <div className="border-t border-line p-4 sm:p-5"><Composer countries={countries} provinces={provinces} initialRules={initialRules}/></div>
    </details>
  </div>;
}
