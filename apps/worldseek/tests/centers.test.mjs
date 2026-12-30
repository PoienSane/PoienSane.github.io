import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CN_FACTS, FACTS } from "../src/lib/knowledge.ts";

const centers = JSON.parse(fs.readFileSync(new URL("../src/lib/demo-centers.json", import.meta.url), "utf8"));

test("demo centres are unique, finite and use canonical country/province rows", () => {
  for (const [pool, key] of [["world", "cc"], ["cn", "key"]]) {
    const ids = centers[pool].map((row) => row[key]);
    assert.equal(new Set(ids).size, ids.length, `${pool} contains duplicate centres`);
    for (const row of centers[pool]) {
      assert.ok(Number.isFinite(row.lat) && Math.abs(row.lat) <= 90);
      assert.ok(Number.isFinite(row.lon) && Math.abs(row.lon) <= 180);
    }
  }
  assert.equal(centers.world.find((row) => row.cc === "ES")?.country, "西班牙");
  assert.equal(centers.world.find((row) => row.cc === "US")?.country, "美国");
  assert.equal(centers.world.some((row) => row.country.includes("军营")), false);
});

test("every knowledge entry has a demo centre without using China twice", () => {
  const worldCodes = new Set(centers.world.map((row) => row.cc));
  for (const code of Object.keys(FACTS)) {
    if (code !== "CN") assert.ok(worldCodes.has(code), `missing world centre for ${code}`);
  }
  assert.equal(worldCodes.has("CN"), false);
  assert.deepEqual(new Set(centers.cn.map((row) => row.key)), new Set(CN_FACTS.map((row) => row.key)));
});

test("China centres include full-name aliases and special administrative regions", () => {
  assert.ok(centers.cn.some((row) => row.key === "内蒙" && row.name === "内蒙古自治区"));
  assert.ok(centers.cn.some((row) => row.key === "黑龙" && row.name === "黑龙江省"));
  assert.ok(centers.cn.some((row) => row.key === "台湾"));
  assert.ok(centers.cn.some((row) => row.key === "香港"));
  assert.ok(centers.cn.some((row) => row.key === "澳门"));
});
