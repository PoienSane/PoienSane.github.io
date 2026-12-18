// Lexis 回归测试(静态断言,无需 DOM):覆盖本次三项修复,防止回退。
// 运行:npm run test:fixes(已并入 npm test 与 CI)。
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const engine = read('src/lib/engine.ts');
const data = read('src/lib/data.ts');
const session = read('src/ui/Session.tsx');
const pages1 = read('src/ui/pages1.tsx');
const settings = read('src/ui/Settings.tsx');
const app = read('src/App.tsx');
const manifest = JSON.parse(read('public/manifest.webmanifest'));

let failed = 0;
const check = (name, ok, detail = '') => {
  if (ok) console.log(`  ✓ ${name}`);
  else { console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); failed++; }
};

console.log('Lexis fixes:');

// --- 1. 每日复习量 ---
check('buildReview 默认使用 dailyReview 配额', /export function buildReview\(limit\?: number/.test(engine) && /limit \?\? cap/.test(engine));
check('buildReview 不再写死 30 题', !/export function buildReview\(limit = 30/.test(engine));
check('runAction review 不再钳到 40', !/buildReview\(Math\.min\(40/.test(pages1) && /buildReview\(\)/.test(pages1));
check('nextAction 显示本轮配额而非 40', !/Math\.min\(crit, 40\)/.test(engine) && /dailyReview/.test(engine));
check('buildFromKeys 不再钳到 40', !/buildReview\(40/.test(engine));
check('复习配额设置已移到常用区', /D\('review', '学习与计划'/.test(settings) && !/D\('review', '高级'/.test(settings));
check('小结提供续练入口', /remainingDue/.test(session) && /继续复习/.test(session));

// --- 2. 同义题中文泄露 ---
const synonymBlock = engine.slice(engine.indexOf("if (qt === 'synonym')"), engine.indexOf("if (qt === 'morph')"));
check('synonym 题干不标目标词中文', !/sub: w\.zh/.test(synonymBlock), 'synonym 分支仍含 sub: w.zh');
check('synonym 选项不带中文释义', !/sub:/.test(synonymBlock.replace(/sub: w\.p/, '')), 'synonym 选项仍带 sub');
check('synonym 不借用目标词中文冒充释义', !/\|\| w\.zh/.test(synonymBlock));
check('Session 不在选项内渲染同义释义', !/释义 · \{o\.sub\}/.test(session));
check('反馈近义词释义查词库而非回退目标词', /词库外近义词/.test(session) && !/o\.ok\)\?\.sub \|\| w\.zh/.test(session));
const clozeBlock = engine.slice(engine.indexOf("if (qt === 'cloze' && ex)"), engine.indexOf("if (qt === 'synonym')"));
check('cloze 不标目标词中文', !/sub: w\.zh/.test(clozeBlock));

// --- 3. 算法与 bug ---
check('classic 调度 S>60 不回落', /if \(idx < 0\) idx = L\.length - 1/.test(engine));
check('复习打散用 Fisher-Yates', /for \(let i = picked\.length - 1/.test(engine) && !/picked\.sort\(\(\) => rnd\(\) - 0\.5\)/.test(engine));
check('体检打散用 Fisher-Yates', !/tasks\.sort\(\(\) => rnd\(\) - 0\.5\)/.test(engine));
check('拼写干扰不全量排序 6000 词', !/WORDS\.filter\(\(c\) => c\.id !== w\.id/.test(data) && /Math\.abs\(c\.w\.length - w\.w\.length\) <= 3/.test(data));
check('pos:adv 不误判形容词', /posMap/.test(engine));
check('返回栈有上限', /hist\.length > 50/.test(app));
check('自评产出不重复加维度', !/x\.dims\[2\] = Math\.min\(1, x\.dims\[2\] \+ \(good/.test(session));

// --- 4. 便携性(PWA) ---
check('manifest 含 192/512 PNG 图标', manifest.icons.some((i) => i.sizes === '192x192') && manifest.icons.some((i) => i.sizes === '512x512'));
check('manifest 含 scope', manifest.scope === './');

if (failed) { console.error(`\nLexis fixes FAILED: ${failed} 项`); process.exit(1); }
console.log('\nLexis fixes OK.');
