// Fills prev/next frames (same capture sequence) so questions support movement.
import fs from "node:fs";
const UA = "WorldSeek/2.0 (geography learning game; open-data harvester)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_MS = Number(process.argv[2] ?? 15) * 60_000;
const seqOf = (f) => f.match(/at_([\w-]{12,})\)/)?.[1] ?? f.match(/\(\d+,_([\w-]{12,})\)/)?.[1];
const timeOf = (f) => f.match(/(\d{4}-\d\d-\d\d)_(\d\dH\d\dM\d\dS\d*)/)?.slice(1).join(" ") ?? "";
const items = fs.readFileSync("data/harvest.jsonl", "utf8").split("\n").filter(Boolean).map(JSON.parse);
const groups = new Map();
for (const it of items) {
  const s = seqOf(it.f);
  if (!s || it.prev || it.next) continue;
  if (!groups.has(s)) groups.set(s, []);
  groups.get(s).push(it);
}
const queue = [...groups].sort((a, b) => b[1].length - a[1].length);
console.log("sequences", queue.length);
const start = Date.now();
let filled = 0, done = 0;
const save = () => fs.writeFileSync("data/harvest.jsonl", items.map((i) => JSON.stringify(i)).join("\n") + "\n");
for (const [seq, list] of queue) {
  if (Date.now() - start > MAX_MS) break;
  await sleep(5000);
  const params = new URLSearchParams({ action: "query", format: "json", formatversion: "2", generator: "search", gsrsearch: `"${seq}"`, gsrnamespace: "6", gsrlimit: "200", prop: "coordinates", colimit: "max" });
  let pages = [];
  try {
    const res = await fetch("https://commons.wikimedia.org/w/api.php?" + params, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(25000) });
    if (res.status === 429) { await sleep(Number(res.headers.get("retry-after") || 30) * 1000); continue; }
    pages = (await res.json()).query?.pages ?? [];
  } catch (e) { console.log("err", e.message); continue; }
  const sib = pages
    .filter((p) => p.coordinates?.[0])
    .map((p) => ({ f: p.title.replace(/^File:/, "").replace(/ /g, "_"), lat: +p.coordinates[0].lat.toFixed(6), lon: +p.coordinates[0].lon.toFixed(6) }))
    .filter((p) => seqOf(p.f) === seq && timeOf(p.f))
    .sort((a, b) => timeOf(a.f).localeCompare(timeOf(b.f)));
  for (const it of list) {
    const t = timeOf(it.f);
    const dist = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180));
    const walk = (arr) => {
      const out = [];
      let last = it;
      for (const s of arr) {
        const d = dist(s, last);
        if (d > 300) break;
        if (d < 4) continue;
        out.push([s.f, s.lat, s.lon]);
        last = s;
        if (out.length === 3) break;
      }
      return out;
    };
    const prev = walk(sib.filter((s) => timeOf(s.f) < t).reverse());
    const next = walk(sib.filter((s) => timeOf(s.f) > t));
    if (prev.length) it.prev = prev;
    if (next.length) it.next = next;
    if (prev.length || next.length) filled++;
  }
  if (++done % 20 === 0) { save(); console.log(done, "sequences,", filled, "items filled"); }
}
save();
console.log("finished", done, filled);
