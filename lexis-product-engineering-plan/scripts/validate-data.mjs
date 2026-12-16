import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => JSON.parse(readFileSync(resolve(root, 'src/data', name), 'utf8'));
const words = read('words.json');
const phrases = read('phrases.json');
const lock = read('lock.json');
const overrides = JSON.parse(readFileSync(resolve(root, 'scripts/example-translation-overrides.json'), 'utf8'));
const fail = (message) => { console.error(`Lexis data validation failed: ${message}`); process.exitCode = 1; };
for (const item of overrides) {
  const rows = item.dataset === 'words' ? words : item.dataset === 'phrases' ? phrases : [];
  const row = rows[item.id - 1]; const example = row?.ex?.[item.exampleIndex];
  if (!row || row.id !== item.id || example?.en !== item.en || example?.zh !== item.zh) fail(`curated translation mismatch: ${item.dataset} #${item.id} example ${item.exampleIndex + 1}`);
}
let wordExamples = 0; let phraseExamples = 0;
const hasChinese = (text) => /[\u3400-\u9fff]/u.test(text);

if (words.length !== 6000 || lock.words !== 6000) fail(`expected 6,000 words; found ${words.length} (lock ${lock.words})`);
if (phrases.length !== 2400 || lock.phrases !== 2400) fail(`expected 2,400 phrases; found ${phrases.length} (lock ${lock.phrases})`);
if (lock.units !== 120) fail(`expected 120 locked units; found ${lock.units}`);
for (const [name, rows] of [['word', words], ['phrase', phrases]]) {
  const ids = new Set(); const labels = new Set();
  rows.forEach((row, i) => {
    if (row.id !== i + 1 || ids.has(row.id)) fail(`${name} IDs must be unique and continuous (row ${i + 1})`);
    ids.add(row.id);
    const label = (row.w || row.p || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!label || labels.has(label)) fail(`${name} headwords/phrases must be nonempty and unique (ID ${row.id})`);
    labels.add(label);
  });
}
const wordUnits = Array(121).fill(0); const phraseUnits = Array(121).fill(0); const anchoredUnits = Array(121).fill(0); const freeUnits = Array(121).fill(0);
for (const w of words) {
  if (w.unit < 1 || w.unit > 120) fail(`word ${w.id} has invalid unit ${w.unit}`);
  else wordUnits[w.unit]++;
}
for (const p of phrases) {
  if (p.unit < 1 || p.unit > 120) fail(`phrase ${p.id} has invalid unit ${p.unit}`);
  else { phraseUnits[p.unit]++; if (p.k === 'a') anchoredUnits[p.unit]++; else freeUnits[p.unit]++; }
  for (const id of [...(p.anc || []), ...(p.rel || [])]) if (!words[id - 1] || words[id - 1].id !== id) fail(`phrase ${p.id} has invalid word anchor ${id}`);
  for (const ex of p.ex || []) {
    phraseExamples++;
    if (typeof ex.en !== 'string' || typeof ex.zh !== 'string') fail(`phrase ${p.id} has malformed example text`);
    else if (!ex.en.trim() || !ex.zh.trim() || !hasChinese(ex.zh)) fail(`phrase ${p.id} has an untranslated or blank example`);
  }
}
for (const w of words) for (const ex of w.ex || []) {
  wordExamples++;
  if (typeof ex.en !== 'string' || typeof ex.zh !== 'string') fail(`word ${w.id} has malformed example text`);
  else if (!ex.en.trim() || !ex.zh.trim() || !hasChinese(ex.zh)) fail(`word ${w.id} has an untranslated or blank example`);
}
if (wordExamples !== 12000) fail(`expected 12,000 word examples, found ${wordExamples}`);
if (phraseExamples !== 2396) fail(`expected 2,396 phrase examples, found ${phraseExamples}`);
for (let unit = 1; unit <= 120; unit++) {
  if (wordUnits[unit] !== 50) fail(`unit ${unit} has ${wordUnits[unit]} words, expected 50`);
  if (phraseUnits[unit] !== 20) fail(`unit ${unit} has ${phraseUnits[unit]} phrases, expected 20`);
  if (anchoredUnits[unit] !== 14 || freeUnits[unit] !== 6) fail(`unit ${unit} phrase split is ${anchoredUnits[unit]} anchored / ${freeUnits[unit]} free, expected 14 / 6`);
}
const hash = createHash('sha256').update(`${words.map((w) => w.w).join('|')}#${phrases.map((p) => p.p).join('|')}`).digest('hex').slice(0, 16);
if (hash !== lock.hash) fail(`headword lock mismatch: ${hash} != ${lock.hash}`);
if (!process.exitCode) console.log(`Lexis data OK: ${words.length} words, ${phrases.length} phrases, ${lock.units} units; lock ${hash}.`);
