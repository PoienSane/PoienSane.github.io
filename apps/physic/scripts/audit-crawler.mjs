// Read-only audit of physics-crawler's export. Never modifies the existing question bank.
// Usage: node scripts/audit-crawler.mjs /absolute/path/to/physics-crawler/output [report.json]
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import katex from 'katex';

const root = path.resolve(process.argv[2] || '../../physics-crawler/output');
const input = path.join(root, 'all_questions.jsonl');
if (!fs.existsSync(input)) throw new Error(`找不到题库文件: ${input}`);
const report = { input, total: 0, type: {}, flags: {}, affected: {}, examples: {} };
const ids = new Set(), fileCache = new Map();
function flag(kind, id, detail) {
  report.flags[kind] = (report.flags[kind] || 0) + 1;
  (report.examples[kind] ||= []);
  if (report.examples[kind].length < 8) report.examples[kind].push({ id, detail });
  affected.add(kind);
}
let affected;
function validateImage(rel, url) {
  if (!/^images\/[0-9a-f]{2}\/[0-9a-f]{40}\.(?:png|jpe?g|gif|webp|bmp|svg)$/i.test(rel)) return 'invalid_path';
  const name = path.basename(rel).split('.')[0];
  if (rel.slice(7, 9) !== name.slice(0, 2) || (url && crypto.createHash('sha1').update(url).digest('hex') !== name)) return 'url_hash_mismatch';
  if (fileCache.has(rel)) return fileCache.get(rel);
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) { fileCache.set(rel, 'missing_file'); return 'missing_file'; }
  const b = fs.readFileSync(file); const ext = path.extname(rel).toLowerCase();
  let ok = ext === '.png' ? b.length >= 24 && b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && b.readUInt32BE(16) > 0 && b.readUInt32BE(20) > 0
    : /^\.jpe?g$/.test(ext) ? b.length > 3 && b[0] === 255 && b[1] === 216 && b[b.length-2] === 255 && b[b.length-1] === 217
    : ext === '.gif' ? /^GIF8[79]a$/.test(b.subarray(0, 6).toString())
    : ext === '.webp' ? b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
    : ext === '.bmp' ? b.toString('ascii', 0, 2) === 'BM' : false;
  const knownOther = (b.subarray(0, 6).toString() === 'GIF87a' || b.subarray(0, 6).toString() === 'GIF89a' || (b[0] === 255 && b[1] === 216) || b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) || (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'));
  const result = ok ? null : knownOther ? 'image_extension_mismatch' : 'invalid_or_unsupported_image'; fileCache.set(rel, result); return result;
}
const lines = readline.createInterface({ input: fs.createReadStream(input), crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  const q = JSON.parse(line); report.total++; affected = new Set();
  if (!q.id || ids.has(q.id)) flag('duplicate_or_missing_id', q.id, ''); ids.add(q.id);
  report.type[q.type || '(无)'] = (report.type[q.type || '(无)'] || 0) + 1;
  if (!q.source) flag('missing_source', q.id, '');
  if (!q.stem) flag('missing_stem', q.id, '');
  if (!q.answer && !q.analysis) flag('missing_answer_analysis', q.id, '');
  if (q.formulaFailed) flag('crawler_formula_fallback', q.id, q.formulaFailed);
  if (q.type === '选择题' && (!Array.isArray(q.options) || q.options.length < 3)) flag('choice_without_three_options', q.id, q.options?.length || 0);
  const imageMap = new Map((q.images || []).filter(i => i.local).map(i => [i.local, i.url]));
  const originalImages = new Set((q.images || []).map(i => i.url));
  for (const im of q.images || []) {
    if (!im.local) flag('unlocalized_image', q.id, im.url);
    else { const bad = validateImage(im.local, im.url); if (bad) flag(bad, q.id, im.local); }
  }
  for (const [field, html] of [['stem', q.stem], ['answer', q.answer], ['analysis', q.analysis], ...(q.options || []).map((o, i) => [`option${i}`, o.html])]) {
    if (!html) continue;
    const $ = cheerio.load(`<div id="audit-root">${html}</div>`);
    $('#audit-root img').each((_, el) => { const src = $(el).attr('src') || ''; if (!imageMap.has(src)) flag(originalImages.has(src) ? 'image_tag_uses_original_url' : 'image_tag_not_in_manifest', q.id, `${field}: ${src}`); });
    $('#audit-root').contents().each(function walk() {
      if (this.type === 'text') {
        const text = this.data || '';
        // The crawler emits single-dollar inline math. Check balance and KaTeX syntax.
        const pieces = text.split(/(?<!\\)\$/);
        if (pieces.length % 2 === 0) flag('unpaired_dollar', q.id, field);
        for (let i = 1; i < pieces.length; i += 2) try { katex.renderToString(pieces[i], { throwOnError: true, strict: 'ignore' }); } catch { flag('invalid_katex', q.id, `${field}: ${pieces[i].slice(0, 100)}`); }
      } else if (this.children) for (const child of this.children) walk.call(child);
    });
  }
  for (const key of affected) report.affected[key] = (report.affected[key] || 0) + 1;
}
report.uniqueLocalImagesChecked = fileCache.size;
const json = JSON.stringify(report, null, 2);
if (process.argv[3]) fs.writeFileSync(process.argv[3], json + '\n');
console.log(json);
