// Staging importer for physics-crawler JSONL. No network, no changes to the live bank.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import katex from 'katex';
import { validateBmp24 } from './bmp-validation.mjs';
import { reviewedFormula } from './crawler-formula-review.mjs';
import { normalizeHtml, recordMathEdits, mathIssues } from './math-normalize.mjs';
import { UNITS, TOPICS, METHODS, SCENES } from './taxonomy.mjs';

const reviewedChoices = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./crawler-reviewed-choices.json', import.meta.url)), 'utf8'));
const knownIssues = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./crawler-known-issues.json', import.meta.url)), 'utf8'));
const reviewedTypes = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./crawler-reviewed-types.json', import.meta.url)), 'utf8'));
const sha = (algorithm, x) => crypto.createHash(algorithm).update(x).digest('hex');

// A manual type correction is only valid for the exact source record inspected.
export function reviewedQuestionType(q, reviews = reviewedTypes) {
  const review = reviews[q.id];
  if (!review) return { type: q.type, stale: false, corrected: false };
  const valid = ['填空题', '实验探究题', '作图题', '综合分析题'].includes(review.type) &&
    review.fingerprint === sha('sha256', JSON.stringify(q));
  return valid ? { type: review.type, stale: false, corrected: true } :
    { type: q.type, stale: true, corrected: false };
}
const clean = html => cheerio.load(html || '', null, false).text().replace(/\s+/g, ' ').trim();

// Some source records label an entire multipart exercise as a choice question
// merely because one internal sub-question has A-D options. Keep the whole item
// together and route it away from single-choice papers when it has several
// numbered parts and multiple answer blanks. This is a conservative triage rule;
// its output remains flagged for human type confirmation.
export function inferCompositeChoiceType(q) {
  if (q?.type !== '选择题' || (q.options || []).length) return null;
  const text = (q.stem || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim()
    .split(/复制答案|考点分析|相关试题推荐|查看答案/)[0];
  const labels = [...text.matchAll(/(?:^|\s)([A-DＡ-Ｄ])[.．、:：]/g)]
    .map(match => match[1].normalize('NFKC')).join('');
  if (labels !== 'ABCD') return null;
  const subquestions = matchCount(/(?:[（(][1-9][）)]|⑴|⑵|⑶|⑷|⑸|⑹|⑺|⑻|⑼)/g, text);
  const blanks = matchCount(/_{3,}|＿{3,}/g, text);
  if (subquestions < 2 || blanks < 2) return null;
  return /实验|探究|测量/.test(text) ? '实验探究题' : '综合分析题';
}
function extractBlankAnswers(answer, expected) {
  if (!answer || !Number.isInteger(expected) || expected < 1 || expected > 20) return [];
  const plain = clean(answer);
  const matches = [...plain.matchAll(/(?:故)?(?:本题)?答案(?:为)?\s*[：:]\s*/g)];
  if (!matches.length) return [];
  const last = matches.at(-1);
  let value = plain.slice(last.index + last[0].length).split(/点评\s*[:：]?|考点|分析\s*[:：]?/)[0].trim();
  value = value.replace(/[。．.！!？?]+\s*$/, '').trim();
  if (!value || value.length > 180 || /(?:因为|所以|可得|因此|解得|计算得)/.test(value)) return [];
  const parts = value.split(/[；;、，,]/).map(x => x.trim().replace(/^[（(]|[）)]$/g, '').trim()).filter(Boolean);
  return parts.length === expected && parts.every(x => x.length <= 60) ? parts : [];
}
function matchCount(re, text) { re.lastIndex = 0; const n = [...text.matchAll(re)].length; re.lastIndex = 0; return n; }
function similarityHash(text) {
  const sig = text.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '');
  if (sig.length < 25) return '';
  const bits = new Int32Array(64);
  for (let i=0; i+3<=sig.length; i++) { const d=crypto.createHash('md5').update(sig.slice(i,i+3)).digest(); for(let b=0;b<64;b++) bits[b] += (d[b>>3] >> (b&7)) & 1 ? 1 : -1; }
  let lo=0, hi=0; for(let b=0;b<32;b++){if(bits[b]>0) lo |= 1<<b; if(bits[b+32]>0) hi |= 1<<b;}
  return (hi>>>0).toString(16).padStart(8,'0') + (lo>>>0).toString(16).padStart(8,'0');
}
const allowed = new Set(['p','br','div','span','b','strong','i','em','u','sub','sup','table','thead','tbody','tr','th','td','img','ol','ul','li']);
function imageFormat(b) {
  if (b.length >= 24 && b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && b.readUInt32BE(16) && b.readUInt32BE(20)) return 'png';
  if (b.length >= 10 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString())) return 'gif';
  if (b.length >= 4 && b[0] === 255 && b[1] === 216 && b[b.length - 2] === 255 && b[b.length - 1] === 217) return 'jpg';
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (b.length >= 26 && b.toString('ascii', 0, 2) === 'BM') return 'bmp';
  return null;
}
export function makeImageResolver(outputDir, imageDest) {
  const cache = new Map();
  return (entry) => {
    const { url, local } = entry || {};
    if (!url || !local || !/^images\/[0-9a-f]{2}\/[0-9a-f]{40}\.(?:png|jpe?g|gif|webp|bmp|svg)$/i.test(local)) return null;
    const digest = sha('sha1', url), name = path.basename(local).split('.')[0];
    if (name !== digest || local.slice(7,9) !== digest.slice(0,2)) return null;
    if (cache.has(local)) return cache.get(local);
    const file = path.join(outputDir, local);
    if (!fs.existsSync(file)) { cache.set(local, null); return null; }
    const bytes = fs.readFileSync(file), ext = imageFormat(bytes);
    if (!ext) { cache.set(local, null); return null; }
    // BMP may carry a plausible signature but have truncated scanlines.
    // Preserve valid images; reject anything we cannot fully verify.
    if (ext === 'bmp') { try { validateBmp24(bytes); } catch { cache.set(local, null); return null; } }
    const target = sha('sha256', bytes) + '.' + ext;
    if (imageDest) { fs.mkdirSync(imageDest, { recursive: true }); const fp = path.join(imageDest,target); if (!fs.existsSync(fp)) fs.writeFileSync(fp,bytes); }
    cache.set(local,target); return target;
  };
}

export function sanitizeHtml(html, manifest, resolve, flags) {
  const $ = cheerio.load(html || '', null, false);
  if ($('math,svg').length) flags.add('needs_review_unsupported_markup');
  $('script,style,iframe,object,embed,link,meta,form,input,button,svg,math').remove();
  $('*').each((_, node) => {
    const tag = node.tagName?.toLowerCase();
    if (!allowed.has(tag)) { $(node).replaceWith($(node).contents()); return; }
    if (tag === 'img') {
      const src = $(node).attr('src') || '';
      const candidates = manifest.filter(x => x.url === src || x.local === src);
      const names = [...new Set(candidates.map(resolve).filter(Boolean))];
      if (names.length !== 1 || candidates.length === 0 || candidates.some(x => !resolve(x))) {
        flags.add('needs_review_image'); $(node).replaceWith('<span class="img-ph">题图待核对</span>'); return;
      }
      const name = names[0];
      const size = {};
      for (const attr of ['width','height']) { const n = Number($(node).attr(attr)); if (Number.isInteger(n) && n >= 1 && n <= 4096) size[attr] = String(n); }
      // Original crawler marks small formula images explicitly; preserve that safe hint.
      if (($(node).attr('class') || '').split(/\s+/).includes('math-img')) size.class = 'math-img';
      node.attribs = { src: `/api/img/${name}`, alt: '题图', loading: 'lazy', ...size }; return;
    }
    if (tag === 'u' && !$(node).find('img').length && !$(node).text().trim()) { $(node).replaceWith('____'); return; }
    // Some source pages wrap a lone decimal point in <b>, producing a visibly
    // bold dot in thousands of numbers. Preserve the character, not that styling;
    // do not remove meaningful emphasis around words, numbers or expressions.
    if ((tag === 'b' || tag === 'strong') && $(node).children().length === 0 && /^[.．]$/.test($(node).text())) { $(node).replaceWith($(node).text()); return; }
    // Preserve table spans only; discard event handlers, styles and remote content.
    const attrs = {};
    if (tag === 'td' || tag === 'th') for (const attr of ['colspan','rowspan']) { const n = Number($(node).attr(attr)); if (Number.isInteger(n) && n > 1 && n <= 30) attrs[attr] = String(n); }
    node.attribs = attrs;
  });
  return $.root().html() || '';
}

// Match the delimiters used by the site auto-renderer in each text node.
// An incomplete delimiter remains visible and is flagged; never drop its text.
export function auditMath(html, flags) {
  const $ = cheerio.load(html || '', null, false);
  function check(node) {
    if (node.type !== 'text') { if (node.children) for (const child of node.children) check(child); return; }
    const value = node.data || '';
    const open = /(?<!\\)(\$\$|\$|\\\[|\\\()/g;
    let m;
    while ((m = open.exec(value))) {
      const left = m[0], right = left === '\\[' ? '\\]' : left === '\\(' ? '\\)' : left;
      let j = open.lastIndex, end = -1;
      while ((j = value.indexOf(right, j)) >= 0) {
        let slashes = 0; for (let k=j-1; k>=0 && value[k] === '\\'; k--) slashes++;
        if (slashes % 2 === 0) { end = j; break; } j += right.length;
      }
      if (end < 0) { flags.add('needs_review_formula_unbalanced'); break; }
      try { katex.renderToString(value.slice(open.lastIndex, end), { throwOnError:true, strict:'ignore', displayMode:left === '$$' || left === '\\[' }); }
      catch { flags.add('needs_review_formula_invalid'); }
      open.lastIndex = end + right.length;
    }
  }
  for (const node of $.root().contents().toArray()) check(node);
}

// Strict four-option tables only. Preserve each cell and image; reject merged
// cells, nested tables, ambiguous label/body pairs and trailing content.
export function splitTableChoice(html) {
  const $ = cheerio.load(html, null, false);
  const roots = $.root().contents().toArray().filter(n => n.type !== 'text' || n.data.trim());
  const table = roots.at(-1);
  if (!table || table.type !== 'tag' || table.tagName !== 'table' || $('table').length !== 1) return null;
  const rows = $(table).find('tr').toArray();
  const cells = [];
  for (const row of rows) {
    const rowCells = $(row).children('td,th').toArray();
    if (!rowCells.length) return null;
    for (const cell of rowCells) {
      if ($(cell).attr('rowspan') || $(cell).attr('colspan')) return null;
      cells.push({ node:cell, row });
    }
  }
  const options = [];
  if (cells.length === 4) {
    // A-D may be one per row, two per row, or all four on a row.
    for (let i = 0; i < 4; i++) {
      const contents = $(cells[i].node).html() || '';
      const match = /^\s*([A-DＡ-Ｄ])[.．、:：]\s*/.exec(contents);
      if (!match || match[1].normalize('NFKC') !== 'ABCD'[i]) return null;
      const body = contents.slice(match[0].length).trim();
      if (!clean(body) && !/<img\b/.test(body)) return null;
      options.push({ key:match[1].normalize('NFKC'), html:body });
    }
  } else if (cells.length === 8) {
    // Some sources put the option label and its image/text in adjacent cells.
    // Pair only cells on the same row and only when the label cell is empty otherwise.
    for (let i = 0; i < 4; i++) {
      const label = $(cells[2*i].node), body = $(cells[2*i+1].node);
      if (cells[2*i].row !== cells[2*i+1].row || label.find('img').length) return null;
      if (!new RegExp(`^${'ABCD'[i]}[.．、:：]$`).test(label.text().trim().normalize('NFKC'))) return null;
      const html = (body.html() || '').trim();
      if (!clean(html) && !/<img\b/.test(html)) return null;
      options.push({ key:'ABCD'[i], html });
    }
  } else return null;
  $(table).remove();
  const stem = ($.root().html() || '').trim();
  if (!clean(stem) && !/<img\b/.test(stem)) return null;
  return { stem, options };
}

// Extract only an unambiguous A-D sequence from text nodes, never image attributes.
// Paragraphs are flattened to line breaks; reject tables and nested inline labels.
export function splitChoice(html) {
  const $ = cheerio.load(html, null, false);
  if ($('table').length) return splitTableChoice(html);
  if ($('ol,ul').length) return null;
  const labels = []; let nested = false;
  function mark(node) {
    if (node.type === 'text') {
      node.data = node.data.replace(/(^|\s)([A-DＡ-Ｄ])[.．、:：]\s*/g, (m, before, key) => {
        if (node.parent?.type === 'tag' && !['p','div'].includes(node.parent.tagName)) nested = true;
        key = key.normalize('NFKC'); labels.push(key); return `${before}\uE000${key}\uE001`;
      });
    } else if (node.children) for (const child of node.children) mark(child);
  }
  for (const node of $.root().contents().toArray()) mark(node);
  if (nested || labels.join('') !== 'ABCD') return null;
  let normalized = $.root().html().replace(/<\/?(?:p|div)(?:\s[^>]*)?>/gi, '<br>');
  const matches = [...normalized.matchAll(/\uE000([A-D])\uE001/g)];
  if (matches.length !== 4) return null;
  const trim = s => s.replace(/^(?:\s|<br\s*\/?>)+|(?:\s|<br\s*\/?>)+$/gi, '');
  const stem = trim(normalized.slice(0, matches[0].index));
  const options = matches.map((m,i) => ({ key:m[1], html:trim(normalized.slice(m.index + m[0].length, i < 3 ? matches[i+1].index : normalized.length)) }));
  if ((!clean(stem) && !/<img\b/.test(stem)) || options.some(o => !clean(o.html) && !/<img\b/.test(o.html))) return null;
  if (/(?:<br\s*\/?>)\s*[（(][1-9][）)]/.test(options[3].html)) return null;
  return { stem, options };
}

// Splitting must not drop or reorder text, TeX, or images. A conservative
// mismatch leaves the source stem intact rather than guessing option bounds.
export function choiceSplitPreservesContent(original, split) {
  const canon = h => clean(h).normalize('NFKC').replace(/([A-D])[.、:]/g, '$1').replace(/\s/g, '');
  const combined = split.stem + split.options.map(o => o.key + '．' + o.html).join('');
  if (canon(original) !== canon(combined)) return false;
  const src = h => [...h.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m=>m[1]);
  return JSON.stringify(src(original)) === JSON.stringify(src(combined));
}

// Some exports append a plain-text answer and an analysis preview as a root-level
// text node after the actual question. Hide it from the question (especially in
// exam mode), but retain it verbatim for later review; never use it as ground truth.
export function separateLeakedTail(html) {
  const $ = cheerio.load(html || '', null, false);
  const nodes = $.root().contents().toArray();
  const idx = nodes.findIndex(n => n.type === 'text' && /【(?:解析|解答|答案|分析)】/.test(n.data));
  if (idx < 0) return { stem: html, tail: null };
  const meaningful = nodes.slice(0, idx).filter(n => n.type !== 'text' || n.data.trim());
  const last = meaningful.at(-1);
  if (!last || last.type !== 'tag' || !['p','img'].includes(last.tagName) || nodes.slice(idx+1).some(n => n.type !== 'text' || n.data.trim())) return { stem: html, tail: null };
  const tail = nodes.slice(idx).map(n => n.data || '').join('');
  for (const node of nodes.slice(idx)) $(node).remove();
  return { stem: $.root().html() || '', tail };
}

export function reviewedChoiceKey(id, stem, options, answer, analysis, reviews = reviewedChoices) {
  const reviewed = reviews[id];
  if (!reviewed) return { key:null, stale:false };
  const fingerprint = sha('sha256', JSON.stringify([stem, options, answer, analysis]));
  const valid = fingerprint === reviewed.fingerprint && /^[A-D]$/.test(reviewed.key) && options.some(o => o.key === reviewed.key);
  return { key:valid ? reviewed.key : null, stale:!valid };
}

// 题目正文（题干、答案、解析、选项）统一做公式排版修复；只改文本节点。
export function normalizeMathFields({ stem, answer, analysis, options }) {
  const fix = (html) => {
    const r = normalizeHtml(html || '');
    if (r.edits.length) recordMathEdits(r.edits);
    return r.html;
  };
  return {
    stem: fix(stem), answer: fix(answer), analysis: fix(analysis),
    options: (options || []).map(o => ({ ...o, html: fix(o.html) })),
  };
}

export function convertQuestion(q, resolve) {
  const originalType = q.type;
  const review = reviewedQuestionType(q);
  const formulaReview = reviewedFormula(q);
  q = formulaReview.question;
  if (review.corrected) q = { ...q, type: review.type };
  const inferredCompositeType = !review.corrected ? inferCompositeChoiceType(q) : null;
  if (inferredCompositeType) q = { ...q, type: inferredCompositeType };
  const flags = new Set(), manifest = Array.isArray(q.images) ? q.images : [];
  if (review.stale || inferredCompositeType) flags.add('needs_review_type');
  if (formulaReview.stale) flags.add('needs_review_formula_review_stale');
  const safe = h => sanitizeHtml(h, manifest, resolve, flags);
  const separated = separateLeakedTail(q.stem);
  if (separated.tail !== null) flags.add('needs_review_answer_leak_separated');
  let stem = safe(separated.stem), options = (q.options || []).map(o => ({ key: o.label, html: safe(o.html) }));
  let answer = safe(q.answer), analysis = safe(q.analysis);
  if (q.type === '选择题' && options.length < 2) {
    const split = splitChoice(stem);
    if (split && choiceSplitPreservesContent(stem, split)) ({ stem, options } = split);
    else flags.add('needs_review_choice_structure');
  }
  // 题型、选项、空数等结构判定都基于原始文本；公式排版修复放到最后，
  // 这样不会改变人工审核指纹、选项拆分和答案识别。
  const text = clean(stem), answerText = clean(answer + ' ' + analysis);
  if (/【(?:解析|解答|答案|分析)】/.test(text)) flags.add('needs_review_answer_leak');
  const choices = [...answerText.matchAll(/(?:故选|答案为|答案是|正确答案[为是：:]|故答案为)\s*[：:]?\s*([A-D]{1,4})(?![A-Za-z])/g)].map(m => m[1]);
  const direct = clean(answer).match(/^[（(]?\s*([A-D]{1,4})\s*[）).．、。]?$/);
  if (direct && !/<img\b/.test(answer)) choices.push(direct[1]);
  const uniqueChoices = [...new Set(choices)];
  let choiceKey = options.length >= 2 && uniqueChoices.length === 1 && [...uniqueChoices[0]].every(k => options.some(o => o.key === k)) ? uniqueChoices[0] : null;
  // Individually inspected transcriptions are bound to the complete rendered question,
  // options and source answer, not just an image filename or a question ID.
  if (q.type === '选择题' && !choiceKey) {
    const reviewed = reviewedChoiceKey(q.id, stem, options, answer, analysis);
    if (reviewed.key) choiceKey = reviewed.key;
    if (reviewed.stale) flags.add('needs_review_choice_transcription_stale');
  }
  if (knownIssues[q.id]) { flags.add('needs_review_physics'); choiceKey = null; }
  if (formulaReview.stale) choiceKey = null;
  if (q.type === '选择题' && !choiceKey) flags.add('needs_review_choice_answer');
  // 公式排版归一化：只改排版，不改题意；改完的公式再交给 auditMath 校验。
  ({ stem, answer, analysis, options } = normalizeMathFields({ stem, answer, analysis, options }));
  // ans_text 是答案/解析的纯文本投影，必须在归一化之后生成，否则和正文公式写法不一致。
  const ansText = clean(answer + ' ' + analysis);
  for (const part of [stem, answer, analysis, ...options.map(o => o.html)]) auditMath(part, flags);
  const visibleUnderscores = matchCount(/_{2,}|＿{2,}/g, text);
  const visibleEmptyFields = matchCount(/[（(]\s*[＿_…·.]{0,4}\s*[）)]/g, text);
  const blanks = Math.max(visibleUnderscores, !options.length && q.type !== '选择题' ? visibleEmptyFields : 0);
  let subs = 0; for (const m of text.matchAll(/[（(]\s*([1-9])\s*[）)]/g)) if (+m[1] === subs + 1) subs++;
  let type = q.type === '选择题' ? (choiceKey && choiceKey.length > 1 ? '多选' : '单选') : q.type === '作图题' ? '作图' : ['实验探究题','综合实验题','填空大题'].includes(q.type) ? '实验探究' : q.type === '计算题' ? '计算' : q.type === '填空题' ? '填空' : '综合分析';
  if (q.type === '选择题' && options.length < 2 && blanks > 0) { type = '填空'; choiceKey = null; flags.delete('needs_review_choice_answer'); flags.add('needs_review_type'); }
  if (q.type === '填空大题') {
    // The upstream category includes non-experimental questions; do not promote it blindly.
    type = /实验|探究|测量/.test(text) ? '实验探究' : blanks ? '填空' : '综合分析';
    flags.add('needs_review_type');
  }
  if ((q.type === '填空题' || type === '实验探究') && blanks === 0) flags.add('needs_review_blank_count');
  if (/(?:实际功率|电阻|功率|电压|电流|效率|质量|密度|压强|温度|体积|速度|时间|阻值|比值)(?:是|为|等于)\s*[,，；;。]/.test(text)) flags.add('needs_review_missing_value');
  // Upstream sometimes flattens superscripts, e.g. \times 103 or cm}2.
  // These patterns are ambiguous (103 can be a literal number): never repair
  // them by guessing, and inspect answers/options as well as the question.
  const formulaEvidence = clean([stem, answer, analysis, ...options.map(o => o.html)].join(' '));
  // 归一化后仍然残留的幂次/单位排版缺陷才需要人工复核；规则见 math-normalize.mjs。
  if (mathIssues(formulaEvidence).length) flags.add('needs_review_power_notation');
  if (q.formulaFailed) flags.add('needs_review_formula_fallback');
  if (!q.source) flags.add('needs_review_source');
  // Tags describe what the question asks, not incidental claims in its solution.
  const evidence = clean(stem + ' ' + options.map(o => o.html).join(' '));
  const hits = UNITS.map(u => ({ u, n: matchCount(u.re, evidence) })).sort((a,b) => b.n-a.n);
  const best = hits[0], unit = best.n ? best.u : null;
  const unitTags = hits.filter(h => h.n >= 1 && h.n >= best.n * .5).slice(0,4).map(h => h.u.name);
  const tagged = (rows) => rows.filter(([,re]) => { re.lastIndex = 0; const yes = re.test(evidence); re.lastIndex = 0; return yes; }).map(([name]) => name);
  const tags = { unit_tags: unitTags, topic_tags: tagged(TOPICS), method_tags: tagged(METHODS), scene_tags: tagged(SCENES) };
  if (!unit) flags.add('needs_review_unit');
  const blankAnswers = type === '填空' ? extractBlankAnswers(answer, blanks) : [];
  if (type === '填空' && blanks > 0 && blankAnswers.length !== blanks) flags.add('needs_review_blank_answer');
  if (type === '填空' && blanks === 0) flags.add('needs_review_blank_count');
  if (/\b([A-Z])\1\b/.test(text) && /[=<>+×/]/.test(text)) flags.add('needs_review_ocr_duplicate');
  const features = [
    ['多状态变化', /状态.{0,6}(变化|切换)|分别.{0,12}(当|时)|不同.{0,8}(情况下|状态)/],
    ['极值范围推理', /最大|最小|取值范围|不超过|至少|至多|临界/],
    ['实验设计或改进', /设计.{0,12}(实验|方案|电路)|改进.{0,8}(实验|装置)|实验步骤/],
    ['关系式或推导', /求.{0,8}(表达式|关系式)|推导|多种.{0,6}方法/],
    ['数据或图像分析', /根据.{0,12}(图像|图象|表格|数据)|图像|图象|表格/],
    ['解释原因', /分析.{0,8}(原因|现象|变化)|说明.{0,8}(原因|理由)|解释.{0,8}(原因|现象)/],
  ].filter(([,re]) => re.test(text));
  const typeBase = {单选:.15,多选:.55,填空:.35,作图:.55,实验探究:.85,计算:.9,综合分析:.8}[type] ?? .55;
  let score = 1.05 + typeBase + Math.min(subs*.18,.9) + Math.min(Math.max(0,blanks-1)*.10,.75)
    + Math.min(features.length*.28,1.2) + Math.min(Math.max(0,tags.topic_tags.length-1)*.12,.48)
    + Math.min(Math.max(0,tags.method_tags.length-1)*.10,.3) + (/<img\b/.test(stem)?.2:0)
    + (text.length>500?.25:text.length>220?.12:0);
  score = Math.max(1,Math.min(5,score));
  const difficulty = score < 1.8 ? 1 : score < 2.45 ? 2 : score < 3.15 ? 3 : score < 3.9 ? 4 : 5;
  const difficultyReasons = [`题型权重：${type}`,`题干长度：${text.length} 字`];
  if (subs) difficultyReasons.push(`识别到 ${subs} 个小问`);
  if (blanks) difficultyReasons.push(`识别到 ${blanks} 个空`);
  if (features.length) difficultyReasons.push(...features.map(([name])=>name));
  if (tags.topic_tags.length>1) difficultyReasons.push(`跨专题线索 ${tags.topic_tags.length} 项`);
  if (/<img\b/.test(stem)) difficultyReasons.push('含题图（图像信息需结合题图核验）');
  const year = /^\d{4}$/.test(q.year || '') ? +q.year : null;
  const rawSource = q.source || null, examType = rawSource && (/中考|学业水平/.test(rawSource) ? '中考' : /期末/.test(rawSource) ? '期末' : /期中/.test(rawSource) ? '期中' : /模拟/.test(rawSource) ? '模拟' : /月考/.test(rawSource) ? '月考' : null);
  const imageNames = [...new Set([...stem.matchAll(/\/api\/img\/([^"']+)/g), ...options.flatMap(o => [...o.html.matchAll(/\/api\/img\/([^"']+)/g)]), ...answer.matchAll(/\/api\/img\/([^"']+)/g), ...analysis.matchAll(/\/api\/img\/([^"']+)/g)].map(m => m[1]))];
  return { id: `crawler_${q.id}`, crawler_original_type:originalType || null, crawler_original_topic:q.topic || null, crawler_leaked_tail: separated.tail, source: { site:'精英家教网', site_domain:'1010jiajiao.com', url:q.url || '', fetched_at:q.crawledAt || '', exam_name:rawSource, school:null, region:q.province || null, year, exam_type:examType, tag_raw:rawSource }, textbook:['沪粤版','人教版'], grade:unit?.hy[0] || '中考综合', grade_rj:unit?.rj[0] || null, unit:unit?.hy[1] || null, unit_rj:unit?.rj[1] || null, unit_name:unit?.name || null, domain:unit?.domain || '综合', type, score:null, stem, options, answer, ans_text:ansText, choice_key:choiceKey, blanks_n:blanks, blank_answers:blankAnswers, analysis, subs, difficulty, difficulty_source:'rule_heuristic_v2', difficulty_score:+score.toFixed(2), difficulty_reasons:difficultyReasons, tags, tag_confidence:best.n >= 4 ? 'high' : best.n >= 2 ? 'mid' : 'low', answer_status: options.length && !choiceKey ? 'unverified' : answer || analysis ? 'unverified' : 'missing', quality_flags:[...flags], quality_notes:[...(formulaReview.corrected ? [`已人工核对公式：${formulaReview.evidence}`] : []), ...(formulaReview.stale ? ['公式修订与来源不匹配，未应用；需要重新核对。'] : []), ...(review.corrected ? [`已核对并将来源题型由${originalType}调整为${q.type}；其他疑点仍需复核。`] : []), ...(inferredCompositeType ? [`自动识别为含多个小问和多个填空的综合题，暂按${inferredCompositeType}组卷；需人工确认题型。`] : []), ...(knownIssues[q.id] ? [knownIssues[q.id]] : [])], has_img:/<img\b/.test(stem + options.map(o=>o.html).join('')), images:imageNames.map(name=>({ name,w:0,h:0 })), simhash:similarityHash(clean(stem + ' ' + options.map(o=>o.html).join(' '))), search:clean(stem + ' ' + options.map(o=>o.html).join(' ')) };
}
