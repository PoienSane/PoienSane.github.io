// WorldSeek question harvester: real, openly-licensed 360° panoramas from Wikimedia Commons.
// Usage: node scripts/harvest.mjs [maxMinutes]   (resumable: appends to data/harvest.jsonl)
import fs from "node:fs";

const API = "https://commons.wikimedia.org/w/api.php";
const UA = "WorldSeek/2.0 (geography learning game; open-data harvester)";
const PLACES = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson";
const OUT = "data/harvest.jsonl";
const DONE = "data/harvest.done";
const MAX_MS = Number(process.argv[2] ?? 25) * 60_000;
const INDOOR = /interior|inside|church|cathedral|chapel|museum|lobby|hall\b|room|restaurant|library|station concourse|meetup|group photo|innen|intérieur|interno|mosque|temple interior|hotel|office|shop|mars|cubemap|little ?planet|tiny ?planet|panorama of the sky|hauskamera|室内|内部/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync("data", { recursive: true });
const seen = new Set();
const grid = new Map();
const key = (lat, lon) => `${Math.round(lat * 400)}:${Math.round(lon * 400)}`;
function tooClose(lat, lon) {
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      for (const [a, b] of grid.get(`${Math.round(lat * 400) + i}:${Math.round(lon * 400) + j}`) ?? []) {
        if (Math.hypot((a - lat) * 111320, (b - lon) * 111320 * Math.cos((lat * Math.PI) / 180)) < 160) return true;
      }
    }
  return false;
}
function remember(r) {
  seen.add(r.f);
  const k = key(r.lat, r.lon);
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push([r.lat, r.lon]);
}
if (fs.existsSync(OUT)) for (const l of fs.readFileSync(OUT, "utf8").split("\n")) if (l) remember(JSON.parse(l));
const done = new Set(fs.existsSync(DONE) ? fs.readFileSync(DONE, "utf8").split("\n") : []);

// Single-flight, paced requests: Wikimedia asks bots to be gentle and honour Retry-After.
let pace = 5200;
async function api(params) {
  for (let i = 0; i < 5; i++) {
    await sleep(pace);
    try {
      const r = await fetch(API + "?" + new URLSearchParams({ format: "json", formatversion: "2", maxlag: "8", ...params }), {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(25000),
      });
      if (r.status === 429) {
        const wait = Number(r.headers.get("retry-after") || 20);
        console.log("429 wait", wait);
        pace = Math.min(12000, pace + 1000);
        await sleep(wait * 1000);
        continue;
      }
      const j = await r.json();
      if (!j.error) return j;
      console.log("apierr", j.error.code);
    } catch (e) {
      console.log("err", e.message.slice(0, 80));
    }
    await sleep(2000 * (i + 1));
  }
  return null;
}

export function parseTitle(title) {
  const map = /^Mapillary[ _]/.test(title);
  const d = title.match(/(\d{4}-\d\d-\d\d)[ _](\d\dH\d\dM\d\dS\d*)/);
  const seq = title.match(/at[ _]([\w-]{12,})\)/)?.[1] ?? title.match(/\(\d+,[ _]([\w-]{12,})\)/)?.[1] ?? "";
  const groups = map ? [...title.matchAll(/\(([^()]+)\)/g)].map((m) => m[1]) : [];
  const au = groups.find((g) => !/^\d+[, ]/.test(g))?.replace(/_/g, " ") ?? "";
  return { map, au, seq, dt: d?.[1] ?? "", t: d ? `${d[1]} ${d[2]}` : "" };
}

async function search(lat, lon, radius, cap, term = `deepcategory:"360° panoramas"`) {
  const j = await api({
    action: "query",
    generator: "search",
    gsrsearch: `${term} nearcoord:${radius}km,${lat},${lon}`,
    gsrnamespace: "6",
    gsrlimit: "200",
    gsrsort: "random",
    prop: "imageinfo|coordinates",
    colimit: "max",
    iiprop: "size|user|mime",
    iilimit: "1",
  });
  if (!j) return null;
  const items = [];
  for (const p of j.query?.pages ?? []) {
    const i = p.imageinfo?.[0];
    const c = p.coordinates?.[0];
    if (!i || !c || i.mime !== "image/jpeg") continue;
    if (i.width < 3840 || Math.abs(i.width / i.height - 2) > 0.02) continue;
    const title = p.title.replace(/^File:/, "");
    if (INDOOR.test(title)) continue;
    const meta = parseTitle(title);
    // Every file, including Mapillary imports, is licence-checked in build-questions.mjs.
    items.push({
      f: title.replace(/ /g, "_"),
      lat: +c.lat.toFixed(6),
      lon: +c.lon.toFixed(6),
      w: i.width,
      // LicenceShortName is verified from Commons metadata by build-questions.mjs.
      // A Mapillary filename alone is not proof of a reusable licence.
      lic: "",
      au: meta.au || i.user,
      dt: meta.dt,
      t: meta.t,
      seq: meta.seq,
    });
  }
  const raw = j.query?.pages ?? [];
  const dbg = `${lat},${lon} raw=${raw.length} ok=${items.length} img=${raw.filter((p) => p.imageinfo).length}`;
  let added = 0;
  const perSeq = new Map();
  for (const it of items) {
    if (added >= cap) break;
    if (seen.has(it.f) || tooClose(it.lat, it.lon)) continue;
    if (it.seq && (perSeq.get(it.seq) ?? 0) >= 6) continue;
    perSeq.set(it.seq, (perSeq.get(it.seq) ?? 0) + 1);
    if (it.seq) {
      const sib = items.filter((s) => s.seq === it.seq).sort((a, b) => a.t.localeCompare(b.t));
      const at = sib.indexOf(it);
      const near = (s) => Math.hypot((s.lat - it.lat) * 111320, (s.lon - it.lon) * 111320 * Math.cos((it.lat * Math.PI) / 180)) < 400;
      const pick = (arr) => arr.filter(near).slice(0, 3).map((s) => [s.f, s.lat, s.lon]);
      const prev = pick(sib.slice(0, at).reverse());
      const next = pick(sib.slice(at + 1));
      if (prev.length) it.prev = prev;
      if (next.length) it.next = next;
    }
    remember(it);
    fs.appendFileSync(OUT, JSON.stringify(it, (k, v) => (k === "t" ? undefined : v)) + "\n");
    added++;
  }
  console.log(dbg, "added", added);
  return added;
}

const places = (await (await fetch(PLACES)).json()).features.map((f) => f.properties);
const byCountry = new Map();
for (const p of places) {
  if (!byCountry.has(p.adm0_a3)) byCountry.set(p.adm0_a3, []);
  byCountry.get(p.adm0_a3).push(p);
}
for (const l of byCountry.values()) l.sort((a, b) => b.pop_max - a.pop_max);
const CN = ["CHN", "TWN", "HKG", "MAC"];
const china = CN.flatMap((c) => byCountry.get(c) ?? []).map((p) => [p.latitude, p.longitude, 40, 40]);
const BIG = new Set(["USA","DEU","FRA","GBR","JPN","ITA","ESP","BRA","RUS","IND","CAN","AUS","POL","NLD","SWE","NOR","FIN","THA","IDN","MEX","ARG","ZAF","TUR","UKR","CHE","AUT","CZE","KOR","MYS","PHL","VNM","CHL","COL","PER","NZL","PRT","GRC","ROU","HUN","DNK","BEL","IRL"]);
const world = [];
for (let rank = 0; rank < 60; rank++)
  for (const [cc, list] of byCountry) {
    if (CN.includes(cc)) continue;
    if (rank >= (BIG.has(cc) ? 60 : 8) || !list[rank]) continue;
    world.push([list[rank].latitude, list[rank].longitude, 30, rank < 2 ? 12 : 8]);
  }
// Seed with well-covered metros first (several offsets each), then the long tail; keep China in the mix.
const HOT = [[52.52,13.4],[48.85,2.35],[51.5,-0.12],[45.46,9.19],[41.9,12.5],[40.42,-3.7],[52.37,4.9],[50.85,4.35],[47.37,8.54],[48.2,16.37],[50.08,14.43],[52.23,21.01],[59.33,18.06],[55.68,12.57],[60.17,24.94],[59.91,10.75],[38.72,-9.14],[37.98,23.73],[47.5,19.04],[44.43,26.1],[50.45,30.52],[55.75,37.62],[41.01,28.98],[35.68,139.7],[34.69,135.5],[37.57,126.98],[25.03,121.56],[24.15,120.67],[22.63,120.3],[22.32,114.17],[13.75,100.5],[-6.2,106.82],[14.6,120.98],[3.14,101.69],[1.35,103.82],[28.61,77.21],[12.97,77.59],[25.2,55.27],[31.78,35.22],[30.04,31.24],[-1.29,36.82],[-33.92,18.42],[-26.2,28.04],[-33.87,151.21],[-37.81,144.96],[-36.85,174.76],[40.71,-74],[34.05,-118.24],[41.88,-87.63],[37.77,-122.42],[47.61,-122.33],[45.5,-73.57],[43.65,-79.38],[19.43,-99.13],[4.71,-74.07],[-12.05,-77.04],[-33.45,-70.67],[-34.6,-58.38],[-23.55,-46.63],[-22.9,-43.2],[53.48,-2.24],[55.95,-3.19],[53.35,-6.26],[48.14,11.58],[53.55,9.99],[50.94,6.96],[43.3,5.37],[45.76,4.84],[47.22,-1.55],[50.06,19.94],[46.05,14.5],[45.81,15.98],[44.79,20.45],[42.7,23.32],[54.69,25.28],[56.95,24.1],[59.44,24.75],[64.15,-21.94],[43.26,76.95],[47.9,106.9],[27.72,85.32],[21.03,105.85],[11.55,104.92],[-17.8,31.05],[33.57,-7.59],[14.72,-17.47],[5.6,-0.19],[-25.97,32.57],[-3.1,-60.02],[-31.95,115.86],[61.22,-149.9]];
const queue = [];
let c = 0;
for (const [la, lo] of HOT) {
  queue.push([la, lo, 25, 16], [+(la + 0.6).toFixed(3), +(lo + 0.7).toFixed(3), 55, 14]);
  if (china[c]) queue.push(china[c++]);
  queue.push([+(la - 0.8).toFixed(3), +(lo - 0.9).toFixed(3), 70, 12]);
}
for (let i = 0; i < Math.max(china.length - c, world.length); i++) {
  if (world[i]) queue.push(world[i]);
  if (i % 3 === 0 && china[c]) queue.push(china[c++]);
}
// "cn" mode: nationwide grid with large radii and several search terms (open 360° imagery is scarce in mainland China)
if (process.argv[3] === "cn") {
  queue.length = 0;
  const terms = [undefined, "photosphere filew:>3839", "360 filew:>3839", "equirectangular filew:>3839", "全景 filew:>3839"];
  const centres = [[39.9,116.4],[31.2,121.5],[23.1,113.3],[22.5,114.1],[30.6,104.1],[29.6,106.5],[34.3,108.9],[30.6,114.3],[32.1,118.8],[30.3,120.2],[25,121.5],[23,120.3],[22.3,114.17],[22.19,113.55],[36.7,117],[38,114.5],[28.2,112.9],[26.6,106.7],[25,102.7],[29.65,91.1],[36.6,101.8],[36,103.8],[43.8,87.6],[40.8,111.7],[45.8,126.5],[41.8,123.4],[26.1,119.3],[18.3,109.5],[25.3,110.3],[28.7,115.9],[34.8,113.7],[31.9,117.3],[38.5,106.3],[37.9,112.5],[39.5,75.9],[29.3,99.7]];
  for (const term of terms) for (const [la, lo] of centres) queue.push([la, lo, term ? 250 : 300, 60, term]);
}
const start = Date.now();
let next = 0;
let total = seen.size;
async function worker() {
  while (next < queue.length && Date.now() - start < MAX_MS) {
    const [lat, lon, radius, cap, term] = queue[next++];
    const k = `${lat.toFixed(3)},${lon.toFixed(3)}${term ? "," + term : ""}`;
    if (done.has(k)) continue;
    const n = await search(lat, lon, radius, cap * 3, term);
    if (n === null) continue;
    total += n;
    // adaptive sampling: productive areas spawn jittered neighbours right away
    if (n >= 8 && !term && process.argv[3] !== "cn") {
      const j = () => (Math.random() - 0.5) * (n >= 20 ? 0.9 : 0.5);
      for (let i = 0; i < (n >= 20 ? 2 : 1); i++) queue.splice(next, 0, [+(lat + j()).toFixed(3), +(lon + j()).toFixed(3), Math.max(12, radius * 0.7), cap]);
    }
    fs.appendFileSync(DONE, k + "\n");
    if (next % 20 === 0) console.log(`${next}/${queue.length} queries, ${total} items, ${Math.round((Date.now() - start) / 1000)}s`);
  }
}
await worker();
console.log("finished", total);
