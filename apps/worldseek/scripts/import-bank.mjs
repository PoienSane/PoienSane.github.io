// Import an authorized bank into the dedicated worldseek schema only.
// Required server environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { locate } from "./geo-utils.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.SUPABASE_URL?.replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (server only)");
const file = path.join(root, "data/questions.json.gz");
if (!fs.existsSync(file)) throw new Error("Missing data/questions.json.gz; run scripts/build-questions.mjs first");
const bank = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString());
if (!Array.isArray(bank.items) || typeof bank.version !== "string") throw new Error("Invalid question bank");
const allowedLicense = (value = "") => /^(?:CC0(?: 1\.0)?|CC BY(?:-SA)?(?: \d\.\d)?|Public domain)$/i.test(String(value).trim());
const sourceFiles = new Set(bank.items.map((q) => q.f));
for (const q of bank.items) {
  if (typeof q.f !== "string" || !q.f || q.f.startsWith("local-demo:") || !allowedLicense(q.lic)) throw new Error(`Unlicensed or invalid question: ${q.f || "(missing file)"}`);
  if (!Number.isFinite(q.lat) || !Number.isFinite(q.lon) || Math.abs(q.lat) > 90 || Math.abs(q.lon) > 180) throw new Error(`Invalid coordinates: ${q.f}`);
}
const cleanNeighbours = (list, ownFile) => Array.isArray(list) ? list.filter((n) => Array.isArray(n) && sourceFiles.has(n[0]) && n[0] !== ownFile && Number.isFinite(n[1]) && Number.isFinite(n[2])) : [];
const rows = bank.items.flatMap((q) => {
  const p = locate(q.lat, q.lon);
  // Never import ocean/unknown points as if their administrative truth were known.
  if (!p.cc) return [];
  return [{
    file: q.f, pool: p.cc === "CN" ? "cn" : "world", lat: q.lat, lon: q.lon, cc: p.cc,
    country: p.country, continent: p.continent, province: p.province, county: p.county,
    license: q.lic, author: q.au || "Unknown author", captured: q.dt || "", width: Number(q.w) || 2048,
    prev: cleanNeighbours(q.prev, q.f), next: cleanNeighbours(q.next, q.f),
    // New rows require admin review. Existing rows are ignored on conflict so
    // plays, difficulty, status and reviewed_at are never overwritten by import.
    status: "pending",
  }];
});
const world = rows.filter((r) => r.pool === "world").length, cn = rows.filter((r) => r.pool === "cn").length;
console.log(`authorized rows: ${rows.length} (world ${world}, China ${cn}); unknown/ocean rows skipped: ${bank.items.length - rows.length}`);
if (process.env.WORLDSEEK_REQUIRE_BANK === "1" && (world < 5000 || cn < 5000)) throw new Error(`Requested 5000+5000 bank, got ${world}+${cn}; refusing a partial production import`);
if (!rows.length) throw new Error("No valid rows to import");
const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=minimal", "Accept-Profile": "worldseek", "Content-Profile": "worldseek" };
for (let i = 0; i < rows.length; i += 200) {
  const response = await fetch(`${url}/rest/v1/locations`, { method: "POST", headers, body: JSON.stringify(rows.slice(i, i + 200)) });
  if (!response.ok) throw new Error(`Import failed at batch ${i / 200 + 1}: ${response.status} ${await response.text()}`);
  console.log(`processed ${Math.min(i + 200, rows.length)}/${rows.length}`);
}
const meta = await fetch(`${url}/rest/v1/meta`, { method: "POST", headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ key: "bank", value: bank.version }) });
if (!meta.ok) throw new Error(`Could not record bank version: ${meta.status} ${await meta.text()}`);
console.log(`bank ${bank.version} recorded; existing play statistics and review decisions were not overwritten; new rows await admin review`);
