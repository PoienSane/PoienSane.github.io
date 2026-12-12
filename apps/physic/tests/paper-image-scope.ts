import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildPaper } from '../src/lib/paper';
import type { Q } from '../src/lib/types';
const all = JSON.parse(readFileSync('public/data/questions.json', 'utf8')) as Q[];
const badFlags = new Set(['needs_review_image','needs_review_physics','needs_review_choice_structure','needs_review_choice_answer','needs_review_choice_transcription_stale','needs_review_blank_count','needs_review_missing_value','needs_review_power_notation','needs_review_formula_fallback','needs_review_formula_invalid','needs_review_formula_unbalanced','needs_review_unsupported_markup','needs_review_answer_leak','needs_review_answer_leak_separated','needs_review_type']);
const base = all.find(q => q.type === '单选' && q.options.length === 4 && /^[A-D]$/.test(q.choice_key ?? '') && !q.quality_flags.some(f => badFlags.has(f)) && ![q.stem,q.answer,q.analysis,...q.options.map(o=>o.html)].some(h=>/img-ph|<img\b/.test(h)));
assert(base);
const copy = (id:string, unit:string):Q => ({...base, id, unit_name:unit, grade:'八上', quality_flags:[], simhash:"", options:base.options.map(o=>({...o}))});
const inScope = copy('safe_in_scope','声现象');
const other = Array.from({length:15},(_,i)=>copy(`safe_out_${i}`,'光的反射'));
const broken = ['stem','answer','analysis','option'].map(field => {
  const q=copy(`bad_${field}`,'声现象');
  if (field === 'option') q.options[0].html += '<span class="img-ph">题图暂未导入</span>';
  else q[field as 'stem'|'answer'|'analysis'] += '<span class="img-ph">题图暂未导入</span>';
  return q;
});
const bank = [inScope,...other,...broken];
globalThis.fetch = (async (url: RequestInfo | URL) => String(url).endsWith('questions-manifest.json') ? ({ok:false,status:404}) : ({ok:true,status:200,json:async()=>bank})) as unknown as typeof fetch;
async function main() {
  const params = {preset:'unit',grade:'八上',unit:'声现象',seed:17};
  const strict = await buildPaper(params);
  const items = strict.sections.flatMap(s=>s.items);
  assert(items.length > 0 && items.every(i=>i.q.unit_name === '声现象'));
  assert(items.every(i=>!i.q.id.startsWith('bad_')));
  assert(strict.report.gaps.length > 0 && !strict.report.ok && strict.meta.total < 50);
  assert.deepEqual(await buildPaper(params),strict);
  const expanded = await buildPaper({...params,allowExpansion:true});
  assert(expanded.sections.flatMap(s=>s.items).some(i=>i.q.unit_name !== '声现象'));
  assert(expanded.sections.flatMap(s=>s.items).every(i=>!i.q.id.startsWith('bad_')));
  assert(expanded.report.gaps.some(g=>g.includes('扩大到')));
  const invalid = await buildPaper({preset:'__proto__', grade:'八上',seed:2});
  assert.equal(invalid.meta.preset, 'zhongkao');
  console.log('组卷：无标记占位排除、严格范围、主动扩展、缺口、分值和复现通过');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
