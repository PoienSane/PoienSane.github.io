// Apply only reviews bound to the complete source record. This is deliberately
// separate from the heuristic importer so old published data remains reproducible.
import crypto from 'node:crypto';
import fs from 'node:fs';

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  return value;
}
export function reviewFingerprint(source) {
  return crypto.createHash('sha256').update(JSON.stringify(canonical(source))).digest('hex');
}
export function loadManualReviews(paths) {
  const reviews = new Map();
  for (const path of paths) for (const r of JSON.parse(fs.readFileSync(path, 'utf8'))) {
    if (!/^crawler_[a-f0-9]{32}$/.test(r.id) || reviews.has(r.id) || !/^[a-f0-9]{64}$/.test(r.source_record_sha256)) throw Error(`无效或重复人工审核：${r.id}`);
    reviews.set(r.id, r);
  }
  return reviews;
}
export function applyManualReview(source, row, reviews) {
  const review = reviews.get(row.id);
  if (!review) return row;
  const flag = name => { if (!row.quality_flags.includes(name)) row.quality_flags.push(name); };
  if (review.source_record_sha256 !== reviewFingerprint(source)) {
    flag('needs_review_manual_stale');
    flag('needs_review_physics');
    row.choice_key = null;
    row.quality_notes.push('人工审核的源记录已变化，未应用原审核结果；暂停自动判分。');
    return row;
  }
  if (review.status !== 'manually_reviewed' || (review.issues || []).length) {
    flag('needs_review_physics');
    row.choice_key = null;
    row.quality_notes.push(...(review.issues || []).map(x => `人工审核发现：${x}`));
    return row;
  }
  if (!['填空','单选','多选','作图','实验探究','计算','综合分析'].includes(review.manual_type) ||
      !Number.isInteger(review.manual_difficulty) || review.manual_difficulty < 1 || review.manual_difficulty > 5 ||
      !Array.isArray(review.manual_tags) || !review.manual_tags.every(x => typeof x === 'string' && x.trim()) ||
      !Number.isInteger(review.manual_visible_blanks) || review.manual_visible_blanks < 0) throw Error(`人工审核字段无效：${row.id}`);
  row.type = review.manual_type;
  row.difficulty = review.manual_difficulty;
  row.difficulty_source = 'manual_review';
  row.difficulty_score = null;
  row.difficulty_reasons = [review.difficulty_evidence || review.reasoning];
  row.tags.topic_tags = [...new Set([...row.tags.topic_tags, ...review.manual_tags])];
  if (row.blanks_n !== review.manual_visible_blanks) {
    // Do not silently invent or hide inputs: markup must be corrected separately.
    flag('needs_review_blank_count');
    row.quality_notes.push(`人工核对为${review.manual_visible_blanks}空；现有题干识别${row.blanks_n}空，须先核对可见空位。`);
  }
  row.quality_notes.push('题型、难度与专题标签已人工核对；来源答案状态及其他待核项保持不变。');
  return row;
}
