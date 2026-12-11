import type { Settings } from "../lib/types";
import { ANALYSIS_LEVELS, DEPTH_CAPS, FIXED_TIMES, LEVELS, PACES } from "../lib/config";
import { Seg, Toggle } from "./widgets";

interface Props {
  s: Settings;
  set: (p: Partial<Settings>) => void;
  onNewGame: () => void;
  onSwapSides: () => void;
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-2">
    <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300/80">{title}</h3>
    {children}
  </section>
);

export default function SettingsPanel({ s, set, onNewGame, onSwapSides }: Props) {
  return (
    <div className="space-y-5 p-4">
      <Section title="对局">
        <div>
          <div className="mb-1 text-xs text-zinc-400">我执（新对局时生效）</div>
          <Seg<Settings["side"]>
            value={s.side}
            onChange={(v) => set({ side: v })}
            options={[
              { v: "w", label: "白方" },
              { v: "b", label: "黑方" },
              { v: "r", label: "随机" },
              { v: "both", label: "双方" },
            ]}
          />
        </div>
        <div>
          <div className="mb-1 text-xs text-zinc-400">我的棋子在棋盘</div>
          <Seg<boolean>
            value={s.userOnTop}
            onChange={(v) => set({ userOnTop: v })}
            options={[
              { v: false, label: "⬇ 下方（常规）" },
              { v: true, label: "⬆ 上方（翻转）" },
            ]}
          />
        </div>
        <div className="flex gap-2">
          <button className="btn flex-1" onClick={onNewGame}>按此设置新开一局</button>
          <button className="btn flex-1" onClick={onSwapSides}>与引擎换边</button>
        </div>
      </Section>

      <Section title="引擎棋力">
        <p className="text-xs leading-relaxed text-zinc-400">等级为引擎参数，不代表经过实测的真实等级分；当前使用单线程 Lite 版本。</p>
        <div className="grid grid-cols-3 gap-1.5">
          {LEVELS.map((l, i) => (
            <button
              key={l.name}
              onClick={() => set({ level: i })}
              className={`rounded-lg px-1.5 py-2 text-center text-xs leading-tight transition ring-1 ${
                s.level === i ? "bg-emerald-500/25 text-white ring-emerald-400" : "bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10"
              }`}
            >
              <div className="font-semibold">{l.name}</div>
              <div className="mt-0.5 font-mono text-[10px] text-zinc-400">{l.elo}</div>
            </button>
          ))}
        </div>
        <p className="text-xs text-zinc-400">{LEVELS[s.level].blurb}（下一步引擎走棋时生效）</p>
      </Section>

      <Section title="思考方式">
        <Toggle
          on={s.humanLike}
          onChange={(v) => set({ humanLike: v })}
          label="拟真人模式"
          hint="像真人一样落子：简单局面秒下，关键局面长考，用时随局面动态变化"
        />
        {s.humanLike ? (
          <div>
            <div className="mb-1 text-xs text-zinc-400">棋手节奏</div>
            <Seg<number> value={s.pace} onChange={(v) => set({ pace: v })} options={PACES.map((p, i) => ({ v: i, label: p }))} />
          </div>
        ) : (
          <div>
            <div className="mb-1 text-xs text-zinc-400">每步固定思考时间</div>
            <Seg<number> value={s.fixedMs} onChange={(v) => set({ fixedMs: v })} options={FIXED_TIMES.map((t) => ({ v: t.ms, label: t.label }))} small />
          </div>
        )}
      </Section>

      <Section title="分析挡位">
        <Seg<number> value={s.analysisLevel} onChange={(v) => set({ analysisLevel: v })} options={ANALYSIS_LEVELS.map((a, i) => ({ v: i, label: a.name }))} />
        <p className="text-xs text-zinc-400">{ANALYSIS_LEVELS[s.analysisLevel].desc}</p>
        <div>
          <div className="mb-1 text-xs text-zinc-400">实时分析深度上限</div>
          <Seg<number> value={s.depthCap} onChange={(v) => set({ depthCap: v })} options={DEPTH_CAPS.map((d) => ({ v: d, label: d >= 99 ? "∞" : String(d) }))} small />
        </div>
        <div>
          <div className="mb-1 text-xs text-zinc-400">全盘复盘深度</div>
          <Seg<number> value={s.reviewDepth} onChange={(v) => set({ reviewDepth: v })} options={[12, 16, 20, 24].map((d) => ({ v: d, label: `${d}` }))} small />
        </div>
      </Section>

      <Section title="界面">
        <Toggle on={s.arrows} onChange={(v) => set({ arrows: v })} label="显示分析箭头" hint="标准以上挡位在棋盘上画出最佳着法" />
        <Toggle on={s.legal} onChange={(v) => set({ legal: v })} label="显示合法落点" />
        <Toggle on={s.coords} onChange={(v) => set({ coords: v })} label="显示坐标" />
        <Toggle on={s.sound} onChange={(v) => set({ sound: v })} label="落子音效" />
        <Toggle on={s.autoQueen} onChange={(v) => set({ autoQueen: v })} label="兵自动升后" hint="关闭则弹出升变选择" />
      </Section>

      <p className="text-[11px] leading-relaxed text-zinc-500">
        引擎：Stockfish 19（NNUE，lite 单线程 WASM）完全在浏览器本地运行，无需联网。限制棋力的等级使用 Stockfish 内置的 UCI_Elo 降级机制。
      </p>
    </div>
  );
}
