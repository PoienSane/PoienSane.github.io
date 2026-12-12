"use client";
import "@fontsource-variable/noto-serif-sc";
import "@fontsource-variable/source-serif-4";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import QuestionCard, { Html } from "@/components/QuestionCard";
import type { PaperResult, PaperItem } from "@/lib/types";
import { GRADES, unitsOfGrade } from "@/lib/units";
import { choiceEqual } from "@/lib/grade";
import { record } from "@/lib/store";
import { apiGet } from "@/lib/api";
import { PRESETS } from "@/lib/paper";
import { experimentSignals, endingBlankSignals } from "@/lib/challenge";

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
  const [allowExpansion, setAllowExpansion] = useState(false);
  const [error, setError] = useState("");
  const [paper, setPaper] = useState<PaperResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<"paper" | "key" | "both">("paper");
  const [seal, setSeal] = useState(false);
  const [school, setSchool] = useState("");
  const [exam, setExam] = useState<null | { start: number; picks: Record<string, string[]>; submitted: boolean }>(null);
  const [left, setLeft] = useState(0);
  const [rev, setRev] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const units = useMemo(() => unitsOfGrade(grade), [grade]);
  useEffect(() => { if (!units.find((u) => u.name === unit)) setUnit(units[0]?.name ?? ""); }, [units, unit]);

  const gen = useCallback(async (o?: { preset: string; grade: string; unit: string; seed: number; allowExpansion: boolean }) => {
    if (exam && !exam.submitted && !confirm("重新组卷会丢失当前考试作答，确定继续？")) return;
    const p = o ?? { preset, grade, unit, seed, allowExpansion };
    setLoading(true); setError("");
    try {
      const r = await apiGet(`/api/paper?preset=${encodeURIComponent(p.preset)}&grade=${encodeURIComponent(p.grade)}&unit=${encodeURIComponent(p.unit)}&seed=${p.seed}&expand=${p.allowExpansion ? "1" : "0"}`) as PaperResult;
      setPaper(r); setExam(null);
      history.replaceState(null, "", `#preset=${encodeURIComponent(p.preset)}&grade=${encodeURIComponent(p.grade)}&unit=${encodeURIComponent(p.unit)}&seed=${p.seed}&expand=${p.allowExpansion ? "1" : "0"}`);
    } catch { setError("组卷失败，请检查网络后重试；当前试卷保持不变。"); } finally { setLoading(false); }
  }, [preset, grade, unit, seed, allowExpansion, exam]);

  useEffect(() => {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get("seed")) {
      const o = { preset: h.get("preset") ?? "zhongkao", grade: h.get("grade") ?? "九上", unit: h.get("unit") ?? "", seed: Number(h.get("seed")), allowExpansion: h.get("expand") === "1" };
      setPreset(o.preset); setGrade(o.grade); setUnit(o.unit); setSeed(o.seed); setAllowExpansion(o.allowExpansion);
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
  const note = PRESETS[preset]?.note ?? "";

  const printPaper = async () => {
    // 等待页面上使用的字体下载完成，避免首次打开立即打印时回退为系统字体。
    if (document.fonts) {
      // 包含中文的可变字体按字符分包；打印前等待当前卷面使用的字形和数学字体完成加载。
      const text = document.querySelector(".sheet")?.textContent ?? "物理试卷";
      try {
        await Promise.all([
        document.fonts.load('400 10.5pt "Noto Serif SC Variable"', text),
        document.fonts.load('400 10.5pt "Source Serif 4 Variable"', text),
        document.fonts.load('700 16pt "Noto Sans SC Variable"', text),
        ]);
        await document.fonts.ready;
      } catch {
        if (!confirm("试卷字体加载失败，打印可能使用替代字体。仍要继续打印吗？")) return;
      }
    }
    // Load even off-screen lazy figures before printing. A failed request must
    // not silently become a paper with missing diagrams.
    const sheet = document.querySelector(".sheet");
    if (!sheet) return;
    const images = Array.from(sheet.querySelectorAll("img"));
    for (const image of images) image.loading = "eager";
    const loaded = await Promise.all(images.map(image => Promise.race([
      image.decode().then(() => image.naturalWidth > 0).catch(() => false),
      new Promise<boolean>(resolve => setTimeout(() => resolve(false), 15000)),
    ])));
    if (loaded.some(ok => !ok) || sheet.querySelector(".img-ph, .img-load-error")) {
      alert("卷面有题图未能加载或待核对，请检查网络并重试图片后再打印。");
      return;
    }
    window.print();
  };

  const share = async () => {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* 忽略 */ }
  };

  return (
    <div className="paper-workspace">
      <div className="section-heading noprint"><div><div className="workspace-kicker"><span className="status-dot" /> 学习工作台 <span className="workspace-divider">/</span> 组卷</div><h1>组建一份试卷</h1><p>选择范围与蓝图，生成可打印的练习卷。</p></div><span className="section-badge">▧ &nbsp; A4 打印 · 在线考试</span></div>
      <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      {/* ---------------- 参数栏 ---------------- */}
      <aside className="noprint flex h-fit flex-col gap-4 lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-104px)] lg:overflow-y-auto thin-scroll">
        <div className="panel">
          <div className="panel-head"><b className="text-[0.95rem]">组卷参数</b><span className="chip">{PRESETS[preset]?.total ?? 100} 分 · {PRESETS[preset]?.minutes ?? 90} 分钟</span></div>
          <div className="grid gap-3.5 p-4">
            <label className="grid gap-1.5">
              <span className="eyebrow">试卷类型</span>
              <select className="select" value={preset} onChange={(e) => setPreset(e.target.value)}>
                {Object.entries(PRESET_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            {preset !== "zhongkao" && (
              <label className="grid gap-1.5">
                <span className="eyebrow">年级 / 册</span>
                <select className="select" value={grade} onChange={(e) => setGrade(e.target.value)}>{GRADES.map((g) => <option key={g}>{g}</option>)}</select>
              </label>
            )}
            {preset === "unit" && (
              <label className="grid gap-1.5">
                <span className="eyebrow">单元</span>
                <select className="select" value={unit} onChange={(e) => setUnit(e.target.value)}>{units.map((u) => <option key={u.key} value={u.name}>{u.name}</option>)}</select>
              </label>
            )}
            <label className="grid gap-1.5">
              <span className="eyebrow">随机种子</span>
              <div className="flex gap-2">
                <input
                  className="input flex-1 tabular-nums"
                  type="number"
                  inputMode="numeric"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value) || 0)}
                />
                <button className="btn" onClick={() => setSeed(Math.floor(Math.random() * 1e9))} title="换一个随机种子">🎲</button>
              </div>
              <span className="text-[0.74rem] leading-relaxed" style={{ color: "var(--subtle)" }}>相同参数 + 相同种子 = 同一份试卷，链接可分享。</span>
            </label>
            {preset !== "zhongkao" && <label className="flex items-start gap-2 text-[0.78rem]" style={{color:"var(--mut)"}}><input type="checkbox" checked={allowExpansion} onChange={e => setAllowExpansion(e.target.checked)} />范围不足时允许扩展至同年级或全库（将在报告中注明）</label>}
            {error && <p role="alert" style={{color:"var(--warn)"}}>{error}</p>}
            <div className="flex gap-2">
              <button className="btn pri flex-1" onClick={() => gen()} disabled={loading}>{loading ? "组卷中…" : "生成试卷"}</button>
              <button className="btn" onClick={share} title="复制当前试卷链接">{copied ? "已复制" : "分享"}</button>
            </div>
            {note && <p className="text-[0.74rem] leading-relaxed" style={{ color: "var(--subtle)" }}>{note}</p>}
          </div>
        </div>

        {paper && (
          <div className="panel">
            <div className="panel-head">
              <b className="text-[0.95rem]">蓝图符合度</b>
              <span className={"chip " + (paper.report.ok ? "ok" : "warn")}>{paper.report.ok ? "达标" : "有缺口"}</span>
            </div>
            <div className="grid gap-3 p-4">
              <div className="grid grid-cols-3 gap-2">
                <div className="stat"><b>{paper.meta.total}</b><span>总分</span></div>
                <div className="stat"><b>{all.length}</b><span>题目数</span></div>
                <div className="stat"><b>{paper.report.coverage.units}/{paper.report.coverage.unitTotal}</b><span>单元覆盖</span></div>
              </div>
              <div className="text-[0.82rem] leading-relaxed" style={{ color: "var(--mut)" }}>
                <div><b style={{ color: "var(--fg)" }}>卷面</b> · {paper.report.structure}</div>
                <div className="mt-1"><b style={{ color: "var(--fg)" }}>专题</b> · {paper.report.coverage.topics}/{paper.report.coverage.topicTotal} 已覆盖</div>
                <div className="mt-1"><b style={{ color: "var(--fg)" }}>难度</b> · {paper.report.byLevel && Object.entries(paper.report.byLevel).sort().map(([k, v]) => `${k}×${v}`).join("  ")}</div>
                <div className="mt-1"><b style={{ color: "var(--fg)" }}>去重</b> · 过滤近似重复 {paper.report.duplicates} 处</div>
                {paper.sections.find(s => s.title.includes("综合实验"))?.items.map(it => <div className="mt-1" key={it.q.id}><b style={{ color: "var(--fg)" }}>第 {it.no} 题线索</b> · {experimentSignals(it.q).join("、")}；末两空：{endingBlankSignals(it.q).filter(b => b.signals.length).map(b => `第 ${b.blank} 空 ${b.signals.join("、")}`).join("；") || "未识别到进阶线索"}</div>)}
              </div>
              <p className="text-[0.76rem] leading-relaxed" style={{ color: "var(--subtle)" }}>{paper.report.blueprint} 实验任务线索仅供筛选参考，不代表真实考试难度。</p>
              {paper.report.gaps.length > 0 && (
                <div className="rounded-[10px] p-3 text-[0.78rem]" style={{ background: "var(--warn-bg)", color: "var(--warn)" }}>
                  <b>缺口提示</b>
                  <ul className="mt-1 list-disc pl-4 leading-relaxed">{paper.report.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
                </div>
              )}
            </div>
          </div>
        )}

        {paper && (
          <div className="panel">
            <div className="panel-head"><b className="text-[0.95rem]">输出</b></div>
            <div className="grid gap-3 p-4">
              <label className="grid gap-1.5">
                <span className="eyebrow">卷头名称</span>
                <input className="input" placeholder={paper.meta.title} value={school} onChange={(e) => setSchool(e.target.value)} />
              </label>
              <label className="grid gap-1.5">
                <span className="eyebrow">版本</span>
                <select className="select" value={view} onChange={(e) => setView(e.target.value as typeof view)}>
                  <option value="paper">仅试卷</option><option value="both">试卷 + 答案解析</option><option value="key">仅答案解析</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-[0.86rem]" style={{ color: "var(--mut)" }}>
                <input type="checkbox" checked={seal} onChange={(e) => setSeal(e.target.checked)} /> 左侧密封线
              </label>
              <button className="btn pri" onClick={printPaper}>打印 / 导出 PDF（A4）</button>
              <button className="btn" onClick={() => { if (exam && !confirm("开始新考试会丢失当前考试作答，确定继续？")) return; setExam({ start: Date.now(), picks: {}, submitted: false }); setLeft(paper.meta.minutes * 60); window.scrollTo({ top: 0 }); }}>
                在线考试模式（{paper.meta.minutes} 分钟）
              </button>
              <p className="text-[0.74rem] leading-relaxed" style={{ color: "var(--subtle)" }}>
                打印时选择 A4、纵向、缩放 100%（或默认），并关闭浏览器页眉页脚；移动端请横向滚动查看完整纸张。卷面为通用练习蓝图，题目附来源链接，并非某校原卷；题型和难度为规则识别，建议人工复核。
              </p>
            </div>
          </div>
        )}
      </aside>

      {/* ---------------- 主区 ---------------- */}
      <section className="min-w-0">
        {!paper && (
          <div className="panel blueprint-preview">
            {loading ? <div className="skeleton h-40 w-full" /> : (
              <>
                <div className="blueprint-head"><div><div className="workspace-kicker"><span className="status-dot" /> 卷面蓝图</div><h2>从一份完整的练习开始</h2><p>保留原题材料与小问，不把无关题目拼成大题。</p></div><span className="section-badge">{PRESETS[preset]?.total} 分 · {PRESETS[preset]?.minutes} 分钟</span></div>
                <div className="blueprint-grid">
                  {[["01", "单项选择", "12 题", "基础与综合"], ["02", "单问作图", "2 题", "独立作图"], ["03", "实验填空", "3 题", "每题至少 5 空"], ["04", "计算题", "2 题", "每题多问"], ["05", "综合实验", "2 题", "L5 · 多空 · 多任务"]].map(([n, name, count, desc]) => <div className="blueprint-item" key={n}><span className="blueprint-number">{n}</span><b>{name}</b><strong>{count}</strong><small>{desc}</small></div>)}
                </div>
                <div className="blueprint-footer"><span>◈ &nbsp;选题范围不足时会明确提示，不以错题型凑数</span><span>通用练习蓝图 · 非某校原卷</span></div>
              </>
            )}
          </div>
        )}

        {paper && exam && (
          <div className="mx-auto max-w-[940px]">
            <div className="panel sticky top-[76px] z-30 mb-4 flex flex-wrap items-center gap-2 px-3 py-2.5">
              <b className="text-[0.92rem]">{paper.meta.title}</b>
              <span className={"chip " + (left < 300 && !exam.submitted ? "bad" : "ac")}>
                ⏱ {exam.submitted ? "已交卷" : `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`}
              </span>
              <span className="flex max-w-full flex-wrap gap-1">
                {all.map((it, i) => (
                  <a key={it.q.id} href={"#q-" + it.q.id} className={"chip " + (exam.picks[it.q.id]?.length ? "ac" : "")} style={{ minWidth: 26, justifyContent: "center" }}>{i + 1}</a>
                ))}
              </span>
              <span className="ml-auto flex gap-2">
                {!exam.submitted && <button className="btn sm pri" onClick={submit}>交卷</button>}
                <button className="btn sm" onClick={() => { if (exam.submitted || confirm("返回试卷会丢失当前作答，确定退出？")) setExam(null); }}>返回试卷</button>
              </span>
            </div>
            {exam.submitted && (
              <div className="panel mb-4 p-4 text-[0.88rem] leading-relaxed">
                <b>作答报告</b>：选择题 {gotObj.length}/{objective.length} 题正确，客观题得分 {gotObj.reduce((a, i) => a + i.score, 0)}/{objective.reduce((a, i) => a + i.score, 0)} 分；
                填空、实验、计算等主观题请对照下方答案自评；判定后可撤销。
                <div className="mt-2"><b>需复查的选择题：</b>{objective.filter(it => !choiceEqual(exam.picks[it.q.id] ?? [], it.q.choice_key)).length === 0 ? "无" : objective.filter(it => !choiceEqual(exam.picks[it.q.id] ?? [], it.q.choice_key)).map(it => <a key={it.q.id} className="chip bad mr-1" href={"#q-" + it.q.id}>第 {all.indexOf(it) + 1} 题 · {exam.picks[it.q.id]?.join("") || "未答"} / {it.q.choice_key}</a>)}</div>
              </div>
            )}
            <div className="flex flex-col gap-4">
              {all.map((it, i) => (
                <Fragment key={it.q.id}>
                  <QuestionCard q={it.q} no={i + 1} exam={!exam.submitted} lock={exam.submitted} examPick={exam.picks[it.q.id]} onExamPick={(k) => setExam({ ...exam, picks: { ...exam.picks, [it.q.id]: k } })}
                    revealed={exam.submitted ? rev[it.q.id] ?? true : false} onToggle={() => setRev((r) => ({ ...r, [it.q.id]: !(r[it.q.id] ?? true) }))} hideMeta={!exam.submitted} />
                </Fragment>
              ))}
            </div>
          </div>
        )}

        {paper && !exam && (
          <>
            <div className="noprint mb-3 flex flex-wrap items-center justify-between gap-2 text-[0.82rem]" style={{ color: "var(--mut)" }}>
              <span>{paper.meta.title} · {paper.meta.total} 分 · {paper.meta.minutes} 分钟</span>
              <span className="flex gap-2">
                <button className="btn sm" onClick={printPaper}>打印</button>
                <button className="btn sm" onClick={share}>{copied ? "链接已复制" : "复制链接"}</button>
              </span>
            </div>
            <div className="sheet-scroll"><Sheet paper={paper} view={view} seal={seal} title={sealTitle} /></div>
          </>
        )}
      </section>
      </div>
    </div>
  );
}

function Sheet({ paper, view, seal, title }: { paper: PaperResult; view: "paper" | "key" | "both"; seal: boolean; title: string }) {
  const n = paper.sections.reduce((a, s) => a + (s.groups ? s.groups.length : s.items.length), 0);
  return (
    <div className={"sheet" + (seal ? " sheet-sealed" : "")}>
      {seal && <div className="sealline" aria-hidden="true"><span>密封线内不要答题</span></div>}
      {view !== "key" && (
        <>
          <h1>{title}</h1>
          <div className="mt-2 text-center text-[10pt]">科目：物理　满分：{paper.meta.total} 分　时间：{paper.meta.minutes} 分钟</div>
          <div className="mt-3 flex justify-between text-[10pt]"><span>学校：__________</span><span>班级：________</span><span>姓名：________</span><span>学号：______</span></div>
          <div className="mt-3 text-[9.5pt] leading-relaxed">
            <b>考生须知：</b>1. 全卷共 {n} 题，满分 {paper.meta.total} 分，考试时间 {paper.meta.minutes} 分钟。2. 答案一律写在答题位置，字迹工整。3. 计算题须写出必要的文字说明、公式和演算步骤。
          </div>
          <table className="score-tbl">
            <thead><tr><th>题号</th>{paper.sections.map((s) => <th key={s.title}>{s.title.split("、")[0]}</th>)}<th>总分</th></tr></thead>
            <tbody>
              <tr><td>满分</td>{paper.sections.map((s) => <td key={s.title}>{s.items.reduce((a, i) => a + i.score, 0)}</td>)}<td>{paper.meta.total}</td></tr>
              <tr><td>得分</td>{paper.sections.map((s) => <td key={s.title}>&nbsp;</td>)}<td></td></tr>
            </tbody>
          </table>
          {paper.sections.map((s) => {
            const sum = s.items.reduce((a, i) => a + i.score, 0);
            const even = s.items.every((i) => i.score === s.items[0].score);
            const head = s.groups
              ? `本大题共 ${s.groups.length} 小题（${s.blanks} 空），每空约 ${(sum / (s.blanks || 1)).toFixed(1).replace(/\.0$/, "")} 分，共 ${sum} 分`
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
                  <div key={it.q.id} className={"pq " + (s.type === "计算" || s.type === "实验填空" || s.type === "实验探究" || s.type === "综合分析" ? "long" : "")}>
                    <span className="no">{it.no}.</span>
                    <div className="min-w-0 flex-1">
                      <Html html={it.q.stem} />
                      {it.q.options.length > 0 && (
                        <div className={"opts " + optLayout(it)}>{it.q.options.map((o) => <div key={o.key} className="opt"><span className="k">{o.key}.</span><Html html={o.html} /></div>)}</div>
                      )}
                      {["计算", "实验填空", "实验探究", "综合分析"].includes(s.type) && <div className={"space " + (s.type === "计算" ? "lg" : "")} />}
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
        <>
          {view === "both" && <div className="pagebreak" />}
          <h1 className="mt-6">参考答案与解析</h1>
          {paper.sections.map((s) => (
            <div key={s.title}>
              <h2>{s.title}</h2>
              {s.groups?.map((g) => (
                <div key={g.no} className="pq long">
                  <span className="no">{g.no}.</span>
                  <div className="min-w-0 flex-1">
                    {g.items.map((it, i) => (
                      <div key={it.q.id} className="mb-2">
                        <div><b>（{i + 1}）答案：</b>{it.q.choice_key && <span>{it.q.choice_key}</span>}{it.q.answer && <Html html={it.q.answer} />}</div>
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
                    <div><b>答案：</b>{it.q.options.length && it.q.choice_key && <span>{it.q.choice_key}</span>}{it.q.answer && <Html html={it.q.answer} />}</div>
                    {it.q.analysis && <div><b>解析：</b><Html html={it.q.analysis} /></div>}
                    <div className="text-[8pt]" style={{ color: "#666" }}>出处：{it.q.source.site} {it.q.source.url}</div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
