// Natural Earth 10m administrative geometry, loaded once per isolate.
// Coordinates are flattened as [lon * 1000, lat * 1000] to keep the bundle small.
type Feature = { id: string; cc?: string; zh: string; r: number[][]; box?: [number, number, number, number]; diamM?: number };
type Admin = {
  countries: Record<string, { zh: string; en: string; continent: string }>;
  countryFeatures: (Feature & { cc: string })[];
  a1: Feature[]; a3: Feature[];
};
const EMPTY: Admin = { countries: {}, countryFeatures: [], a1: [], a3: [] };

async function loadAdmin(): Promise<Admin> {
  const base = Deno.env.get("PUBLIC_BASE_URL") || Deno.env.get("ADMIN_DATA_URL") || "";
  if (!base) return EMPTY;
  const url = /\.json(\.gz)?$/.test(base) ? base : `${base.replace(/\/$/, "")}/data/admin.json.gz`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return EMPTY;
    const bytes = new Uint8Array(await res.arrayBuffer());
    let text: string;
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      text = await new Response(stream).text();
    } else text = new TextDecoder().decode(bytes);
    const raw = JSON.parse(text) as Admin;
    for (const f of [...raw.countryFeatures, ...raw.a1, ...raw.a3]) prepare(f);
    return raw;
  } catch (e) {
    console.error("admin data unavailable", e);
    return EMPTY;
  }
}
export const ADMIN = await loadAdmin();

function prepare(f: Feature) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const r of f.r) for (let i = 0; i < r.length; i += 2) {
    x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]);
  }
  f.box = [x0, y0, x1, y1];
  f.diamM = Math.hypot(((x1 - x0) / 1000) * 111320 * Math.cos((((y0 + y1) / 2000) * Math.PI) / 180), ((y1 - y0) / 1000) * 111320);
}
function inside(f: Feature, x: number, y: number) {
  const b = f.box; if (!b || x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false;
  let c = false;
  for (const r of f.r) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
    if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
}
/** Distance to polygon edges, not ST_Distance to a polygon (which is zero inside). */
export function edgeDistance(features: Feature[], lat: number, lon: number, skipInternal = false): number {
  const x = lon * 1000, y = lat * 1000, kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 111.32;
  let best = Infinity; const shared = new Set<string>();
  if (skipInternal) {
    const seen = new Set<string>();
    for (const f of features) for (const r of f.r) for (let i = 0; i < r.length; i += 2) {
      const k = `${r[i]},${r[i + 1]}`; if (seen.has(k)) shared.add(k); else seen.add(k);
    }
  }
  for (const f of features) {
    const b = f.box; if (!b) continue;
    const gap = Math.hypot(Math.max(b[0] - x, 0, x - b[2]) * kx, Math.max(b[1] - y, 0, y - b[3]) * ky);
    if (gap >= best) continue;
    for (const r of f.r) for (let i = 0; i + 3 < r.length; i += 2) {
      if (skipInternal && shared.has(`${r[i]},${r[i + 1]}`) && shared.has(`${r[i + 2]},${r[i + 3]}`)) continue;
      const ax = (r[i] - x) * kx, ay = (r[i + 1] - y) * ky, bx = (r[i + 2] - x) * kx, by = (r[i + 3] - y) * ky;
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}
export type Place = { cc: string; country: string; continent: string; a1: string; province: string; a3: string; county: string };
const fallbackContinent = (lat: number, lon: number) => lon < -30 ? (lat > 12 ? "North America" : "South America") : lon > 110 && lat < -10 ? "Oceania" : lat < 35 && lon > -20 && lon < 52 ? "Africa" : lon < 45 && lat > 35 ? "Europe" : "Asia";
export function locate(lat: number, lon: number): Place {
  const x = lon * 1000, y = lat * 1000;
  let f = ADMIN.a1.find((g) => inside(g, x, y));
  if (!f) {
    const country = ADMIN.countryFeatures.find((g) => inside(g, x, y));
    if (country) {
      const c = ADMIN.countries[country.cc];
      return { cc: country.cc, country: c?.zh ?? country.cc, continent: c?.continent || fallbackContinent(lat, lon), a1: "", province: "", a3: "", county: "" };
    }
    // Simplified coastlines can leave a point just outside a polygon. Snap only
    // within 30 km; do not turn arbitrary ocean guesses into a country.
    let best = 30_000;
    for (const g of ADMIN.a1) {
      const b = g.box; if (!b || x < b[0] - 400 || x > b[2] + 400 || y < b[1] - 400 || y > b[3] + 400) continue;
      const d = edgeDistance([g], lat, lon); if (d < best) { best = d; f = g; }
    }
  }
  if (!f) return { cc: "", country: "公海", continent: "", a1: "", province: "", a3: "", county: "" };
  const cc = f.cc ?? "", c = ADMIN.countries[cc];
  const k = cc === "CN" ? ADMIN.a3.find((g) => inside(g, x, y)) : undefined;
  return { cc, country: c?.zh ?? cc, continent: c?.continent || fallbackContinent(lat, lon), a1: f.id, province: f.zh.split("|")[0], a3: k?.id ?? "", county: k?.zh ?? "" };
}
export function hierarchyInputs(truth: { lat: number; lon: number; place: Place }, guess: { lat: number; lon: number; place: Place }) {
  const T = truth.place, G = guess.place, china = T.cc === "CN";
  const levels: { key: "country" | "province" | "county"; label: string; truthName: string; guessName: string; weight: number; same: boolean; edgeM: number; truthEdgeM: number; diamM: number }[] = [];
  const add = (key: "country" | "province" | "county", label: string, set: Feature[], weight: number, same: boolean, truthName: string, guessName: string, skip: boolean) => {
    if (!set.length) return;
    const diamM = key === "country" ? Math.min(3_000_000, Math.sqrt(set.reduce((s, f) => s + (f.diamM ?? 0) ** 2, 0))) : set[0].diamM ?? 100_000;
    levels.push({ key, label, truthName, guessName: guessName || "—", weight, same, edgeM: edgeDistance(set, guess.lat, guess.lon, skip), truthEdgeM: edgeDistance(set, truth.lat, truth.lon, skip), diamM });
  };
  const countrySet = ADMIN.countryFeatures.filter((f) => f.cc === T.cc);
  const three = china && !!T.a3;
  add("country", "国家", countrySet.length ? countrySet : ADMIN.a1.filter((f) => f.cc === T.cc), three ? .4 : .53, T.cc === G.cc, T.country, G.country, true);
  add("province", china ? "省级" : "一级行政区", ADMIN.a1.filter((f) => f.id === T.a1), three ? .35 : .47, T.a1 === G.a1, T.province, G.province, false);
  if (three) add("county", "区县", ADMIN.a3.filter((f) => f.id === T.a3), .25, T.a3 === G.a3, T.county, G.county, false);
  return levels;
}
export function featuresForPlace(place: Pick<Place, "cc" | "a1">) {
  const set = ADMIN.a1.filter((f) => f.cc === place.cc && (!place.a1 || f.id === place.a1));
  return set.flatMap((f) => f.r.map((ring) => {
    const pts: [number, number][] = []; for (let i = 0; i < ring.length; i += 2) pts.push([ring[i] / 1000, ring[i + 1] / 1000]);
    return { type: "Feature" as const, properties: { name: f.zh }, geometry: { type: "Polygon" as const, coordinates: [pts] } };
  }));
}
