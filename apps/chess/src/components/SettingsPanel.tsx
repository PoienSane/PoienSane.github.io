import Icon from "./Icon";
import AiSideSettings from "./AiSideSettings";
import StrengthSelect from "./StrengthSelect";
import { ENGINE_STYLES } from "../lib/engineStyle";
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
  <section className="settings-section space-y-2">
    <h3 className="settings-heading">{title}</h3>
    {children}
  </section>
);

export default function SettingsPanel({ s, set, onNewGame, onSwapSides }: Props) {
  return (
    <div className="settings-layout space-y-5 p-4">
      <div className="settings-intro"><div><span>PLAY YOUR WAY</span><h2>偏好设置</h2><p>调整对局、引擎与界面，打造适合你的棋桌。</p></div><span className="settings-intro-mark" aria-hidden="true"><Icon name="settings" /></span></div>
      <Section title="对局">
        <div>
          <div className="mb-1 text-xs text-zinc-400">对局方式（立即应用到当前局面）</div>
          <Seg<Settings["side"]>
            value={s.side}
            onChange={(v) => set({ side: v })}
            options={[
              { v: "w", label: "白方" },
              { v: "b", label: "黑方" },
              { v: "r", label: "随机" },
              { v: "both", label: "双方" },
              { v: "ai", label: "AI 对战" },
            ]}
          />
        </div>

        <div>
          <div className="mb-1 text-xs text-zinc-400">我的棋子在棋盘</div>
          <Seg<boolean>
            value={s.userOnTop}
            onChange={(v) => set({ userOnTop: v })}
            options={[
              { v: false, label: "下方（常规）" },
              { v: true, label: "上方（翻转）" },
            ]}
          />
        </div>
        <div className="flex gap-2">
          <button className="btn flex-1" onClick={onNewGame}>按此设置新开一局</button>
          <button className="btn flex-1" onClick={onSwapSides}>与引擎换边</button>
        </div>
      </Section>

      <Section title="引擎棋力">
        <p className="text-xs leading-relaxed text-zinc-400">棋力是引擎参数，并非实测等级分；调整时会重新计算当前引擎着法，棋谱不变。</p>
        {s.side === "ai" ? (
          <div className="ai-strengths">
            {(["w", "b"] as const).map(color => <label key={color}>{color === "w" ? "白方" : "黑方"}棋力
              <StrengthSelect label={`${color === "w" ? "白方" : "黑方"} AI 棋力`} value={color === "w" ? s.aiWhiteLevel : s.aiBlackLevel} onChange={n => set(color === "w" ? { aiWhiteLevel: n } : { aiBlackLevel: n })} />
            </label>)}
            <p>双方棋风和思考参数可分别设置。</p>
          </div>
        ) : s.side !== "both" ? (
          <label className="strength-select">对手棋力
            <StrengthSelect label="对手棋力" value={s.level} onChange={n => set({level:n})} />
            <span>{LEVELS[s.level].blurb}</span>
          </label>
        ) : <p className="text-xs text-zinc-400">双方手动走棋时无需设置对手棋力。</p>}
      </Section>

      <Section title="思考方式">
        {s.side === "ai" ? <AiSideSettings s={s} set={set} /> : <>
        <label className="strength-select">棋风
          <select className="setting-select" aria-label="引擎棋风" value={s.engineStyle} onChange={e => set({engineStyle: e.target.value as Settings["engineStyle"]})}>
            {ENGINE_STYLES.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}
          </select>
          <span>{ENGINE_STYLES.find(x => x.value === s.engineStyle)?.hint} 多候选同深度且分数接近时才生效，不能保证棋力更强。</span>
        </label>
        <Toggle
          on={s.humanLike}
          onChange={(v) => set({ humanLike: v })}
          label="拟真人模式"
          hint="根据合法应对、候选差距与评估变化调整时间；搜索结果和所选棋力参数决定着法，并非真实段位模拟"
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
        </>}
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
          <select className="setting-select" aria-label="全盘复盘深度" value={s.reviewDepth} onChange={e => set({ reviewDepth: Number(e.target.value) })}>{[10, 12, 14, 16, 18, 20, 22, 24, 28, 32].map(d => <option key={d} value={d}>{d} 层</option>)}</select>
        </div>
      </Section>

      <Section title="性能与预览">
        <div className="text-xs text-zinc-400">引擎缓存（每个引擎；下次搜索生效）</div>
        <Seg<number> value={s.hashMb} onChange={v => set({ hashMb: v })} options={[32, 64, 128].map(v => ({ v, label: `${v} MB` }))} small />
        <p className="text-xs text-zinc-400">更大缓存可能减少重复搜索，但占用更多内存，不保证更快。低内存设备建议 32 MB。</p>
        <div className="text-xs text-zinc-400">变例预览播放速度</div>
        <Seg<number> value={s.previewMs} onChange={v => set({ previewMs: v })} options={[{ v: 500, label: "快" }, { v: 850, label: "正常" }, { v: 1400, label: "慢" }]} small />
      </Section>

      <Section title="界面">
        <Toggle on={s.arrows} onChange={(v) => set({ arrows: v })} label="显示分析箭头" hint="标准以上挡位在棋盘上画出最佳着法" />
        {s.arrows && <div><div className="mb-1 text-xs text-zinc-400">分析箭头数量</div><Seg<number> value={s.arrowCount} onChange={v => set({ arrowCount: v })} options={[{v: 1, label: "仅首选"}, {v: 3, label: "最多三条"}]} small /></div>}
        <Toggle on={s.legal} onChange={(v) => set({ legal: v })} label="显示合法落点" />
        <Toggle on={s.coords} onChange={(v) => set({ coords: v })} label="显示坐标" />
        <Toggle on={s.moveAnimation} onChange={(v) => set({ moveAnimation: v })} label="引擎落子动画" />
        <Toggle on={s.sound} onChange={(v) => set({ sound: v })} label="落子音效" />
        <Toggle on={s.autoQueen} onChange={(v) => set({ autoQueen: v })} label="兵自动升后" hint="关闭则弹出升变选择" />
      </Section>

      <p className="text-[11px] leading-relaxed text-zinc-500">
        引擎：Stockfish 19（NNUE，lite 单线程 WASM）完全在浏览器本地运行，无需联网。限制棋力的等级使用 Stockfish 内置的 UCI_Elo 或 Skill Level 参数。
      </p>
    </div>
  );
}
