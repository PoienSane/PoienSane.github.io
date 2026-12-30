"use client";
import { useState } from "react";
import { SCHEMES, type Scheme } from "@/lib/engine";
import { CONTINENTS, DEFAULT_RULES, LABELS, MOVES, SELECTIONS, VIEWS, sanitizeRules, type Rules } from "@/lib/modes";
import StartButton from "./StartButton";

function Seg({ label, value, options, set }: { label: string; value: string | number; options: [string | number, string][]; set: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="eyebrow mb-2">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, l]) => <button type="button" key={v} aria-pressed={value === v} onClick={() => set(String(v))} className={`btn btn-sm ${value === v ? "btn-primary" : ""}`}>{l}</button>)}
      </div>
    </fieldset>
  );
}

export default function Composer({ countries, provinces, initialRules }: { countries: [string, string, number][]; provinces: [string, number][]; initialRules?: Partial<Rules> }) {
  const [r, setR] = useState<Rules>(() => sanitizeRules({ ...DEFAULT_RULES, ...initialRules }));
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setR((p) => ({ ...p, [k]: v }));
  const minutes = Math.ceil((r.rounds * (r.time || 75)) / 60);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="card space-y-5 p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">范围
            <select className="field mt-1" value={r.scope} onChange={(e) => set("scope", e.target.value)}>
              <option value="world">全部</option><option value="cn">中国区</option><option value="overseas">海外区</option>
              <optgroup label="大洲">{Object.entries(CONTINENTS).map(([k, v]) => <option key={k} value={`cont:${k}`}>{v}</option>)}</optgroup>
              {provinces.length > 0 && <optgroup label="中国省级">{provinces.map(([p, n]) => <option key={p} value={`cnp:${p}`}>{p}{n ? `（${n}）` : ""}</option>)}</optgroup>}
              <optgroup label="国家">{countries.map(([cc, name, n]) => <option key={cc} value={`cc:${cc}`}>{name}{n ? `（${n}）` : ""}</option>)}</optgroup>
            </select>
          </label>
          <label className="text-sm">选题
            <select className="field mt-1" value={r.selection} onChange={(e) => set("selection", e.target.value as Rules["selection"])}>{Object.entries(SELECTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="text-sm">默认标注档
            <select className="field mt-1" value={r.labels} onChange={(e) => set("labels", Number(e.target.value))}>{LABELS.map((l, i) => <option key={l} value={i}>{l}</option>)}</select>
          </label>
        </div>
        <Seg label="移动" value={r.move} options={Object.entries(MOVES)} set={(v) => set("move", v as Rules["move"])} />
        <Seg label="视野" value={r.view} options={Object.entries(VIEWS)} set={(v) => set("view", v as Rules["view"])} />
        <Seg label="每轮时间" value={r.time} options={[[0, "不限"], [10, "10 秒"], [30, "30 秒"], [60, "60 秒"], [120, "2 分钟"], [180, "3 分钟"]]} set={(v) => set("time", Number(v))} />
        <Seg label="轮数" value={r.rounds} options={[1, 5, 10, 20, 50].map((n) => [n, `${n} 轮`])} set={(v) => set("rounds", Number(v))} />
        <Seg label="评分制" value={r.scheme} options={Object.entries(SCHEMES).map(([k, v]) => [k, v.label])} set={(v) => set("scheme", v as Scheme)} />
        <p className="text-xs text-faint">{SCHEMES[r.scheme].desc}</p>
        <div className="flex flex-wrap gap-4 text-sm">
          {([["decay", "递减计时"], ["survival", "生存缩圈"], ["circle", "手动置信圈"], ["hints", "允许提示"]] as const).map(([k, l]) => (
            <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={r[k]} onChange={(e) => set(k, e.target.checked)} />{l}</label>
          ))}
        </div>
      </div>
      <aside className="card h-fit space-y-3 p-5 lg:sticky lg:top-20">
        <div className="eyebrow">实时预览</div>
        <div className="text-2xl font-bold">{r.rounds} 轮 · 约 {minutes} 分钟</div>
        <div className="flex flex-wrap gap-1.5">
          <span className="chip">{["none", "nmpz", "rotate", "zoom"].includes(r.move) ? "🔒 移动" : "可移动"}</span>
          <span className="chip">{["nmpz", "zoom"].includes(r.move) ? "🔒 转向" : "可转向"}</span>
          <span className="chip">{["nmpz", "rotate"].includes(r.move) ? "🔒 缩放" : "可缩放"}</span>
          <span className="chip">{SCHEMES[r.scheme].label}</span>
          <span className="chip">L{r.labels}</span>
        </div>
        <p className="text-xs text-muted">自定义对局计入个人画像，不进每日榜。</p>
        <StartButton body={{ modeId: "custom", rules: r }} className="btn btn-primary w-full !py-3">开始对局</StartButton>
      </aside>
    </div>
  );
}
