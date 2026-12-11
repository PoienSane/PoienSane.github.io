import { useRef, useState, type ReactNode } from "react";
import type { Color, Piece } from "../lib/types";
import { FILES, idxToSq, sqToIdx } from "../lib/chessutil";
import { PIECE_IMG } from "../engine/pieces";

export interface Arrow {
  from: string;
  to: string;
  color: string;
  opacity?: number;
  width?: number;
}

interface Props {
  pieces: (Piece | null)[];
  orientation: Color;
  lastMove?: { from: string; to: string } | null;
  animate?: boolean;
  animKey?: string | number;
  checkSq?: string | null;
  selected?: string | null;
  targets?: { sq: string; capture: boolean }[];
  arrows?: Arrow[];
  hintSq?: string[];
  canDrag?: (sq: string) => boolean;
  onPickup?: (sq: string) => void;
  onSquareClick?: (sq: string) => void;
  onSquareContext?: (sq: string) => void;
  onDrop?: (from: string, to: string) => void;
  showCoords?: boolean;
  children?: ReactNode;
}

export function PieceImg({ piece, className = "" }: { piece: Piece; className?: string }) {
  return (
    <div
      className={className}
      style={{
        backgroundImage: `url("${PIECE_IMG[piece.color + piece.type]}")`,
        backgroundSize: "100% 100%",
      }}
    />
  );
}

function colRow(idx: number, o: Color) {
  const f = idx % 8;
  const r = Math.floor(idx / 8);
  return o === "w" ? { col: f, row: 7 - r } : { col: 7 - f, row: r };
}

function arrowPath(x1: number, y1: number, x2: number, y2: number, w: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const head = 0.34;
  const hw = w * 1.9;
  const sx = x1 + ux * 0.18;
  const sy = y1 + uy * 0.18;
  const bx = x2 - ux * head;
  const by = y2 - uy * head;
  const pts = [
    [sx + (px * w) / 2, sy + (py * w) / 2],
    [bx + (px * w) / 2, by + (py * w) / 2],
    [bx + px * hw, by + py * hw],
    [x2 - ux * 0.04, y2 - uy * 0.04],
    [bx - px * hw, by - py * hw],
    [bx - (px * w) / 2, by - (py * w) / 2],
    [sx - (px * w) / 2, sy - (py * w) / 2],
  ];
  return pts.map((p) => p.join(",")).join(" ");
}

export default function Board({
  pieces,
  orientation,
  lastMove,
  animate,
  animKey,
  checkSq,
  selected,
  targets = [],
  arrows = [],
  hintSq = [],
  canDrag,
  onPickup,
  onSquareClick,
  onSquareContext,
  onDrop,
  showCoords = true,
  children,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [keyboardSq, setKeyboardSq] = useState("e2");
  const [keyboardActive, setKeyboardActive] = useState(false);
  const [drag, setDrag] = useState<{ from: string; piece: Piece; x: number; y: number; moved: boolean; wasSel: boolean; sx: number; sy: number } | null>(null);

  const sqFromPoint = (cx: number, cy: number): string | null => {
    const el = ref.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const col = Math.floor(((cx - r.left) / r.width) * 8);
    const row = Math.floor(((cy - r.top) / r.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    const f = orientation === "w" ? col : 7 - col;
    const rk = orientation === "w" ? 7 - row : row;
    return idxToSq(rk * 8 + f);
  };

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const sq = sqFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    const pc = pieces[sqToIdx(sq)];
    if (pc && canDrag?.(sq)) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const wasSel = selected === sq;
      onPickup?.(sq);
      setDrag({ from: sq, piece: pc, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, wasSel });
    } else onSquareClick?.(sq);
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const moved = drag.moved || Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6;
    setDrag({ ...drag, x: e.clientX, y: e.clientY, moved });
  };
  const up = (e: React.PointerEvent) => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    const to = sqFromPoint(e.clientX, e.clientY);
    if (d.moved) {
      if (to && to !== d.from) onDrop?.(d.from, to);
    } else if (d.wasSel) onSquareClick?.(d.from);
  };

  const size = ref.current ? ref.current.getBoundingClientRect().width / 8 : 60;
  const sqStyle = (idx: number) => {
    const { col, row } = colRow(idx, orientation);
    return { left: `${col * 12.5}%`, top: `${row * 12.5}%`, width: "12.5%", height: "12.5%" };
  };
  const center = (sq: string) => {
    const { col, row } = colRow(sqToIdx(sq), orientation);
    return [col + 0.5, row + 0.5] as const;
  };

  return (
    <div
      ref={ref}
      tabIndex={0}
      role="application"
      aria-label={`国际象棋棋盘。方向键移动，回车或空格选择棋格。当前 ${keyboardSq}`}
      onFocus={() => setKeyboardActive(true)}
      onBlur={() => setKeyboardActive(false)}
      onKeyDown={(e) => {
        const delta: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        if (delta[e.key]) {
          e.preventDefault(); e.stopPropagation();
          const { col, row } = colRow(sqToIdx(keyboardSq), orientation);
          const [dx, dy] = delta[e.key];
          const nextCol = Math.max(0, Math.min(7, col + dx));
          const nextRow = Math.max(0, Math.min(7, row + dy));
          const file = orientation === "w" ? nextCol : 7 - nextCol;
          const rank = orientation === "w" ? 7 - nextRow : nextRow;
          setKeyboardSq(idxToSq(rank * 8 + file));
        } else if (e.key === "Enter" || e.key === " ") {
          e.preventDefault(); e.stopPropagation(); onSquareClick?.(keyboardSq);
        }
      }}
      className="relative aspect-square w-full select-none touch-none overflow-hidden rounded-md shadow-2xl shadow-black/50 ring-1 ring-black/40"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => setDrag(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        const sq = sqFromPoint(e.clientX, e.clientY);
        if (sq) onSquareContext?.(sq);
      }}
    >
      {/* 底格 */}
      {Array.from({ length: 64 }, (_, i) => {
        const { col, row } = colRow(i, orientation);
        const light = (col + row) % 2 === 0;
        const sq = idxToSq(i);
        const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
        return (
          <div key={i} className="absolute" style={{ ...sqStyle(i), background: light ? "#dedbd0" : "#879789" }}>
            {keyboardActive && keyboardSq === sq && <div className="keyboard-square" />}
            {isLast && <div className="absolute inset-0" style={{ background: "rgba(219, 190, 99, 0.42)" }} />}
            {selected === sq && <div className="absolute inset-0" style={{ background: "rgba(94, 157, 130, 0.50)" }} />}
            {hintSq.includes(sq) && <div className="absolute inset-0" style={{ background: "rgba(56, 189, 248, 0.45)" }} />}
            {checkSq === sq && (
              <div
                className="absolute inset-0"
                style={{ background: "radial-gradient(circle, rgba(255,0,0,.95) 0%, rgba(231,0,0,.7) 30%, rgba(169,0,0,0) 72%)" }}
              />
            )}
            {showCoords && col === 0 && (
              <span className="absolute left-[3px] top-[1px] text-[10px] font-bold leading-none sm:text-xs" style={{ color: light ? "#687c6c" : "#edf0e9" }}>
                {orientation === "w" ? Math.floor(i / 8) + 1 : Math.floor(i / 8) + 1}
              </span>
            )}
            {showCoords && row === 7 && (
              <span className="absolute bottom-[1px] right-[3px] text-[10px] font-bold leading-none sm:text-xs" style={{ color: light ? "#687c6c" : "#edf0e9" }}>
                {FILES[i % 8]}
              </span>
            )}
          </div>
        );
      })}

      {/* 合法落点 */}
      {targets.map((t) => (
        <div key={"t" + t.sq} className="pointer-events-none absolute flex items-center justify-center" style={sqStyle(sqToIdx(t.sq))}>
          {t.capture ? (
            <div className="h-[92%] w-[92%] rounded-full border-[5px] border-black/30" />
          ) : (
            <div className="h-[30%] w-[30%] rounded-full bg-black/25" />
          )}
        </div>
      ))}

      {/* 棋子 */}
      {pieces.map((pc, i) => {
        if (!pc) return null;
        const sq = idxToSq(i);
        const isAnim = animate && lastMove && lastMove.to === sq;
        let style: React.CSSProperties = { ...sqStyle(i) };
        if (isAnim && lastMove) {
          const a = colRow(sqToIdx(lastMove.from), orientation);
          const b = colRow(i, orientation);
          style = { ...style, ["--dx" as string]: `${(a.col - b.col) * 100}%`, ["--dy" as string]: `${(a.row - b.row) * 100}%` };
        }
        return (
          <div
            key={`${sq}-${pc.color}${pc.type}-${isAnim ? animKey : ""}`}
            className={`pointer-events-none absolute ${isAnim ? "sf-slide" : ""}`}
            style={{ ...style, opacity: drag && drag.moved && drag.from === sq ? 0.3 : 1, zIndex: isAnim ? 5 : 2 }}
          >
            <PieceImg piece={pc} className="h-full w-full" />
          </div>
        );
      })}

      {/* 箭头 */}
      <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full" viewBox="0 0 8 8">
        {arrows.map((a) => {
          if (a.from === a.to) return null;
          const [x1, y1] = center(a.from);
          const [x2, y2] = center(a.to);
          return (
            <polygon
              key={`${a.from}-${a.to}`}
              className="analysis-arrow"
              data-from={a.from} data-to={a.to}
              points={arrowPath(x1, y1, x2, y2, a.width ?? 0.17)}
              fill={a.color}
              opacity={a.opacity ?? 0.8}
              stroke="rgba(0,0,0,0.25)"
              strokeWidth="0.02"
            />
          );
        })}
      </svg>

      <div className="absolute inset-0 z-20 pointer-events-none">
        <div className="pointer-events-auto contents">{children}</div>
      </div>

      {/* 拖拽幽灵 */}
      {drag && drag.moved && (
        <div
          className="pointer-events-none fixed z-50"
          style={{ left: drag.x - size * 0.6, top: drag.y - size * 0.6, width: size * 1.2, height: size * 1.2 }}
        >
          <PieceImg piece={drag.piece} className="h-full w-full drop-shadow-xl" />
        </div>
      )}
    </div>
  );
}
