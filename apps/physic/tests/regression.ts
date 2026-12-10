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
    assert(choices.length > 0);
    assert(choices.every(i => i.q.type === '单选' && i.q.options.length === 4 && /^[A-D]$/.test(i.q.choice_key ?? '') && !i.q.options.some(o => /[（(][2-9][）)]/.test(o.html))));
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
