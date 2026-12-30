"use client";
import { Link } from "@/router";
import { useEffect, useMemo, useState } from "react";
import { distanceForS1, fmtDistance, SCHEMES } from "@/lib/engine";
import { circleLine, greatCircle, lineFC } from "@/lib/map-style";
import type { Rules } from "@/lib/modes";
import { beep, haptic, useSettings } from "@/lib/settings";
import MapView, { type Pin } from "./MapView";
import { apiFetch } from "@/lib/api";

export type RoundResult = {
  round: number;
  truth: { lat: number; lon: number; country: string; cc: string; province: string; county: string };
  guess: { lat: number; lon: number } | null;
  distance: number;
  score: number;
  expected: number;
  timeMs: number;
  detail: {
    timeout?: boolean; s1?: number; s2?: number; s3?: number; s4?: number; cal?: number; dec?: number; pure?: number; dEff?: number; rho?: number; envSim?: number; confusion?: boolean; hints?: number; passed?: boolean; hintFactor?: number;
    max?: { s1: number; s2: number; s3: number; cal: number; dec: number };
    hierarchy?: { key: string; label: string; truthName: string; guessName: string; credit: number; weight: number; note: string }[];
    channels?: { key: string; label: string; weight: number; sim: number; truth: string; guess: string }[];
    guessPlace?: { country: string; province: string; county: string };
  };
  clue: { title: string; tips: string[]; plate?: string; drive?: "L" | "R"; script?: string; climate?: string; href: string };
  locationId: number;
  credit: { author: string; license: string; captured: string; url: string };
  average: number | null;
  plays: number;
  scaleKm: number;
};
export type GameData = {
  id: string; kind: string; modeId: string; rules: Rules; dKm: number; engine: string; total: number; lives: number; done: boolean; rounds: number;
  results: RoundResult[];
  current: null | { index: number; pos: number; steps: number; hints: number; canNext: boolean; canPrev: boolean; heading: number | null; limit: number; remaining: number; radiusM: number | null; ticket?: string };
  rivals?: { id: string; name: string; total: number }[];
  error?: string;
};

export const pae = (r: { score: number; expected: number }) => (r.score - r.expected) / 1100;
export function grade(p: number, frac: number) {
  if (p >= 1 || frac >= 0.95) return { g: "S", c: "var(--teal)" };
  if (p >= 0.4) return { g: "A", c: "var(--brand)" };
  if (p >= -0.3) return { g: "B", c: "var(--violet)" };
  if (p >= -1) return { g: "C", c: "var(--amber)" };
  return { g: "D", c: "var(--rose)" };
}

export function useCount(to: number, ms = 800) {
  const [v, set] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      set(Math.round(to * (k === 1 ? 1 : 1 - 2 ** (-10 * k))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return v;
}

const PARTS = [
  { key: "s1", label: "Σ1 空间精度", color: "#4c8dff" },
  { key: "s2", label: "Σ2 层级归属", color: "#2dd4bf" },
  { key: "s3", label: "Σ3 环境语义", color: "#a78bfa" },
  { key: "s4", label: "Σ4 过程校准", color: "#ffb454" },
] as const;

export function Waterfall({ d, total }: { d: RoundResult["detail"]; total: number }) {
  if (!d.max) return <p className="text-sm text-muted">本轮超时或未落点，记 0 分。</p>;
  const max = { s1: d.max.s1, s2: d.max.s2, s3: d.max.s3, s4: d.max.cal + d.max.dec };
  const shownParts = PARTS.filter((p) => max[p.key] > 0);
  return (
    <div className="space-y-2.5">
      {shownParts.map((p, i) => {
        const v = d[p.key] ?? 0;
        const left = shownParts.slice(0, i).reduce((sum, q) => sum + (d[q.key] ?? 0), 0);
        return (
          <div key={p.key}>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-muted">{p.label}</span>
              <span className="num">{v}<span className="text-faint"> / {Math.round(max[p.key])}</span></span>
            </div>
            <div className="relative h-2 overflow-hidden rounded-full bg-s3">
              <div className="grow absolute h-full rounded-full" style={{ left: `${left / 50}%`, width: `${v / 50}%`, background: p.color, animationDelay: `${i * 0.25}s` }} />
            </div>
          </div>
        );
      })}
      <p className="text-right text-xs text-faint">累计 <span className="num">{total}</span> / 5000{(d.hints ?? 0) > 0 && ` · 提示系数 ×${d.hintFactor?.toFixed(2)}`}</p>
    </div>
  );
}

function diagnose(r: RoundResult, unit: "km" | "mi") {
  const d = r.detail;
  if (!d.max) return "时间到了。下次先落一个大致位置，再慢慢微调。";
  const lost = [
    { k: "Σ1", v: d.max.s1 - (d.s1 ?? 0), t: `主要损失在空间精度：偏离 ${fmtDistance(r.distance, unit)}。` },
    { k: "Σ2", v: d.max.s2 - (d.s2 ?? 0), t: `主要损失在行政归属：${d.guessPlace?.country === r.truth.country ? "国家对了，省级以下还可以细化" : `猜到了${d.guessPlace?.country ?? "—"}，实际是${r.truth.country}`}。` },
    { k: "Σ3", v: d.max.s3 - (d.s3 ?? 0), t: "主要损失在环境语义：文字、驾驶方向、气候这些大线索值得先核对。" },
    { k: "Σ4", v: d.max.cal - (d.cal ?? 0), t: "" },
  ].sort((a, b) => b.v - a.v)[0];
  const conf = (d.rho ?? 0) * 4 < (d.dEff ?? 0) ? `你放大到了约 ${fmtDistance(d.rho!, unit)} 级别落点，实际偏差 ${fmtDistance(d.dEff!, unit)}，有些过度自信。` : (d.rho ?? 0) > (d.dEff ?? 0) * 6 && r.distance < 100_000 ? "其实你很准，但落点时缩放太小；放大后再确认能拿更多校准分。" : "";
  if (lost.v < 60) return "几乎完美的一轮。";
  return `${lost.t}${conf}` || conf || "置信度与实际误差不匹配：有把握时放大落点，没把握时保持较小缩放。";
}

export function Reveal({ r, rules, onNext, last }: { r: RoundResult; rules: Rules; onNext: () => void; last: boolean }) {
  const s = useSettings();
  const [tab, setTab] = useState<"clue" | "env" | "admin" | "place">("clue");
  const [reported, setReported] = useState("");
  const shown = useCount(r.score, 900);
  const g = grade(pae(r), r.score / 5000);

  useEffect(() => {
    [392, 494, 587, 784].forEach((f, i) => beep(f, 0.14, 0.2 + i * 0.22)); haptic(g.g === "S" ? [30, 40, 30] : 24);
    const k = (e: KeyboardEvent) => { if (e.code === "Space" || e.key === "Enter") { e.preventDefault(); onNext(); } };
    const t = setTimeout(() => window.addEventListener("keydown", k), 500);
    return () => { clearTimeout(t); window.removeEventListener("keydown", k); };
  }, [r.round]); // eslint-disable-line react-hooks/exhaustive-deps

  const { overlays, pins, fit } = useMemo(() => {
    const t: [number, number] = [r.truth.lon, r.truth.lat];
    const pins: Pin[] = [{ lat: r.truth.lat, lon: r.truth.lon, kind: "truth", label: "真实位置" }];
    const fit: [number, number][] = [t];
    let line = lineFC([]);
    if (r.guess) {
      pins.push({ ...r.guess, kind: "guess", label: "你的落点" });
      const arc = greatCircle(t, [r.guess.lon, r.guess.lat]);
      line = lineFC([{ coords: arc }]);
      fit.push(arc[arc.length - 1], arc[64] ?? t);
    }
    const s1 = SCHEMES[rules.scheme].s1;
    const rings = lineFC(s1 ? [0.75, 0.5, 0.25].map((f) => ({ coords: circleLine(t, distanceForS1(f, r.scaleKm * SCHEMES[rules.scheme].dScale)), label: `Σ1 ${Math.round(s1 * f)}` })) : []);
    if (!r.guess) fit.push([t[0] - 3, t[1] - 2], [t[0] + 3, t[1] + 2]);
    return { overlays: { line, rings }, pins, fit };
  }, [r, rules.scheme]);
  const [zoomTruth, setZoomTruth] = useState(false);

  const report = async (reason: string) => {
    const res = await apiFetch("/api/report", { method: "POST", body: JSON.stringify({ locationId: r.locationId, reason }) });
    setReported(res.ok ? "已收到，感谢反馈" : "提交失败");
  };
  const place = [r.truth.country, r.truth.province, r.truth.county].filter(Boolean).join(" · ");

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg lg:flex-row">
      <div className="relative h-[38vh] shrink-0 lg:h-auto lg:flex-1">
        <MapView labels={zoomTruth ? 7 : Math.max(rules.labels, 4)} pins={pins} overlays={overlays} fit={zoomTruth ? [[r.truth.lon - 0.004, r.truth.lat - 0.003], [r.truth.lon + 0.004, r.truth.lat + 0.003]] : fit} />
        <div className="absolute left-3 top-3 flex gap-2">
          <button className="btn btn-sm glass" onClick={() => setZoomTruth((z) => !z)}>{zoomTruth ? "返回对比视图" : "放大看真实位置"}</button>
        </div>
        <div className="glass absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full px-4 py-1.5 text-sm">
          {r.guess ? <>相距 <b className="num">{fmtDistance(r.distance, s.unit)}</b></> : "未落点"}
        </div>
      </div>
      <aside className="flex min-h-0 flex-1 flex-col border-line lg:w-[440px] lg:flex-none lg:border-l">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div className="rise flex items-end justify-between">
            <div>
              <div className="eyebrow">第 {r.round + 1} 轮得分</div>
              <div className="num font-display text-6xl font-bold leading-none tracking-tight">{shown.toLocaleString("en-US")}</div>
              <div className="mt-1.5 text-xs text-muted">纯距离分 <span className="num">{r.detail.pure ?? 0}</span>{r.average !== null && r.plays > 1 && <> · 本题均分 <span className="num">{r.average}</span></>}</div>
            </div>
            <div className="text-center">
              <div className="grid h-16 w-16 place-items-center rounded-2xl border-2 font-display text-3xl font-bold" style={{ borderColor: g.c, color: g.c }}>{g.g}</div>
              <div className="num mt-1 text-[11px] text-faint">PAE {pae(r) >= 0 ? "+" : ""}{pae(r).toFixed(2)}</div>
            </div>
          </div>
          {r.detail.passed !== undefined && <div className={`rounded-xl border px-3 py-2 text-sm ${r.detail.passed ? "border-teal text-teal" : "border-rose text-rose"}`}>{r.detail.passed ? "✓ 落在生存圈内" : "✕ 超出生存圈，失去一条命"}</div>}
          <Waterfall d={r.detail} total={r.score} />
          <p className="rounded-xl bg-s2 px-3 py-2.5 text-sm text-muted">{diagnose(r, s.unit)}</p>
          <div>
            <div className="mb-3 flex gap-1 border-b border-line text-sm">
              {([["clue", "线索"], ["env", "环境"], ["admin", "层级"], ["place", "位置"]] as const).map(([k, l]) => (
                <button key={k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-3 py-2 ${tab === k ? "border-brand font-semibold" : "border-transparent text-muted"}`}>{l}</button>
              ))}
            </div>
            {tab === "clue" && (
              <div className="space-y-2 text-sm">
                <div className="font-semibold">{r.clue.title} 的辨识要点{r.detail.confusion && <span className="chip ml-2 !text-amber">易混淆地区</span>}</div>
                <ul className="space-y-1.5">{r.clue.tips.map((t) => <li key={t} className="flex gap-2"><span className="text-brand">◆</span>{t}</li>)}</ul>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {r.clue.plate && <span className="chip">车牌简称 {r.clue.plate}</span>}
                  {r.clue.drive && <span className="chip">靠{r.clue.drive === "L" ? "左" : "右"}行驶</span>}
                  {r.clue.script && <span className="chip">{r.clue.script}</span>}
                  {r.clue.climate && <span className="chip">{r.clue.climate}</span>}
                </div>
                <Link className="text-brand hover:underline" href={r.clue.href}>查看完整百科 →</Link>
              </div>
            )}
            {tab === "env" && (
              <div className="space-y-2 text-sm">
                {r.detail.channels?.length ? r.detail.channels.map((c) => (
                  <div key={c.key} className="grid grid-cols-[5.5rem_1fr_3rem] items-center gap-2">
                    <span className="text-muted">{c.label}</span>
                    <div>
                      <div className="h-1.5 rounded-full bg-s3"><div className="h-full rounded-full bg-violet" style={{ width: `${c.sim * 100}%` }} /></div>
                      <div className="mt-0.5 text-[11px] text-faint">真实 {c.truth} · 你 {c.guess}</div>
                    </div>
                    <span className="num text-right text-xs">{Math.round(c.sim * 100)}%</span>
                  </div>
                )) : <p className="text-muted">没有可比较的落点。</p>}
              </div>
            )}
            {tab === "admin" && (
              <table className="w-full text-sm">
                <tbody>
                  {(r.detail.hierarchy ?? []).map((h) => (
                    <tr key={h.key} className="border-b border-line">
                      <td className="py-2 text-muted">{h.label}<div className="text-[11px] text-faint">权重 {Math.round(h.weight * 100)}%</div></td>
                      <td>{h.truthName}<div className="text-[11px] text-faint">你：{h.guessName}</div></td>
                      <td className={`text-right text-xs ${h.credit > 0.5 ? "text-teal" : h.credit > 0 ? "text-amber" : "text-rose"}`}>{h.note}<div className="num">{Math.round(h.credit * 100)}%</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === "place" && (
              <div className="space-y-2 text-sm">
                <div className="font-semibold">{place}</div>
                <div className="num text-muted">{r.truth.lat.toFixed(6)}, {r.truth.lon.toFixed(6)}</div>
                <div className="text-xs text-faint">
                  图片：{r.credit.author} · {r.credit.license} · {r.credit.captured || "拍摄日期未知"} ·{" "}
                  <a className="text-brand underline" href={r.credit.url} target="_blank" rel="noreferrer">Wikimedia Commons 原图</a>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {reported ? <span className="text-teal">{reported}</span> : ["坐标错误", "画质太差", "隐私或不当内容", "不是全景"].map((x) => <button key={x} className="btn btn-sm" onClick={() => report(x)}>举报：{x}</button>)}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="border-t border-line p-4">
          <button className="btn btn-primary w-full !py-3" onClick={onNext}>{last ? "查看本局总结" : "下一轮"} <span className="num text-xs opacity-70">Space</span></button>
        </div>
      </aside>
    </div>
  );
}
