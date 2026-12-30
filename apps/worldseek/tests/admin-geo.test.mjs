import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { adminFeatures } from "../src/lib/admin-geo.ts";

const asset = fileURLToPath(new URL("../public/data/admin.json.gz", import.meta.url));
const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(asset)).toString("utf8"));

test("generated atlas geometry has unique IDs and complete canonical China regions", () => {
  assert.ok(data.a1.length > 4000);
  assert.equal(new Set(data.a1.map((f) => f.id)).size, data.a1.length);
  const labels = new Set(Object.keys(data.countries));
  assert.ok(data.a1.every((f) => labels.has(f.cc)), "every admin-1 row needs a country label");
  assert.ok(data.countryFeatures.every((f) => labels.has(f.cc)), "fallback country rows need labels too");
  for (const [id, name, minimumRings] of [["CN-TW", "台湾省", 2], ["CN-HK", "香港特别行政区", 2], ["CN-MO", "澳门特别行政区", 1]]) {
    const region = data.a1.find((f) => f.id === id);
    assert.ok(region, `${id} is missing`);
    assert.equal(region.cc, "CN");
    assert.equal(region.zh, name);
    assert.ok(region.r.length >= minimumRings, `${id} lost component rings`);
    const features = adminFeatures(data, "CN", name.slice(0, 2));
    assert.equal(features.length, region.r.length);
    assert.ok(features.every((f) => f.properties.name === name && f.geometry.type === "Polygon"));
  }
});
