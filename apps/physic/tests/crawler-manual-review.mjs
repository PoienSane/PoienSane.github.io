import assert from 'node:assert/strict';
import fs from 'node:fs';
import { convertQuestion } from '../pipeline/crawler-import.mjs';
import { reviewFingerprint, loadManualReviews, applyManualReview } from '../pipeline/crawler-manual-review.mjs';
const source = {id:'a'.repeat(32),type:'填空题',stem:'电流为<u> </u>A',answer:'2',options:[],images:[]};
const row = () => convertQuestion(source, () => null);
const review = {id:`crawler_${source.id}`,source_record_sha256:reviewFingerprint(source),status:'manually_reviewed',manual_type:'填空',manual_difficulty:2,manual_visible_blanks:1,manual_tags:['电流测量','物理量'],reasoning:'基础测量',issues:[]};
const reviews = new Map([[review.id,review]]);
const result = applyManualReview(source,row(),reviews);
assert.equal(result.difficulty_source,'manual_review'); assert.equal(result.difficulty,2); assert(result.tags.unit_tags.includes('电路·电流·电压·电阻')); assert(!result.tags.topic_tags.includes('电流测量')); assert(result.quality_notes.some(x=>x.includes('物理量'))); assert.equal(result.blanks_n,1);
const stale = applyManualReview({...source,answer:'3'},row(),reviews); assert(stale.quality_flags.includes('needs_review_manual_stale')); assert.equal(stale.difficulty_source,'rule_heuristic_v3');
const issue = applyManualReview(source,row(),new Map([[review.id,{...review,status:'needs_correction_or_further_review',issues:['答案冲突']}]]));
assert(issue.quality_flags.includes('needs_review_physics')); assert.equal(issue.choice_key,null); assert(issue.quality_notes.some(x=>x.includes('答案冲突')));
const mismatch = applyManualReview(source,row(),new Map([[review.id,{...review,manual_visible_blanks:2}]]));
assert.equal(mismatch.blanks_n,1); assert(mismatch.quality_flags.includes('needs_review_blank_count'));
const files=['exam-main-manual-first-15.json','exam-main-manual-16-30.json','exam-main-manual-31-45.json'].map(x=>new URL(`../data/reports/${x}`,import.meta.url));
assert.equal(loadManualReviews(files).size,45);
// Bind the real audit to the exact raw source when a local extract is provided.
if (process.env.REVIEW_SOURCE) {
  const records=fs.readFileSync(process.env.REVIEW_SOURCE,'utf8').trim().split('\n').map(JSON.parse);
  const all=loadManualReviews(files);
  for (const q of records) { const r=all.get(`crawler_${q.id}`); if(r) assert.equal(reviewFingerprint(q),r.source_record_sha256); }
}
console.log('crawler manual review tests passed');
