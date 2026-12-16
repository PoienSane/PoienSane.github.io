import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const overrides = JSON.parse(await readFile(resolve(root, 'scripts/example-translation-overrides.json'), 'utf8'));
const apply = process.argv.includes('--apply');
const datasets = new Map();
for (const name of ['words', 'phrases']) datasets.set(name, JSON.parse(await readFile(resolve(root, `src/data/${name}.json`), 'utf8')));
let changed = 0;
const changedDatasets = new Set();
for (const item of overrides) {
  const rows = datasets.get(item.dataset);
  const row = rows?.[item.id - 1];
  const example = row?.ex?.[item.exampleIndex];
  if (!row || row.id !== item.id || example?.en !== item.en) throw new Error(`Translation override source no longer matches: ${item.dataset} #${item.id} example ${item.exampleIndex + 1}`);
  if (example.zh !== item.zh) {
    if (!apply) throw new Error(`Curated translation not applied: ${item.dataset} #${item.id} example ${item.exampleIndex + 1}; rerun with --apply`);
    example.zh = item.zh;
    changed++;
    changedDatasets.add(item.dataset);
  }
}
if (apply && changed) {
  for (const name of changedDatasets) await writeFile(resolve(root, `src/data/${name}.json`), JSON.stringify(datasets.get(name)));
}
console.log(`${changed ? `Applied ${changed}` : `Verified ${overrides.length}`} curated example translation overrides${apply ? '.' : ' (run with --apply to write them).'}`);
