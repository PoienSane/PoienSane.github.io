"use client";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { buildStyle, type MapTheme, type Overlays } from "@/lib/map-style";
import { useSettings } from "@/lib/settings";

if (typeof window !== "undefined") maplibregl.setWorkerUrl(`${import.meta.env?.BASE_URL ?? "/"}maplibre/maplibre-gl-worker.mjs`);

export type Pin = { lat: number; lon: number; kind: "guess" | "truth"; label?: string };
export type ViewInfo = { zoom: number; lat: number; rho: number; mpp: number };
type Props = {
  labels?: number;
  terrain?: boolean;
  theme?: MapTheme;
  pins?: Pin[];
  overlays?: Overlays;
  halo?: boolean;
  fit?: [number, number][];
  onPick?: (lat: number, lon: number) => void;
  onDrag?: (index: number, lat: number, lon: number) => void;
  onView?: (v: ViewInfo) => void;
  className?: string;
};

const mpp = (lat: number, zoom: number) => (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);

export default function MapView({ labels = 3, terrain = false, theme, pins = [], overlays, halo, fit, onPick, onDrag, onView, className }: Props) {
  const settings = useSettings();
  const th = (theme ?? (settings.mapTheme === "auto" ? (settings.theme === "paper" ? "paper" : "observatory") : settings.mapTheme)) as MapTheme;
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const cb = useRef({ onPick, onDrag, onView });
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { cb.current = { onPick, onDrag, onView }; });

  useEffect(() => {
    let disposed = false, loaded = false, frame = 0;
    setStatus("loading");
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({ container: el.current!, style: buildStyle("observatory", 3, false), center: [20, 25], zoom: 0.8, maxZoom: 22, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
    } catch {
      setStatus("error");
      return;
    }
    map.current = m;
    m.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), "bottom-left");
    const report = () => {
      if (disposed || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (disposed) return;
        const c = m.getCenter();
        const s = mpp(c.lat, m.getZoom());
        cb.current.onView?.({ zoom: m.getZoom(), lat: c.lat, rho: s * 40, mpp: s });
      });
    };
    const onError = () => {
      // A single tile error after the map is usable should not hide the map.
      // Initial style/tile failure, however, gets an explicit retry affordance.
      if (!loaded && !disposed) setStatus("error");
    };
    m.on("error", onError);
    m.on("move", report);
    m.on("zoom", report);
    m.on("moveend", report);
    m.on("click", (e: maplibregl.MapMouseEvent) => { const p = e.lngLat.wrap(); cb.current.onPick?.(p.lat, p.lng); });
    m.once("load", () => {
      if (disposed) return;
      loaded = true;
      report();
      setStatus("ready");
      // Keep attribution available without letting it cover the game controls.
      el.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      el.current?.querySelector(".maplibregl-ctrl-attrib")?.removeAttribute("open");
    });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current!);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      ro.disconnect();
      m.remove();
      map.current = null;
    };
  }, [attempt]);

  useEffect(() => {
    map.current?.setStyle(buildStyle(th, labels, terrain, overlays));
  }, [th, labels, terrain, overlays, attempt]);

  const pinKey = JSON.stringify(pins) + String(halo);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.forEach((x) => x.remove());
    markers.current = pins.flatMap((p, i) => {
      const out: maplibregl.Marker[] = [];
      if (halo && p.kind === "guess") {
        const h = document.createElement("div");
        h.className = "ws-halo";
        out.push(new maplibregl.Marker({ element: h }).setLngLat([p.lon, p.lat]).addTo(m));
      }
      const d = document.createElement("div");
      d.innerHTML = `<div class="ws-pin ws-pin-${p.kind}"></div>`;
      if (p.label) d.title = p.label;
      const draggable = !!cb.current.onDrag && p.kind === "guess";
      const mk = new maplibregl.Marker({ element: d, anchor: "bottom", offset: [0, -4], draggable }).setLngLat([p.lon, p.lat]).addTo(m);
      if (draggable) mk.on("dragend", () => { const q = mk.getLngLat().wrap(); cb.current.onDrag?.(i, q.lat, q.lng); });
      out.push(mk);
      return out;
    });
  }, [pinKey, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const fitKey = JSON.stringify(fit ?? null);
  useEffect(() => {
    const m = map.current;
    if (!m || !fit?.length) return;
    const b = new maplibregl.LngLatBounds(fit[0], fit[0]);
    fit.forEach((p) => b.extend(p));
    const t = setTimeout(() => {
      m.resize();
      const pad = Math.max(20, Math.min(90, m.getContainer().clientWidth / 8));
      m.fitBounds(b, { padding: pad, maxZoom: 15, duration: settings.motion ? 1100 : 0 });
    }, 160);
    return () => clearTimeout(t);
  }, [fitKey, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`relative ${className ?? "h-full w-full"}`} data-map-status={status}>
      <div ref={el} className="h-full w-full" />
      {status === "loading" && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-s1/65 text-sm text-muted"><div className="rounded-full bg-s1/90 px-4 py-2 shadow-sm">正在加载街道地图…</div></div>}
      {status === "error" && <div className="absolute inset-0 grid place-items-center bg-s1/95 p-4 text-center"><div><p className="mb-3 text-sm text-muted">地图瓦片暂时不可用，全景和判分仍可继续。</p><button type="button" className="btn btn-sm btn-primary" onClick={() => setAttempt((value) => value + 1)}>重试地图</button></div></div>}
    </div>
  );
}
