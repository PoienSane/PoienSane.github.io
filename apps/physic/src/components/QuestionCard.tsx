"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import renderMathInElement from "katex/contrib/auto-render";
import type { Q } from "@/lib/types";
import { blankEqual, choiceEqual } from "@/lib/grade";
import { record, setNote, toggleFav, toggleMastered, useStore } from "@/lib/store";

export const LV = ["", "L1", "L2 中档偏基础", "L3 中档", "L4 较难", "L5 规则高档"];
const strip = (h: string) => h.replace(/<[^>]+>/g, "");

export function Html({ html, className = "" }: { html: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) renderMathInElement(ref.current, { delimiters: [
      { left: "$$", right: "$$", display: true }, { left: "\\[", right: "\\]", display: true },
      { left: "\\(", right: "\\)", display: false }, { left: "$", right: "$", display: false },
    ], throwOnError: false, trust: false });
  }, [html]);
  return <div ref={ref} className={"qc " + className} dangerouslySetInnerHTML={{ __html: html }} />;
}
export function Dots({ lv }: { lv: number }) {
  return (
    <span className="inline-flex items-center gap-[3px]" title={LV[lv]} aria-label={LV[lv]}>
      {[2, 3, 4, 5].map((i) => (
        <i key={i} style={{ width: 5, height: 5, borderRadius: 3, background: i <= lv ? "var(--ac)" : "var(--bd)" }} />
      ))}
    </span>
  );
}

interface Props {
  q: Q; focused?: boolean; revealed: boolean; onToggle: () => void; onTag?: (kind: string, v: string) => void;
  onDone?: (c: boolean) => void; exam?: boolean; examPick?: string[]; onExamPick?: (k: string[]) => void; no?: number; hideMeta?: boolean; lock?: boolean;
}

export default function QuestionCard({ q, focused, revealed, onToggle, onTag, onDone, exam, examPick, onExamPick, no, hideMeta, lock }: Props) {
  const st = useStore();
  const [picked, setPicked] = useState<string[]>([]);
  const [judged, setJudged] = useState<boolean | null>(null);
  const [blanks, setBlanks] = useState<string[]>([]);
  const [blankRes, setBlankRes] = useState<boolean[] | null>(null);
  const t0 = useRef(Date.now());
  const undoRecord = useRef<null | (() => boolean)>(null);
  const isChoice = q.options.length > 0;
  const multi = q.type === "多选";
  const autoBlankCount = q.blank_answers.length;
  const manualBlankCount = q.type === "填空" && Number.isInteger(q.blanks_n) && q.blanks_n > 0 && q.blanks_n <= 20 ? q.blanks_n : 0;
  const blankInputCount = autoBlankCount || manualBlankCount;
  const fav = st.fav.includes(q.id), mastered = st.mastered.includes(q.id);
  const done = (c: boolean) => { setJudged(c); undoRecord.current = record(q, c, Date.now() - t0.current); onDone?.(c); };

  const layout = useMemo(() => {
    const lens = q.options.map((o) => strip(o.html).trim().length);
    const hasImg = q.options.some((o) => o.html.includes("<img"));
    const max = Math.max(0, ...lens);
    if (hasImg) return q.options.length === 4 && max < 6 ? "cols4" : "cols2";
    return max <= 9 ? "cols4" : max <= 24 ? "cols2" : "col1";
  }, [q.options]);

  const cur = exam ? examPick ?? [] : picked;
  const choose = (k: string) => {
    if (lock) return;
    if (exam) { onExamPick?.(multi ? (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]) : [k]); return; }
    if (judged !== null) return;
    if (multi) { setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k])); return; }
    setPicked([k]);
    if (!q.choice_key) return; // 未识别出可靠答案时只记录选择，不自动判错
    done(choiceEqual([k], q.choice_key));
    if (!revealed) onToggle();
  };
  useEffect(() => {
    if (!focused || !isChoice || exam) return;
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = /^[1-6]$/.test(e.key) ? "ABCDEF"[+e.key - 1] : e.key.toUpperCase();
      const reserved = ["F", "M", "R", "J", "K"];
      if (!reserved.includes(k) && e.key.length === 1 && q.options.some((o) => o.key === k)) choose(k);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const gradeBlanks = () => {
    const res = q.blank_answers.map((a, i) => blankEqual(blanks[i] ?? "", a));
    setBlankRes(res);
    done(res.every(Boolean));
    if (!revealed) onToggle();
  };
  const optCls = (k: string) => {
    if (exam) return cur.includes(k) ? "sel" : "";
    if (judged === null) return cur.includes(k) ? "sel" : "";
    if (q.choice_key?.includes(k)) return "right";
    return cur.includes(k) ? "wrong" : "";
  };
  const s = q.source;
  const srcBits = s.exam_name || [s.year, s.region, s.school, s.exam_type].filter(Boolean).join(" · ");
  const needsReview = q.quality_flags.some((f) => f.startsWith("needs_review"));

  return (
    <article id={"q-" + q.id} className={"card " + (focused ? "focus" : "")}>
      {!hideMeta && (
        <div className="meta-row" style={{ color: "var(--mut)" }}>
          {no !== undefined && <span className="no">{no}</span>}
          <span className="mono" style={{ color: "var(--subtle)" }}>{q.id}</span>
          <button className="chip ac" onClick={() => onTag?.("type", q.type)}>{q.type}</button>
          <button className="chip" onClick={() => onTag?.("grade", q.grade)}>{q.grade}{q.grade_rj && q.grade_rj !== q.grade ? `（人教${q.grade_rj}）` : ""}</button>
          <span className="chip" title={q.difficulty_source === "rule_heuristic" ? `规则估计，非实测：${(q.difficulty_reasons ?? []).join("；")}` : LV[q.difficulty]}><Dots lv={q.difficulty} />{LV[q.difficulty]}{q.difficulty_source === "rule_heuristic" ? " · 估计" : ""}</span>
          {judged !== null && <span className={"chip " + (judged ? "ok" : "bad")}>{judged ? "答对" : "答错"}</span>}
          {st.rec[q.id] && judged === null && <span className={"chip " + (st.rec[q.id].r ? "ok" : "bad")}>上次{st.rec[q.id].r ? "对" : "错"} · {st.rec[q.id].n} 次</span>}
          {needsReview && <span className="chip warn" title="题目内容或标签需要人工复核">待复核</span>}
          <span className="ml-auto flex gap-1.5">
            <button className={"btn sm " + (fav ? "on" : "")} onClick={() => toggleFav(q.id)} title="收藏 (F)" aria-pressed={fav}>{fav ? "★ 已收藏" : "☆ 收藏"}</button>
            <button className={"btn sm " + (mastered ? "on" : "")} onClick={() => toggleMastered(q.id)} title="标记已掌握 (M)" aria-pressed={mastered}>{mastered ? "✓ 已掌握" : "掌握"}</button>
          </span>
        </div>
      )}

      {hideMeta && no !== undefined && <div className="exam-number">第 {no} 题</div>}
      <Html html={q.stem} />

      {isChoice && (
        <div className={"opts " + layout}>
          {q.options.map((o) => (
            <button key={o.key} className={"opt " + optCls(o.key)} onClick={() => choose(o.key)} aria-pressed={cur.includes(o.key)}>
              <span className="k">{o.key}.</span><Html html={o.html} />
            </button>
          ))}
        </div>
      )}

      {!exam && isChoice && multi && judged === null && q.choice_key && (
        <div className="mt-3">
          <button className="btn sm pri" disabled={!picked.length} onClick={() => { done(choiceEqual(picked, q.choice_key)); if (!revealed) onToggle(); }}>
            提交多选
          </button>
        </div>
      )}

      {!exam && !isChoice && blankInputCount > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {Array.from({ length: blankInputCount }, (_, i) => (
            <label key={i} className="flex items-center gap-1.5 text-[0.84rem]" style={{ color: "var(--mut)" }}>
              空{i + 1}
              <input
                className={"input " + (blankRes ? (blankRes[i] ? "!border-[var(--ok)]" : "!border-[var(--bad)]") : "")}
                style={{ width: 116, height: 30 }}
                value={blanks[i] ?? ""}
                disabled={blankRes !== null}
                onChange={(e) => setBlanks((b) => { const n = [...b]; n[i] = e.target.value; return n; })}
                onKeyDown={(e) => e.key === "Enter" && autoBlankCount > 0 && blankRes === null && gradeBlanks()}
              />
            </label>
          ))}
          {autoBlankCount > 0 && blankRes === null && <button className="btn sm pri" onClick={gradeBlanks}>判分</button>}
          {autoBlankCount === 0 && <span className="text-[0.8rem]" style={{ color: "var(--subtle)" }}>空数为识别结果，请对照题干和参考答案自评</span>}
        </div>
      )}

      {!exam && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {judged !== null && <button className="btn sm" onClick={() => {
            if (undoRecord.current?.()) { setJudged(null); setPicked([]); setBlankRes(null); undoRecord.current = null; }
            else alert("记录已在其他操作中更新，无法撤销。");
          }}>撤销本次判定</button>}
          <button className="btn sm" onClick={onToggle} aria-expanded={revealed}>
            {revealed ? "收起答案解析" : "答案 / 解析"} <span className="kbd max-sm:hidden">Space</span>
          </button>
          {(!isChoice && q.blank_answers.length === 0 || isChoice && !q.choice_key) && judged === null && revealed && (
            <>
              <span className="text-[0.8rem]" style={{ color: "var(--subtle)" }}>对照参考答案自评</span>
              <button className="btn sm" onClick={() => done(true)}>✓ 答对了</button>
              <button className="btn sm" onClick={() => done(false)}>✗ 答错了</button>
            </>
          )}
        </div>
      )}

      {revealed && !exam && (
        <div className="ans">
          <h4>参考答案{q.quality_flags.includes("answer_from_analysis") ? " · 取自来源解析“故选”" : ""}</h4>
          {isChoice && q.choice_key && <div className="text-[1.02rem] font-semibold tracking-[0.06em]">{q.choice_key}</div>}
          {isChoice && !q.choice_key && <p>未能可靠提取选项答案，请对照原始答案自评。</p>}
          {q.answer && <Html html={q.answer} />}
          {q.analysis && <><h4 className="mt-4">解析</h4><Html html={q.analysis} /></>}
          <textarea
            className="input mt-3 w-full text-[0.85rem]"
            rows={1}
            placeholder="写点笔记，随手记下易错点…（自动保存）"
            defaultValue={st.notes[q.id] ?? ""}
            onBlur={(e) => setNote(q.id, e.target.value)}
          />
        </div>
      )}

      {!hideMeta && (
        <div className="card-foot" style={{ color: "var(--subtle)" }}>
          {q.unit_name && <button className="chip ac" onClick={() => onTag?.("unit", q.unit_name!)}>{q.unit_name}</button>}
          {q.tags.topic_tags.slice(0, 4).map((t) => <button key={t} className="chip" onClick={() => onTag?.("topic", t)}>{t}</button>)}
          {q.tags.method_tags.slice(0, 2).map((t) => <button key={t} className="chip" onClick={() => onTag?.("method", t)}>{t}</button>)}
          {q.tags.scene_tags.slice(0, 1).map((t) => <button key={t} className="chip" onClick={() => onTag?.("scene", t)}>{t}</button>)}
          <span className="ml-auto text-[0.76rem]">
            {s.site}{srcBits ? ` · ${srcBits}` : ""} · <a href={s.url} target="_blank" rel="noreferrer">原题 ↗</a>
            {q.source_alt?.length ? ` · 另有 ${q.source_alt.length} 处同题` : ""}
          </span>
        </div>
      )}
    </article>
  );
}
