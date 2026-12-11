import { useMemo, useState } from "react";
import Icon from "./Icon";
import Board, { PieceImg } from "./Board";
import type { Color, Piece, PieceType } from "../lib/types";
import { START_FEN, fenToPieces, piecesToFenBoard, sqToIdx, validateFenStrict } from "../lib/chessutil";
import { Seg } from "./widgets";

const PRESETS: { name: string; fen: string }[] = [
  { name: "标准开局", fen: START_FEN },
  { name: "让后（白方无后）", fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1" },
  { name: "让车（白方无右车）", fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w Qkq - 0 1" },
  { name: "让马（白方无左马）", fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1" },
  { name: "王后 vs 王 残局", fen: "8/8/8/8/4k3/8/8/Q3K3 w - - 0 1" },
  { name: "王车 vs 王 残局", fen: "8/8/8/4k3/8/8/8/R3K3 w - - 0 1" },
  { name: "王兵 vs 王（对王）", fen: "8/8/8/4k3/8/4K3/4P3/8 w - - 0 1" },
  { name: "卢塞纳局面（车兵残局）", fen: "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1" },
  { name: "学者杀（白先一步杀）", fen: "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1" },
  { name: "意大利开局中局", fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 5" },
  { name: "空棋盘（自己摆）", fen: "8/8/8/8/8/8/8/8 w - - 0 1" },
];

const TYPES: PieceType[] = ["k", "q", "r", "b", "n", "p"];

export default function EditorModal({
  initialFen,
  initialSide,
  onApply,
  onClose,
}: {
  initialFen: string;
  initialSide: "w" | "b" | "r" | "both";
  onApply: (fen: string, side: "w" | "b" | "r" | "both") => void;
  onClose: () => void;
}) {
  const [pieces, setPieces] = useState<(Piece | null)[]>(() => fenToPieces(initialFen));
  const [turn, setTurn] = useState<Color>(initialFen.split(" ")[1] === "b" ? "b" : "w");
  const [castle, setCastle] = useState(() => {
    const c = initialFen.split(" ")[2] || "-";
    return { K: c.includes("K"), Q: c.includes("Q"), k: c.includes("k"), q: c.includes("q") };
  });
  const [tool, setTool] = useState<Piece | "erase">({ type: "q", color: "w" });
  const [flip, setFlip] = useState<Color>("w");
  const [side, setSide] = useState<"w" | "b" | "r" | "both">(initialSide);
  const [fenInput, setFenInput] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const fen = useMemo(() => {
    const at = (sq: string) => pieces[sqToIdx(sq)];
    const is = (sq: string, t: PieceType, c: Color) => at(sq)?.type === t && at(sq)?.color === c;
    let cs = "";
    if (castle.K && is("e1", "k", "w") && is("h1", "r", "w")) cs += "K";
    if (castle.Q && is("e1", "k", "w") && is("a1", "r", "w")) cs += "Q";
    if (castle.k && is("e8", "k", "b") && is("h8", "r", "b")) cs += "k";
    if (castle.q && is("e8", "k", "b") && is("a8", "r", "b")) cs += "q";
    return `${piecesToFenBoard(pieces)} ${turn} ${cs || "-"} - 0 1`;
  }, [pieces, turn, castle]);

  const load = (f: string) => {
    const parts = f.trim().split(/\s+/);
    if (!parts[0] || parts[0].split("/").length !== 8) {
      setErr("FEN 格式不正确");
      return;
    }
    setPieces(fenToPieces(f));
    setTurn(parts[1] === "b" ? "b" : "w");
    const c = parts[2] || "-";
    setCastle({ K: c.includes("K"), Q: c.includes("Q"), k: c.includes("k"), q: c.includes("q") });
    setErr(null);
  };

  const place = (sq: string) => {
    setPieces((prev) => {
      const next = [...prev];
      const i = sqToIdx(sq);
      if (tool === "erase") next[i] = null;
      else if (prev[i] && prev[i]!.type === tool.type && prev[i]!.color === tool.color) next[i] = null;
      else next[i] = { ...tool };
      return next;
    });
  };

  const apply = () => {
    const e = validateFenStrict(fen);
    if (e) {
      setErr(e);
      return;
    }
    onApply(fen, side);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="局面编辑器" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:items-center">
      <div className="editor-card w-full max-w-4xl rounded-2xl bg-zinc-900 p-4 shadow-2xl ring-1 ring-white/10 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">局面编辑器 — 从任意局面开始对弈</h2>
          <button onClick={onClose} aria-label="关闭编辑器" className="rounded-lg px-3 py-1 text-zinc-300 hover:bg-white/10">
            <Icon name="close" />
          </button>
        </div>
        <div className="grid gap-5 md:grid-cols-[minmax(0,420px)_1fr]">
          <div>
            <Board pieces={pieces} orientation={flip} onSquareClick={place} onSquareContext={(sq) => setPieces((p) => p.map((x, i) => (i === sqToIdx(sq) ? null : x)))} />
            <p className="mt-2 text-xs text-zinc-400">左键：放置所选棋子（再点同一子则移除）· 右键：删除</p>
          </div>
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-xs text-zinc-400">选择棋子</div>
              {(["w", "b"] as Color[]).map((c) => (
                <div key={c} className="piece-tools mb-1 flex gap-1">
                  {TYPES.map((t) => {
                    const active = tool !== "erase" && tool.type === t && tool.color === c;
                    return (
                      <button
                        key={t}
                        onClick={() => setTool({ type: t, color: c })}
                        className={`h-11 w-11 rounded-lg p-0.5 ring-1 transition ${active ? "bg-emerald-500/30 ring-emerald-400" : "bg-white/5 ring-white/10 hover:bg-white/10"}`}
                      >
                        <PieceImg piece={{ type: t, color: c }} className="h-full w-full" />
                      </button>
                    );
                  })}
                  {c === "w" && (
                    <button
                      onClick={() => setTool("erase")}
                      className={`ml-1 rounded-lg px-3 text-sm ring-1 transition ${tool === "erase" ? "bg-red-500/30 text-white ring-red-400" : "bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10"}`}
                    >
                      擦除
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className="btn" onClick={() => setPieces(new Array(64).fill(null))}>清空</button>
              <button className="btn" onClick={() => load(START_FEN)}>标准开局</button>
              <button className="btn" onClick={() => setFlip(flip === "w" ? "b" : "w")}><Icon name="flip" />翻转</button>
              <select
                className="btn !py-1"
                value=""
                onChange={(e) => {
                  if (e.target.value) load(e.target.value);
                }}
              >
                <option value="">预设局面…</option>
                {PRESETS.map((p) => (
                  <option key={p.name} value={p.fen} className="text-black">
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 text-xs text-zinc-400">轮到谁走</div>
                <Seg<Color> value={turn} onChange={setTurn} options={[{ v: "w", label: "白方" }, { v: "b", label: "黑方" }]} small />
              </div>
              <div>
                <div className="mb-1 text-xs text-zinc-400">我执</div>
                <Seg<"w" | "b" | "r" | "both">
                  value={side}
                  onChange={setSide}
                  options={[{ v: "w", label: "白" }, { v: "b", label: "黑" }, { v: "r", label: "随机" }, { v: "both", label: "双方" }]}
                  small
                />
              </div>
            </div>
            <div>
              <div className="mb-1 text-xs text-zinc-400">易位权</div>
              <div className="flex flex-wrap gap-3 text-sm text-zinc-200">
                {([["K", "白短"], ["Q", "白长"], ["k", "黑短"], ["q", "黑长"]] as const).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-1">
                    <input type="checkbox" checked={castle[k]} onChange={(e) => setCastle({ ...castle, [k]: e.target.checked })} />
                    {l}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 text-xs text-zinc-400">FEN（可粘贴后点「载入」）</div>
              <div className="flex gap-2">
                <input
                  className="min-w-0 flex-1 rounded-lg bg-black/40 px-3 py-2 font-mono text-xs text-zinc-100 outline-none ring-1 ring-white/10 focus:ring-emerald-400"
                  placeholder={fen}
                  value={fenInput}
                  onChange={(e) => setFenInput(e.target.value)}
                />
                <button className="btn" onClick={() => fenInput.trim() && load(fenInput)}>载入</button>
              </div>
              <div className="mt-1 break-all font-mono text-[11px] text-zinc-500">{fen}</div>
            </div>
            {err && <div className="rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-300">{err}</div>}
            <div className="flex gap-2 pt-1">
              <button onClick={apply} className="flex-1 rounded-xl bg-emerald-500 px-4 py-3 font-bold text-white shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400">
                <Icon name="play" />从此局面开始对弈
              </button>
              <button onClick={onClose} className="btn">取消</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
