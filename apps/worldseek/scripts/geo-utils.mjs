import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root, "public/data/admin.json.gz"))).toString());
for (const f of [...raw.countryFeatures, ...raw.a1, ...raw.a3]) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const r of f.r) for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
  f.box = [x0, y0, x1, y1];
}
function inside(f, x, y) {
  const b = f.box; if (!b || x < b[0] || x > b[2] || y < b[1] || y > b[3]) return false;
  let c = false;
  for (const r of f.r) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
}
export function locate(lat, lon) {
  const x = lon * 1000, y = lat * 1000, f = raw.a1.find((g) => inside(g, x, y));
  if (f) {
    const c = raw.countries[f.cc];
    const k = f.cc === "CN" ? raw.a3.find((g) => inside(g, x, y)) : undefined;
    return { cc: f.cc, country: c?.zh ?? f.cc, continent: c?.continent ?? "", a1: f.id, province: f.zh.split("|")[0], county: k?.zh ?? "" };
  }
  const country = raw.countryFeatures.find((g) => inside(g, x, y));
  if (country) { const c = raw.countries[country.cc]; return { cc: country.cc, country: c?.zh ?? country.cc, continent: c?.continent ?? "", a1: "", province: "", county: "" }; }
  return { cc: "", country: "公海", continent: "", a1: "", province: "", county: "" };
}
