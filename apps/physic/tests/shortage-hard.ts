import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildPaper } from '../src/lib/paper';
import type { Q } from '../src/lib/types';
const bank = (JSON.parse(readFileSync('public/data/questions.json', 'utf8')) as Q[])
  .filter(q => !(q.type === '实验探究' && q.difficulty >= 5));
globalThis.fetch = (async (url: RequestInfo | URL) => String(url).endsWith('questions-manifest.json') ? ({ok:false,status:404}) : ({ ok: true, status:200, json: async () => bank })) as unknown as typeof fetch;
buildPaper({ preset: 'zhongkao', grade: '九上', seed: 19 }).then(p => {
  assert.equal(p.meta.total, 72);
  assert(!p.sections.some(s => s.title.includes('综合实验')));
  assert(p.report.gaps.some(g => g.includes('综合实验') && g.includes('任务信号')));
  assert.equal(p.report.ok, false);
  console.log('高难实验候选不足：不以简单题凑数');
}).catch(e => { console.error(e); process.exitCode = 1; });
