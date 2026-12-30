/**
 * SEEK-Σ scoring engine. Pure and dependency-free so the exact same code runs on
 * the server (authoritative), in the /scoring simulator and in the test suite.
 * Bump ENGINE_VERSION whenever any constant or formula changes.
 */
export const ENGINE_VERSION = "seek-sigma-2.0.1";

export type LatLon = { lat: number; lon: number };
export type Scheme = "classic" | "composite" | "strict" | "study" | "confidence" | "region";

export const SCHEMES: Record<Scheme, { label: string; desc: string; s1: number; s2: number; s3: number; cal: number; dec: number; dScale: number }> = {
  classic: { label: "经典纯距离", desc: "只看距离，与传统图寻口径兼容", s1: 5000, s2: 0, s3: 0, cal: 0, dec: 0, dScale: 1 },
  composite: { label: "综合", desc: "空间、层级、环境、过程四分量（默认）", s1: 4000, s2: 450, s3: 300, cal: 150, dec: 100, dScale: 1 },
  strict: { label: "严谨", desc: "重精度，尺度收紧 20%", s1: 4400, s2: 350, s3: 100, cal: 90, dec: 60, dScale: 0.8 },
  study: { label: "学习", desc: "环境语义与置信校准权重高", s1: 3200, s2: 500, s3: 800, cal: 400, dec: 100, dScale: 1 },
  confidence: { label: "置信", desc: "置信度是否诚实占大头", s1: 3300, s2: 350, s3: 250, cal: 1000, dec: 100, dScale: 1 },
  region: { label: "区域", desc: "只看国家/省份判断，不考精确落点", s1: 0, s2: 2500, s3: 1500, cal: 1000, dec: 0, dScale: 1 },
};

export const PARAMS = {
  expK: 10,
  coarseWeight: 0.85,
  dRefDiv: 40,
  dFloorDiv: 5000,
  dFloorMinM: 3,
  tauM: 30,
  overSigma: 1.2,
  underSigma: 2.0,
  circleOverSigma: 0.9,
  calGateMin: 0.2,
  envGateMin: 0.2,
  adjacencyFrac: 0.02,
  adjacencyCredit: 0.4,
  boundarySigmaM: 30,
  hintFactor: 0.92,
  defaultMedianMs: 60_000,
  confusionFloor: 0.75,
};

const rad = (d: number) => (d * Math.PI) / 180;
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** WGS-84 ellipsoidal distance in metres (Vincenty, haversine fallback near antipodes). */
export function distanceM(a: LatLon, b: LatLon): number {
  if (a.lat === b.lat && a.lon === b.lon) return 0;
  const A = 6378137, f = 1 / 298.257223563, B = A * (1 - f);
  const L = rad(((b.lon - a.lon + 540) % 360) - 180);
  const U1 = Math.atan((1 - f) * Math.tan(rad(a.lat))), U2 = Math.atan((1 - f) * Math.tan(rad(b.lat)));
  const s1 = Math.sin(U1), c1 = Math.cos(U1), s2 = Math.sin(U2), c2 = Math.cos(U2);
  let lam = L;
  for (let i = 0; i < 60; i++) {
    const sl = Math.sin(lam), cl = Math.cos(lam);
    const sinS = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl);
    if (sinS === 0) return 0;
    const cosS = s1 * s2 + c1 * c2 * cl;
    const sig = Math.atan2(sinS, cosS);
    const sinA = (c1 * c2 * sl) / sinS;
    const cos2A = 1 - sinA * sinA;
    const cos2M = cos2A ? cosS - (2 * s1 * s2) / cos2A : 0;
    const C = (f / 16) * cos2A * (4 + f * (4 - 3 * cos2A));
    const prev = lam;
    lam = L + (1 - C) * f * sinA * (sig + C * sinS * (cos2M + C * cosS * (-1 + 2 * cos2M * cos2M)));
    if (Math.abs(lam - prev) < 1e-12) {
      const u2 = (cos2A * (A * A - B * B)) / (B * B);
      const k1 = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
      const k2 = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
      const ds = k2 * sinS * (cos2M + (k2 / 4) * (cosS * (-1 + 2 * cos2M ** 2) - (k2 / 6) * cos2M * (-3 + 4 * sinS ** 2) * (-3 + 4 * cos2M ** 2)));
      return B * k1 * (sig - ds);
    }
  }
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(L / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function kernels(dEffM: number, dKm: number) {
  const D = dKm * 1000;
  const kexp = Math.exp((-PARAMS.expK * dEffM) / D);
  const ref = D / PARAMS.dRefDiv;
  const floor = Math.max(PARAMS.dFloorMinM, D / PARAMS.dFloorDiv);
  const klog = clamp((Math.log(ref) - Math.log(Math.max(dEffM, floor))) / (Math.log(ref) - Math.log(floor)));
  return { kexp, klog, floor };
}

/** Distance (m) at which Σ1 reaches `target` for a given scheme; used to draw iso-score rings. */
export function distanceForS1(targetFraction: number, dKm: number): number {
  let lo = 0, hi = 2.1e7;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const k = kernels(mid, dKm);
    if (PARAMS.coarseWeight * k.kexp + (1 - PARAMS.coarseWeight) * k.klog > targetFraction) lo = mid;
    else hi = mid;
  }
  return lo + PARAMS.tauM;
}

function normCdf(x: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

export type LevelInput = {
  key: "country" | "province" | "county";
  label: string;
  truthName: string;
  guessName: string;
  weight: number;
  same: boolean;
  /** same: guess distance to own boundary; different: guess distance to truth region boundary (m) */
  edgeM: number;
  /** distance of the true location to its region boundary (m) */
  truthEdgeM: number;
  diamM: number;
};
export type LevelResult = { key: string; label: string; truthName: string; guessName: string; weight: number; credit: number; note: string };

/** Σ2: boundary-softened membership, adjacency partial credit and cascading caps. */
export function hierarchyCredit(levels: LevelInput[]): { fraction: number; levels: LevelResult[] } {
  const total = levels.reduce((s, l) => s + l.weight, 0) || 1;
  let cap = 1;
  const out = levels.map((l) => {
    let c = 0, note = "未命中";
    const sb = PARAMS.boundarySigmaM;
    const a0 = PARAMS.adjacencyCredit;
    // probability mass that guess and truth are both "on the border" (σ = coordinate uncertainty)
    const both = Math.exp(-(((l.edgeM + l.truthEdgeM) / (3 * sb)) ** 2));
    if (l.same) {
      // continuous across the border: inside tends to 1, exactly on the line equals the other side
      const inside = clamp(2 * normCdf(l.edgeM / sb) - 1);
      c = a0 + (1 - a0) * Math.max(inside, both);
      note = c > 0.99 ? "命中" : "边界命中";
    } else {
      const lim = PARAMS.adjacencyFrac * l.diamM;
      const adj = lim > 0 && l.edgeM <= lim ? a0 * (1 - l.edgeM / lim) : 0;
      c = adj > 0 ? adj + (1 - a0) * both : both > 0.01 ? both : 0;
      if (c > 0) note = "邻接部分分";
    }
    if (note !== "邻接部分分") c = Math.min(c, cap);
    cap = c;
    return { key: l.key, label: l.label, truthName: l.truthName, guessName: l.guessName, weight: l.weight / total, credit: c, note };
  });
  return { fraction: out.reduce((s, l) => s + l.weight * l.credit, 0), levels: out };
}

export type Env = { script: string; sign: string; climate: string; drive: "L" | "R"; lat: number };
export type Channel = { key: string; label: string; weight: number; sim: number; truth: string; guess: string };

const SCRIPT_FAMILY: Record<string, string> = { 简体汉字: "cjk", 繁体汉字: "cjk", 日文: "cjk", 韩文: "ea", 拉丁: "lat", 西里尔: "cyr", 希腊: "greek", 格鲁吉亚: "cau", 亚美尼亚: "cau", 阿拉伯: "arab", 希伯来: "arab", 泰文: "indic", 天城文: "indic", 高棉文: "indic", 缅文: "indic", 老挝文: "indic" };
export const CLIMATE_POS: Record<string, [number, number]> = {
  热带雨林: [0, 1], 热带季风: [0.4, 0.9], 热带草原: [0.8, 0.55], 荒漠: [2.2, 0], 半干旱: [2.6, 0.2], 亚热带湿润: [2, 0.85], 地中海: [2.5, 0.45], 温带海洋: [3.4, 0.8], 温带季风: [3.4, 0.65], 温带大陆: [4, 0.45], 寒带: [5.4, 0.4], 高原高山: [5, 0.2],
};

/** Σ3: weighted environment similarity between the guessed and true region. */
export function envSimilarity(t: Env, g: Env): { sim: number; channels: Channel[] } {
  const a = CLIMATE_POS[t.climate] ?? [3, 0.5], b = CLIMATE_POS[g.climate] ?? [3, 0.5];
  const sf = (s: string) => SCRIPT_FAMILY[s] ?? s;
  const half = (l: number) => (l >= 0 ? "北半球" : "南半球");
  const raw: Channel[] = [
    { key: "script", label: "文字系统", weight: 0.18, truth: t.script, guess: g.script, sim: t.script === g.script ? 1 : sf(t.script) === sf(g.script) ? 0.6 : 0 },
    { key: "sign", label: "路标体系", weight: 0.18, truth: t.sign, guess: g.sign, sim: t.sign === g.sign ? 1 : t.sign.slice(0, 2) === g.sign.slice(0, 2) ? 0.6 : 0.1 },
    { key: "climate", label: "气候带", weight: 0.16, truth: t.climate, guess: g.climate, sim: clamp(Math.exp(-Math.hypot(a[0] - b[0], (a[1] - b[1]) * 2) / 1.4)) },
    { key: "drive", label: "驾驶方向", weight: 0.12, truth: t.drive === "L" ? "靠左" : "靠右", guess: g.drive === "L" ? "靠左" : "靠右", sim: t.drive === g.drive ? 1 : 0 },
    { key: "hemi", label: "半球与纬度", weight: 0.07, truth: half(t.lat), guess: half(g.lat), sim: (t.lat >= 0) === (g.lat >= 0) ? clamp(1 - Math.abs(Math.abs(t.lat) - Math.abs(g.lat)) / 40) : 0 },
  ];
  const w = raw.reduce((s, c) => s + c.weight, 0);
  return { sim: raw.reduce((s, c) => s + (c.weight / w) * c.sim, 0), channels: raw.map((c) => ({ ...c, weight: c.weight / w })) };
}

export type ScoreInput = {
  scheme: Scheme;
  dKm: number;
  distance: number;
  tau?: number;
  /** implied or declared confidence radius in metres */
  rho: number;
  circle?: boolean;
  timeMs: number;
  medianMs?: number;
  timed: boolean;
  hints?: number;
  s2Fraction: number;
  envSim: number;
  confusion?: boolean;
};
export type ScoreOutput = {
  total: number; s1: number; s2: number; s3: number; s4: number; cal: number; dec: number;
  max: { s1: number; s2: number; s3: number; cal: number; dec: number };
  dEff: number; kexp: number; klog: number; pure: number; hintFactor: number; r: number; gate: number;
};

export function score(i: ScoreInput): ScoreOutput {
  const sc = SCHEMES[i.scheme];
  const dKm = i.dKm * sc.dScale;
  const tau = i.tau ?? PARAMS.tauM;
  const max = { s1: sc.s1, s2: sc.s2, s3: sc.s3, cal: sc.cal, dec: sc.dec };
  if (!i.timed && max.dec > 0) {
    // untimed play: decisiveness points move 7:3 to distance and hierarchy
    if (max.s1 > 0) { max.s1 += max.dec * 0.7; max.s2 += max.dec * 0.3; } else max.s2 += max.dec;
    max.dec = 0;
  }
  const dEff = Math.max(0, i.distance - tau);
  const { kexp, klog, floor } = kernels(dEff, dKm);
  const s1 = max.s1 * (i.scheme === "classic" ? kexp : PARAMS.coarseWeight * kexp + (1 - PARAMS.coarseWeight) * klog);
  const s2 = max.s2 * clamp(i.s2Fraction);
  const root = Math.sqrt(kexp);
  const sim = i.confusion ? Math.max(PARAMS.confusionFloor, i.envSim) : i.envSim;
  const s3 = max.s3 * clamp(sim) * Math.max(PARAMS.envGateMin, root);
  const r = Math.log(Math.max(dEff, floor) / Math.max(i.rho, floor));
  const sigma = r > 0 ? (i.circle ? PARAMS.circleOverSigma : PARAMS.overSigma) : PARAMS.underSigma;
  // accuracy gate: a zoomed-out wild guess must not farm calibration points
  const gate = PARAMS.calGateMin + (1 - PARAMS.calGateMin) * root;
  const cal = max.cal * Math.exp(-((r / sigma) ** 2)) * gate;
  const t = i.timeMs / (i.medianMs || PARAMS.defaultMedianMs);
  const F = t <= 0.6 ? 1 : t >= 2 ? 0 : (2 - t) / 1.4;
  const dec = max.dec * root * F;
  const hintFactor = PARAMS.hintFactor ** (i.hints ?? 0);
  const total = Math.min(5000, Math.round((s1 + s2 + s3 + cal + dec) * hintFactor));
  return {
    total, s1: Math.round(s1), s2: Math.round(s2), s3: Math.round(s3), s4: Math.round(cal + dec), cal: Math.round(cal), dec: Math.round(dec),
    max, dEff, kexp, klog, pure: Math.round(5000 * Math.exp((-PARAMS.expK * i.distance) / (i.dKm * 1000))), hintFactor, r, gate,
  };
}

export function fmtDistance(m: number, unit: "km" | "mi" = "km"): string {
  if (unit === "mi") {
    const mi = m / 1609.344;
    return mi < 0.2 ? `${Math.round(m * 3.28084)} 英尺` : `${mi < 100 ? mi.toFixed(1) : Math.round(mi).toLocaleString("en-US")} 英里`;
  }
  if (m < 1000) return `${m < 10 ? m.toFixed(1) : Math.round(m)} 米`;
  const km = m / 1000;
  return `${km < 100 ? km.toFixed(1) : Math.round(km).toLocaleString("en-US")} 公里`;
}
