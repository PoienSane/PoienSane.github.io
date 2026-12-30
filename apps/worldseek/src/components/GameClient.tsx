"use client";
import { Link } from "@/router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fmtDistance } from "@/lib/engine";
import { circleLine, lineFC } from "@/lib/map-style";
import { LABELS, MOVES, VIEWS } from "@/lib/modes";
import { beep, haptic, useSettings } from "@/lib/settings";
import MapView, { type ViewInfo } from "./MapView";
import PanoViewer, { type PanoApi } from "./PanoViewer";
import { Reveal, type GameData } from "./Reveal";
import Summary from "./Summary";
import { apiFetch, panoUrl } from "@/lib/api";
import { supabaseConfigured } from "@/lib/config";

const SIZES = ["h-[210px] w-[300px]", "h-[300px] w-[430px]", "h-[460px] w-[660px]", "h-[calc(100vh-90px)] w-[calc(100vw-24px)]"];
const compassName = (d: number) => ["北", "东北", "东", "东南", "南", "西南", "西", "西北"][Math.round(d / 45) % 8];
const coordinateDigits = (metersPerPixel: number) => Math.max(4, Math.min(7, Math.ceil(-Math.log10(Math.max(metersPerPixel, 0.001) / 111320))));

function Compass({ heading }: { heading: number }) {
  const ticks = [];
  for (let a = -90; a <= 90; a += 15) {
    const abs = Math.round((heading + a) / 15) * 15;
    const off = abs - heading;
    const n = ((abs % 360) + 360) % 360;
    ticks.push(
      <div key={a} className="absolute top-0 -translate-x-1/2 text-center" style={{ left: `${50 + off * 0.55}%` }}>
        <div className={`mx-auto w-px bg-white/60 ${n % 45 === 0 ? "h-2" : "h-1"}`} />
        {n % 45 === 0 && <span className="text-[10px] text-white">{compassName(n)}</span>}
      </div>,
    );
  }
  return (
    <div className="glass pointer-events-none relative h-9 w-56 overflow-hidden rounded-full !bg-black/45 pt-1 sm:w-72" title="朝向为按行进方向估算">
      {ticks}
      <div className="absolute left-1/2 top-0 h-3 w-0.5 -translate-x-1/2 bg-amber" />
      <div className="num absolute bottom-0 left-2 text-[10px] text-white/60">≈{Math.round(heading)}°</div>
    </div>
  );
}

export default function GameClient({ id }: { id: string }) {
  const settings = useSettings();
  const [data, setData] = useState<GameData | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [reveal, setReveal] = useState<number | null>(null);
  const [pin, setPin] = useState<{ lat: number; lon: number } | null>(null);
  const [view, setView] = useState<ViewInfo>({ zoom: 1, lat: 0, rho: 2e6, mpp: 5e4 });
  const [circleKm, setCircleKm] = useState(500);
  const [size, setSize] = useState(1);
  const [fixed, setFixed] = useState(false);
  const [hover, setHover] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [labels, setLabels] = useState<number | null>(null);
  const [terrain, setTerrain] = useState(false);
  const [layers, setLayers] = useState(false);
  const [hints, setHints] = useState<string[]>([]);
  const [yaw, setYaw] = useState(0);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const deadline = useRef(0);
  const pano = useRef<PanoApi | null>(null);
  const submitting = useRef(false);

  const apply = useCallback((d: GameData) => {
    setData(d);
    if (d.current) {
      deadline.current = d.current.limit ? Date.now() + d.current.remaining : 0;
      setLeft(d.current.remaining);
    }
  }, []);

  const load = useCallback(async () => {
    const res = await apiFetch(`/api/game/${id}?start=1`, { cache: "no-store" });
    const d = (await res.json()) as GameData;
    if (!res.ok) return setError(d.error ?? "加载失败");
    setError("");
    setPin(null); setHints([]); setLabels(null); setReveal(null); setDrawer(false);
    submitting.current = false;
    apply(d);
  }, [id, apply]);
  useEffect(() => { queueMicrotask(load); }, [load]);

  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2600); };
  const post = async (body: object) => {
    const res = await apiFetch(`/api/game/${id}`, { method: "POST", body: JSON.stringify(body) });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error);
    return j;
  };

  const cur = data?.current ?? null;
  const rules = data?.rules;
  const rho = rules?.circle ? circleKm * 1000 : view.rho;

  const submit = async (force = false) => {
    if (!cur || submitting.current || (!pin && !force)) return;
    submitting.current = true;
    setBusy(true);
    beep(660, 0.08); haptic(24);
    try {
      const d = (await post({ action: "guess", round: cur.index, lat: pin?.lat, lon: pin?.lon, rho })) as GameData;
      setData(d);
      setReveal(cur.index);
    } catch (e) {
      say((e as Error).message);
      submitting.current = false;
    }
    setBusy(false);
  };
  const submitRef = useRef(submit);
  useEffect(() => { submitRef.current = submit; });

  useEffect(() => {
    if (!cur?.limit || reveal !== null) return;
    let lastSec = -1;
    const t = setInterval(() => {
      const ms = Math.max(0, deadline.current - Date.now());
      setLeft(ms);
      const sec = Math.ceil(ms / 1000);
      if (sec !== lastSec && sec <= 10 && sec > 0) beep(sec <= 5 ? 880 : 620, 0.05);
      lastSec = sec;
      if (ms <= 0) submitRef.current(true);
    }, 200);
    return () => clearInterval(t);
  }, [cur?.index, cur?.limit, reveal]);

  const doMove = async (dir: number) => {
    if (!cur) return;
    if (dir === 0) pano.current?.reset();
    if (dir === 0 && (cur.pos === 0 || rules?.move === "forward")) return;
    try { apply(await post({ action: "move", dir })); } catch (e) { say((e as Error).message); }
  };
  const doHint = async () => {
    try { setHints((await post({ action: "hint" })).hints); } catch (e) { say((e as Error).message); }
  };

  const canMove = !!rules && ["free", "steps", "forward"].includes(rules.move);
  const canRotate = !!rules && !["nmpz", "zoom"].includes(rules.move);
  const canZoom = !!rules && !["nmpz", "rotate"].includes(rules.move);

  useEffect(() => {
    if (reveal !== null || !cur) return;
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input,select,textarea") || e.metaKey || e.ctrlKey) return;
      const key = e.key.toLowerCase();
      if (key === "m") { setSize((s) => (s + 1) % 3); setFixed(true); setDrawer((d) => !d); }
      else if (e.key === "Enter" || e.code === "Space") { e.preventDefault(); submit(); }
      else if (key === "w" && canMove) doMove(1);
      else if (key === "s" && canMove) doMove(-1);
      else if (key === "r") doMove(0);
      else if (key === "h") doHint();
      else if (key === "l") setLayers((v) => !v);
      else if (/^[0-7]$/.test(key)) setLabels(Number(key));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const overlays = useMemo(() => (rules?.circle && pin ? { rings: lineFC([{ coords: circleLine([pin.lon, pin.lat], circleKm * 1000), label: `置信半径 ${circleKm} 公里` }]) } : undefined), [rules?.circle, pin, circleKm]);

  if (error)
    return (
      <div className="mx-auto mt-24 max-w-md text-center">
        <p className="mb-4">{error}</p>
        <Link className="btn btn-primary" href="/play">去开一局</Link>
      </div>
    );
  if (!data) return <div className="grid h-[70vh] place-items-center text-muted">正在载入对局…</div>;
  if (reveal !== null && data.results[reveal]) return <Reveal r={data.results[reveal]} rules={data.rules} last={data.done} onNext={() => (data.done ? setReveal(null) : load())} />;
  if (data.done || !cur || !rules) return <Summary data={data} />;

  const lv = labels ?? rules.labels;
  const secs = Math.ceil(left / 1000);
  const frac = cur.limit ? left / (cur.limit * 1000) : 1;
  const timerColor = secs <= 5 ? "var(--rose)" : secs <= 10 ? "var(--amber)" : "var(--teal)";
  const shownSize = !fixed && hover ? Math.max(size, 2) : size;
  const src = panoUrl("/api/pano", { ticket: cur.ticket, g: id, r: cur.index, p: cur.pos, w: 1920 });
  const hiSrc = supabaseConfigured ? panoUrl("/api/pano", { ticket: cur.ticket, g: id, r: cur.index, p: cur.pos, w: 3840 }) : undefined;
  const heading = cur.heading === null ? null : (cur.heading + yaw) % 360;
  const badge = (on: boolean, label: string) => <span className={`rounded-full px-2.5 py-1 text-[11px] ${on ? "bg-black/65 text-white ring-1 ring-white/25" : "bg-black/65 text-white/50 line-through"}`}>{on ? "" : "🔒 "}{label}</span>;

  return (
    <div className="fixed inset-0 z-30 select-none bg-black">
      <PanoViewer key="pano" apiRef={pano} src={src} hiSrc={hiSrc} canRotate={canRotate} canZoom={canZoom} effect={rules.view} roundKey={`${id}-${cur.index}`} onYaw={setYaw} />

      <header className="glass absolute left-2 right-2 top-2 flex h-14 items-center justify-between gap-2 rounded-2xl px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/play" className="btn btn-sm" aria-label="退出本局">✕</Link>
          {data.rounds <= 10 && (
            <div className="hidden gap-1.5 sm:flex">
              {Array.from({ length: data.rounds }, (_, i) => (
                <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < data.results.length ? "bg-teal" : i === cur.index ? "bg-brand ring-4 ring-brand/30" : "bg-s3"}`} title={data.results[i] ? String(data.results[i].score) : ""} />
              ))}
            </div>
          )}
          {!supabaseConfigured && <span className="chip !border-amber/40 !text-amber">离线演示</span>}
          <span className="truncate text-sm">第 <b className="num">{cur.index + 1}</b>/<span className="num">{data.rounds}</span> 轮</span>
          {rules.survival && <span className="text-rose" title="剩余生命">{"♥".repeat(data.lives)}</span>}
        </div>
        <div className="text-sm">本局 <b className="num text-base">{data.total.toLocaleString("en-US")}</b></div>
        {cur.limit ? (
          <div className={`relative grid h-11 w-11 place-items-center rounded-full ${secs <= 10 ? "pulse-soft" : ""}`} style={{ background: `conic-gradient(${timerColor} ${frac * 360}deg, var(--surface-3) 0)` }} role="timer" aria-label={`剩余 ${secs} 秒`}>
            <span className="num grid h-9 w-9 place-items-center rounded-full bg-s1 text-xs font-bold">{secs}</span>
          </div>
        ) : <span className="chip">不限时</span>}
      </header>

      <div className="absolute left-3 top-[72px] flex max-w-[calc(100%-24px)] flex-col items-start gap-2">
        <div className="flex flex-wrap gap-1.5">
          {badge(canMove, rules.move === "steps" ? `移动 ${3 - cur.steps}/3` : rules.move === "forward" ? "单向" : "移动")}
          {badge(canRotate, "转向")}
          {badge(canZoom, "缩放")}
          {rules.view !== "full" && <span className="rounded-full bg-amber px-2.5 py-1 text-[11px] text-black">{VIEWS[rules.view]}</span>}
          <span className="rounded-full bg-black/65 px-2.5 py-1 text-[11px] text-white/80">{MOVES[rules.move]}</span>
        </div>
        {cur.radiusM !== null && <div className="glass rounded-lg !bg-black/50 px-3 py-1 text-xs text-white">生存圈：{fmtDistance(cur.radiusM, settings.unit)} 内</div>}
        {hints.map((h, i) => <div key={h} className="rise glass rounded-lg !bg-black/60 px-3 py-1.5 text-xs text-white">提示 {i + 1}：{h}</div>)}
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-[72px] hidden justify-center xl:flex">{heading !== null && <Compass heading={heading} />}</div>

      <div className="absolute bottom-3 left-3 flex flex-col items-start gap-2">
        {canMove && (cur.canNext || cur.canPrev) && (
          <div className="glass flex gap-1 rounded-xl p-1">
            <button className="btn btn-sm" disabled={!cur.canPrev || rules.move === "forward"} onClick={() => doMove(-1)} title="后退 (S)">↓ 后退</button>
            <button className="btn btn-sm" disabled={!cur.canNext || (rules.move === "steps" && cur.steps >= 3)} onClick={() => doMove(1)} title="前进 (W)">↑ 前进</button>
          </div>
        )}
        {canMove && !cur.canNext && !cur.canPrev && <span className="rounded-md bg-black/60 px-2 py-1 text-[11px] text-white/70">本题只有单帧街景</span>}
        <div className="glass flex gap-1 rounded-xl p-1">
          <button className="btn btn-sm" onClick={() => doMove(0)} title="回到起点视角 (R)">⌂ 回正</button>
          {rules.view === "peep" && <button className="btn btn-sm" onClick={() => pano.current?.turnPeep()}>换扇区</button>}
          {rules.hints && <button className="btn btn-sm" onClick={doHint} disabled={cur.hints >= 3}>💡 提示 {cur.hints}/3</button>}
        </div>
      </div>

      <button className="btn btn-primary absolute bottom-4 right-4 !h-14 !w-14 !rounded-full !p-0 text-xl shadow-lg md:hidden" onClick={() => setDrawer(true)} aria-label="打开猜测地图">🗺</button>

      <div
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className={`absolute flex flex-col gap-2 max-md:inset-x-0 max-md:bottom-0 max-md:h-[68vh] max-md:rounded-t-2xl max-md:bg-s1 max-md:p-2 max-md:transition-transform md:bottom-3 md:right-3 ${drawer ? "" : "max-md:translate-y-full"}`}
      >
        <div className={`relative min-h-0 flex-1 overflow-hidden rounded-xl border border-white/20 shadow-2xl transition-all duration-200 max-md:!h-auto max-md:!w-full md:flex-none ${SIZES[shownSize]} max-md:flex-1`}>
          <MapView labels={lv} terrain={terrain} halo={!rules.circle} pins={pin ? [{ ...pin, kind: "guess" }] : []} overlays={overlays} onPick={(lat, lon) => { setPin({ lat, lon }); beep(520, 0.05); haptic(12); }} onDrag={(_, lat, lon) => setPin({ lat, lon })} onView={setView} />
          <div className="absolute right-2 top-2 flex gap-1">
            <button className="btn btn-sm glass hidden md:inline-flex" onClick={() => { setSize((s) => Math.max(0, s - 1)); setFixed(true); }} aria-label="缩小地图">－</button>
            <button className="btn btn-sm glass hidden md:inline-flex" onClick={() => { setSize((s) => Math.min(3, s + 1)); setFixed(true); }} aria-label="放大地图">＋</button>
            <button className={`btn btn-sm glass hidden md:inline-flex ${fixed ? "!border-brand" : ""}`} onClick={() => setFixed((f) => !f)} title="固定尺寸">📌</button>
            <button className="btn btn-sm glass" onClick={() => setLayers((v) => !v)} title="图层 (L)">图层</button>
            <button className="btn btn-sm glass md:hidden" onClick={() => setDrawer(false)}>收起</button>
          </div>
          {layers && (
            <div className="glass absolute right-2 top-12 w-44 rounded-xl p-2 text-xs">
              <div className="eyebrow mb-1">标注档位 (0–7)</div>
              {LABELS.map((n, i) => <button key={n} onClick={() => setLabels(i)} className={`block w-full rounded px-2 py-1 text-left ${lv === i ? "bg-brand text-white" : "hover:bg-s3"}`}>{n}</button>)}
              <label className="mt-1 flex items-center gap-2 border-t border-line px-2 pt-2"><input type="checkbox" checked={terrain} onChange={(e) => setTerrain(e.target.checked)} />地形阴影</label>
            </div>
          )}
          <div className="num pointer-events-none absolute bottom-9 left-2 rounded-md bg-black/65 px-2 py-1 text-[11px] text-white">
            {rules.circle ? `置信半径 ${circleKm} km` : `精度 ±${fmtDistance(view.rho, settings.unit)}`} · 1px={fmtDistance(view.mpp, settings.unit)}
            {pin && <div>{pin.lat.toFixed(coordinateDigits(view.mpp))}, {pin.lon.toFixed(coordinateDigits(view.mpp))}</div>}
          </div>
        </div>
        {rules.circle && (
          <label className="glass flex items-center gap-2 rounded-xl px-3 py-2 text-xs">
            置信半径
            <input className="flex-1" type="range" min={0} max={100} value={Math.round((Math.log10(circleKm) / Math.log10(5000)) * 100)} onChange={(e) => setCircleKm(Math.max(1, Math.round(5000 ** (Number(e.target.value) / 100))))} />
            <span className="num w-16 text-right">{circleKm} km</span>
          </label>
        )}
        <button className="btn btn-primary !py-3 shadow-xl" disabled={!pin || busy} onClick={() => submit()}>
          {busy ? "判分中…" : pin ? "确认猜测 ⏎" : "先在地图上落点"}
        </button>
      </div>

      {toast && <div role="status" className="rise glass absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full px-4 py-2 text-sm">{toast}</div>}
    </div>
  );
}
