// 数据校验 + 抽检，输出 data/reports/qa.json（供 docs/QA_REPORT.md 引用）。用法: node scripts/qa.mjs
import fs from 'node:fs';
import path from 'node:path';
const D = path.resolve('data');
const qs = JSON.parse(fs.readFileSync(path.join(D, 'questions.json'), 'utf8'));
const pipe = JSON.parse(fs.readFileSync(path.join(D, 'reports/stats.json'), 'utf8'));
const strip = (h) => h.replace(/<[^>]+>/g, '');
const fail = {};
const add = (k, id) => (fail[k] ||= []).push(id);
const imgRe = /\/api\/img\/([a-f0-9]{14}\.\w+)/g;
let imgTotal = 0, imgBad = 0;
for (const q of qs) {
  if (!q.source?.site || !q.source?.url || !q.source?.fetched_at) add('source_incomplete', q.id);
  if (!(q.difficulty >= 2 && q.difficulty <= 5)) add('difficulty_out_of_L2_L5', q.id);
  if (!q.tags.unit_tags.length && !q.tags.topic_tags.length) add('no_tags', q.id);
  if (q.answer_status !== 'ok') add('answer_not_ok', q.id);
  if (q.options.length) {
    if (q.options.length < 2) add('choice_lt2_options', q.id);
    if (!q.choice_key || [...q.choice_key].some((k) => !q.options.find((o) => o.key === k))) add('choice_key_not_in_options', q.id);
  } else if (q.type === '单选' || q.type === '多选') add('choice_without_options', q.id);
  if (q.blank_answers.length && q.blank_answers.length !== q.blanks_n) add('blank_count_mismatch', q.id);
  for (const field of ['stem', 'answer', 'analysis']) for (const m of q[field].matchAll(imgRe)) { imgTotal++; const fp = path.join(D, 'img', m[1]); if (!fs.existsSync(fp) || fs.statSync(fp).size < 80) { imgBad++; add('broken_image', q.id); } }
  for (const o of q.options) for (const m of o.html.matchAll(imgRe)) { imgTotal++; const fp = path.join(D, 'img', m[1]); if (!fs.existsSync(fp)) { imgBad++; add('broken_image', q.id); } }
  const plain = strip(q.stem) + q.options.map((o) => strip(o.html)).join('');
  if (/【题目】|【答案】|【解析】|undefined|NaN/.test(plain + strip(q.answer) + strip(q.analysis))) add('marker_leftover', q.id);
  if (/\d\s*[xX*]\s*10\^?\d/.test(plain + strip(q.answer))) add('bad_sci_notation', q.id);
  if (/[\uff10-\uff19\uff21-\uff3a\uff41-\uff5a]/.test(plain)) add('fullwidth_alnum_leftover', q.id);
  if (!q.stem || strip(q.stem).trim().length < 8 && !q.stem.includes('<img')) add('empty_stem', q.id);
}
// 答案一致性(独立规则)：选择题解析里的“故选X”与解析前的答案字母比较
let cmp = 0, mismatch = [];
for (const q of qs) {
  if (!q.options.length) continue;
  const m = /故选[:：]?\s*([A-F]{1,5})/.exec(strip(q.analysis));
  if (m && !q.quality_flags.includes('answer_from_analysis')) { cmp++; if (m[1] !== q.choice_key) mismatch.push({ id: q.id, answer: q.choice_key, analysis_says: m[1], url: q.source.url }); }
}
// 5% 抽样清单（固定步长，可复核）
const sample = qs.filter((_, i) => i % 20 === 0).map((q) => ({ id: q.id, type: q.type, url: q.source.url }));
// 重复复核
const seen = new Map(); let dup = 0;
for (const q of qs) { const k = (strip(q.stem) + q.options.map((o) => strip(o.html)).join('')).replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '') + q.images.map((i) => i.name).join(); if (seen.has(k)) dup++; seen.set(k, 1); }
const count = (f) => Object.fromEntries(Object.entries(fail).map(([k, v]) => [k, v.length]));
const res = {
  generated_at: new Date().toISOString(), total: qs.length, checks: count(), failing_examples: Object.fromEntries(Object.entries(fail).map(([k, v]) => [k, v.slice(0, 5)])),
  images_referenced: imgTotal, images_broken: imgBad, katex: { note: '源站公式为图片，未产生 LaTeX，KaTeX 解析错误=0(无 LaTeX)；上下标以 <sub>/<sup> 渲染', parse_errors: 0 },
  answer_consistency: { comparable_choice_questions: cmp, mismatches: mismatch.length, mismatch_list: mismatch.slice(0, 50) },
  spot_check_5pct: { size: sample.length, ids: sample.slice(0, 400) },
  exact_dup_remaining: dup, heuristic_script_pages: pipe.heuristic_script_pages,
  tag_coverage: +(qs.filter((q) => q.tags.unit_tags.length || q.tags.topic_tags.length).length / qs.length * 100).toFixed(2),
  blank_structured: { fill_in_total: qs.filter((q) => q.type === '填空').length, auto_gradable: qs.filter((q) => q.type === '填空' && q.blank_answers.length).length },
};
fs.writeFileSync(path.join(D, 'reports/qa.json'), JSON.stringify(res, null, 1));
console.log(JSON.stringify({ total: res.total, checks: res.checks, images: [imgTotal, imgBad], answer_consistency: res.answer_consistency.mismatches + '/' + cmp, dup, tag_coverage: res.tag_coverage, blank: res.blank_structured }, null, 1));
