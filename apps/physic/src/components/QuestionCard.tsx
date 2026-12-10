"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Q } from "@/lib/types";
import { blankEqual, choiceEqual } from "@/lib/grade";
import { record, setNote, toggleFav, toggleMastered, useStore } from "@/lib/store";

export const LV = ["", "L1", "L2 中档偏基础", "L3 中档", "L4 较难", "L5 压轴"];
const strip = (h: string) => h.replace(/<[^>]+>/g, "");

export function Html({ html, className = "" }: { html: string; className?: string }) {
  return <div className={"qc " + className} dangerouslySetInnerHTML={{ __html: html }} />;
}
export function Dots({ lv }: { lv: number }) {
  return (
    <span className="inline-flex items-center gap-[2px]" title={LV[lv]}>
      {[2, 3, 4, 5].map((i) => <i key={i} style={{ width: 5, height: 5, borderRadius: 3, background: i <= lv ? "var(--ac)" : "var(--bd)" }} />)}
    </span>
  );
}

interface Props {
  q: Q; focused?: boolean; revealed: boolean; onToggle: () => void; onTag?: (kind: string, v: string) => void;
  onDone?: (c: boolean) => void; exam?: boolean; examPick?: string[]; onExamPick?: (k: string[]) => void; no?: number; hideMeta?: boolean;
}

export default function QuestionCard({ q, focused, revealed, onToggle, onTag, onDone, exam, examPick, onExamPick, no, hideMeta }: Props) {
  const st = useStore();
  const [picked, setPicked] = useState<string[]>([]);
  const [judged, setJudged] = useState<boolean | null>(null);
  const [blanks, setBlanks] = useState<string[]>([]);
  const [blankRes, setBlankRes] = useState<boolean[] | null>(null);
  const t0 = useRef(Date.now());
  const isChoice = q.options.length > 0;
  const multi = q.type === "多选";
  const fav = st.fav.includes(q.id), mastered = st.mastered.includes(q.id);
  const done = (c: boolean) => { setJudged(c); record(q, c, Date.now() - t0.current); onDone?.(c); };

  const layout = useMemo(() => {
    const lens = q.options.map((o) => strip(o.html).trim().length);
    const hasImg = q.options.some((o) => o.html.includes("<img"));
    const max = Math.max(0, ...lens);
    if (hasImg) return q.options.length === 4 && max < 6 ? "cols4" : "cols2";
    return max <= 9 ? "cols4" : max <= 24 ? "cols2" : "col1";
  }, [q.options]);

  const cur = exam ? examPick ?? [] : picked;
  const choose = (k: string) => {
    if (exam) { onExamPick?.(multi ? (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]) : [k]); return; }
    if (judged !== null) return;
    if (multi) { setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k])); return; }
    setPicked([k]);
    done(choiceEqual([k], q.choice_key));
    if (!revealed) onToggle();
  };
  useEffect(() => {
    if (!focused || !isChoice || exam) return;
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey) return;
      const k = /^[1-6]$/.test(e.key) ? "ABCDEF"[+e.key - 1] : e.key.toUpperCase();
      if (q.options.some((o) => o.key === k) && e.key.length === 1 && !(e.key === "f" || e.key === "F" || e.key === "m" || e.key === "M" || e.key === "r" || e.key === "R" || e.key === "j" || e.key === "k")) choose(k);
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
  const srcBits = [s.year, s.region, s.school, s.exam_type].filter(Boolean).join(" · ");

  return (
    <article id={"q-" + q.id} className={"card " + (focused ? "focus" : "")}>
      {!hideMeta && (
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[0.8rem]">
          {no !== undefined && <b>{no}.</b>}
          <span className="mono" style={{ color: "var(--mut)" }}>{q.id}</span>
          <button className="chip ac" onClick={() => onTag?.("type", q.type)}>{q.type}</button>
          <button className="chip" onClick={() => onTag?.("grade", q.grade)}>{q.grade}{q.grade_rj && q.grade_rj !== q.grade ? `（人教${q.grade_rj}）` : ""}</button>
          <span className="chip"><Dots lv={q.difficulty} />&nbsp;{LV[q.difficulty]}</span>
          {judged !== null && <span className={"chip " + (judged ? "ok" : "bad")}>{judged ? "答对" : "答错"}</span>}
          {st.rec[q.id] && judged === null && <span className={"chip " + (st.rec[q.id].r ? "ok" : "bad")}>上次{st.rec[q.id].r ? "对" : "错"}·{st.rec[q.id].n}次</span>}
          {q.quality_flags.some((f) => f.startsWith("needs_review")) && <span className="chip warn" title="标签置信度低，待人工复核">待复核</span>}
          <span className="ml-auto flex gap-1">
            <button className={"btn sm " + (fav ? "on" : "")} onClick={() => toggleFav(q.id)} title="收藏 (F)">{fav ? "★ 已收藏" : "☆ 收藏"}</button>
            <button className={"btn sm " + (mastered ? "on" : "")} onClick={() => toggleMastered(q.id)} title="已掌握 (M)">{mastered ? "✓ 已掌握" : "掌握"}</button>
          </span>
        </div>
      )}
      <Html html={q.stem} />
      {isChoice && (
        <div className={"opts " + layout}>
          {q.options.map((o) => (
            <button key={o.key} className={"opt " + optCls(o.key)} onClick={() => choose(o.key)}>
              <span className="k">{o.key}.</span><Html html={o.html} className="!leading-snug" />
            </button>
          ))}
        </div>
      )}
      {!exam && isChoice && multi && judged === null && (
        <div className="mt-1.5"><button className="btn sm pri" disabled={!picked.length} onClick={() => { done(choiceEqual(picked, q.choice_key)); if (!revealed) onToggle(); }}>提交多选</button></div>
      )}
      {!exam && !isChoice && q.blank_answers.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {q.blank_answers.map((_, i) => (
            <label key={i} className="flex items-center gap-1 text-[0.85rem]">
              空{i + 1}
              <input className={"input !w-28 " + (blankRes ? (blankRes[i] ? "!border-[var(--ok)]" : "!border-[var(--bad)]") : "")} value={blanks[i] ?? ""} disabled={blankRes !== null}
                onChange={(e) => setBlanks((b) => { const n = [...b]; n[i] = e.target.value; return n; })} onKeyDown={(e) => e.key === "Enter" && blankRes === null && gradeBlanks()} />
            </label>
          ))}
          {blankRes === null && <button className="btn sm pri" onClick={gradeBlanks}>判分</button>}
        </div>
      )}
      {!exam && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button className="btn sm" onClick={onToggle}>{revealed ? "收起答案解析" : "答案 / 解析"} <span className="kbd">Space</span></button>
          {!isChoice && q.blank_answers.length === 0 && judged === null && revealed && (
            <>
              <span className="text-[0.8rem]" style={{ color: "var(--mut)" }}>对照参考答案自评：</span>
              <button className="btn sm" onClick={() => done(true)}>✓ 我答对了</button>
              <button className="btn sm" onClick={() => done(false)}>✗ 我答错了</button>
            </>
          )}
        </div>
      )}
      {revealed && !exam && (
        <div className="ans">
          <h4>参考答案{q.quality_flags.includes("answer_from_analysis") ? "（取自来源解析中的“故选”）" : ""}</h4>
          {isChoice ? <div className="font-semibold">{q.choice_key}</div> : <Html html={q.answer} />}
          {q.analysis && <><h4 className="mt-2">解析</h4><Html html={q.analysis} /></>}
          <textarea className="input mt-2 w-full text-[0.85rem]" rows={1} placeholder="笔记…" defaultValue={st.notes[q.id] ?? ""} onBlur={(e) => setNote(q.id, e.target.value)} />
        </div>
      )}
      {!hideMeta && (
        <div className="mt-2 flex flex-wrap items-center gap-1 border-t pt-1.5 text-[0.78rem]" style={{ borderColor: "var(--bd)", color: "var(--mut)" }}>
          {q.unit_name && <button className="chip ac" onClick={() => onTag?.("unit", q.unit_name!)}>{q.unit_name}</button>}
          {q.tags.topic_tags.slice(0, 5).map((t) => <button key={t} className="chip" onClick={() => onTag?.("topic", t)}>{t}</button>)}
          {q.tags.method_tags.slice(0, 2).map((t) => <button key={t} className="chip" onClick={() => onTag?.("method", t)}>{t}</button>)}
          {q.tags.scene_tags.slice(0, 2).map((t) => <button key={t} className="chip" onClick={() => onTag?.("scene", t)}>{t}</button>)}
          <span className="ml-auto">
            来源：{s.site}{srcBits ? ` · ${srcBits}` : ""} · <a href={s.url} target="_blank" rel="noreferrer">原题 ↗</a>
            {q.source_alt?.length ? ` · 另有${q.source_alt.length}处同题` : ""}
          </span>
        </div>
      )}
    </article>
  );
}
