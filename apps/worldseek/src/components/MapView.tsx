"use client";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef } from "react";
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
  useEffect(() => { cb.current = { onPick, onDrag, onView }; });

  useEffect(() => {
    const m = new maplibregl.Map({ container: el.current!, style: buildStyle("observatory", 3, false), center: [20, 25], zoom: 0.8, maxZoom: 22, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
    map.current = m;
    m.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), "bottom-left");
    const report = () => {
      const c = m.getCenter();
      const s = mpp(c.lat, m.getZoom());
      cb.current.onView?.({ zoom: m.getZoom(), lat: c.lat, rho: s * 40, mpp: s });
    };
    m.on("click", (e: maplibregl.MapMouseEvent) => { const p = e.lngLat.wrap(); cb.current.onPick?.(p.lat, p.lng); });
    m.on("moveend", report);
    m.once("load", () => {
      report();
      // keep the attribution collapsed to its "i" button so it never covers controls
      el.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      el.current?.querySelector(".maplibregl-ctrl-attrib")?.removeAttribute("open");
    });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    map.current?.setStyle(buildStyle(th, labels, terrain, overlays));
  }, [th, labels, terrain, overlays]);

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
  }, [pinKey]); // eslint-disable-line react-hooks/exhaustive-deps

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
  }, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={className ?? "h-full w-full"}>
      <div ref={el} className="h-full w-full" />
    </div>
  );
}
