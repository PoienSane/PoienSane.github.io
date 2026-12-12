import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fenToPieces, idxToSq, sqToIdx } from "../lib/chessutil";
import type { Color } from "../lib/types";
import type { VariationStep } from "../lib/variation";
import { PieceImg } from "./Board";
import Icon from "./Icon";

export interface PreviewData {
  fen: string;
  steps: VariationStep[];
  index: number;
  x: number;
  y: number;
  pinned: boolean;
}
interface Props {
  data: PreviewData;
  orientation: Color;
  theme: "light" | "dark";
  previewMs: number;
  animate: boolean;
  onIndex: (index: number) => void;
  onClose: () => void;
  onEnter: () => void;
  onLeave: () => void;
}

export default function VariationPreview({ data, orientation, theme, previewMs, animate, onIndex, onClose, onEnter, onLeave }: Props) {
  const [playing, setPlaying] = useState(false);
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => { const resize = () => setViewport({ width: window.innerWidth, height: window.innerHeight }); window.addEventListener("resize", resize); return () => window.removeEventListener("resize", resize); }, []);
  const { steps, index } = data;
  const onIndexRef = useRef(onIndex);
  onIndexRef.current = onIndex;
  useEffect(() => { setPlaying(false); }, [data.fen, steps]);
  useEffect(() => {
    if (!playing) return;
    if (index >= steps.length - 1) { setPlaying(false); return; }
    const timer = window.setTimeout(() => onIndexRef.current(index + 1), previewMs);
    return () => window.clearTimeout(timer);
  }, [playing, index, steps.length, previewMs]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const step = steps[index];
  const pieces = fenToPieces(step?.fen ?? data.fen);
  const pos = (sq: string) => {
    const i = sqToIdx(sq), f = i % 8, r = Math.floor(i / 8);
    return orientation === "w" ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
  };
  const from = step ? pos(step.from) : null, to = step ? pos(step.to) : null;
  const width = Math.min(276, viewport.width - 20);
  const x = Math.max(10, Math.min(data.x - width - 12 >= 10 ? data.x - width - 12 : data.x, viewport.width - width - 10));
  const y = Math.max(10, Math.min(data.y, viewport.height - Math.min(viewport.height - 20, width + 118) - 10));
  return createPortal(
    <section className="variation-popover" data-theme={theme} data-variation-preview aria-label="候选变例预览" style={{ left: x, top: y, width }} onMouseEnter={onEnter} onMouseLeave={onLeave} onKeyDown={e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); setPlaying(false); onIndex(index + (e.key === "ArrowLeft" ? -1 : 1)); } }}>
      <div className="variation-header"><div><b>变例预览</b><span>{index + 1} / {steps.length} · {step ? `${step.label} ${step.san}` : "起始局面"}</span></div><button className="variation-icon" type="button" aria-label="关闭变例预览" onClick={onClose}><Icon name="close" /></button></div>
      <div className="mini-board" tabIndex={0} data-fen={step?.fen ?? data.fen} aria-label={step ? `预览 ${step.label} ${step.san} 后的局面` : "变例起始局面"}>
        {Array.from({ length: 64 }, (_, i) => {
          const col = i % 8, row = Math.floor(i / 8);
          const file = orientation === "w" ? col : 7 - col, rank = orientation === "w" ? 7 - row : row;
          const sq = idxToSq(rank * 8 + file);
          return <div key={sq} className={`mini-square ${(file + rank) % 2 ? "mini-light" : "mini-dark"} ${step && (sq === step.from || sq === step.to) ? "mini-last" : ""}`} />;
        })}
        {pieces.map((piece, i) => {
          if (!piece) return null;
          const sq = idxToSq(i), p = pos(sq), moving = !!step && sq === step.to && !!from && !!to;
          const style = { left: `${p.x * 12.5}%`, top: `${p.y * 12.5}%`, ...(moving && from && to ? { "--move-x": `${(from.x - to.x) * 100}%`, "--move-y": `${(from.y - to.y) * 100}%` } : {}) } as React.CSSProperties;
          return <div key={`${sq}-${piece.color}${piece.type}-${moving ? step?.uci : ""}`} className={`mini-piece ${moving && animate ? "mini-piece-moving" : ""}`} data-square={sq} data-piece={`${piece.color}${piece.type}`} style={style}><PieceImg piece={piece} className="h-full w-full" /></div>;
        })}
      </div>
      <div className="variation-controls">
        <button className="variation-icon" type="button" aria-label="预览上一步" aria-disabled={index < 0} onClick={() => { if (index < 0) return; setPlaying(false); onIndex(index - 1); }}><Icon name="prev" /></button>
        <button className="variation-play" type="button" onClick={() => { if (index >= steps.length - 1 && !playing) onIndex(-1); setPlaying(!playing); }}>{playing ? "暂停" : "播放"}</button>
        <button className="variation-icon" type="button" aria-label="预览下一步" aria-disabled={index >= steps.length - 1} onClick={() => { if (index >= steps.length - 1) return; setPlaying(false); onIndex(index + 1); }}><Icon name="next" /></button>
      </div>
      <div className="variation-note">仅预览 · ← → 步进 · Esc 关闭</div>
    </section>, document.body
  );
}
