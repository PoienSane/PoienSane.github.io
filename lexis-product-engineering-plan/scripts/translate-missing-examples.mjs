import { createHash } from 'node:crypto';
import { readFile, writeFile, copyFile, mkdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

// Reproducible, offline-at-inference English→Chinese translations using Mozilla's
// MPL-2.0 Firefox Translations model (Bergamot). npm is only used to fetch the
// published model once; no translation API receives the vocabulary or sentences.
const MODEL_PACKAGE = '@langle/mt-en-zh@2026.1125.0';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const checkpointPath = join(root, 'data-src', '.translation-progress.json');
const args = process.argv.slice(2);
const limitArg = args.find((arg) => arg.startsWith('--limit='));
const limit = limitArg ? Number(limitArg.slice('--limit='.length)) : Infinity;
const apply = args.includes('--apply');
if (limitArg && (!Number.isInteger(limit) || limit < 1)) throw new Error('--limit must be a positive integer');

const files = ['words', 'phrases'];
const data = Object.fromEntries(await Promise.all(files.map(async (name) => [name, JSON.parse(await readFile(join(root, 'src/data', `${name}.json`), 'utf8'))])));
const tasks = [];
for (const name of files) for (let ri = 0; ri < data[name].length; ri++) {
  for (let ei = 0; ei < (data[name][ri].ex || []).length; ei++) {
    const example = data[name][ri].ex[ei];
    if (!example.zh?.trim()) {
      if (!example.en?.trim()) throw new Error(`Cannot translate blank English example: ${name} #${data[name][ri].id} example ${ei + 1}`);
      tasks.push({ name, ri, ei, en: example.en.trim(), key: `${name}:${ri}:${ei}` });
    }
  }
}
const selected = tasks.slice(0, limit);
if (!selected.length) {
  console.log('Every example already has a Chinese translation.');
  process.exit(0);
}

const progress = await readFile(checkpointPath, 'utf8').then(JSON.parse).catch(() => ({}));
const pending = selected.filter(({ key, en }) => !progress[key] || progress[key].en !== en);
console.log(`Missing Chinese: ${tasks.length}; to translate in this run: ${pending.length}; ${apply ? 'will apply' : 'preview only'}${Number.isFinite(limit) ? ` (limit ${limit})` : ''}.`);

const require = createRequire(import.meta.url);
const translatorJs = require.resolve('@browsermt/bergamot-translator/translator.js');
const installedPackage = dirname(translatorJs);
const runtime = join(tmpdir(), 'lexis-bergamot-node-runtime');
const workerDir = join(runtime, 'worker');
await mkdir(workerDir, { recursive: true });
await Promise.all(['translator-worker.js', 'bergamot-translator-worker.js', 'bergamot-translator-worker.wasm'].map((file) => copyFile(join(installedPackage, 'worker', file), join(workerDir, file))));
// 0.4.9's Node worker shim uses CommonJS require() although the package is ESM.
// Give only the worker its own CommonJS package scope; the translator remains ESM.
await writeFile(join(runtime, 'package.json'), '{"type":"commonjs"}');
const translatorModule = join(runtime, 'translator.mjs');
await copyFile(translatorJs, translatorModule);
const { BatchTranslator, TranslatorBacking } = await import(`file://${translatorModule}`);

const modelDir = join(tmpdir(), 'lexis-mt-en-zh-2026.1125.0');
const packed = spawnSync('npm', ['pack', MODEL_PACKAGE, '--pack-destination', tmpdir(), '--silent'], { encoding: 'utf8' });
if (packed.status !== 0) throw new Error(`npm pack failed: ${packed.stderr || packed.stdout}`);
const tarball = join(tmpdir(), packed.stdout.trim().split(/\r?\n/).at(-1));
await rm(modelDir, { recursive: true, force: true });
await mkdir(modelDir, { recursive: true });
const unpack = spawnSync('tar', ['-xzf', tarball, '-C', modelDir, '--strip-components=1'], { encoding: 'utf8' });
if (unpack.status !== 0) throw new Error(`Could not unpack model archive: ${unpack.stderr}`);
const manifest = JSON.parse(await readFile(join(modelDir, 'manifest.json'), 'utf8'));
const fileBuffer = async (filename, expected) => {
  const bytes = await readFile(join(modelDir, filename));
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== expected.size || sha !== expected.sha256) throw new Error(`Model integrity check failed: ${filename}`);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
};
const modelFiles = manifest.files;
const modelParts = await Promise.all(modelFiles.model.parts.map((part) => fileBuffer(part.path, part)));
const model = Buffer.concat(modelParts.map((part) => Buffer.from(part)));
if (model.length !== modelFiles.model.size || createHash('sha256').update(model).digest('hex') !== modelFiles.model.sha256) throw new Error('Joined model integrity check failed');
const modelBuffer = model.buffer.slice(model.byteOffset, model.byteOffset + model.byteLength);
const [shortlist, srcvocab, trgvocab] = await Promise.all([
  fileBuffer(modelFiles.lex.parts[0].path, modelFiles.lex.parts[0]),
  fileBuffer(modelFiles.srcvocab.parts[0].path, modelFiles.srcvocab.parts[0]),
  fileBuffer(modelFiles.trgvocab.parts[0].path, modelFiles.trgvocab.parts[0]),
]);
class LocalModelBacking extends TranslatorBacking {
  async loadModelRegistery() { return [{ from: 'en', to: 'zh' }]; }
  async loadTranslationModel() { return { model: modelBuffer, shortlist, vocabs: [srcvocab, trgvocab] }; }
}
const translator = new BatchTranslator({ workers: 1, batchSize: 32 }, new LocalModelBacking({}));
const isChinese = (text) => /[\u3400-\u9fff]/u.test(text);
let done = 0;
try {
  for (let start = 0; start < pending.length; start += 96) {
    const batch = pending.slice(start, start + 96);
    const results = await Promise.all(batch.map(async (task) => {
      let lastError;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = (await translator.translate({ from: 'en', to: 'zh', text: task.en })).target.text.trim();
          if (!result || !isChinese(result)) throw new Error(`Translation did not yield Chinese for ${task.key}: ${result}`);
          return { ...task, zh: result };
        } catch (error) { lastError = error; }
      }
      throw lastError;
    }));
    for (const { key, en, zh } of results) progress[key] = { en, zh };
    await writeFile(checkpointPath, JSON.stringify(progress));
    done += results.length;
    if (done % 480 < results.length || done === pending.length) console.log(`Translated ${done}/${pending.length} in this run (${Object.keys(progress).length}/${tasks.length} checkpointed).`);
  }
} finally {
  translator.delete();
}

const translated = selected.filter(({ key, en }) => progress[key]?.en === en && progress[key]?.zh);
if (translated.length !== selected.length) throw new Error(`Only ${translated.length}/${selected.length} selected examples have validated translations; source data was not written.`);
for (const { key, en } of translated.slice(0, 8)) console.log(`${key}: ${en}\n  ${progress[key].zh}`);
if (apply) {
  for (const { name, ri, ei, key, en } of selected) {
    if (data[name][ri].ex[ei].en.trim() !== en) throw new Error(`Source changed while translating: ${key}`);
    data[name][ri].ex[ei].zh = progress[key].zh;
  }
  for (const name of files) await writeFile(join(root, 'src/data', `${name}.json`), JSON.stringify(data[name]));
  await rm(checkpointPath, { force: true });
  console.log(`Applied ${translated.length} verified machine translations to words.json and phrases.json.`);
} else {
  console.log('Preview only: run with --apply to write these translations into the dataset.');
}
