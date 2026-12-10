// 组卷验收：对运行中的服务(默认 http://localhost:3000)批量组卷，统计蓝图符合度/重复率/难度均值/缺口。
// 用法: node scripts/paper-qa.mjs [base] [份数=20]
import fs from 'node:fs';
const BASE = process.argv[2] || 'http://localhost:3000';
const N = Number(process.argv[3] || 20);
const units = JSON.parse(fs.readFileSync('data/unit_mapping.json', 'utf8'));
const GR = ['八上', '八下', '九上', '九下'];
const agg = {};
async function run(key, preset, grade, unit) {
  const a = (agg[key] ||= { n: 0, ok: 0, dup: 0, diff: 0, gaps: {}, total_ok: 0, easy: 0, mid: 0, hard: 0 });
  for (let s = 1; s <= N; s++) {
    const r = await fetch(`${BASE}/api/paper?preset=${preset}&grade=${encodeURIComponent(grade)}&unit=${encodeURIComponent(unit || '')}&seed=${s * 7919}`).then((x) => x.json());
    a.n++; if (r.report.ok) a.ok++; a.dup += r.report.duplicates; a.diff += r.report.avgDifficulty;
    for (const g of r.report.gaps) { const k = g.replace(/第\d+题/, ''); a.gaps[k] = (a.gaps[k] || 0) + 1; }
    const m = /实际 (\d+):(\d+):(\d+)/.exec(r.report.blueprint); if (m) { a.easy += +m[1]; a.mid += +m[2]; a.hard += +m[3]; }
  }
}
await run('中考模拟(全范围)', 'zhongkao', '九上');
for (const g of GR) {
  await run(`${g} 期中`, 'mid', g);
  await run(`${g} 期末`, 'final', g);
  for (const u of units.filter((x) => x.hy.grade === g)) await run(`${g} 单元测·${u.name}`, 'unit', g, u.name);
}
const rows = Object.entries(agg).map(([k, a]) => ({ 试卷: k, 份数: a.n, 蓝图达标: a.ok, 重复题: a.dup, 平均难度: +(a.diff / a.n).toFixed(2), 难度分值比_易中难: [a.easy, a.mid, a.hard].map((x) => Math.round(x / a.n)).join(':'), 缺口: a.gaps }));
fs.writeFileSync('data/reports/paper_qa.json', JSON.stringify(rows, null, 1));
console.log('papers', rows.reduce((a, r) => a + r.份数, 0), 'ok', rows.reduce((a, r) => a + r.蓝图达标, 0), 'dup', rows.reduce((a, r) => a + r.重复题, 0));
