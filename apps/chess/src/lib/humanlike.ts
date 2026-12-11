import type { Chess } from "chess.js";
import type { EvalRec, Ply } from "./types";
import { openingName } from "./openings";

export interface ThinkPlan {
  ms: number; // 总共“表演”的思考时间
  searchMs: number; // 引擎实际搜索时间
  reason: string;
  tags: string[];
  crit: number; // 0-1 关键程度
}



/**
 * 模拟真人用时：
 * - 只有一步 / 吃回 / 熟悉的开局 / 已经大优的简单转换 —— 很快落子
 * - 局面复杂、最佳着法与次佳差距适中、引擎在不同深度改变主意、对手刚下出威胁
 *   —— 进入"关键局面"，长考
 */
export function planThink(
  chess: Chess,
  plies: Ply[],
  rec: EvalRec | undefined,
  prevRec: EvalRec | undefined,
  paceMul: number,
  startIsStandard: boolean,
  profile = 0.5,
  random: () => number = Math.random
): ThinkPlan {
  const rnd = (a: number, b: number) => a + random() * (b - a);
  const jitter = (s = 0.4) => Math.exp((random() + random() + random() - 1.5) * s * 1.6);
  // 各档位只调整节奏，不使用未经校准的“真人失误率”。
  const strengthPace = 0.85 + 0.3 * Math.max(0, Math.min(1, profile));
  const effectivePace = paceMul * strengthPace;
  const turn = chess.turn();
  const sign = turn === "w" ? 1 : -1;
  const moves = chess.moves({ verbose: true });
  const legal = moves.length;
  const forcing = moves.filter(m => m.captured || m.promotion || m.san.includes("+") || m.san.includes("#")).length;
  const ply = plies.length;
  const pieces = chess.board().flat().filter(Boolean).length;
  const last = plies[plies.length - 1];
  const l0 = rec?.lines[0];
  const l1 = rec?.lines[1];
  const best = l0?.pv[0];
  const bm = best ? moves.find((m) => m.from + m.to + (m.promotion ?? "") === best) : undefined;
  const evalStm = l0 ? sign * l0.cp : undefined;
  const mateStm = l0?.mate !== undefined ? sign * l0.mate : undefined;
  const gap = l0 && l1 && l0.depth >= 8 && l1.depth >= 8 && l0.mate === undefined && l1.mate === undefined && Math.abs(l0.depth - l1.depth) <= 2 ? sign * (l0.cp - l1.cp) : undefined;
  const prevStm = prevRec?.lines[0] ? sign * prevRec.lines[0].cp : undefined;
  const drop = prevStm !== undefined && evalStm !== undefined && rec && prevRec && Math.abs(rec.depth - prevRec.depth) <= 4 ? prevStm - evalStm : 0;
  const tags: string[] = [];

  const mk = (lo: number, hi: number, reason: string, crit: number): ThinkPlan => {
    const ms = Math.max(350, rnd(lo, hi) * jitter(0.3) * effectivePace);
    return { ms, searchMs: Math.max(250, ms * 0.8), reason, tags, crit };
  };

  if (legal === 1) {
    tags.push("唯一着法");
    return mk(350, 900, "唯一合法着法，快速应对", 0);
  }
  if (mateStm !== undefined && mateStm > 0 && mateStm <= 3) {
    tags.push("看到杀棋");
    return mk(900, 2600, `引擎分析提示 ${mateStm} 步杀棋，模拟较快应对`, 0.2);
  }
  if (chess.inCheck()) {
    tags.push("应将");
    return mk(1800, 3800, "受到将军，需要检查合法应对", 0.45);
  }
  const inBook =
    startIsStandard && ply <= 14 && openingName(plies.map((p) => p.san)) !== null && (evalStm === undefined || Math.abs(evalStm) < 90);
  if (startIsStandard && (ply < 6 || inBook) && !last?.captured && forcing < 2) {
    tags.push("开局熟悉");
    return mk(450, 1700, "开局局面，较快应对", 0.05);
  }
  if (last?.captured && bm && bm.to === last.to && bm.captured && (gap === undefined || gap > 70)) {
    tags.push("顺手吃回");
    return mk(700, 2000, "引擎候选包含吃回，模拟较快应对", 0.1);
  }
  if (evalStm !== undefined && evalStm > 650 && (mateStm === undefined || mateStm > 3)) {
    tags.push("大优转换");
    return mk(900, 2800, "局面已经大优，稳健地转换优势", 0.15);
  }
  if (evalStm !== undefined && evalStm < -700) {
    tags.push("苦苦支撑");
    return mk(1500, 4500, "处境艰难，认真寻找顽强抵抗的办法", 0.45);
  }

  // —— 关键程度打分 ——
  let c = 0.12;
  const reasons: string[] = [];
  if (forcing >= 2) {
    c += Math.min(0.18, forcing * 0.035);
    tags.push("多种强制着法");
    reasons.push(`有 ${forcing} 个合法将军、吃子或升变着法`);
  }
  if (rec) {
    const h = rec.hist.filter((x) => x.d >= 8);
    let changes = 0;
    for (let i = 1; i < h.length; i++) if (h[i].best !== h[i - 1].best) changes++;
    const swing = h.length > 1 ? Math.abs(h[h.length - 1].cp - h[0].cp) : 0;
    if (changes >= 2) {
      c += 0.3;
      tags.push("反复摇摆");
      reasons.push("多种候选着法反复比较");
    } else if (changes === 1) {
      c += 0.15;
      reasons.push("最佳着法在更深处发生了改变");
    }
    if (swing > 70) {
      c += 0.12;
      reasons.push("评估随深度波动");
    }
  }
  if (gap !== undefined) {
    if (gap >= 40 && gap <= 380) {
      c += 0.22;
      tags.push("候选差距");
      reasons.push(`首选与次选估计相差 ${(gap / 100).toFixed(1)} 兵`);
    } else if (gap < 40) c += 0.08;
    else c -= 0.06;
  }
  if (drop > 90) {
    c += 0.2;
    tags.push("评估变化");
    reasons.push("前后局面引擎评估变化较大");
  }
  if (chess.inCheck()) c += 0.06;
  if (pieces >= 14 && pieces <= 30 && ply >= 8) c += 0.14;
  if (bm && (bm.captured || bm.san.includes("+") || bm.promotion)) {
    c += 0.1;
    tags.push("战术着法");
    reasons.push("涉及吃子/将军，需要精确计算");
  }
  if (evalStm !== undefined && Math.abs(evalStm) < 120 && ply > 16) c += 0.08;
  if (mateStm !== undefined && mateStm < 0) {
    c += 0.12;
    tags.push("防杀");
    reasons.push("察觉到被杀的危险");
  }
  if (pieces <= 6) c -= 0.1;
  c = Math.max(0, Math.min(1, c));
  const base = 1000 + 12500 * Math.pow(c, 1.6);
  const ms = Math.min(22000 * effectivePace, Math.max(500, base * jitter(0.4) * effectivePace));
  const reason =
    c > 0.6
      ? "关键局面，深入思考：" + (reasons.slice(0, 2).join("；") || "局面复杂")
      : c > 0.3
        ? "需要认真计算：" + (reasons.slice(0, 2).join("；") || "局面略复杂")
        : "常规局面，稍作思考";
  return { ms, searchMs: Math.max(300, ms * 0.85), reason, tags, crit: c };
}
