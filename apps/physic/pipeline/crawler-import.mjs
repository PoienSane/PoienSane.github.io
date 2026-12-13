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
import { UNITS, TOPICS, METHODS, SCENES, HARD, UNIT_TAGS, SOURCE_TOPIC_TAGS, groupTagOf, FALLBACK_TOPIC } from './taxonomy.mjs';

const reviewedChoices = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./crawler-reviewed-choices.json', import.meta.url)), 'utf8'));
const knownIssues = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./crawler-known-issues.json', import.meta.url)), 'utf8'));
const reviewedTypes = JSON.parse(fs.readFileSync(fileURLToPath(new URL('./crawler-reviewed-types.json', import.meta.url)), 'utf8'));
const sha = (algorithm, x) => crypto.createHash(algorithm).update(x).digest('hex');

// A manual type correction is only valid for the exact source record inspected.
export function reviewedQuestionType(q, reviews = reviewedTypes) {
  const review = reviews[q.id];
  if (!review) return { type: q.type, stale: false, corrected: false };
  const valid = ['填空题', '实验探究题', '作图题'].includes(review.type) &&
    review.fingerprint === sha('sha256', JSON.stringify(q));
  return valid ? { type: review.type, stale: false, corrected: true } :
    { type: q.type, stale: true, corrected: false };
}
const clean = html => cheerio.load(html || '', null, false).text().replace(/\s+/g, ' ').trim();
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

/** 从答案解析里抽取“故答案为：……”的分空答案；只有与可见空数完全一致才采用，避免猜。 */
export function extractBlankAnswers(text, blanks) {
  if (!blanks) return [];
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  const marks = [...t.matchAll(/(?:故答案为|答案为|答案|答)[:：]?\s*/g)];
  if (!marks.length) return [];
  const last = marks[marks.length - 1];
  let tail = t.slice(last.index + last[0].length).split(/点评|解析|分析|点睛/)[0].trim();
  tail = tail.replace(/[。．.]\s*$/, '');
  if (!tail) return [];
  const clean = (part) => part
    .replace(/^[（(【\[][0-9一二三四五六七八九十]+[）)】\]]\s*/, '')
    .replace(/^[①-⑳]\s*/, '')
    .replace(/^[0-9]+[、.．:：]\s*(?![0-9])/, '')
    .replace(/^[、，,；;]\s*/, '')
    .trim();
  for (const sep of [/[；;]/, /[，,]/, /[（(][0-9]+[）)]/, /[①-⑳]/]) {
    const parts = tail.split(sep).map(clean).filter(Boolean);
    if (parts.length === blanks) return parts;
  }
  return [];
}

export function convertQuestion(q, resolve) {
  const originalType = q.type;
  const review = reviewedQuestionType(q);
  const formulaReview = reviewedFormula(q);
  q = formulaReview.question;
  if (review.corrected) q = { ...q, type: review.type };
  const flags = new Set(), manifest = Array.isArray(q.images) ? q.images : [];
  if (review.stale) flags.add('needs_review_type');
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
  const blankAnswers = extractBlankAnswers(ansText, (text.match(/_{2,}|＿{2,}/g) || []).length);
  for (const part of [stem, answer, analysis, ...options.map(o => o.html)]) auditMath(part, flags);
  const blanks = (text.match(/_{2,}|＿{2,}/g) || []).length;
  let subs = 0; for (const m of text.matchAll(/[（(]\s*([1-9])\s*[）)]/g)) if (+m[1] === subs + 1) subs++;
  let type = q.type === '选择题' ? (choiceKey && choiceKey.length > 1 ? '多选' : '单选') : q.type === '作图题' ? '作图' : ['实验探究题','综合实验题','填空大题'].includes(q.type) ? '实验探究' : q.type === '计算题' ? '计算' : q.type === '填空题' ? '填空' : '综合分析';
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
  const hits = UNITS.map(u => ({ u, n: [...evidence.matchAll(u.re)].length })).sort((a,b) => b.n-a.n);
  const best = hits[0], unit = best.n ? best.u : null;
  const unitTags = hits.filter(h => h.n >= 1 && h.n >= best.n * .5).slice(0,4).map(h => h.u.name);
  // 每题最多 6 个专题；不足 2 个时按“单元代表标签 → 板块综合标签”补齐。
  const topicTags = TOPICS.filter(([,re]) => re.test(evidence)).map(([n]) => n).slice(0, 6);
  const addTopic = (t) => { if (t && topicTags.length < 2 && !topicTags.includes(t)) topicTags.push(t); };
  if (topicTags.length < 2 && unit) for (const t of UNIT_TAGS[unit.key] || []) addTopic(t);
  if (topicTags.length < 2 && q.topic) for (const t of SOURCE_TOPIC_TAGS[q.topic] || []) addTopic(t);
  for (const t of [...topicTags]) addTopic(groupTagOf(t));
  if (!topicTags.length) topicTags.push(FALLBACK_TOPIC);
  const tags = { unit_tags: unitTags, topic_tags: topicTags, method_tags: METHODS.filter(([,re]) => re.test(evidence)).map(([n]) => n), scene_tags: SCENES.filter(([,re]) => re.test(evidence)).map(([n]) => n) };
  if (!unit) flags.add('needs_review_unit');
  // Difficulty is a transparent question-only estimate, never a claim about
  // historical correctness rates. Long solution prose must not raise it.
  const hardSignals = [...new Set([...evidence.matchAll(HARD)].map(m => m[0]))];
  const taskSignals = [
    ['解释分析', /解释|分析.{0,8}(原因|现象|数据)|说明.{0,8}(原因|理由)/],
    ['实验方案', /设计.{0,12}(实验|方案|电路)|实验步骤|改进.{0,8}(实验|装置)/],
    ['推导表达式', /推导|表达式|关系式|用.{0,20}(表示|表达)/],
    ['数据或图像', /根据.{0,16}(数据|表格|图像|图象)|分析.{0,12}(数据|图像|图象)/],
    ['计算求解', /计算|求出|求得/],
  ].filter(([,re]) => re.test(evidence)).map(([label]) => label);
  const reason = [`题型：${type}`];
  if (subs >= 2) reason.push(`${subs} 个连续小问`);
  if (blanks >= 5) reason.push(`${blanks} 个可见空`);
  if (hardSignals.length) reason.push(`题干复杂条件：${hardSignals.slice(0,4).join('、')}`);
  if (taskSignals.length) reason.push(...taskSignals);
  if (/<img\b/.test(stem)) reason.push('题干含图');
  const bonus = {单选:0.2,多选:0.7,填空:0.35,作图:0.55,实验探究:1.0,计算:1.1,综合分析:0.6}[type];
  const score = 1.1 + bonus + Math.min(Math.max(0,subs-1)*0.35,1.4) + (blanks>=5 ? 0.4 : 0)
    + Math.min(hardSignals.length*0.25,1.0) + Math.min(taskSignals.length*0.3,0.9)
    + (/<img\b/.test(stem) ? 0.25 : 0) + Math.min(evidence.length/600,0.5);
  const difficulty = score < 2 ? 1 : score < 2.7 ? 2 : score < 3.4 ? 3 : score < 4.1 ? 4 : 5;
  const year = /^\d{4}$/.test(q.year || '') ? +q.year : null;
  const rawSource = q.source || null, examType = rawSource && (/中考|学业水平/.test(rawSource) ? '中考' : /期末/.test(rawSource) ? '期末' : /期中/.test(rawSource) ? '期中' : /模拟/.test(rawSource) ? '模拟' : /月考/.test(rawSource) ? '月考' : null);
  const imageNames = [...new Set([...stem.matchAll(/\/api\/img\/([^"']+)/g), ...options.flatMap(o => [...o.html.matchAll(/\/api\/img\/([^"']+)/g)]), ...answer.matchAll(/\/api\/img\/([^"']+)/g), ...analysis.matchAll(/\/api\/img\/([^"']+)/g)].map(m => m[1]))];
  return { id: `crawler_${q.id}`, crawler_original_type:originalType || null, crawler_original_topic:q.topic || null, crawler_leaked_tail: separated.tail, source: { site:'精英家教网', site_domain:'1010jiajiao.com', url:q.url || '', fetched_at:q.crawledAt || '', exam_name:rawSource, school:null, region:q.province || null, year, exam_type:examType, tag_raw:rawSource }, textbook:['沪粤版','人教版'], grade:unit?.hy[0] || '中考综合', grade_rj:unit?.rj[0] || null, unit:unit?.hy[1] || null, unit_rj:unit?.rj[1] || null, unit_name:unit?.name || null, domain:unit?.domain || '综合', type, score:null, stem, options, answer, ans_text:ansText, choice_key:choiceKey, blanks_n:blanks, blank_answers: blankAnswers, analysis, subs, difficulty, difficulty_source:'rule_heuristic', difficulty_score:+score.toFixed(2), difficulty_reasons:reason, tags, tag_confidence:best.n >= 4 ? 'high' : best.n >= 2 ? 'mid' : 'low', answer_status: options.length && !choiceKey ? 'unverified' : answer || analysis ? 'unverified' : 'missing', quality_flags:[...flags], quality_notes:[...(formulaReview.corrected ? [`已人工核对公式：${formulaReview.evidence}`] : []), ...(formulaReview.stale ? ['公式修订与来源不匹配，未应用；需要重新核对。'] : []), ...(review.corrected ? [`已核对并将来源题型由${originalType}调整为${q.type}；其他疑点仍需复核。`] : []), ...(knownIssues[q.id] ? [knownIssues[q.id]] : [])], has_img:/<img\b/.test(stem + options.map(o=>o.html).join('')), images:imageNames.map(name=>({ name,w:0,h:0 })), simhash:similarityHash(clean(stem + ' ' + options.map(o=>o.html).join(' '))), search:clean(stem + ' ' + options.map(o=>o.html).join(' ')) };
}
