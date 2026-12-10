import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildPaper } from '../src/lib/paper';
import { listQuestions } from '../src/lib/data';
import type { Q } from '../src/lib/types';
const bank = JSON.parse(readFileSync('public/data/questions.json', 'utf8')) as Q[];
globalThis.fetch = (async () => ({ ok: true, json: async () => bank })) as unknown as typeof fetch;
async function main() {
  const q = bank.find(q => q.id === 'q_626e124735')!;
  assert.equal(q.type, '实验探究'); assert.equal(q.options.length, 0);
  assert.match(q.stem, /（3）/); assert.match(q.stem, /（4）/); assert.match(q.stem, /<table>/);
  assert.match(q.answer, /0.28/);
  for (let seed = 0; seed < 30; seed++) {
    const p = await buildPaper({ preset: 'zhongkao', grade: '九上', seed });
    const choices = p.sections[0].items;
    assert.equal(choices.length, 12);
    assert.deepEqual(p.sections.map(s => s.items.length), [12, 2, 3, 2, 2]);
    assert.equal(p.meta.total, 100);
    const [_, drawings, blanks, calculations, experiments] = p.sections;
    assert(drawings.items.every(i => i.q.subs <= 1 && !/[①②③④⑤⑴⑵⑶]|[（(][1-9][）)]/.test(i.q.stem.replace(/<[^>]*>/g, ''))));
    assert(blanks.items.every(i => i.q.type === '填空' && (i.q.stem.match(/_{2,}|＿{2,}/g) ?? []).length >= 2));
    assert(calculations.items.every(i => i.q.type === '计算' && i.q.subs >= 2));
    assert(experiments.items.every(i => i.q.type === '实验探究' && i.q.difficulty === 5 && i.q.subs >= 3 && (i.q.stem.match(/_{2,}|＿{2,}/g) ?? []).length >= 4));
    assert.equal(new Set(p.sections.flatMap(s => s.items.map(i => i.q.id))).size, 21);
    assert(choices.every(i => i.q.type === '单选' && i.q.options.length === 4 && /^[A-D]$/.test(i.q.choice_key ?? '') && !i.q.options.some(o => /[（(][2-9][）)]/.test(o.html))));
  }
  for (const preset of ['unit', 'mid', 'final']) {
    const params = { preset, grade: '八上', unit: '声现象', seed: 88 };
    const first = await buildPaper(params);
    const second = await buildPaper(params);
    assert.deepEqual(first, second);
    assert.deepEqual(first.sections.map(s => s.items.length), [12, 2, 3, 2, 2]);
    assert.equal(first.meta.total, preset === 'unit' ? 50 : 100);
    if (preset === 'unit') assert(first.report.gaps.some(g => g.includes('扩大到')));
  }
  const a = await listQuestions({ q: '小灯泡 滑动变阻器' }, { limit: 20, offset: 0 });
  assert(a.total > 0);
  const scoped = await listQuestions({ q: '小灯泡 滑动变阻器', ids: ['q_626e124735'] }, { limit: 20, offset: 0 });
  assert.equal(scoped.total, 1);
  const b = await listQuestions({ q: 'q_626e124735' }, { limit: 20, offset: 0 });
  assert.equal(b.items[0].id, 'q_626e124735');
  console.log('题型纠正、30 个种子组卷、关键词与题号搜索通过');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
