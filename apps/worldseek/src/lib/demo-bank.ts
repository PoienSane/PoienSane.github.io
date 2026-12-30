import centers from "./demo-centers.json";
import { CN_FACTS, FACTS } from "./knowledge";
import { distanceM } from "./engine";

export type PanoNode = [string, number, number];
export type DemoLocation = {
  id: number;
  file: string;
  pool: "world" | "cn";
  lat: number;
  lon: number;
  cc: string;
  country: string;
  continent: string;
  province: string;
  county: string;
  license: string;
  author: string;
  captured: string;
  width: number;
  prev: PanoNode[];
  next: PanoNode[];
  difficulty: number;
  plays: number;
  sumScore: number;
  sumTime: number;
  status: "live" | "paused" | "rejected";
};

export const DEMO_WORLD_COUNT = 5000;
export const DEMO_CN_COUNT = 5000;

// This is a deterministic, offline training bank, not a claim of harvested
// Wikimedia imagery. Production banks are imported from data/harvest.jsonl by
// scripts/build-questions.mjs and remain private until the server reveals them.
const regionNames = new Intl.DisplayNames(["zh-CN"], { type: "region" });
const countryName = (cc: string) => regionNames.of(cc) ?? cc;
const cnName = (key: string) => CN_FACTS.find((f) => f.key === key)?.name ?? key;
const cnKeys = new Set(CN_FACTS.map((f) => f.key));
const worldCenters = centers.world.filter((c) => FACTS[c.cc]);
const cnCenters = centers.cn.filter((c) => cnKeys.has(c.key));

function random(seed: number) {
  let x = seed | 0;
  return () => {
    x = (x * 1664525 + 1013904223) | 0;
    return (x >>> 0) / 4294967296;
  };
}

function makePool(pool: "world" | "cn", count: number): DemoLocation[] {
  const source = (pool === "cn" ? cnCenters : worldCenters) as unknown as { lat: number; lon: number; cc: string; continent: string; key: string }[];
  const rnd = random(pool === "cn" ? 0x51a7 : 0x7e11);
  const out: DemoLocation[] = [];
  for (let i = 0; i < count; i++) {
    const c = source[i % source.length];
    const cycle = Math.floor(i / source.length);
    // Keep the demo points in the same general region while producing distinct
    // high-precision training coordinates. The production harvester uses real
    // camera coordinates and neighbouring frames instead.
    const angle = rnd() * Math.PI * 2;
    const radius = (0.025 + rnd() * 0.32) * (1 + Math.min(cycle, 8) * 0.08);
    const lat = Math.max(-84, Math.min(84, c.lat + Math.sin(angle) * radius));
    const lon = c.lon + Math.cos(angle) * radius / Math.max(0.2, Math.cos(c.lat * Math.PI / 180));
    const cc = pool === "cn" ? "CN" : c.cc;
    const province = pool === "cn" ? cnName(c.key) : "";
    const id = (pool === "cn" ? DEMO_WORLD_COUNT : 0) + i + 1;
    out.push({
      id, file: `local-demo://${pool}/${id}`, pool, lat: +lat.toFixed(7), lon: +(((lon + 540) % 360) - 180).toFixed(7),
      cc, country: pool === "cn" ? "中国" : countryName(c.cc), continent: pool === "cn" ? "Asia" : c.continent,
      province, county: "", license: "Local demonstration", author: "WorldSeek offline demo", captured: "", width: 2048,
      prev: [], next: [], difficulty: Math.max(-2.5, Math.min(2.5, (rnd() - 0.5) * 3)), plays: 0, sumScore: 0, sumTime: 0, status: "live",
    });
  }
  // A small number of connected frames make the movement modes testable in the
  // offline preview. They still use the same explicitly labelled demo image.
  for (let i = 0; i < out.length; i += 17) {
    const a = out[i], b = out[(i + 1) % out.length];
    if (a.id !== b.id) {
      a.next = [[b.file, b.lat, b.lon]];
      b.prev = [[a.file, a.lat, a.lon]];
    }
  }
  return out;
}

let cache: DemoLocation[] | null = null;
export function demoBank(): DemoLocation[] {
  if (!cache) cache = [...makePool("world", DEMO_WORLD_COUNT), ...makePool("cn", DEMO_CN_COUNT)];
  return cache;
}

export function demoLocation(id: number): DemoLocation | undefined {
  return demoBank()[id - 1];
}

export function demoLocate(lat: number, lon: number): DemoLocation {
  // The simulator only needs a useful regional approximation offline. The
  // authoritative Edge Function uses polygon containment and boundary distance.
  let best = demoBank()[0], bestDistance = Infinity;
  for (const l of demoBank()) {
    const d = distanceM({ lat, lon }, l);
    if (d < bestDistance) { best = l; bestDistance = d; }
  }
  return best;
}
