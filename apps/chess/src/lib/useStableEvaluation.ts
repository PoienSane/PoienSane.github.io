import { useEffect, useRef, useState } from "react";
import type { EvalRec } from "./types";
import { displayAction } from "./viewPolicy";

/** 展示节流，不改变引擎缓存和复盘计算；换局面、终局及计算完成时立即更新。 */
export function useStableEvaluation(fen: string, rec: EvalRec | undefined, running: boolean): EvalRec | undefined {
  const latest = useRef({ fen, rec });
  latest.current = { fen, rec };
  const [published, setPublished] = useState({ fen, rec });
  const publishedRef = useRef(published);
  const lastTime = useRef(0);
  const timer = useRef<number | null>(null);
  const commit = () => {
    const next = latest.current;
    if (next.fen !== publishedRef.current.fen || next.rec !== publishedRef.current.rec) {
      publishedRef.current = next;
      lastTime.current = performance.now();
      setPublished(next);
    }
  };
  useEffect(() => {
    const old = publishedRef.current;
    const action = displayAction(old, { fen, rec }, running);
    if (action === "now") {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
      commit();
    } else if (action === "later" && timer.current === null) {
      const remaining = Math.max(0, 1000 - (performance.now() - lastTime.current));
      timer.current = window.setTimeout(() => { timer.current = null; commit(); }, remaining);
    }
  }, [fen, rec, running]);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); timer.current = null; }, []);
  // 切换局面的同一次渲染就清除旧箭头，不能在棋盘上短暂显示上一局面的建议。
  return published.fen === fen ? published.rec : rec;
}
