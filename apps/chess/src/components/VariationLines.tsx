import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Color, Line } from "../lib/types";
import { scoreStr } from "../lib/analysis";
import { variationSteps, type VariationStep } from "../lib/variation";
import VariationPreview, { type PreviewData } from "./VariationPreview";

type ShowPreview = (e: React.MouseEvent<HTMLButtonElement> | React.FocusEvent<HTMLButtonElement>, steps: VariationStep[], index: number, pinned: boolean) => void;
interface RowProps { fen: string; line: Line; focused: boolean; expanded: boolean; onFocusLine: (n: number) => void; onLeave: () => void; show: ShowPreview; }
function VariationRow({ fen, line, focused, expanded, onFocusLine, onLeave, show }: RowProps) {
  // 仅在局面或变例实际变化时重放，避免引擎信息刷新时反复计算相同棋谱。
  const pvKey = line.pv.join(" ");
  const steps = useMemo(() => variationSteps(fen, pvKey ? pvKey.split(" ") : [], 16), [fen, pvKey]);
  return <div className="candidate-line" onMouseLeave={onLeave}>
    <button type="button" onClick={() => onFocusLine(line.multipv)} aria-pressed={focused} aria-label={`聚焦第 ${line.multipv} 条变例`} title="聚焦此变例的棋盘箭头" className="variation-score">{scoreStr(line)}</button>
    <div className="variation-moves">
      {steps.slice(0, expanded ? 16 : 6).map((step, i) => <span className="variation-token" key={`${i}-${step.uci}`}>
        {step.label && <span className="variation-number">{step.label}</span>}
        <button type="button" className="variation-move" aria-label={`预览第 ${line.multipv} 条变例 ${step.label} ${step.san}`} onMouseEnter={e => show(e, steps, i, false)} onFocus={e => show(e, steps, i, true)} onClick={e => show(e, steps, i, true)}>{step.san}</button>
      </span>)}
      {!expanded && steps.length > 6 && <span className="variation-ellipsis">…</span>}
    </div>
  </div>;
}
interface Props { fen: string; lines: Line[]; focused: number | null; onFocusLine: (n: number) => void; orientation: Color; theme: "light" | "dark"; previewMs: number; animate: boolean; }
export default function VariationLines({ fen, lines, focused, onFocusLine, orientation, theme, previewMs, animate }: Props) {
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [expanded, setExpanded] = useState(false);
  const timer = useRef<number | null>(null);
  const clearTimer = () => { if (timer.current !== null) window.clearTimeout(timer.current); timer.current = null; };
  useEffect(() => { setPreview(null); setExpanded(false); clearTimer(); }, [fen]);
  useEffect(() => () => clearTimer(), []);
  useEffect(() => {
    if (!preview?.pinned) return;
    const outside = (e: PointerEvent) => { const target = e.target as Element; if (!target.closest("[data-variation-preview], .variation-move")) setPreview(null); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [preview?.pinned]);
  const close = useCallback(() => { clearTimer(); setPreview(null); }, []);
  const leave = () => { clearTimer(); timer.current = window.setTimeout(() => setPreview(p => p?.pinned ? p : null), 240); };
  const show: ShowPreview = (e, steps, index, pinned) => {
    clearTimer();
    const rect = e.currentTarget.getBoundingClientRect();
    setPreview(p => !pinned && p?.pinned ? p : { fen, steps, index, x: rect.left, y: rect.top, pinned });
  };
  const setIndex = useCallback((index: number) => setPreview(p => p ? { ...p, index: Math.max(-1, Math.min(index, p.steps.length - 1)) } : p), []);
  return <div className="variation-section">
    <div className="variation-title"><span>候选变例 · 指向或点选着法</span><button type="button" onClick={() => setExpanded(!expanded)}>{expanded ? "收起" : "展开"}</button></div>
    <div className="variation-list">{lines.map(ln => <VariationRow key={ln.multipv} fen={fen} line={ln} focused={focused === ln.multipv} expanded={expanded} onFocusLine={onFocusLine} onLeave={leave} show={show} />)}</div>
    {preview && <VariationPreview data={preview} theme={theme} previewMs={previewMs} animate={animate} orientation={orientation} onIndex={setIndex} onClose={close} onEnter={clearTimer} onLeave={leave} />}
  </div>;
}
