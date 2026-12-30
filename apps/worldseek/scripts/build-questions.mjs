// data/harvest.jsonl -> data/questions.json.gz (dedupe, licence verification,
// attribution clean-up and neighbour filtering). No licence is inferred from a
// filename: every image must have an allowed Commons LicenseShortName.
import fs from "node:fs";
import zlib from "node:zlib";
import crypto from "node:crypto";

const UA = "WorldSeek/2.0 (geography learning game; open-data harvester)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (s = "") => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
const seen = new Set();
const items = fs.readFileSync("data/harvest.jsonl", "utf8").split("\n").filter(Boolean).map(JSON.parse)
  .filter((r) => typeof r.f === "string" && r.f && Number.isFinite(r.lat) && Number.isFinite(r.lon) && Math.abs(r.lat) <= 90 && Math.abs(r.lon) <= 180)
  .filter((r) => !seen.has(r.f) && seen.add(r.f));

// NC/ND and unknown licences are deliberately not accepted for this public
// game. CC BY and CC BY-SA require the attribution retained below.
const allowedLicense = (value = "") => /^(?:CC0(?: 1\.0)?|CC BY(?:-SA)?(?: \d\.\d)?|Public domain)$/i.test(value.trim());
// Never trust a licence copied from a filename or an earlier harvest run.
for (const r of items) r.lic = "";
console.log("total", items.length, "need licence verification", items.length);
for (let i = 0; i < items.length; i += 50) {
  const batch = items.slice(i, i + 50);
  let verified = false;
  for (let attempt = 0; attempt < 4 && !verified; attempt++) {
    await sleep(5000);
    const body = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", prop: "imageinfo", iiprop: "extmetadata",
      iiextmetadatafilter: "LicenseShortName|Artist|DateTimeOriginal",
      titles: batch.map((r) => "File:" + r.f).join("|"),
    });
    try {
      const res = await fetch("https://commons.wikimedia.org/w/api.php", { method: "POST", headers: { "User-Agent": UA }, body, signal: AbortSignal.timeout(30_000) });
      if (res.status === 429) { await sleep(Number(res.headers.get("retry-after") || 30) * 1000); continue; }
      if (!res.ok) throw new Error(`Commons HTTP ${res.status}`);
      const j = await res.json();
      for (const p of j.query?.pages ?? []) {
        const r = batch.find((x) => x.f === p.title.replace(/^File:/, "").replace(/ /g, "_"));
        const m = p.imageinfo?.[0]?.extmetadata;
        if (!r || !m) continue;
        r.lic = strip(m.LicenseShortName?.value ?? "");
        r.au = strip(m.Artist?.value) || r.au || "Unknown author";
        r.dt = (m.DateTimeOriginal?.value ?? "").match(/\d{4}-\d\d-\d\d/)?.[0] ?? r.dt ?? "";
      }
      verified = true;
    } catch (e) {
      console.log(`licence batch ${i / 50 + 1} attempt ${attempt + 1}: ${e.message}`);
      await sleep(2000 * (attempt + 1));
    }
  }
  if (!verified) console.log(`licence batch ${i / 50 + 1} was not verified; its existing/blank licences will not pass`);
}

// Non-street imagery that slips past the harvester (churches, stations, events
// indoors …). Mapillary filenames receive no special licence or content exemption.
const INDOOR = /interior|inside|indoor|church|chiesa|santuario|parrocch|madonna|basilica|cathedral|chapel|cappella|[ée]glise|kirche|kostel|ko[śs]ci[oó]|церк|собор|храм|museum|museo|mus[ée]e|metro|subway|station_hall|o'clock|theat(re|er)|teatro|library|bibliothe|lobby|_room|室内|内部|車内|车内/i;
const valid = items.filter((r) => allowedLicense(r.lic) && !INDOOR.test(r.f));
const keptFiles = new Set(valid.map((r) => r.f));
// A neighbour is itself a published image. Never leave a reference to an image
// that was rejected for licensing, content, or missing metadata.
const cleanNeighbours = (list) => Array.isArray(list) ? list.filter((n) => Array.isArray(n) && keptFiles.has(n[0]) && Number.isFinite(n[1]) && Number.isFinite(n[2])) : [];
const ok = valid.map(({ f, lat, lon, w, lic, au, dt, prev, next }) => ({
  f, lat, lon, w, lic, au: au || "Unknown author", dt: dt || "",
  ...(prev?.length ? { prev: cleanNeighbours(prev) } : {}),
  ...(next?.length ? { next: cleanNeighbours(next) } : {}),
})).map((r) => ({ ...r, ...(r.prev?.length === 0 ? { prev: [] } : {}), ...(r.next?.length === 0 ? { next: [] } : {}) }));
const version = `${ok.length}-${crypto.createHash("md5").update(ok.map((r) => r.f).join()).digest("hex").slice(0, 8)}`;
fs.writeFileSync("data/questions.json.gz", zlib.gzipSync(JSON.stringify({ version, items: ok }), { level: 9 }));
console.log("kept", ok.length, "version", version, "size", fs.statSync("data/questions.json.gz").size);
