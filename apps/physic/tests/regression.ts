import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildPaper } from '../src/lib/paper';
import { experimentSignals, endingBlankSignals } from '../src/lib/challenge';
import { listQuestions } from '../src/lib/data';
import { apiGet } from '../src/lib/api';
import type { PaperResult } from '../src/lib/types';
import type { Q } from '../src/lib/types';
const bank = JSON.parse(readFileSync('public/data/questions.json', 'utf8')) as Q[];
globalThis.fetch = (async (url: RequestInfo | URL) => String(url).endsWith('questions-manifest.json') ? ({ok:false,status:404}) : ({ ok: true, status:200, json: async () => bank })) as unknown as typeof fetch;
async function main() {
  const q = bank.find(q => q.id === 'q_626e124735')!;
  assert.equal(q.type, '实验探究'); assert.equal(q.options.length, 0);
  assert.match(q.stem, /（3）/); assert.match(q.stem, /（4）/); assert.match(q.stem, /<table>/);
  assert.match(q.answer, /0.28/);
  let signalSum = 0, signalCount = 0;
  for (const seed of [...Array.from({length: 30}, (_, i) => i), 1145141919810]) {
    const p = await buildPaper({ preset: 'zhongkao', grade: '九上', seed });
    const choices = p.sections[0].items;
    assert.equal(choices.length, 12);
    assert.deepEqual(p.sections.map(s => s.items.length), [12, 2, 3, 2, 2]);
    assert.equal(p.meta.total, 100);
    if (p.sections.some(s => s.items.some(i => i.q.stem.includes('img-ph')))) assert(p.report.gaps.some(g => g.includes('缺图')));
    const [_, drawings, blanks, calculations, experiments] = p.sections;
    assert(drawings.items.every(i => i.q.subs <= 1 && !/[①②③④⑤⑴⑵⑶]|[（(][1-9][）)]/.test(i.q.stem.replace(/<[^>]*>/g, ''))));
    assert.equal(blanks.type, '实验填空');
    assert(!blanks.groups);
    assert(blanks.items.every(i => (i.blanks ?? 0) >= 5));
    assert.equal(blanks.blanks, blanks.items.reduce((n, i) => n + (i.blanks ?? 0), 0));
    assert(blanks.items.every(i => i.q.type === '实验探究' && i.q.difficulty < 5 && i.q.subs >= 2 && (i.q.stem.replace(/<[^>]*>/g, '').match(/_{2,}|＿{2,}/g) ?? []).length >= 5));
    assert(calculations.items.every(i => i.q.type === '计算' && i.q.subs >= 2));
    assert(experiments.items.every(i => experimentSignals(i.q).length >= 2));
    assert(experiments.items.every(i => endingBlankSignals(i.q).some(b => b.signals.length > 0)));
    for (const item of experiments.items) { signalSum += experimentSignals(item.q).length; signalCount++; }
    assert(experiments.items.every(i => i.q.type === '实验探究' && i.q.difficulty === 5 && i.q.subs >= 3 && (i.q.stem.replace(/<[^>]*>/g, '').match(/_{2,}|＿{2,}/g) ?? []).length >= 5));
    assert.equal(new Set(p.sections.flatMap(s => s.items.map(i => i.q.id))).size, 21);
    assert(choices.every(i => i.q.type === '单选' && i.q.options.length === 4 && /^[A-D]$/.test(i.q.choice_key ?? '') && !i.q.options.some(o => /[（(][2-9][）)]/.test(o.html))));
  }
  assert(signalSum / signalCount >= 3);
  console.log(`综合实验任务线索平均 ${(signalSum / signalCount).toFixed(2)} 类（仅规则指标）`);
  for (const preset of ['unit', 'mid', 'final']) {
    const params = { preset, grade: '八上', unit: '声现象', seed: 88 };
    const first = await buildPaper(params);
    const second = await buildPaper(params);
    assert.deepEqual(first, second);
    assert.deepEqual(first.sections.map(s => s.items.length), [12, 2, 3, 2, 2]);
    assert.equal(first.meta.total, preset === 'unit' ? 50 : 100);
    assert(first.sections[2].items.every(i => i.q.type === '实验探究' && (i.q.stem.replace(/<[^>]*>/g, '').match(/_{2,}|＿{2,}/g) ?? []).length >= 5));
    if (preset === 'unit') assert(first.report.gaps.some(g => g.includes('扩大到')));
  }
  const direct = await buildPaper({ preset: 'zhongkao', grade: '九上', seed: 1145141919810 });
  const viaApi = await apiGet('/api/paper?preset=zhongkao&grade=九上&seed=1145141919810') as PaperResult;
  assert.deepEqual(viaApi, direct);
  const a = await listQuestions({ q: '小灯泡 滑动变阻器' }, { limit: 20, offset: 0 });
  assert(a.total > 0);
  const scoped = await listQuestions({ q: '小灯泡 滑动变阻器', ids: ['q_626e124735'] }, { limit: 20, offset: 0 });
  assert.equal(scoped.total, 1);
  const many = bank.slice(0, 400).map(q => q.id);
  assert.equal((await listQuestions({ ids: many }, { limit: 20, offset: 0 })).total, 400);
  assert.equal((await listQuestions({ excludeIds: many }, { limit: 20, offset: 0 })).total, bank.length - 400);
  const close = await listQuestions({ q: '利用图甲测小灯泡的电压', ids: ['q_626e124735'] }, { limit: 20, offset: 0 });
  assert.equal(close.searchMode, 'approximate'); assert.equal(close.items[0].id, 'q_626e124735');
  const exact = await listQuestions({ q: '利用图甲测小灯泡的电阻', ids: ['q_626e124735'] }, { limit: 20, offset: 0 });
  assert.equal(exact.searchMode, 'exact');
  assert((await listQuestions({ q: '电压表' }, { limit: 20, offset: 0 })).total > 0);
  const b = await listQuestions({ q: 'q_626e124735' }, { limit: 20, offset: 0 });
  assert.equal(b.items[0].id, 'q_626e124735');
  console.log('题型纠正、30 个种子及指定长种子组卷、关键词与题号搜索通过');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
