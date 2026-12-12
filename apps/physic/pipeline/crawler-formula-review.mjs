// Corrections are explicitly reviewed per source record, never inferred globally.
import fs from 'node:fs';
import {reviewFingerprint} from './crawler-manual-review.mjs';
const reviews = JSON.parse(fs.readFileSync(new URL('./crawler-reviewed-formulas.json', import.meta.url),'utf8'));
export function reviewedFormula(q, data = reviews) {
  const r = data[q.id];
  if (!r) return {question:q, corrected:false, stale:false};
  if (r.fingerprint !== reviewFingerprint(q) || !Array.isArray(r.edits) || !r.edits.length) return {question:q, corrected:false, stale:true};
  const result = {...q};
  for (const e of r.edits) {
    if (!['stem','answer','analysis'].includes(e.field) || typeof e.before !== 'string' || !e.before || typeof e.after !== 'string' || typeof result[e.field] !== 'string') return {question:q, corrected:false, stale:true};
    const parts = result[e.field].split(e.before);
    if (parts.length !== 2) return {question:q, corrected:false, stale:true};
    result[e.field] = parts.join(e.after);
  }
  return {question:result, corrected:true, stale:false, evidence:r.evidence};
}
