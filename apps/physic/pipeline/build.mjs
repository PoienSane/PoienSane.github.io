// 流水线: parse -> normalize -> classify -> filter -> images -> dedupe -> export
// 只做 解析/清洗/规则打标/校验，不生成、不改写任何题目或答案内容。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import { UNITS, TOPICS, METHODS, SCENES, HARD } from './taxonomy.mjs';

const DATA = path.resolve('data');
const CACHE = path.join(DATA, 'cache');
const IMG = path.join(DATA, 'img');
const REP = path.join(DATA, 'reports');
// 此流水线是整库重建，不是增量导入。空缓存或未经确认的覆盖必须在任何写入之前中止。
const htmlFiles = fs.existsSync(CACHE) ? fs.readdirSync(CACHE, { withFileTypes: true })
  .filter(e => e.isFile() && /^[0-9a-f]{32}\.html$/i.test(e.name)).map(e => e.name) : [];
if (!htmlFiles.length) {
  console.error('没有可用的原始题目 HTML，已中止，现有题库未更改。');
  process.exit(1);
}
if (fs.existsSync(path.join(DATA, 'questions.json')) && !process.argv.includes('--replace-bank')) {
  console.error('流水线会整库覆盖，不是增量导入；请先备份并核对完整缓存，再显式传入 --replace-bank。');
  process.exit(1);
}
fs.mkdirSync(IMG, { recursive: true });
fs.mkdirSync(REP, { recursive: true });
const md5 = (b) => crypto.createHash('md5').update(b).digest('hex');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------- 文本规范化(仅格式) ----------
function norm(s) {
  return s
    .replace(/[\u00a0\u3000\u2002\u2003\u2009]/g, ' ')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/(\d)[．](?=\d)/g, '$1.')
    .replace(/＝/g, '=').replace(/＋/g, '+').replace(/－/g, '−')
    .replace(/(\d)\s*[xX*]\s*10(?=\s*$|\D)/g, '$1×10')
    .replace(/[\u200b\ufeff]/g, '');
}
const imgTok = (c) => ({ t: 'i', src: (c.attribs.src || '').replace(/^\/\//, 'https://'), w: +c.attribs.width || 0, h: +c.attribs.height || 0 });
function inline($, node, out = []) {
  for (const c of node.children || []) {
    if (c.type === 'text') { const s = c.data.replace(/[\r\n\t]+/g, ' '); if (s !== '') out.push({ t: 't', s: norm(s) }); }
    else if (c.type === 'tag') {
      if (c.name === 'img') out.push(imgTok(c));
      else if (c.name === 'br') out.push({ t: 'br' });
      else if (c.name === 'sub' || c.name === 'sup') out.push({ t: 't', s: norm($(c).text()), k: c.name, src: 1 });
      else if (c.name === 'script' || c.name === 'style') continue;
      else inline($, c, out);
    }
  }
  return out;
}
function paras($, el) {
  const out = [];
  const walk = (node) => {
    for (const c of node.children || []) {
      if (c.type === 'text') { const s = c.data.trim(); if (s) out.push([{ t: 't', s: norm(s) }]); }
      else if (c.type === 'tag') {
        if (c.name === 'p') out.push(inline($, c));
        else if (c.name === 'img') out.push([imgTok(c)]);
        else if (c.name === 'table') {
          const rows = [];
          $(c).find('tr').each((_, tr) => { const cells = []; $(tr).children('td,th').each((__, td) => { cells.push(inline($, td)); }); rows.push(cells); });
          out.push([{ t: 'table', rows }]);
        }
        else if (c.name === 'script' || c.name === 'style') continue;
        else walk(c);
      }
    }
  };
  walk(el[0]);
  return out.filter((p) => p.length);
}
// span 边界 => 上下标(源站把上下标拆成独立 span 且丢失标签，此处用结构规则还原)
const UNIT_M = /(?:k?g\/(?:c|d)?m|[ckdm]m|km\/h)$/;
const SUBSET = /^(\d{1,2}|[浮排总额热吸放有效水油物液空盐铁铜铝木冰初末甲乙丙丁]{1,2}|max|min|L|x|0)$/;
let heuristicCount = 0;
function scripts(ts) {
  let used = false;
  for (let i = 1; i < ts.length; i++) {
    const t = ts[i], p = ts[i - 1];
    if (t.t !== 't' || t.k || p.t !== 't') continue;
    const s = t.s, ps = p.s;
    if (/^[23]$/.test(s) && (UNIT_M.test(ps) || /^m$/.test(ps) && i > 1 && /\d\s*$/.test(ts[i - 2]?.s || '') || /(\d|\s|^)m$/.test(ps) && s === '3')) { t.k = 'sup'; used = true; }
    else if (/^[-−]?\d{1,2}$/.test(s) && /10$/.test(ps)) { t.k = 'sup'; used = true; }
    else if (SUBSET.test(s) && (/[A-Za-z]$/.test(ps) && (ps.length === 1 || !/[A-Za-z]/.test(ps.at(-2))) || /[′']$/.test(ps) && /[\u4e00-\u9fa5]/.test(s) )) { t.k = 'sub'; used = true; }
  }
  if (used) heuristicCount++;
  return used;
}
const wrap = (t) => (t.k === 'sub' ? `<sub>${esc(t.s)}</sub>` : t.k === 'sup' ? `<sup>${esc(t.s)}</sup>` : esc(t.s));
const plain = (ts) => ts.map((t) => (t.t === 't' ? (t.k === 'sup' ? '^' + t.s : t.k === 'sub' ? '_' + t.s : t.s) : t.t === 'br' ? ' ' : t.t === 'i' ? '' : '')).join('');
const imgReg = new Map(); // url -> {name,w,h}
function imgName(src) {
  const ext = (src.split('?')[0].match(/\.(png|jpe?g|gif|webp|svg|wmf|emf|bmp)$/i) || [, 'png'])[1].toLowerCase();
  return md5(src).slice(0, 14) + '.' + ext;
}
function html(ts, imgs) {
  return ts.map((t) => {
    if (t.t === 't') return wrap(t);
    if (t.t === 'br') return '<br>';
    if (t.t === 'i') {
      const name = imgName(t.src);
      if (!imgReg.has(t.src)) imgReg.set(t.src, { name, src: t.src });
      imgs.push({ name, w: t.w, h: t.h, src: t.src });
      return `<img src="/api/img/${name}" ${t.w ? `width="${t.w}" ` : ''}${t.h ? `height="${t.h}" ` : ''}alt="题图" loading="lazy">`;
    }
    if (t.t === 'table') {
      return '<table>' + t.rows.map((r) => '<tr>' + r.map((cell) => `<td>${html(cell, imgs)}</td>`).join('') + '</tr>').join('') + '</table>';
    }
    return '';
  }).join('');
}
function paraHtml(ps, imgs) {
  return ps.map((p) => {
    const onlyImg = p.every((t) => t.t === 'i' || (t.t === 't' && !t.s.trim()));
    const body = html(p, imgs).trim();
    if (!body) return '';
    return onlyImg ? `<p class="fig">${body}</p>` : p.length === 1 && p[0].t === 'table' ? body : `<p>${body}</p>`;
  }).join('');
}

// ---------- 解析一页 ----------
const REGIONS = ['北京', '上海', '天津', '重庆', '深圳', '广州', '佛山', '东莞', '珠海', '惠州', '广东', '江苏', '南京', '苏州', '无锡', '浙江', '杭州', '宁波', '湖北', '武汉', '湖南', '长沙', '四川', '成都', '山东', '济南', '青岛', '河南', '郑州', '河北', '陕西', '西安', '福建', '厦门', '安徽', '江西', '辽宁', '沈阳', '吉林', '黑龙江', '云南', '贵州', '甘肃', '山西', '内蒙古', '广西', '海南', '新疆', '宁夏', '青海', '西藏', '大连', '哈尔滨', '合肥', '福州', '南昌', '昆明', '兰州', '太原', '石家庄', '南宁', '贵阳', '乌鲁木齐'];
function parsePage(id, htmlText, mtime) {
  const $ = cheerio.load(htmlText);
  const stemEl = $('.xiti_content .timutext').first();
  const ansEl = $('#noanswer').first();
  if (!stemEl.length) return { drop: 'no_stem' };
  const sp = paras($, stemEl);
  if (!sp.length) return { drop: 'empty_stem' };
  // 去掉【题目】前缀
  const first = sp[0].find((t) => t.t === 't');
  if (first) first.s = first.s.replace(/^\s*【题目】\s*/, '');
  sp.forEach((p) => scripts(p));
  const stemAllText = sp.map((p) => plain(p)).join('\n');
  // ---- 选项
  let options = [];
  let stemParas = sp;
  const a = sp.findIndex((p) => /^\s*A\s*[.．、:：]/.test(plain(p)));
  if (a >= 0) {
    const flat = [];
    sp.slice(a).forEach((p) => {
      let last = null;
      p.forEach((t) => {
        if (t.t === 't' && !t.k && last && last.t === 't' && !last.k) last.s += t.s; // 相邻纯文本 span 合并后再切选项
        else { last = t.t === 't' ? { ...t } : t; flat.push(last); }
      });
      flat.push({ t: 'pb' });
    });
    let cur = null; const opts = [];
    for (const tok of flat) {
      if (tok.t === 't' && !tok.k) {
        const re = /(^|[\s])([A-D])\s*[.．、:：]\s*/g; let last = 0, m;
        while ((m = re.exec(tok.s))) {
          const pre = tok.s.slice(last, m.index);
          if (cur && pre.trim()) cur.tokens.push({ ...tok, s: pre });
          cur = { key: m[2], tokens: [] }; opts.push(cur); last = re.lastIndex;
        }
        const rest = tok.s.slice(last);
        if (cur && rest) cur.tokens.push({ ...tok, s: rest });
      } else if (cur && tok.t !== 'pb') cur.tokens.push(tok);
    }
    const keys = opts.map((o) => o.key).join('');
    if (opts.length >= 2 && 'ABCDEF'.startsWith(keys)) { options = opts; stemParas = sp.slice(0, a); }
  }
  // ---- 答案 / 解析 分段
  const ap = ansEl.length ? paras($, ansEl) : [];
  ap.forEach((p) => scripts(p));
  const sections = { ans: [], ana: [] };
  let sec = null;
  for (const p of ap) {
    const line = [];
    for (const tok of p) {
      if (tok.t === 't') {
        const parts = tok.s.split(/(【(?:答案|解析|分析|解答|详解|点评|考点|专题|解)】)/);
        for (const part of parts) {
          const mk = /^【(答案|解析|分析|解答|详解|点评|考点|专题|解)】$/.exec(part);
          if (mk) { sec = mk[1] === '答案' ? 'ans' : mk[1] === '考点' || mk[1] === '专题' ? 'skip' : 'ana'; continue; }
          if (part) (sections[sec] ? line : []).push ? (sec && sections[sec] ? line.push({ ...tok, s: part, sec }) : null) : null;
        }
      } else if (sec && sections[sec]) line.push({ ...tok, sec });
    }
    for (const k of ['ans', 'ana']) {
      const seg = line.filter((t) => t.sec === k);
      if (seg.length) sections[k].push(seg);
    }
  }
  const imgs = [];
  const stemHtml = paraHtml(stemParas, imgs);
  const stemImgN = imgs.length;
  const optList = options.map((o) => ({ key: o.key, html: html(o.tokens, imgs).trim(), text: plain(o.tokens).trim() }));
  const optImgN = imgs.length - stemImgN;
  const ansTokens = sections.ans.flat();
  const ansText = plain(ansTokens).replace(/\s+/g, ' ').trim();
  const anaText = sections.ana.map((p) => plain(p)).join('\n');
  const ansImgs = [];
  const ansHtml = paraHtml(sections.ans, ansImgs);
  const anaHtml = paraHtml(sections.ana, ansImgs);
  imgs.push(...ansImgs);
  const stemText = stemParas.map((p) => plain(p)).join('\n').trim();
  // ---- 来源标注(取自题干自带的“(2019·深圳)”类文字，不推断)
  const tagM = /^\s*[（(【\[]\s*((?:19|20)\d{2})[^）)】\]]{0,40}[）)】\]]/.exec(stemText) || /^\s*[（(【\[]([^）)】\]]{2,40}(?:中考|期末|期中|模拟|月考|联考|统考)[^）)】\]]{0,20})[）)】\]]/.exec(stemText);
  const tag = tagM ? tagM[0].trim() : null;
  const yM = tag && /((?:19|20)\d{2})/.exec(tag);
  const region = tag ? REGIONS.find((r) => tag.includes(r)) || null : null;
  const school = tag ? (/[\u4e00-\u9fa5]{2,14}(?:中学|学校|附中|外国语|实验学校)/.exec(tag) || [null])[0] : null;
  const examType = tag ? (/中考|学业水平|会考/.test(tag) ? '中考' : /期末/.test(tag) ? '期末' : /期中/.test(tag) ? '期中' : /模拟|一模|二模|三模|考前/.test(tag) ? '模拟' : /月考/.test(tag) ? '月考' : /联考|统考|调研|质检/.test(tag) ? '联考' : null) : null;
  // ---- 题型
  const full = stemText + ' ' + anaText + ' ' + ansText;
  let choiceKey = null;
  let answerFromAnalysis = false;
  if (optList.length) {
    const m = /^\s*([A-F]{1,5})(?![A-Za-z])/.exec(ansText) || null;
    if (m) choiceKey = m[1];
    else { const m2 = /故选[:：]?\s*([A-F]{1,5})/.exec(anaText); if (m2) { choiceKey = m2[1]; answerFromAnalysis = true; } }
  }
  const subM = [...stemText.matchAll(/[（(]\s*([1-9])\s*[）)]/g)].map((x) => +x[1]);
  let subs = 0; for (const n of subM) if (n === subs + 1) subs = n;
  const blanksN = (stemText.match(/[_＿﹍]{2,}/g) || []).length;
  let type;
  if (optList.length >= 2) type = (choiceKey && choiceKey.length > 1) || /多选|不定项|有多个选项|有两个选项正确/.test(stemText) ? '多选' : '单选';
  else if (/作图|画出|请.{0,6}画|连接.{0,6}(电路|实物)|完成.{0,6}(光路|电路)/.test(stemText) && !/_{2,}/.test(stemText) && (ansHtml.includes('<img') || /如图/.test(ansText + anaText))) type = '作图';
  else if (/实验|探究|测量|测得/.test(stemText) && (blanksN >= 1 || subs >= 1)) type = '实验探究';
  else if (/求[：:：。，、]|计算|求出|多少|解[：:]/.test(stemText) && !/_{2,}/.test(stemText) || (subs >= 1 && /求/.test(stemText))) type = '计算';
  else if (blanksN >= 1) type = '填空';
  else type = '综合分析';
  // ---- 单元/专题
  const hits = UNITS.map((u) => ({ u, n: (full.match(u.re) || []).length })).sort((x, y) => y.n - x.n);
  const best = hits[0];
  const unit = best.n > 0 ? best.u : null;
  const unitTags = hits.filter((h) => h.n >= 1 && h.n >= Math.max(1, best.n * 0.5)).slice(0, 3).map((h) => h.u.name);
  const topicTags = TOPICS.filter(([, re]) => re.test(full)).map(([n]) => n);
  const methodTags = METHODS.filter(([, re]) => re.test(full)).map(([n]) => n);
  const sceneTags = SCENES.filter(([, re]) => re.test(full)).map(([n]) => n);
  const conf = best.n >= 4 ? 'high' : best.n >= 2 ? 'mid' : 'low';
  // ---- 难度(规则)
  const hardN = (full.match(HARD) || []).length;
  const stemLen = stemText.replace(/\s/g, '').length;
  const anaLen = (anaText + ansText).replace(/\s/g, '').length;
  const typeBonus = { 单选: 0, 多选: 0.5, 填空: 0.2, 作图: 0.3, 实验探究: 0.8, 计算: 1.2, 综合分析: 0.6 }[type];
  const score = Math.min(anaLen / 90, 2.5) + Math.min(stemLen / 80, 1.5) + (subs >= 3 ? 1.5 : subs === 2 ? 1 : subs === 1 ? 0.3 : 0) + (stemImgN ? 0.5 : 0) + Math.min(hardN * 0.4, 1.5) + typeBonus + Math.min(ansImgs.length * 0.15, 0.75);
  let level = score < 2.4 ? 1 : score < 3.5 ? 2 : score < 4.6 ? 3 : score < 5.8 ? 4 : 5;
  if (['单选', '填空'].includes(type) && stemLen < 30 && !stemImgN && anaLen < 40) level = 1;
  const flags = [];
  if (conf === 'low') flags.push('needs_review:tag_low_confidence');
  if (!unit) flags.push('unit_unknown');
  if (answerFromAnalysis) flags.push('answer_from_analysis');
  if (tag === null) flags.push('no_source_tag');
  if (imgs.some((i) => /\.(wmf|emf)/i.test(i.src))) flags.push('unrenderable_image');
  // ---- 答案状态
  let answerStatus = 'ok';
  if (optList.length) { if (!choiceKey || [...choiceKey].some((k) => !optList.find((o) => o.key === k))) answerStatus = 'missing'; }
  if (optList.length && choiceKey && !answerFromAnalysis) { const m3 = /故选[:：]?\s*([A-F]{1,5})/.exec(anaText); if (m3 && m3[1] !== choiceKey) { answerStatus = 'unverified'; flags.push('answer_conflicts_with_analysis'); } }
  if (optList.length) {} else if (!ansText && !sections.ans.length) answerStatus = 'missing';
  else if (!ansText && !ansHtml.includes('<img')) answerStatus = 'missing';
  if (/【(答案|解析|分析)】/.test(stemText)) return { drop: 'stem_contains_answer' };
  if (/【(题目|答案|解析|分析|解答)】|undefined/.test(ansText + anaText + optList.map((o) => o.text).join(''))) return { drop: 'marker_leftover' };
  if (!optList.length && (stemText.length < 8 || /^\s*$/.test(stemHtml))) return { drop: 'short_stem' };
  const blankAns = type === '填空' || type === '实验探究' ? ansText.split(/[\s;；]+/).filter(Boolean) : [];
  const sig = (stemText + optList.map((o) => o.text).join('')).replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '');
  return {
    rec: {
      id: 'q_' + id.slice(0, 10),
      source: { site: '精英家教网', site_domain: '1010jiajiao.com', url: 'https://www.1010jiajiao.com/czwl/shiti_id_' + id, fetched_at: mtime, exam_name: tag, school, region, year: yM ? +yM[1] : null, exam_type: examType, tag_raw: tag },
      textbook: ['沪粤版', '人教版'],
      grade: unit ? unit.hy[0] : '中考综合', grade_rj: unit ? unit.rj[0] : null,
      unit: unit ? unit.hy[1] : null, unit_rj: unit ? unit.rj[1] : null, unit_name: unit ? unit.name : null, domain: unit ? unit.domain : '综合',
      type, score: null,
      stem: stemHtml, options: optList.map(({ key, html }) => ({ key, html })),
      answer: ansHtml, ans_text: ansText, choice_key: choiceKey, blanks_n: blanksN, blank_answers: blankAns.length === blanksN && blanksN > 0 ? blankAns : [],
      analysis: anaHtml, subs,
      difficulty: level, difficulty_source: 'rule_quantile', difficulty_score: +score.toFixed(2),
      tags: { unit_tags: unitTags, topic_tags: topicTags, method_tags: methodTags, scene_tags: sceneTags },
      tag_confidence: conf, answer_status: answerStatus, quality_flags: flags,
      has_img: stemImgN + optImgN > 0,
      images: imgs.map(({ name, w, h }) => ({ name, w, h })),
      search: (stemText + ' ' + optList.map((o) => o.text).join(' ')).replace(/\s+/g, ' ').trim(),
    },
    sig, imgSrc: imgs,
  };
}

// ---------- 主流程 ----------
const stats = { cached: 0, parsed: 0, drop: {}, level: {}, type: {}, answer_missing: 0 };
const bump = (o, k) => (o[k] = (o[k] || 0) + 1);
const files = htmlFiles;
stats.cached = files.length;
const cands = [];
for (const f of files) {
  const id = f.replace('.html', '');
  const p = path.join(CACHE, f);
  let r;
  try { r = parsePage(id, fs.readFileSync(p, 'utf8'), fs.statSync(p).mtime.toISOString()); } catch (e) { if (!globalThis.__pe) { globalThis.__pe = 1; console.log("PARSE_ERR", id, e.stack.split("\n").slice(0,3).join(" | ")); } r = { drop: "parse_error" }; }
  if (r.drop) { bump(stats.drop, r.drop); continue; }
  stats.parsed++;
  cands.push(r);
}
const pending = cands.filter((c) => c.rec.answer_status !== 'ok');
stats.answer_missing = pending.length;
let kept = cands.filter((c) => c.rec.answer_status === 'ok');
const before = kept.length;
kept = kept.filter((c) => { if (c.rec.difficulty === 1) { bump(stats.drop, 'L1_too_easy'); return false; } if (!c.rec.tags.unit_tags.length && !c.rec.tags.topic_tags.length) { bump(stats.drop, 'untagged'); return false; } if (c.rec.quality_flags.includes('unrenderable_image')) { bump(stats.drop, 'unrenderable_image'); return false; } return true; });
// 档位: L1 为绝对规则剔除；其余按规则得分分位切分 L2:L3:L4:L5 = 20:40:28:12 (与题库难度分布目标一致)
{
  const pool = kept.slice().sort((a, b) => a.rec.difficulty_score - b.rec.difficulty_score);
  pool.forEach((c, i) => { const q = i / pool.length; c.rec.difficulty = q < 0.2 ? 2 : q < 0.6 ? 3 : q < 0.88 ? 4 : 5; });
}
console.log(`parsed=${stats.parsed} answer_ok=${before} after_difficulty_filter=${kept.length}`);

// 图片下载(缓存 + 校验)，题内任一图片失败则整题剔除(不入库残缺题)
const need = new Map();
for (const c of kept) for (const im of c.imgSrc) need.set(im.src, imgName(im.src));
const brokenImgs = [];
const dims = new Map();
function pngSize(b) { return b.length > 24 && b.readUInt32BE(0) === 0x89504e47 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; }
function decodable(b, name) {
  if (/\.png$/.test(name)) { const s = pngSize(b); return s && s[0] > 0 && s[1] > 0 ? s : null; }
  if (/\.jpe?g$/.test(name)) return b[0] === 0xff && b[1] === 0xd8 && b.length > 200 ? [0, 0] : null;
  if (/\.gif$/.test(name)) return b.slice(0, 3).toString() === 'GIF' ? [b.readUInt16LE(6), b.readUInt16LE(8)] : null;
  return b.length > 100 ? [0, 0] : null;
}
async function dl(src, name) {
  const fp = path.join(IMG, name);
  if (!fs.existsSync(fp)) {
    for (let k = 0; k < 3; k++) {
      try {
        const r = await fetch(src, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PhysicsStudyBot/1.0)' }, signal: AbortSignal.timeout(15000) });
        if (r.ok) { fs.writeFileSync(fp, Buffer.from(await r.arrayBuffer())); break; }
      } catch {}
      await new Promise((r) => setTimeout(r, 400 * (k + 1)));
    }
  }
  if (!fs.existsSync(fp)) return brokenImgs.push({ name, src, reason: 'download_failed' });
  const b = fs.readFileSync(fp);
  const s = decodable(b, name);
  if (!s) { brokenImgs.push({ name, src, reason: 'undecodable' }); return; }
  dims.set(name, { s, md5: md5(b) });
}
const todo = [...need.entries()];
let di = 0, done = 0;
const t0 = Date.now();
await Promise.all(Array.from({ length: 10 }, async () => {
  while (di < todo.length) {
    const [src, name] = todo[di++];
    await dl(src, name);
    if (++done % 500 === 0) console.log(`images ${done}/${todo.length} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
}));
const brokenSet = new Set(brokenImgs.map((b) => b.name));
kept = kept.filter((c) => { if (c.imgSrc.some((i) => brokenSet.has(imgName(i.src)))) { bump(stats.drop, 'broken_image'); return false; } return true; });
for (const c of kept) {
  c.rec.images = c.imgSrc.map((i) => { const d = dims.get(imgName(i.src)); return { name: imgName(i.src), w: i.w || (d && d.s[0]) || 0, h: i.h || (d && d.s[1]) || 0 }; });
  c.imd = c.imgSrc.map((i) => dims.get(imgName(i.src)).md5).sort().join(',');
}

// 去重: 3-gram simhash(64bit) + 图片内容哈希，保留信息最全的一份
function sh(sig) {
  const v = new Int32Array(64);
  for (let i = 0; i + 3 <= sig.length; i++) {
    const g = sig.slice(i, i + 3);
    const h = crypto.createHash('md5').update(g).digest();
    for (let b = 0; b < 64; b++) v[b] += (h[b >> 3] >> (b & 7)) & 1 ? 1 : -1;
  }
  const lo = new Uint32Array(1), hi = new Uint32Array(1);
  for (let b = 0; b < 32; b++) { if (v[b] > 0) lo[0] |= 1 << b; if (v[b + 32] > 0) hi[0] |= 1 << b; }
  return [lo[0], hi[0]];
}
const pc = (x) => { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
for (const c of kept) { c.h = sh(c.sig); c.rec.simhash = c.h[1].toString(16).padStart(8, '0') + c.h[0].toString(16).padStart(8, '0'); }
const rich = (c) => c.rec.analysis.length + c.rec.answer.length + c.rec.images.length * 50;
kept.sort((a, b) => rich(b) - rich(a));
const uniq = []; let dupN = 0;
const byExact = new Map();
for (const c of kept) {
  let dup = null;
  const ek = c.sig + '|' + c.imd;
  if (byExact.has(ek)) dup = byExact.get(ek);
  else if (c.sig.length >= 25) for (const u of uniq) { if (u.imd === c.imd && pc(u.h[0] ^ c.h[0]) + pc(u.h[1] ^ c.h[1]) <= 3) { dup = u; break; } }
  if (dup) { dupN++; (dup.rec.source_alt ||= []).push(c.rec.source.url); continue; }
  byExact.set(ek, c); uniq.push(c);
}
stats.duplicates_merged = dupN;
console.log(`dedupe: ${kept.length} -> ${uniq.length}`);

// 导出
uniq.sort((a, b) => a.rec.id.localeCompare(b.rec.id));
const out = uniq.map((c) => c.rec);
for (const r of out) { bump(stats.level, 'L' + r.difficulty); bump(stats.type, r.type); }
const dist = (fn) => { const m = {}; out.forEach((r) => [].concat(fn(r)).forEach((k) => k && (m[k] = (m[k] || 0) + 1))); return Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1])); };
const summary = {
  generated_at: new Date().toISOString(), pages_cached: stats.cached, parsed: stats.parsed, answer_missing_pending: stats.answer_missing,
  dropped: stats.drop, duplicates_merged: dupN, total_in_bank: out.length, heuristic_script_pages: heuristicCount,
  by_grade: dist((r) => r.grade), by_type: stats.type, by_level: stats.level, by_domain: dist((r) => r.domain), by_unit: dist((r) => r.unit_name),
  by_topic: dist((r) => r.tags.topic_tags), by_method: dist((r) => r.tags.method_tags), by_scene: dist((r) => r.tags.scene_tags),
  by_year: dist((r) => r.source.year), by_region: dist((r) => r.source.region), by_exam_type: dist((r) => r.source.exam_type), by_school: dist((r) => r.source.school),
  with_source_tag: out.filter((r) => r.source.tag_raw).length, with_images: out.filter((r) => r.has_img).length, needs_review: out.filter((r) => r.quality_flags.some((f) => f.startsWith('needs_review'))).length,
  broken_images: brokenImgs.length, topics_under_15: Object.entries(dist((r) => r.tags.topic_tags)).filter(([, n]) => n < 15).map(([k]) => k),
};
fs.writeFileSync(path.join(DATA, 'questions.json'), JSON.stringify(out));
fs.writeFileSync(path.join(DATA, 'pending.json'), JSON.stringify(pending.map((c) => ({ id: c.rec.id, url: c.rec.source.url, type: c.rec.type, reason: c.rec.answer_status }))));
fs.writeFileSync(path.join(REP, 'stats.json'), JSON.stringify(summary, null, 2));
fs.writeFileSync(path.join(REP, 'broken_images.json'), JSON.stringify(brokenImgs, null, 2));
fs.writeFileSync(path.join(REP, 'needs_review.json'), JSON.stringify(out.filter((r) => r.quality_flags.some((f) => f.startsWith('needs_review'))).map((r) => ({ id: r.id, url: r.source.url, flags: r.quality_flags })), null, 2));
fs.writeFileSync(path.join(DATA, 'unit_mapping.json'), JSON.stringify(UNITS.map((u) => ({ key: u.key, name: u.name, domain: u.domain, hy: { grade: u.hy[0], chapter: u.hy[1] }, rj: { grade: u.rj[0], chapter: u.rj[1] } })), null, 2));
console.log(JSON.stringify({ total_in_bank: out.length, by_level: stats.level, by_type: stats.type, by_grade: summary.by_grade, dropped: stats.drop, broken_images: brokenImgs.length }, null, 1));
