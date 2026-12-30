// Run: node --test tests/engine.test.mjs   (Node strips the TypeScript types)
import test from "node:test";
import assert from "node:assert/strict";
import { distanceM, envSimilarity, hierarchyCredit, score, SCHEMES } from "../src/lib/engine.ts";

let seed = 42;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const base = { scheme: "composite", dKm: 14917, distance: 100_000, rho: 100_000, timeMs: 60_000, timed: true, s2Fraction: 0.5, envSim: 0.5 };

test("ellipsoidal distance matches known geodesic", () => {
  // one degree of longitude on the equator = 111319.491 m
  assert.ok(Math.abs(distanceM({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }) - 111319.491) < 0.01);
  assert.ok(Math.abs(distanceM({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 }) - 111319.491) < 0.01);
});
test("golden Σ1 values from the design table", () => {
  const s1 = (dKm, d) => score({ ...base, dKm, distance: d, tau: 0 }).s1;
  assert.ok(Math.abs(s1(14917, 100_000) - 3340) < 15);
  assert.ok(Math.abs(s1(14917, 1_000_000) - 1740) < 10);
  assert.ok(Math.abs(s1(14917, 5_000_000) - 120) < 10);
  assert.ok(Math.abs(s1(50, 1000) - 2810) < 25);
});
test("bounded, deterministic and monotonic over random inputs", () => {
  for (let i = 0; i < 20000; i++) {
    const scheme = Object.keys(SCHEMES)[Math.floor(rnd() * 6)];
    const x = { scheme, dKm: 2 + rnd() * 15000, distance: rnd() ** 4 * 2e7, rho: 1 + rnd() ** 3 * 2e7, timeMs: rnd() * 3e5, timed: rnd() > 0.5, hints: Math.floor(rnd() * 4), s2Fraction: rnd(), envSim: rnd(), circle: rnd() > 0.5 };
    const a = score(x);
    assert.ok(a.total >= 0 && a.total <= 5000, `out of range ${a.total}`);
    assert.deepEqual(a, score(x));
    assert.ok(score({ ...x, distance: x.distance * 1.3 + 10 }).s1 <= a.s1);
  }
});
test("perfect answer is 5000 in every scheme, timed or not", () => {
  for (const scheme of Object.keys(SCHEMES))
    for (const timed of [true, false]) assert.equal(score({ scheme, dKm: 5000, distance: 0, rho: 1, timeMs: 1000, timed, s2Fraction: 1, envSim: 1 }).total, 5000, scheme);
});
test("scale invariance of Σ1", () => {
  assert.equal(score({ ...base, tau: 0, dKm: 100, distance: 2000 }).s1, score({ ...base, tau: 0, dKm: 1000, distance: 20000 }).s1);
});
test("border softening is continuous: 1 m across a province line moves Σ2 by < 30 points", () => {
  const lv = (same, edgeM, truthEdgeM) => hierarchyCredit([{ key: "province", label: "", truthName: "a", guessName: "b", weight: 1, same, edgeM, truthEdgeM, diamM: 500_000 }]).fraction * 450;
  for (const truthEdge of [0, 5, 50, 500, 50_000]) assert.ok(Math.abs(lv(true, 0.5, truthEdge) - lv(false, 0.5, truthEdge)) < 30, `edge ${truthEdge}`);
  assert.ok(lv(false, 5, 5) > 400, "5 m on each side of a line should be nearly full credit");
});
test("lower levels never exceed upper levels", () => {
  const L = (key, same) => ({ key, label: "", truthName: "", guessName: "", weight: 1, same, edgeM: 1e6, truthEdgeM: 1e6, diamM: 1000 });
  assert.equal(hierarchyCredit([L("country", false), L("province", true)]).fraction, 0);
});
test("identical environment is 1, opposite environment is low", () => {
  const cn = { script: "简体汉字", sign: "中国国标", climate: "亚热带湿润", drive: "R", lat: 30 };
  assert.ok(envSimilarity(cn, cn).sim > 0.999);
  assert.ok(envSimilarity(cn, { script: "阿拉伯", sign: "维也纳（非洲）", climate: "荒漠", drive: "L", lat: -30 }).sim < 0.15);
});
test("anti-abuse: random guessing and zoomed-out calibration farming stay low", () => {
  const truth = () => ({ lat: (Math.asin(rnd() * 1.6 - 0.6) * 180) / Math.PI, lon: rnd() * 360 - 180 });
  const run = (rho) => {
    let sum = 0, pure = 0;
    for (let i = 0; i < 20000; i++) {
      const t = truth(), g = { lat: (Math.asin(rnd() * 2 - 1) * 180) / Math.PI, lon: rnd() * 360 - 180 };
      const o = score({ ...base, distance: distanceM(t, g), rho, s2Fraction: 0, envSim: 0.45 });
      sum += o.total; pure += o.pure;
    }
    return [sum / 20000, pure / 20000];
  };
  for (const rho of [1000, 1e6, 3e6, 1e7]) {
    const [mean, pure] = run(rho);
    console.log(`random guess, rho=${rho / 1000}km: composite mean ${mean.toFixed(0)} (${(mean / 50).toFixed(1)}%), distance-only ${pure.toFixed(0)}`);
    assert.ok(mean <= 400, "random play must stay under 8%");
  }
});
