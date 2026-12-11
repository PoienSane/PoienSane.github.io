import type { EvalRec } from "./types";
type Snapshot = { fen: string; rec: EvalRec | undefined };
/** 只决定展示更新时机，原始分析与棋评数据不做处理。 */
export function displayAction(old: Snapshot, next: Snapshot, running: boolean): "now" | "later" | "none" {
  if (old.fen !== next.fen || !old.rec || next.rec?.terminal || !running) return "now";
  return old.rec === next.rec ? "none" : "later";
}
