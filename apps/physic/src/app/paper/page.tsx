"use client";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import QuestionCard, { Html } from "@/components/QuestionCard";
import type { PaperResult, PaperItem } from "@/lib/types";
import { GRADES, unitsOfGrade } from "@/lib/units";
import { choiceEqual } from "@/lib/grade";
import { record } from "@/lib/store";
import { apiGet } from "@/lib/api";

const PRESET_LABEL: Record<string, string> = { unit: "单元测试", mid: "期中（前半册）", final: "期末（全册）", zhongkao: "中考模拟（全范围）" };
const strip = (h: string) => h.replace(/<[^>]+>/g, "");
function optLayout(it: PaperItem) {
  const lens = it.q.options.map((o) => strip(o.html).trim().length);
  const img = it.q.options.some((o) => o.html.includes("<img"));
  const max = Math.max(0, ...lens);
  return img ? "cols2" : max <= 9 ? "cols4" : max <= 24 ? "cols2" : "col1";
}

export default function PaperPage() {
  const [preset, setPreset] = useState("zhongkao");
  const [grade, setGrade] = useState("九上");
  const [unit, setUnit] = useState("");
  const [seed, setSeed] = useState(20250601);
  const [paper, setPaper] = useState<PaperResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<"paper" | "key" | "both">("paper");
  const [seal, setSeal] = useState(false);
  const [school, setSchool] = useState("");
  const [exam, setExam] = useState<null | { start: number; picks: Record<string, string[]>; submitted: boolean }>(null);
  const [left, setLeft] = useState(0);
  const [rev, setRev] = useState<Record<string, boolean>>({});

  const units = useMemo(() => unitsOfGrade(grade), [grade]);
  useEffect(() => { if (!units.find((u) => u.name === unit)) setUnit(units[0]?.name ?? ""); }, [units, unit]);

  const gen = useCallback(async (o?: { preset: string; grade: string; unit: string; seed: number }) => {
    const p = o ?? { preset, grade, unit, seed };
    setLoading(true); setExam(null);
    try {
      const r = await apiGet(`/api/paper?preset=${p.preset}&grade=${encodeURIComponent(p.grade)}&unit=${encodeURIComponent(p.unit)}&seed=${p.seed}`) as PaperResult;
      setPaper(r);
      history.replaceState(null, "", `#preset=${p.preset}&grade=${encodeURIComponent(p.grade)}&unit=${encodeURIComponent(p.unit)}&seed=${p.seed}`);
    } finally { setLoading(false); }
  }, [preset, grade, unit, seed]);

  useEffect(() => {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get("seed")) {
      const o = { preset: h.get("preset") ?? "zhongkao", grade: h.get("grade") ?? "九上", unit: h.get("unit") ?? "", seed: Number(h.get("seed")) };
      setPreset(o.preset); setGrade(o.grade); setUnit(o.unit); setSeed(o.seed);
      gen(o);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!exam || exam.submitted || !paper) return;
    const t = setInterval(() => setLeft(Math.max(0, paper.meta.minutes * 60 - Math.floor((Date.now() - exam.start) / 1000))), 1000);
    return () => clearInterval(t);
  }, [exam, paper]);

  const all = paper?.sections.flatMap((s) => s.items) ?? [];
  const submit = () => {
    if (!exam || !paper) return;
    if (!confirm("确认交卷？交卷后将显示答案。")) return;
    all.forEach((it) => { if (it.q.options.length) record(it.q, choiceEqual(exam.picks[it.q.id] ?? [], it.q.choice_key), Date.now() - exam.start); });
    setExam({ ...exam, submitted: true });
  };
  const objective = all.filter((i) => i.q.options.length);
  const gotObj = exam?.submitted ? objective.filter((i) => choiceEqual(exam.picks[i.q.id] ?? [], i.q.choice_key)) : [];
  const sealTitle = school || paper?.meta.title || "";

  return (
    <div className="grid gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="noprint flex h-fit flex-col gap-3 lg:sticky lg:top-14">
        <div className="panel p-3">
          <b>组卷参数</b>
          <div className="mt-2 grid gap-2 text-[0.9rem]">
            <label className="grid gap-0.5">试卷类型
              <select className="select" value={preset} onChange={(e) => setPreset(e.target.value)}>{Object.entries(PRESET_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            {preset !== "zhongkao" && (
              <label className="grid gap-0.5">年级 / 册（沪粤口径）
                <select className="select" value={grade} onChange={(e) => setGrade(e.target.value)}>{GRADES.map((g) => <option key={g}>{g}</option>)}</select>
              </label>
            )}
            {preset === "unit" && (
              <label className="grid gap-0.5">单元
                <select className="select" value={unit} onChange={(e) => setUnit(e.target.value)}>{units.map((u) => <option key={u.key} value={u.name}>{u.name}</option>)}</select>
              </label>
            )}
            <label className="grid gap-0.5">随机种子（相同参数+种子 = 相同试卷，链接可分享）
              <div className="flex gap-1"><input className="input flex-1" type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} /><button className="btn" onClick={() => setSeed(Math.floor(Math.random() * 1e9))}>🎲</button></div>
            </label>
            <button className="btn pri justify-center" onClick={() => gen()} disabled={loading}>{loading ? "组卷中…" : "生成试卷"}</button>
          </div>
        </div>
        {paper && (
          <div className="panel p-3 text-[0.85rem]">
            <b>蓝图符合度报告</b>
            <div className="mt-1.5 grid gap-1">
              <div>状态：<span className={"chip " + (paper.report.ok ? "ok" : "warn")}>{paper.report.ok ? "达标" : "有缺口"}</span> 总分 {paper.meta.total}</div>
              <div style={{ color: "var(--mut)" }}>{paper.report.blueprint}</div>
              <div>题型：{Object.entries(paper.report.byType).map(([k, v]) => `${k}${v}`).join(" / ")}</div>
              <div>板块：{Object.entries(paper.report.byDomain).map(([k, v]) => `${k}${v}`).join(" / ")}</div>
              <div>难度档：{Object.entries(paper.report.byLevel).sort().map(([k, v]) => `${k}×${v}`).join(" ")}（均值 {paper.report.avgDifficulty}）</div>
              <div>卷面结构：{paper.report.structure}</div>
              <div>知识点覆盖：单元 {paper.report.coverage.units}/{paper.report.coverage.unitTotal}，专题 {paper.report.coverage.topics}/{paper.report.coverage.topicTotal}</div>
              <div>近似重复已过滤：{paper.report.duplicates} 处</div>
              {paper.report.gaps.length > 0 && <div className="rounded-md p-2" style={{ background: "var(--warn-bg)", color: "var(--warn)" }}><b>缺口提示：</b><ul className="list-disc pl-4">{paper.report.gaps.map((g) => <li key={g}>{g}</li>)}</ul>题库在该范围内题量不足，已如实留空，不做凑数。</div>}
            </div>
          </div>
        )}
        {paper && (
          <div className="panel grid gap-2 p-3 text-[0.9rem]">
            <b>输出</b>
            <label className="grid gap-0.5">卷头名称（可自定义版式标题）<input className="input" placeholder={paper.meta.title} value={school} onChange={(e) => setSchool(e.target.value)} /></label>
            <select className="select" value={view} onChange={(e) => setView(e.target.value as typeof view)}>
              <option value="paper">仅试卷</option><option value="both">试卷 + 答案解析页</option><option value="key">仅答案 + 解析</option>
            </select>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={seal} onChange={(e) => setSeal(e.target.checked)} />左侧密封线</label>
            <button className="btn pri justify-center" onClick={() => window.print()}>打印 / 导出 PDF（A4）</button>
            <button className="btn justify-center" onClick={() => { setExam({ start: Date.now(), picks: {}, submitted: false }); setLeft(paper.meta.minutes * 60); window.scrollTo({ top: 0 }); }}>在线考试模式（{paper.meta.minutes} 分钟）</button>
            <div className="text-[0.78rem]" style={{ color: "var(--mut)" }}>在打印对话框选择“另存为 PDF”，建议勾选“背景图形”，页脚页码由浏览器按 CSS @page 生成。试卷版式为通用仿名校样式，题目均为来源可追溯的公开真题，并非某校原卷。</div>
          </div>
        )}
      </aside>

      <section className="min-w-0">
        {!paper && <div className="panel p-12 text-center" style={{ color: "var(--mut)" }}>{loading ? <div className="skeleton mx-auto h-40 max-w-md" /> : "选择类型与范围后点击“生成试卷”。"}</div>}
        {paper && exam && (
          <div className="mx-auto max-w-[900px]">
            <div className="panel sticky top-12 z-30 mb-3 flex flex-wrap items-center gap-2 p-2">
              <b>{paper.meta.title}</b>
              <span className={"chip " + (left < 300 && !exam.submitted ? "bad" : "ac")}>⏱ {exam.submitted ? "已交卷" : `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`}</span>
              <span className="flex flex-wrap gap-1">{all.map((it, i) => (
                <a key={it.q.id} href={"#q-" + it.q.id} className={"chip " + (exam.picks[it.q.id]?.length ? "ac" : "")}>{i + 1}</a>
              ))}</span>
              <span className="ml-auto flex gap-1">
                {!exam.submitted && <button className="btn sm pri" onClick={submit}>交卷</button>}
                <button className="btn sm" onClick={() => setExam(null)}>退出</button>
              </span>
            </div>
            {exam.submitted && (
              <div className="panel mb-3 p-3">
                <b>作答报告</b>：选择题 {gotObj.length}/{objective.length} 题正确，得分 {gotObj.reduce((a, i) => a + i.score, 0)}/{objective.reduce((a, i) => a + i.score, 0)} 分；
                用时 {Math.round((Date.now() - exam.start) / 60000)} 分钟。填空、实验、计算等主观题请对照下方答案自评（逐题点“我答对了/答错了”会计入错题本与薄弱点统计）。
              </div>
            )}
            <div className="flex flex-col gap-2">
              {all.map((it, i) => (
                <Fragment key={it.q.id}>
                  <QuestionCard q={it.q} no={i + 1} exam={!exam.submitted} examPick={exam.picks[it.q.id]} onExamPick={(k) => setExam({ ...exam, picks: { ...exam.picks, [it.q.id]: k } })}
                    revealed={exam.submitted ? rev[it.q.id] ?? true : false} onToggle={() => setRev((r) => ({ ...r, [it.q.id]: !(r[it.q.id] ?? true) }))} hideMeta={!exam.submitted} />
                </Fragment>
              ))}
            </div>
          </div>
        )}
        {paper && !exam && <Sheet paper={paper} view={view} seal={seal} title={sealTitle} />}
      </section>
    </div>
  );
}

function Sheet({ paper, view, seal, title }: { paper: PaperResult; view: "paper" | "key" | "both"; seal: boolean; title: string }) {
  const n = paper.sections.reduce((a, s) => a + (s.groups ? s.groups.length : s.items.length), 0);
  return (
    <div className="sheet">
      {seal && <div className="sealline"><span>密　封　线　内　不　要　答　题</span></div>}
      {view !== "key" && (
        <>
          <h1>{title}</h1>
          <div className="mt-1 text-center text-[10pt]">科目：物理　满分：{paper.meta.total} 分　时间：{paper.meta.minutes} 分钟</div>
          <div className="mt-2 flex justify-between text-[10pt]"><span>学校：__________</span><span>班级：________</span><span>姓名：________</span><span>学号：______</span></div>
          <div className="mt-2 text-[9.5pt]"><b>考生须知：</b>1. 全卷共 {n} 题，满分 {paper.meta.total} 分，考试时间 {paper.meta.minutes} 分钟。2. 答案一律写在答题位置，字迹工整。3. 计算题须写出必要的文字说明、公式和演算步骤。</div>
          <table className="score-tbl">
            <thead><tr><th>题号</th>{paper.sections.map((s) => <th key={s.title}>{s.title.split("、")[0]}</th>)}<th>总分</th></tr></thead>
            <tbody><tr><td>满分</td>{paper.sections.map((s) => <td key={s.title}>{s.items.reduce((a, i) => a + i.score, 0)}</td>)}<td>{paper.meta.total}</td></tr><tr><td>得分</td>{paper.sections.map((s) => <td key={s.title}>&nbsp;</td>)}<td></td></tr></tbody>
          </table>
          {paper.sections.map((s) => {
            const sum = s.items.reduce((a, i) => a + i.score, 0);
            const even = s.items.every((i) => i.score === s.items[0].score);
            const head = s.groups
              ? `本大题共 ${s.groups.length} 小题（${s.blanks} 空），每空约 ${s.each} 分，共 ${sum} 分`
              : `本大题共 ${s.items.length} 小题，${even ? `每小题 ${s.each} 分，` : ""}共 ${sum} 分`;
            return (
              <div key={s.title}>
                <h2>{s.title}（{head}）</h2>
                {s.groups?.map((g) => (
                  <div key={g.no} className="pq long">
                    <span className="no">{g.no}.</span>
                    <div className="min-w-0 flex-1">
                      {g.items.map((it, i) => (
                        <div key={it.q.id} className="flex gap-1.5">
                          <span className="whitespace-nowrap">（{i + 1}）</span>
                          <div className="min-w-0 flex-1"><Html html={it.q.stem} /></div>
                        </div>
                      ))}
                    </div>
                    <span className="whitespace-nowrap text-[9pt]">（{g.score}分）</span>
                  </div>
                ))}
                {!s.groups && s.items.map((it) => (
                  <div key={it.q.id} className={"pq " + (s.type === "计算" || s.type === "实验探究" || s.type === "综合分析" ? "long" : "")}>
                    <span className="no">{it.no}.</span>
                    <div className="min-w-0 flex-1">
                      <Html html={it.q.stem} />
                      {it.q.options.length > 0 && (
                        <div className={"opts " + optLayout(it)}>{it.q.options.map((o) => <div key={o.key} className="opt"><span className="k">{o.key}.</span><Html html={o.html} /></div>)}</div>
                      )}
                      {["计算", "实验探究", "综合分析"].includes(s.type) && <div className={"space " + (s.type === "计算" ? "lg" : "")} />}
                      {s.type === "作图" && <div className="space" />}
                    </div>
                    <span className="whitespace-nowrap text-[9pt]">（{it.score}分）</span>
                  </div>
                ))}
              </div>
            );
          })}
        </>
      )}
      {view !== "paper" && (
        <div className={view === "both" ? "pagebreak" : ""}>
          <h1>{title} · 参考答案与解析</h1>
          {paper.sections.map((s) => (
            <div key={s.title}>
              <h2>{s.title}</h2>
              {s.groups?.map((g) => (
                <div key={g.no} className="pq long">
                  <span className="no">{g.no}.</span>
                  <div className="min-w-0 flex-1">
                    {g.items.map((it, i) => (
                      <div key={it.q.id} className="mb-1">
                        <div><b>（{i + 1}）答案：</b><Html html={it.q.choice_key ? it.q.choice_key : it.q.answer} /></div>
                        {it.q.analysis && <div className="text-[9pt]"><b>解析：</b><Html html={it.q.analysis} /></div>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {!s.groups && s.items.map((it) => (
                <div key={it.q.id} className="pq long">
                  <span className="no">{it.no}.</span>
                  <div className="min-w-0 flex-1">
                    <div><b>答案：</b>{it.q.options.length ? it.q.choice_key : <Html html={it.q.answer} />}</div>
                    {it.q.analysis && <div><b>解析：</b><Html html={it.q.analysis} /></div>}
                    <div className="text-[8pt]" style={{ color: "#666" }}>出处：{it.q.source.site} {it.q.source.url}</div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
