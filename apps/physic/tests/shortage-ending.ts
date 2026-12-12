import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildPaper } from '../src/lib/paper';
import type { Q } from '../src/lib/types';
const bank = (JSON.parse(readFileSync('public/data/questions.json', 'utf8')) as Q[]).map(q => q.type === '实验探究' && q.difficulty >= 5 ? { ...q, stem: '根据表格数据设计实验方案。（1）读数_____。（2）读数_____。（3）读数_____。（4）读数_____。（5）读数_____。', subs: 5 } : q);
globalThis.fetch = (async (url: RequestInfo | URL) => String(url).endsWith('questions-manifest.json') ? ({ok:false,status:404}) : ({ ok: true, status:200, json: async () => bank })) as unknown as typeof fetch;
buildPaper({ preset: 'zhongkao', grade: '九上', seed: 19 }).then(p => {
  assert(!p.sections.some(s => s.title.includes('综合实验')));
  assert(p.report.gaps.some(g => g.includes('末两空')));
  assert.equal(p.report.ok, false);
  console.log('末两空线索不足：明确缺口且不凑数');
}).catch(e => { console.error(e); process.exitCode = 1; });
