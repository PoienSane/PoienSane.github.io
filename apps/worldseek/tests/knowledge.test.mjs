import test from "node:test";
import assert from "node:assert/strict";
import { cnFact, confusable, envOf } from "../src/lib/knowledge.ts";
import { envSimilarity } from "../src/lib/engine.ts";

test("full Natural Earth China names resolve to the compact knowledge keys", () => {
  assert.equal(cnFact("内蒙古自治区")?.key, "内蒙");
  assert.equal(cnFact("黑龙江省")?.key, "黑龙");
  assert.equal(cnFact("广西壮族自治区")?.key, "广西");
  assert.equal(cnFact("香港特别行政区")?.key, "香港");
});

test("confusion grouping also understands full administrative names", () => {
  assert.equal(confusable("CN", "黑龙江省", "CN", "辽宁省"), true);
  assert.equal(confusable("CN", "内蒙古自治区", "CN", "黑龙江省"), false);
});

test("Taiwan, Hong Kong and Macao use left-hand driving", () => {
  for (const province of ["台湾省", "香港特别行政区", "澳门特别行政区"]) {
    assert.equal(envOf("CN", province, 23).drive, "L", province);
  }
  assert.equal(envOf("CN", "北京市", 40).drive, "R");
});

test("Greek and Cyrillic scripts are not incorrectly treated as one family", () => {
  const greek = envOf("GR", "", 39);
  const russian = envOf("RU", "", 55);
  const result = envSimilarity(greek, russian);
  assert.equal(result.channels.find((channel) => channel.key === "script")?.sim, 0);
});
