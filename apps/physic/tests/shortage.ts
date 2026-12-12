import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { buildPaper } from '../src/lib/paper';
import type { Q } from '../src/lib/types';
// 人工移除整类候选，确认缺题时不把分数挪给其他题。
const bank = (JSON.parse(readFileSync('public/data/questions.json', 'utf8')) as Q[]).filter(q => q.type !== '作图');
globalThis.fetch = (async (url: RequestInfo | URL) => String(url).endsWith('questions-manifest.json') ? ({ok:false,status:404}) : ({ ok: true, status:200, json: async () => bank })) as unknown as typeof fetch;
buildPaper({ preset: 'zhongkao', grade: '九上', seed: 23 }).then(p => {
  assert.equal(p.meta.total, 96);
  assert(!p.sections.some(s => s.type === '作图'));
  assert(p.report.gaps.some(g => g.includes('作图题')));
  assert.equal(p.report.ok, false);
  console.log('候选不足：明确缺口，满分不虚增');
}).catch(e => { console.error(e); process.exitCode = 1; });
