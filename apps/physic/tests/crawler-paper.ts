import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildPaper } from '../src/lib/paper';
import type { Q } from '../src/lib/types';
import { stripAns } from '../src/lib/data';
const file = process.env.STAGED_QUESTIONS;
if (!file) throw Error('设置 STAGED_QUESTIONS 为暂存 questions.json 的绝对路径');
const bank = JSON.parse(readFileSync(file, 'utf8')) as Q[];
globalThis.fetch = (async (url: RequestInfo | URL) => String(url).endsWith('questions-manifest.json') ? ({ok:false,status:404}) : ({ ok: true, status:200, json: async () => bank })) as unknown as typeof fetch;
const blocked = new Set(['needs_review_image', 'needs_review_physics', 'needs_review_choice_structure', 'needs_review_choice_answer', 'needs_review_choice_transcription_stale', 'needs_review_blank_count', 'needs_review_missing_value', 'needs_review_power_notation', 'needs_review_formula_fallback', 'needs_review_formula_invalid', 'needs_review_formula_unbalanced', 'needs_review_unsupported_markup', 'needs_review_answer_leak', 'needs_review_answer_leak_separated', 'needs_review_type']);
async function main() {
  const leaked = bank.find(q => q.crawler_leaked_tail);
  assert(leaked); assert.equal(stripAns(leaked).crawler_leaked_tail, null);
  for (let seed = 0; seed < 20; seed++) {
    const paper = await buildPaper({ preset: 'zhongkao', grade: '九上', seed });
    const all = paper.sections.flatMap(s => s.items);
    assert.equal(new Set(all.map(i => i.q.id)).size, all.length);
    assert(all.every(i => !i.q.quality_flags.some(f => blocked.has(f))));
    for (const item of all) {
      if (item.q.type === '单选') assert(item.q.options.length === 4 && /^[A-D]$/.test(item.q.choice_key ?? ''));
      if (item.q.type === '计算') assert(item.q.subs >= 2);
    }
    if (paper.meta.total !== 100) assert(paper.report.gaps.length, '不完整的试卷必须报告缺口');
    if (seed === 0) console.log('staged paper seed 0:', paper.sections.map(s => `${s.title}:${s.items.length}`).join(' '), 'score', paper.meta.total, 'gaps', paper.report.gaps.length);
  }
  console.log('staged paper: 20 seeds, critical defects excluded and shortages disclosed');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
