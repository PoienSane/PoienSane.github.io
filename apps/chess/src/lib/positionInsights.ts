import { Chess, type Square } from "chess.js";

export interface PositionInsight { label: string; value: string; detail: string }
const files = "abcdefgh";
const names = { w: "白", b: "黑" } as const;
type Side = "w" | "b";

/** Descriptive position facts only: attacks are geometric, not proof of legal tactics. */
export function positionInsights(fen: string): PositionInsight[] {
  try {
    const game = new Chess(fen);
    const pieces = game.board().flat().filter((p): p is NonNullable<typeof p> => !!p);
    const pawns = (side: Side) => pieces.filter(p => p.type === "p" && p.color === side);
    const both = (fn: (side: Side) => string | number) => `白 ${fn("w")} · 黑 ${fn("b")}`;
    const onFile = (side: Side, file: string) => pawns(side).filter(p => p.square[0] === file).length;
    const islands = (side: Side) => files.split("").reduce((n, f, i) => n + (onFile(side, f) > 0 && (i === 0 || !onFile(side, files[i - 1])) ? 1 : 0), 0);
    const doubled = (side: Side) => files.split("").reduce((n, f) => n + Math.max(0, onFile(side, f) - 1), 0);
    const isolated = (side: Side) => pawns(side).filter(p => {
      const i = files.indexOf(p.square[0]);
      return !(i > 0 && onFile(side, files[i - 1])) && !(i < 7 && onFile(side, files[i + 1]));
    }).length;
    const passed = (side: Side) => pawns(side).filter(p => !pawns(side === "w" ? "b" : "w").some(enemy =>
      Math.abs(files.indexOf(enemy.square[0]) - files.indexOf(p.square[0])) <= 1 &&
      (side === "w" ? enemy.square[1] > p.square[1] : enemy.square[1] < p.square[1]))).map(p => p.square);
    const center = ["d4", "e4", "d5", "e5"] as Square[];
    const controlled = (side: Side) => center.filter(s => game.isAttacked(s, side)).length;
    const kingPressure = (side: Side) => {
      const k = pieces.find(p => p.type === "k" && p.color === side);
      if (!k) return 0;
      const x = files.indexOf(k.square[0]), y = Number(k.square[1]);
      let n = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const a = x + dx, b = y + dy;
        if ((dx || dy) && a >= 0 && a < 8 && b >= 1 && b <= 8 && game.isAttacked(`${files[a]}${b}` as Square, side === "w" ? "b" : "w")) n++;
      }
      return n;
    };
    const hanging = (side: Side) => pieces.filter(p => p.color === side && p.type !== "k" && game.isAttacked(p.square, side === "w" ? "b" : "w") && !game.isAttacked(p.square, side)).map(p => p.square);
    const legal = game.moves({ verbose: true });
    const rights = fen.split(/\s+/)[2] || "-";
    const rightText = (side: Side) => {
      const ks = side === "w" ? "K" : "k", qs = side === "w" ? "Q" : "q";
      const r = [rights.includes(ks) ? "王翼" : "", rights.includes(qs) ? "后翼" : ""].filter(Boolean);
      return r.length ? r.join("、") : "无";
    };
    const squares = (arr: string[]) => arr.length ? arr.join("、") : "无";
    const half = Number(fen.split(/\s+/)[4]) || 0;
    const openFiles = files.split("").filter(f => !onFile("w", f) && !onFile("b", f));
    const semiOpen = (side: Side) => files.split("").filter(f => !onFile(side, f) && onFile(side === "w" ? "b" : "w", f));
    const developed = (side: Side) => pieces.filter(p => p.color === side && (p.type === "n" || p.type === "b") && !([side === "w" ? "b1" : "b8", side === "w" ? "g1" : "g8", side === "w" ? "c1" : "c8", side === "w" ? "f1" : "f8"].includes(p.square))).length;
    return [
      { label: "轮次与行动", value: `${names[game.turn()]}方 · ${legal.length} 着`, detail: game.isCheck() ? "当前正被将军，必须先解将。" : "仅统计当前行棋方合法着法。" },
      { label: "将军机会", value: `${legal.filter(m => /[+#]/.test(m.san)).length} 着`, detail: "只统计当前合法将军与将杀。" },
      { label: "吃子机会", value: `${legal.filter(m => !!m.captured).length} 着`, detail: "合法吃子不等于一定赢子。" },
      { label: "升变机会", value: `${legal.filter(m => !!m.promotion).length} 着`, detail: "同一兵的不同升变选项分别计数。" },
      { label: "开放线", value: `${openFiles.length} 条`, detail: `双方均无兵的纵线：${squares(openFiles)}；开放线不代表一定可安全占据。` },
      { label: "半开放线", value: both(s => semiOpen(s).length), detail: `己方无兵、对方有兵的纵线。白：${squares(semiOpen("w"))}；黑：${squares(semiOpen("b"))}。` },
      { label: "轻子离开初始格", value: both(s => developed(s)), detail: "统计不在马象四个初始格的己方马和象，不等同于完成出子，升变棋子也计入。" },
      { label: "当前可易位", value: `${legal.filter(m => m.san.startsWith("O-O")).length} 着`, detail: "只统计行棋方现在合法的易位，区别于仅保留的易位权。" },
      { label: "中心控制", value: both(s => controlled(s)), detail: "双方分别攻击 d4、e4、d5、e5 的格数；同一格可被双方同时控制。" },
      { label: "王周边压力", value: both(s => kingPressure(s)), detail: "王周围受到对方攻击的格数；不代表可合法落王或必然有杀。" },
      { label: "受攻未守", value: both(s => hanging(s).length), detail: `白：${squares(hanging("w"))}；黑：${squares(hanging("b"))}。仅按攻击关系粗看，牵制及交换需另算。` },
      { label: "兵岛", value: both(s => islands(s)), detail: "相邻有兵的纵线组成一个兵岛；不是对兵形好坏的断言。" },
      { label: "叠兵", value: both(s => doubled(s)), detail: "同一纵线上每多一个同色兵计一。" },
      { label: "孤兵", value: both(s => isolated(s)), detail: "相邻纵线上没有己方兵的兵数。" },
      { label: "通路兵", value: both(s => passed(s).length), detail: `白：${squares(passed("w"))}；黑：${squares(passed("b"))}。不表示升变路线一定安全。` },
      { label: "双象", value: both(s => pieces.filter(p => p.color === s && p.type === "b").length >= 2 ? "有" : "无"), detail: "只按当前象的数量统计，不判断格色或强弱。" },
      { label: "王车易位权", value: both(s => rightText(s)), detail: "FEN 中保留的权利，不代表当前立即可以易位。" },
      { label: "无吃子或动兵", value: `${half} 半回合`, detail: "按 FEN 半回合计数；重复局面需要完整棋谱，不能仅由 FEN 推断。" },
    ];
  } catch { return []; }
}
