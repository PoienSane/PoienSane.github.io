"use client";
import { useEffect, useMemo, useState } from "react";
import { ENGINE_VERSION, fmtDistance, PARAMS, SCHEMES, score, type Channel, type LevelResult, type Scheme } from "@/lib/engine";
import { greatCircle, lineFC } from "@/lib/map-style";
import MapView from "./MapView";
import { Waterfall } from "./Reveal";
import { apiFetch } from "@/lib/api";

type Sim = { distance: number; truth: { country: string; province: string }; guess: { country: string; province: string }; s2Fraction: number; envSim: number; confusion: boolean; levels: LevelResult[]; channels: Channel[] };

export default function Simulator() {
  const [t, setT] = useState({ lat: 30.81, lon: 103.89 });
  const [g, setG] = useState({ lat: 29.56, lon: 106.55 });
  const [placing, setPlacing] = useState<"truth" | "guess">("guess");
  const [scheme, setScheme] = useState<Scheme>("composite");
  const [D, setD] = useState(5000);
  const [rho, setRho] = useState(20);
  const [ratio, setRatio] = useState(1);
  const [hints, setHints] = useState(0);
  const [sim, setSim] = useState<Sim | null>(null);
  useEffect(() => {
    const c = new AbortController();
    apiFetch(`/api/sim?tlat=${t.lat}&tlon=${t.lon}&glat=${g.lat}&glon=${g.lon}`, { signal: c.signal }).then((r) => r.json()).then((j) => j.truth && setSim(j)).catch(() => {});
    return () => c.abort();
  }, [t, g]);
  const out = sim && score({ scheme, dKm: D, distance: sim.distance, rho: rho * 1000, timeMs: ratio * 60000, timed: true, hints, s2Fraction: sim.s2Fraction, envSim: sim.envSim, confusion: sim.confusion });
  const overlays = useMemo(() => ({ line: lineFC([{ coords: greatCircle([t.lon, t.lat], [g.lon, g.lat]) }]) }), [t, g]);
  const range = (label: string, v: number, set: (n: number) => void, min: number, max: number, step: number, unit: string) => (
    <label className="block text-xs text-muted">{label}<span className="num float-right text-ink">{v}{unit}</span><input type="range" className="w-full" min={min} max={max} step={step} value={v} onChange={(e) => set(Number(e.target.value))} /></label>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div>
        <div className="mb-2 flex gap-2">
          <button className={`btn btn-sm ${placing === "truth" ? "btn-primary" : ""}`} onClick={() => setPlacing("truth")}>点击放置：真实点</button>
          <button className={`btn btn-sm ${placing === "guess" ? "btn-primary" : ""}`} onClick={() => setPlacing("guess")}>点击放置：猜测点</button>
        </div>
        <div className="card h-[460px] overflow-hidden">
          <MapView labels={4} overlays={overlays} pins={[{ ...t, kind: "truth" }, { ...g, kind: "guess" }]} onPick={(lat, lon) => (placing === "truth" ? setT : setG)({ lat, lon })} />
        </div>
        {sim && <p className="mt-2 text-sm text-muted">{sim.truth.country} {sim.truth.province} → {sim.guess.country} {sim.guess.province}，相距 <b className="num text-ink">{fmtDistance(sim.distance)}</b></p>}
      </div>
      <div className="card space-y-4 p-5">
        <select className="field" value={scheme} onChange={(e) => setScheme(e.target.value as Scheme)}>{Object.entries(SCHEMES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
        {range("地图尺度 D", D, setD, 50, 14917, 1, " km")}
        {range("置信半径 ρ", rho, setRho, 0.1, 2000, 0.1, " km")}
        {range("用时 / 中位用时", ratio, setRatio, 0.2, 2.5, 0.1, "×")}
        {range("提示次数", hints, setHints, 0, 3, 1, "")}
        {out && (
          <>
            <div className="num font-display text-5xl font-bold">{out.total}</div>
            <Waterfall d={{ ...out, hints }} total={out.total} />
            <dl className="num grid grid-cols-2 gap-x-3 text-xs text-muted">
              <dt>有效距离</dt><dd>{fmtDistance(out.dEff)}</dd><dt>K_exp</dt><dd>{out.kexp.toFixed(3)}</dd><dt>K_log</dt><dd>{out.klog.toFixed(3)}</dd><dt>校准门控</dt><dd>{out.gate.toFixed(2)}</dd><dt>纯距离分</dt><dd>{out.pure}</dd><dt>层级命中</dt><dd>{Math.round(sim!.s2Fraction * 100)}%</dd><dt>环境相似</dt><dd>{Math.round(sim!.envSim * 100)}%</dd>
            </dl>
          </>
        )}
        <p className="num text-[11px] text-faint">{ENGINE_VERSION} · τ={PARAMS.tauM}m · k={PARAMS.expK}</p>
      </div>
    </div>
  );
}
