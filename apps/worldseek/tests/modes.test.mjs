import test from "node:test";
import assert from "node:assert/strict";
import { CAMPAIGN, DEFAULT_RULES, MODES, sanitizeRules, starsFor, survivalRadiusM, timeForRound } from "../src/lib/modes.ts";
import { MODES as SHARED_MODES } from "../supabase/functions/worldseek/shared/modes.ts";

test("the core mode catalogue contains exactly six unique, deployable presets", () => {
  assert.deepEqual(MODES.map((m) => m.id), ["classic", "china", "blitz", "circle", "pilot", "survival"]);
  assert.equal(new Set(MODES.map((m) => m.id)).size, 6);
  assert.deepEqual(SHARED_MODES, MODES, "the Edge Function must use the same presets");
  for (const mode of MODES) {
    const rules = sanitizeRules(mode.rules);
    assert.ok(rules.rounds >= 1 && rules.rounds <= 50);
    assert.ok(rules.time >= 0 && rules.time <= 600);
    assert.ok(rules.labels >= 0 && rules.labels <= 7);
  }
});

test("campaign stages remain distinct from the six core modes", () => {
  assert.equal(CAMPAIGN.length, 24);
  assert.equal(new Set(CAMPAIGN.map((s) => s.id)).size, CAMPAIGN.length);
  const stage = CAMPAIGN[0];
  assert.equal(starsFor(stage, 0), 0);
  assert.equal(starsFor(stage, stage.stars[0]), 1);
  assert.equal(starsFor(stage, stage.stars[2]), 3);
});

test("rule sanitization handles malformed API input without invalid state", () => {
  const rules = sanitizeRules({
    scope: { toString: () => "world" }, move: "not-a-move", view: "not-a-view",
    time: -20, labels: Number.NaN, rounds: 0, decay: "yes", survival: "yes",
    scheme: "confidence", circle: false, hints: false,
  });
  assert.equal(rules.scope, "world");
  assert.equal(rules.move, "free");
  assert.equal(rules.view, "full");
  assert.equal(rules.time, 0);
  assert.equal(rules.labels, 3);
  assert.equal(rules.rounds, 1);
  assert.equal(rules.decay, false);
  assert.equal(rules.survival, false);
  assert.equal(rules.scheme, "confidence");
  assert.equal(rules.circle, true, "confidence scoring always requires a declared radius");
  assert.equal(rules.hints, false);
  assert.equal(sanitizeRules().rounds, DEFAULT_RULES.rounds);
});

test("timed and survival rules preserve their intended bounds", () => {
  const timed = { ...DEFAULT_RULES, time: 30, decay: true };
  assert.equal(timeForRound(timed, 0), 30);
  assert.equal(timeForRound(timed, 2), 18);
  assert.equal(timeForRound(timed, 20), 12);
  const first = survivalRadiusM(1000, 0), next = survivalRadiusM(1000, 1);
  assert.ok(first > next && next > 0);
  assert.ok(survivalRadiusM(1, 1000) >= 3);
});
