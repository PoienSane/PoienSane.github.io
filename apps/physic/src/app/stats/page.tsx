"use client";
import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api";

type KV = { k: string | number; n: number };
interface Pipe { dataset?: string; generated_at: string; pages_cached: number | null; parsed: number; answer_missing_pending: number; dropped: Record<string, number>; duplicates_merged: number | null; total_in_bank: number; with_source_tag: number; with_images: number; needs_review: number; broken_images: number; topics_under_15: string[] }
interface Data { facets: { total: number; withImg: number; withSourceTag: number; grade: KV[]; type: KV[]; level: KV[]; domain: KV[]; unit: KV[]; topic: KV[]; method: KV[]; scene: KV[]; year: KV[]; region: KV[]; examType: KV[] }; pipeline: Pipe | null }

function Bars({ title, rows, total, warnBelow, hint }: { title: string; rows: KV[]; total: number; warnBelow?: number; hint?: string }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <b className="text-[0.92rem]">{title}</b>
        {hint && <span className="text-[0.72rem]" style={{ color: "var(--subtle)" }}>{hint}</span>}
      </div>
      <div className="grid gap-2.5 p-4">
        {rows.length === 0 && <span className="text-[0.84rem]" style={{ color: "var(--subtle)" }}>无数据</span>}
        {rows.map((r) => {
          const low = warnBelow !== undefined && r.n < warnBelow;
          return (
            <div key={String(r.k)} className="grid grid-cols-[minmax(0,140px)_1fr_58px] items-center gap-3 text-[0.81rem]">
              <span className="truncate" title={String(r.k)}>{r.k}</span>
              <div className="bar">
                <i style={{ width: `${Math.max(2, (r.n / total) * 100)}%`, background: low ? "linear-gradient(90deg, #e7c778, var(--warn))" : undefined }} />
              </div>
              <span className="text-right tabular-nums" style={{ color: low ? "var(--warn)" : "var(--mut)" }}>{r.n}{low ? " ⚠" : ""}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function Stats() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    apiGet("/api/stats").then((r) => setD(r as Data)).catch(() => setErr("统计数据加载失败，请刷新页面重试。"));
  }, []);
  if (err) return <div className="panel pad text-center text-[0.9rem]" style={{ color: "var(--mut)" }}>{err}</div>;
  if (!d) {
    return (
      <div className="grid gap-4">
        <div className="skeleton h-32" />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-56" />)}
        </div>
      </div>
    );
  }
  const f = d.facets, p = d.pipeline;
  const T = f.total || 1;
  const hero: [string, string | number | undefined][] = [
    ["入库题数", f.total],
    ["抓取页数", p?.pages_cached ?? undefined],
    ["含图题", f.withImg],
    ["带年份来源", f.withSourceTag],
    ["待复核", p?.needs_review],
    ["图片断链", p?.broken_images],
  ];

  return (
    <div className="flex flex-col gap-6">
      <header className="report-header flex flex-wrap items-end justify-between gap-3">
        <div className="report-eyebrow"><span className="status-dot" /> 学习工作台 <span className="workspace-divider">/</span> 题库数据</div>
        <div>
          <h1 className="text-[1.45rem] font-semibold tracking-[-0.02em]">数据后台</h1>
          <p className="mt-1 text-[0.88rem]" style={{ color: "var(--mut)" }}>
            题库现状与抓取流水线的真实统计，未做任何凑数。构建于 {p?.generated_at?.slice(0, 10) ?? "—"}。
          </p>
        </div>
        <span className="chip ok">数据来源可追溯</span>
      </header>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {hero.map(([k, v]) => (
          <div key={k} className="panel flex flex-col gap-1 px-5 py-4">
            <span className="text-[1.5rem] font-semibold leading-none tracking-[-0.02em] tabular-nums">{v ?? "—"}</span>
            <span className="text-[0.75rem]" style={{ color: "var(--subtle)" }}>{k}</span>
          </div>
        ))}
      </div>

      {p && (
        <section className="panel pad">
          <div className="eyebrow mb-2">流水线漏斗</div>
          {p.dataset === "crawler" ? (
            <p className="text-[0.88rem] leading-relaxed" style={{ color: "var(--mut)" }}>
              爬虫题库共 {p.total_in_bank} 题；有质量提示 {p.needs_review} 题，图片待核 {p.broken_images} 题。
              题型、标签和难度为规则估计，未逐题验证；缺少可靠答案时不自动判错。
            </p>
          ) : (<>
            <p className="text-[0.88rem] leading-relaxed" style={{ color: "var(--mut)" }}>
              缓存 {p.pages_cached} 页 → 解析成功 {p.parsed} → 缺答案待补充 {p.answer_missing_pending} →
              剔除：{Object.entries(p.dropped).map(([k, v]) => `${k} ${v}`).join("，") || "无"} → 近似重复合并 {p.duplicates_merged} → 入库 {p.total_in_bank}。
            </p>
            <p className="mt-2 text-[0.82rem] leading-relaxed" style={{ color: "var(--subtle)" }}>难度为规则估计，并非来源正确率。</p>
          </>)}
          {p.topics_under_15.length > 0 && (
            <p className="mt-2 text-[0.82rem] leading-relaxed" style={{ color: "var(--warn)" }}>
              样本不足 15 题的专题：{p.topics_under_15.join("、")}
            </p>
          )}
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Bars title="年级 / 册" rows={f.grade} total={T} hint="沪粤版口径" />
        <Bars title="题型" rows={f.type} total={T} />
        <Bars title="难度（L1~L5）" rows={f.level.map((x) => ({ k: "L" + x.k, n: x.n })).sort((a, b) => String(a.k).localeCompare(String(b.k)))} total={T} />
        <Bars title="板块" rows={f.domain} total={T} />
        <Bars title="单元" rows={f.unit} total={T} warnBelow={15} hint="⚠ 少于 15 题" />
        <Bars title="考试类型" rows={f.examType} total={T} hint="来自题干标注" />
        <Bars title="专题标签" rows={f.topic} total={T} warnBelow={15} hint="⚠ 少于 15 题" />
        <Bars title="方法标签" rows={f.method} total={T} warnBelow={15} hint="⚠ 少于 15 题" />
        <Bars title="情境标签" rows={f.scene} total={T} warnBelow={15} hint="⚠ 少于 15 题" />
        <Bars title="题干年份" rows={f.year.slice(0, 15)} total={T} />
        <Bars title="题干地区" rows={f.region.slice(0, 15)} total={T} />
        <Bars title="来源站点" rows={[{ k: "精英家教网 1010jiajiao.com", n: f.total }]} total={T} />
      </div>
    </div>
  );
}
