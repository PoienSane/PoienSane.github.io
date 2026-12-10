"use client";
import { useEffect, useState } from "react";
import { apiGet } from "@/lib/api";

type KV = { k: string | number; n: number };
interface Pipe { generated_at: string; pages_cached: number; parsed: number; answer_missing_pending: number; dropped: Record<string, number>; duplicates_merged: number; total_in_bank: number; with_source_tag: number; with_images: number; needs_review: number; broken_images: number; topics_under_15: string[] }
interface Data { facets: { total: number; grade: KV[]; type: KV[]; level: KV[]; domain: KV[]; unit: KV[]; topic: KV[]; method: KV[]; scene: KV[]; year: KV[]; region: KV[]; examType: KV[] }; pipeline: Pipe | null }

function Bars({ title, rows, total, warnBelow }: { title: string; rows: KV[]; total: number; warnBelow?: number }) {
  return (
    <div className="panel p-3">
      <div className="mb-2 font-semibold">{title}</div>
      <div className="grid gap-1">
        {rows.length === 0 && <span style={{ color: "var(--mut)" }}>无数据</span>}
        {rows.map((r) => (
          <div key={String(r.k)} className="grid grid-cols-[minmax(0,150px)_1fr_64px] items-center gap-2 text-[0.82rem]">
            <span className="truncate" title={String(r.k)}>{r.k}</span>
            <div className="bar"><i style={{ width: `${Math.max(2, (r.n / total) * 100)}%`, background: warnBelow && r.n < warnBelow ? "var(--warn)" : undefined }} /></div>
            <span className="text-right">{r.n}{warnBelow && r.n < warnBelow ? " ⚠" : ""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Stats() {
  const [d, setD] = useState<Data | null>(null);
  useEffect(() => { apiGet("/api/stats").then((r) => setD(r as Data)); }, []);
  if (!d) return <div className="skeleton h-60" />;
  const f = d.facets, p = d.pipeline;
  const T = f.total || 1;
  return (
    <div className="grid gap-3">
      <div className="panel p-3">
        <div className="mb-2 font-semibold">题库现状（真实统计，未凑数）</div>
        <div className="grid grid-cols-2 gap-2 text-center md:grid-cols-6">
          {[["入库题数", f.total], ["抓取页数", p?.pages_cached], ["含图题", p?.with_images], ["题干含年份/来源标注", p?.with_source_tag], ["待复核(标签低置信)", p?.needs_review], ["图片断链", p?.broken_images]].map(([k, v]) => (
            <div key={String(k)} className="rounded-lg p-2" style={{ background: "var(--bg2)" }}><div className="text-xl font-semibold">{v ?? "-"}</div><div className="text-[0.78rem]" style={{ color: "var(--mut)" }}>{k}</div></div>
          ))}
        </div>
        {p && (
          <div className="mt-3 text-[0.85rem]" style={{ color: "var(--mut)" }}>
            流水线漏斗：缓存 {p.pages_cached} 页 → 解析成功 {p.parsed} → 缺答案移入“待补充池” {p.answer_missing_pending}（不参与判分和组卷）→ 剔除：{Object.entries(p.dropped).map(([k, v]) => `${k} ${v}`).join("，") || "无"} → 近似重复合并 {p.duplicates_merged} → <b style={{ color: "var(--fg)" }}>入库 {p.total_in_bank}</b>。构建时间 {p.generated_at}。
            <br />难度为规则打分(步骤数/小问数/图像/多状态关键词)后按分位切档，<b>非来源正确率</b>，difficulty_source = rule_quantile。来源页不提供试卷名/学校，仅能使用题干自带的“(年份·地区)”标注。
            {p.topics_under_15.length > 0 && <><br />样本不足 15 题的专题标签（需补充来源）：{p.topics_under_15.join("、")}</>}
          </div>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        <Bars title="年级 / 册（沪粤口径）" rows={f.grade} total={T} />
        <Bars title="题型" rows={f.type} total={T} />
        <Bars title="难度(L2~L5)" rows={f.level.map((x) => ({ k: "L" + x.k, n: x.n })).sort((a, b) => String(a.k).localeCompare(String(b.k)))} total={T} />
        <Bars title="板块" rows={f.domain} total={T} />
        <Bars title="单元标签" rows={f.unit} total={T} warnBelow={15} />
        <Bars title="考试类型(题干标注)" rows={f.examType} total={T} />
        <Bars title="专题标签（⚠ = 少于 15 题）" rows={f.topic} total={T} warnBelow={15} />
        <Bars title="方法标签" rows={f.method} total={T} warnBelow={15} />
        <Bars title="情境标签" rows={f.scene} total={T} warnBelow={15} />
        <Bars title="题干标注年份" rows={f.year.slice(0, 15)} total={T} />
        <Bars title="题干标注地区" rows={f.region.slice(0, 15)} total={T} />
        <Bars title="来源站点" rows={[{ k: "精英家教网 1010jiajiao.com", n: f.total }]} total={T} />
      </div>
    </div>
  );
}
