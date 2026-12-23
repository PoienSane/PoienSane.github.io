"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import renderMathInElement from "katex/contrib/auto-render";
import type { Q } from "@/lib/types";
import { blankEqual, choiceEqual } from "@/lib/grade";
import { prefetchQuestion } from "@/lib/data";
import { record, setNote, toggleFav, toggleMastered, useStore } from "@/lib/store";

export const LV = ["", "L1", "L2 中档偏基础", "L3 中档", "L4 较难", "L5 规则高档"];
const REVIEW_LABELS: Record<string, string> = {
  needs_review_choice_answer: "选择答案待核", needs_review_physics: "题意或来源答案存疑",
  needs_review_image: "图片缺失或不可用", needs_review_type: "题型待核",
  needs_review_choice_structure: "选项结构待核", needs_review_blank_count: "空数待核",
  needs_review_unit: "知识单元待核", needs_review_source: "来源信息不完整",
  needs_review_power_notation: "幂次格式待核", needs_review_formula_fallback: "公式转换待核",
  needs_review_formula_unbalanced: "公式定界符待核", needs_review_formula_review_stale: "公式修订需重新核对", needs_review_missing_value: "题目数值可能缺失",
  needs_review_answer_leak_separated: "已分离疑似答案，待核对",
  needs_review_blank_answer: "填空答案数量或内容待核",
  needs_review_ocr_duplicate: "疑似 OCR 重复字母",
};
function ReviewIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v5m0 3v1"/></svg>;
}
// 估算选项的可见长度时，公式按“渲染后的字符”算，而不是把 LaTeX 源码算进去，
// 否则 $8.7\times 10^{3}\,\mathrm{kg/m^{3}}$ 这种选项会被判成超长而排成单列。
const strip = (h: string) => h
  .replace(/<[^>]+>/g, "")
  .replace(/\$\$?/g, "")
  .replace(/\\(?:mathrm|text|mathbf|mathit|operatorname)\{([^{}]*)\}/g, "$1")
  .replace(/\\[,;:!]/g, "").replace(/\\[a-zA-Z]+/g, "")
  .replace(/[{}^_]/g, "");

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
    <article id={"q-" + q.id} className={"card " + (focused ? "focus" : "")} onMouseEnter={() => prefetchQuestion(q)} onFocus={() => prefetchQuestion(q)}>
      {!hideMeta && (
        <div className="meta-row" style={{ color: "var(--mut)" }}>
          {no !== undefined && <span className="no">{no}</span>}
          <span className="mono" style={{ color: "var(--subtle)" }}>{q.id}</span>
          <button className="chip ac" onClick={() => onTag?.("type", q.type)}>{q.type}</button>
          <button className="chip" onClick={() => onTag?.("grade", q.grade)}>{q.grade}{q.grade_rj && q.grade_rj !== q.grade ? `（人教${q.grade_rj}）` : ""}</button>
          <span className="chip" title={q.difficulty_source?.startsWith("rule_heuristic") ? `规则估计，非实测：${(q.difficulty_reasons ?? []).join("；")}` : LV[q.difficulty]}><Dots lv={q.difficulty} />{LV[q.difficulty]}{q.difficulty_source?.startsWith("rule_heuristic") ? " · 估计" : ""}</span>
          {judged !== null && <span className={"chip " + (judged ? "ok" : "bad")}>{judged ? "答对" : "答错"}</span>}
          {st.rec[q.id] && judged === null && <span className={"chip " + (st.rec[q.id].r ? "ok" : "bad")}>上次{st.rec[q.id].r ? "对" : "错"} · {st.rec[q.id].n} 次</span>}
          {needsReview && <span className="chip warn" title="题目内容或标签需要人工复核">待复核</span>}
          <span className="ml-auto flex gap-1.5">
            <button className={"btn sm " + (fav ? "on" : "")} onClick={() => toggleFav(q.id)} title="收藏 (F)" aria-pressed={fav}>{fav ? "★ 已收藏" : "☆ 收藏"}</button>
            <button className={"btn sm " + (mastered ? "on" : "")} onClick={() => toggleMastered(q.id)} title="标记已掌握 (M)" aria-pressed={mastered}>{mastered ? "✓ 已掌握" : "掌握"}</button>
          </span>
        </div>
      )}

      {!exam && !hideMeta && <details className="calibration"><summary>分类与难度依据 · {q.unit_name || '单元待核'}</summary>
      <div>{q.difficulty_source==='manual_review'?'人工复核':'规则估计，非实测正确率'} · L{q.difficulty}　{q.difficulty_reasons?.join('；') || '原题库未提供分步说明'}</div>
      {q.quality_notes?.filter(n=>n.startsWith('主单元估计')).map(n=><div key={n}>{n}</div>)}
      <div>关联考点：{q.tags.topic_tags.join(' / ') || '待补充'}</div><ReportIssue key={q.id} id={q.id}/></details>}
      {hideMeta && no !== undefined && <div className="exam-number">第 {no} 题</div>}
      {!exam && needsReview && <details className="mb-2 text-[0.8rem]" style={{ color: "var(--mut)" }}>
        <summary className="inline-flex cursor-pointer items-center gap-1"><ReviewIcon /> 查看待复核事项</summary>
        <p>{q.quality_flags.filter(f => f.startsWith("needs_review")).map(f => REVIEW_LABELS[f] ?? f).join(" · ")}</p>
        {q.quality_notes?.map((note, i) => <p key={i}>复核提示：{note}</p>)}
        <p>标记来自规则检查，未列出的内容也不代表已人工复核。</p>
      </details>}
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
          {q.quality_flags.includes("needs_review_physics") && <p role="alert">注意：此题题意或来源答案存在疑点，以下原始答案和解析可能有误，请勿直接作为判分依据。</p>}
          {isChoice && !q.choice_key && <p>暂无可靠的自动判分答案，请结合复核提示谨慎核对。</p>}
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

const REPORT_TYPES = ["难度偏高", "难度偏低", "单元或标签有误", "题干或配图异常", "答案有误"];

// 站点是纯静态托管，没有接收反馈的服务端：带题号打开预填的 GitHub Issue，由用户确认后提交。
function ReportIssue({ id }: { id: string }) {
  const [issue, setIssue] = useState(REPORT_TYPES[2]);
  const [message, setMessage] = useState("");
  const query = new URLSearchParams({
    title: `[题库反馈] ${issue} · ${id}`,
    body: `题号：${id}\n问题类型：${issue}\n\n补充说明（可选）：\n`,
  });
  async function copy() {
    try {
      await navigator.clipboard.writeText(id);
      setMessage("题号已复制");
    } catch {
      setMessage(`复制失败，请手动记录：${id}`);
    }
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <select aria-label="待复核问题" value={issue} onChange={(e) => setIssue(e.target.value)}>
        {REPORT_TYPES.map((x) => <option key={x}>{x}</option>)}
      </select>
      <a className="btn sm" href={`https://github.com/PoienSane/PoienSane.github.io/issues/new?${query}`} target="_blank" rel="noopener noreferrer">在 GitHub 反馈 ↗</a>
      <button className="btn sm" type="button" onClick={copy}>复制题号</button>
      <span role="status">{message}</span>
    </div>
  );
}
