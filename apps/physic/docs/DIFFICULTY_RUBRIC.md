# Physics question difficulty rubric

`pipeline/difficulty-rubric.mjs` is the single scoring implementation used by static-bank review, crawler imports, crawler enrichment, and crawler staging. It is a transparent heuristic over the visible question and options—not a source-provided difficulty, empirical response rate, teacher calibration, or claim that each item was manually checked.

## Fixed score bands

| Score | Level | Intended interpretation |
|---:|:---:|---|
| 0–12 | L1 | Basic, short, single-demand items |
| >12–19 | L2 | Basic-plus or a small amount of additional structure |
| >19–30 | L3 | Several linked demands or moderate quantitative/interpretive work |
| >30–44 | L4 | Substantial multi-step, multi-condition, or experimental demands |
| >44 | L5 | Highest rule-score band; still requires content review before calling it an exam “challenge” item |

The cut points are fixed, not calculated from bank quantiles. Adding or removing questions therefore cannot silently move an unchanged question between levels. Manual review records (`difficulty_source: manual_review`) retain their assigned level and are excluded from automatic reassignment.

## Score components

The base is 6 points, plus a question-type prior: single choice +0, fill-in +2, multiple choice/drawing +3, experiment/investigation or calculation +5, and comprehensive analysis +7. Additional capped features are: additional numbered subquestions +2.5 each (cap +15); additional visible blanks +1.5 each (cap +9); experimental design +9; data/graph reasoning +6; derivation +9; causal explanation +5; multi-condition reasoning +6; comparison/extreme-value reasoning +5; calculation/solution prompts +2.5 each (cap +12.5); supplied quantities +0.8 each (cap +4.8); formula/relationship symbols +0.8 each (cap +4); cross-topic tags +2 each beyond the first (cap +6); a figure explicitly referenced by the stem +2; and a weak readable-length signal of +1/+2/+3 at 181/351/601 characters. The score is capped at 100.

The scorer does not use answer or explanation length, source/year/school, OCR warning count, or a question's position in the corpus. The image cue only detects that a referenced figure exists; it does not interpret the figure. `difficulty_reasons` records the score contributions for audit.

## Current distribution snapshot

| Bank | Total | L1 | L2 | L3 | L4 | L5 |
|---|---:|---:|---:|---:|---:|---:|
| Legacy review bank (`data/questions.json`) | 7,282 | 2,818 (38.7%) | 2,104 (28.9%) | 1,250 (17.2%) | 843 (11.6%) | 267 (3.7%) |
| Pinned crawler snapshot used by the site | 30,005 | 13,698 (45.7%) | 8,747 (29.1%) | 4,461 (14.9%) | 2,473 (8.2%) | 626 (2.1%) |

These are outcomes of this rule on two different bank compositions, not target quotas or evidence that the levels have measured equal difficulty. The crawler run retained all 30 manual difficulty values; 29,975 items used the heuristic.

## Grouping checks

Paper generation consumes the resulting L1–L5 fields. In particular, the two “hard experiment” slots require L5 **and** multiple independent structural/task signals, so the level alone does not qualify an item. The pinned 30,005-question staging run generated full 100-point papers for 20 tested seeds; shortages are reported rather than filled with ineligible easy items. Difficulty/source labels remain estimates in the UI and the paper report.

Reproduce the static-bank pass with `npm run review:bank`; the crawler stage applies the same fixed cuts and preserves manual-review levels. Focused checks: `node tests/difficulty-rubric.mjs`, `node tests/crawler-enrichment.mjs`, `node tests/crawler-import.mjs`, `node tests/crawler-manual-review.mjs`, and the full `npm run prepare:crawler` staging/paper validation.
