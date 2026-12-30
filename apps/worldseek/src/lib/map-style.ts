import type { FeatureCollection } from "geojson";
import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from "maplibre-gl";

export const MAP_THEMES = {
  observatory: { label: "夜航", bg: "#141b27", water: "#0a1220", green: "#152620", sand: "#232530", urban: "#1a2231", building: "#263146", road: "#4a5878", major: "#8fa3c8", case: "#0d121b", border: "#8a7bd8", text: "#d6e0f0", halo: "#0b101a" },
  paper: { label: "纸本", bg: "#f3efe4", water: "#b8d0dc", green: "#d6e0c2", sand: "#ece2c6", urban: "#ebe4d5", building: "#d8cdb8", road: "#ffffff", major: "#e8b76a", case: "#b9ad96", border: "#8a5f8f", text: "#2b3240", halo: "#f8f5ee" },
  nautical: { label: "海图", bg: "#f6e8c1", water: "#a9d3e8", green: "#cfdbaa", sand: "#f3dfa3", urban: "#ecd9a8", building: "#c9ae7a", road: "#fffaf0", major: "#b0588a", case: "#9b8558", border: "#a0306a", text: "#23324a", halo: "#fbf2d8" },
  mono: { label: "极简", bg: "#f4f4f4", water: "#cfcfcf", green: "#e8e8e8", sand: "#eeeeee", urban: "#e9e9e9", building: "#d2d2d2", road: "#ffffff", major: "#777777", case: "#bbbbbb", border: "#555555", text: "#222222", halo: "#ffffff" },
  safe: { label: "色盲友好", bg: "#f7f7f2", water: "#9ecae1", green: "#e5e5c0", sand: "#f2e6c9", urban: "#e8e8e8", building: "#c7c7c7", road: "#ffffff", major: "#e6811a", case: "#8c8c8c", border: "#08519c", text: "#111111", halo: "#ffffff" },
  contrast: { label: "高对比", bg: "#000000", water: "#00213f", green: "#062b10", sand: "#2a2400", urban: "#141414", building: "#4a4a4a", road: "#bbbbbb", major: "#ffd400", case: "#000000", border: "#ff4df0", text: "#ffffff", halo: "#000000" },
  ink: { label: "墨线", bg: "#fdfcf8", water: "#dbe6ee", green: "#eef1e6", sand: "#f7f2e4", urban: "#f4f2ec", building: "#c9c9c4", road: "#8b929e", major: "#1f3a68", case: "#fdfcf8", border: "#b23a48", text: "#14213d", halo: "#fdfcf8" },
} as const;
export type MapTheme = keyof typeof MAP_THEMES;
export type Overlays = { line?: FeatureCollection; rings?: FeatureCollection; areas?: FeatureCollection };
const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };

const NAME: ExpressionSpecification = ["coalesce", ["get", "name:zh-Hans"], ["get", "name:zh"], ["get", "name:latin"], ["get", "name"]];
type F = ExpressionSpecification;
const cls = (...v: string[]): F => ["match", ["get", "class"], v, true, false];

/** Full vector style (OpenMapTiles schema, OpenFreeMap tiles). No satellite imagery anywhere. */
export function buildStyle(theme: MapTheme, level: number, terrain: boolean, o: Overlays = {}): StyleSpecification {
  const c = MAP_THEMES[theme] ?? MAP_THEMES.observatory;
  const src = "omt";
  const fill = (id: string, sl: string, color: string, filter?: F, minzoom = 0, opacity = 1): LayerSpecification => ({ id, type: "fill", source: src, "source-layer": sl, minzoom, ...(filter ? { filter } : {}), paint: { "fill-color": color, "fill-opacity": opacity } });
  const line = (id: string, sl: string, color: string, width: [number, number][], filter?: F, minzoom = 0, dash?: number[]): LayerSpecification => ({
    id, type: "line", source: src, "source-layer": sl, minzoom, ...(filter ? { filter } : {}),
    layout: { "line-cap": dash ? "butt" : "round", "line-join": "round" },
    paint: { "line-color": color, "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], ...width.flat()] as F, ...(dash ? { "line-dasharray": dash } : {}) },
  });
  const label = (id: string, sl: string, size: [number, number][], filter: F | undefined, minzoom: number, extra: Record<string, unknown> = {}, bold = false, color: string = c.text): LayerSpecification => ({
    id, type: "symbol", source: src, "source-layer": sl, minzoom, ...(filter ? { filter } : {}),
    layout: { "text-field": NAME, "text-font": [bold ? "Noto Sans Bold" : "Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], ...size.flat()] as F, "text-max-width": 8, "text-padding": 4, ...extra },
    paint: { "text-color": color, "text-halo-color": c.halo, "text-halo-width": 1.4 },
  });
  const major = cls("motorway", "trunk", "primary");
  const mid = cls("secondary", "tertiary");
  const minor = cls("minor", "service");
  const layers: LayerSpecification[] = [
    { id: "bg", type: "background", paint: { "background-color": c.bg } },
    fill("landcover-green", "landcover", c.green, cls("wood", "grass", "wetland", "farmland"), 0, 0.85),
    fill("landcover-sand", "landcover", c.sand, cls("sand", "rock")),
    fill("landcover-ice", "landcover", theme === "observatory" || theme === "contrast" ? "#33415c" : "#ffffff", cls("ice")),
    fill("landuse-urban", "landuse", c.urban, cls("residential", "commercial", "industrial", "retail"), 8, 0.8),
    fill("landuse-green", "landuse", c.green, cls("cemetery", "stadium", "pitch", "school"), 10),
    fill("park", "park", c.green, undefined, 6, 0.6),
    fill("water", "water", c.water),
    line("waterway", "waterway", c.water, [[8, 0.6], [14, 3], [20, 14]], undefined, 7),
    ...(terrain ? [{ id: "hillshade", type: "hillshade", source: "dem", paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#000000" } } as LayerSpecification] : []),
    fill("aeroway-area", "aeroway", c.urban, ["==", ["geometry-type"], "Polygon"], 10),
    line("aeroway", "aeroway", c.road, [[10, 1], [15, 12], [20, 90]], ["==", ["geometry-type"], "LineString"], 10),
    fill("building", "building", c.building, undefined, 13),
    { id: "building-3d", type: "fill-extrusion", source: src, "source-layer": "building", minzoom: 15, paint: { "fill-extrusion-color": c.building, "fill-extrusion-height": ["coalesce", ["get", "render_height"], 4], "fill-extrusion-opacity": 0.55 } },
    line("path", "transportation", c.road, [[14, 0.8], [18, 2.5], [22, 8]], cls("path", "track"), 13, [2, 1.5]),
    line("minor-case", "transportation", c.case, [[12, 1], [14, 4], [18, 16], [22, 90]], minor, 12),
    line("minor", "transportation", c.road, [[11, 0.4], [14, 2.6], [18, 13], [22, 80]], minor, 11),
    line("mid-case", "transportation", c.case, [[8, 1], [14, 7], [18, 24], [22, 120]], mid, 9),
    line("mid", "transportation", c.road, [[7, 0.5], [14, 5], [18, 20], [22, 110]], mid, 7),
    line("major-case", "transportation", c.case, [[5, 1.2], [10, 4], [14, 10], [18, 32], [22, 150]], major, 6),
    line("major", "transportation", c.major, [[4, 0.4], [10, 2.4], [14, 7], [18, 26], [22, 140]], major, 4),
    line("rail", "transportation", c.border, [[8, 0.5], [14, 1.5], [18, 4]], cls("rail", "transit"), 8, [3, 2]),
  ];
  // China-standard presentation: no disputed or maritime boundary segments from the source data
  const clean: F[] = [["!=", ["get", "maritime"], 1], ["!=", ["get", "disputed"], 1]];
  if (level >= 1) layers.push(line("border-country", "boundary", c.border, [[0, 0.7], [6, 1.6], [14, 3]], ["all", ["==", ["get", "admin_level"], 2], ...clean]));
  if (level >= 2) layers.push(line("border-state", "boundary", c.border, [[3, 0.4], [10, 1.2]], ["all", ["match", ["get", "admin_level"], [3, 4], true, false], ...clean], 3, [3, 2]));
  if (level >= 3) {
    layers.push(label("state", "place", [[3, 10], [8, 14]], cls("state", "province"), 3, {}, false));
    layers.push(label("country", "place", [[1, 10], [6, 17]], ["all", cls("country"), ["!=", ["get", "iso_a2"], "TW"]], 0, {}, true));
  }
  if (level >= 4) {
    layers.push(label("water-name", "water_name", [[2, 10], [10, 14]], undefined, 1, {}, false, theme === "observatory" ? "#6f9ad6" : "#2d6a8f"));
    layers.push(label("peak", "mountain_peak", [[8, 10], [14, 12]], undefined, 8, { "text-field": ["concat", "▲ ", NAME] }));
    layers.push(label("city", "place", [[4, 11], [12, 18]], cls("city"), 3, {}, true));
  }
  if (level >= 5) {
    layers.push(label("town", "place", [[8, 11], [14, 16]], cls("town"), 7));
    layers.push({ id: "shield", type: "symbol", source: src, "source-layer": "transportation_name", minzoom: 7, filter: ["has", "ref"], layout: { "text-field": ["get", "ref"], "text-font": ["Noto Sans Bold"], "text-size": 10, "symbol-placement": "line", "symbol-spacing": 280, "text-rotation-alignment": "viewport" }, paint: { "text-color": c.text, "text-halo-color": c.halo, "text-halo-width": 2.5 } });
  }
  if (level >= 6) {
    layers.push(label("village", "place", [[10, 10], [16, 15]], cls("village", "suburb", "neighbourhood", "hamlet"), 10));
    layers.push(label("station", "poi", [[12, 10], [18, 13]], cls("railway", "bus", "airport"), 12));
    layers.push(label("airport", "aerodrome_label", [[8, 10], [14, 13]], undefined, 9));
  }
  if (level >= 7) {
    layers.push(label("road-name", "transportation_name", [[12, 10], [20, 15]], undefined, 12, { "symbol-placement": "line" }));
    layers.push(label("poi", "poi", [[14, 10], [20, 13]], undefined, 14));
    layers.push({ id: "housenumber", type: "symbol", source: src, "source-layer": "housenumber", minzoom: 17, layout: { "text-field": ["get", "housenumber"], "text-font": ["Noto Sans Regular"], "text-size": 10 }, paint: { "text-color": c.text, "text-halo-color": c.halo, "text-halo-width": 1 } });
  }
  layers.push(
    { id: "areas", type: "fill", source: "areas", paint: { "fill-color": ["match", ["get", "stars"], 0, "#ff6b7a", 1, "#ff9f5a", 2, "#ffb454", 3, "#c9d65c", 4, "#6fd58a", "#2dd4bf"], "fill-opacity": 0.55 } },
    { id: "areas-line", type: "line", source: "areas", paint: { "line-color": c.text, "line-width": 0.4, "line-opacity": 0.5 } },
    { id: "rings", type: "line", source: "rings", paint: { "line-color": "#ffb454", "line-width": 1.2, "line-dasharray": [2, 2], "line-opacity": 0.85 } },
    { id: "rings-label", type: "symbol", source: "rings", layout: { "symbol-placement": "line", "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": 10 }, paint: { "text-color": c.text, "text-halo-color": c.halo, "text-halo-width": 2 } },
    { id: "guess-line", type: "line", source: "line", layout: { "line-cap": "round" }, paint: { "line-color": "#4c8dff", "line-width": 2.5, "line-dasharray": [1.5, 1.5] } },
  );
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      omt: { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: '© <a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://openmaptiles.org">OpenMapTiles</a> © OpenStreetMap' },
      ...(terrain ? { dem: { type: "raster-dem" as const, tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 13, encoding: "terrarium" as const, attribution: "Terrain: Mapzen / AWS Open Data" } } : {}),
      line: { type: "geojson", data: o.line ?? EMPTY },
      rings: { type: "geojson", data: o.rings ?? EMPTY },
      areas: { type: "geojson", data: o.areas ?? EMPTY },
    },
    layers,
  };
}

const R = 6371008.8, D = Math.PI / 180;
export function greatCircle(a: [number, number], b: [number, number], n = 128): [number, number][] {
  const v = ([lon, lat]: [number, number]) => [Math.cos(lat * D) * Math.cos(lon * D), Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D)];
  const p = v(a), q = v(b);
  const w = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  if (w < 1e-6) return [a, b];
  const out: [number, number][] = [];
  let prev = a[0];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = Math.sin((1 - t) * w) / Math.sin(w), u = Math.sin(t * w) / Math.sin(w);
    const x = s * p[0] + u * q[0], y = s * p[1] + u * q[1], z = s * p[2] + u * q[2];
    let lon = Math.atan2(y, x) / D;
    while (lon - prev > 180) lon -= 360;
    while (lon - prev < -180) lon += 360;
    prev = lon;
    out.push([lon, Math.atan2(z, Math.hypot(x, y)) / D]);
  }
  return out;
}
export function circleLine([lon, lat]: [number, number], radiusM: number, n = 160): [number, number][] {
  const d = radiusM / R, la = lat * D;
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const br = (i / n) * 2 * Math.PI;
    const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(br));
    const dl = Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    out.push([lon + dl / D, la2 / D]);
  }
  return out;
}
export const lineFC = (lines: { coords: [number, number][]; label?: string }[]): FeatureCollection => ({ type: "FeatureCollection", features: lines.map((l) => ({ type: "Feature", properties: { label: l.label ?? "" }, geometry: { type: "LineString", coordinates: l.coords } })) });
