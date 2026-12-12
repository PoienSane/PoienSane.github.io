import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildPaper } from '../src/lib/paper';
import type { Q } from '../src/lib/types';
// 普通实验大题被全部移除，综合实验候选仍保留：不能用不合格填空或高难实验滥竽充数。
const bank = (JSON.parse(readFileSync('public/data/questions.json', 'utf8')) as Q[])
  .filter(q => q.type !== '实验探究' || q.difficulty >= 5);
globalThis.fetch = (async (url: RequestInfo | URL) => String(url).endsWith('questions-manifest.json') ? ({ok:false,status:404}) : ({ ok: true, status:200, json: async () => bank })) as unknown as typeof fetch;
buildPaper({ preset: 'zhongkao', grade: '九上', seed: 1145141919810 }).then(p => {
  assert.equal(p.meta.total, 88);
  assert(!p.sections.some(s => s.type === '实验填空'));
  assert.equal(p.sections.find(s => s.title.includes('综合实验'))?.items.length, 2);
  assert(p.report.gaps.some(g => g.includes('实验填空题') && g.includes('无可用候选')));
  assert.equal(p.report.ok, false);
  console.log('实验填空候选不足：明确缺口且不以其他题型凑数');
}).catch(e => { console.error(e); process.exitCode = 1; });
