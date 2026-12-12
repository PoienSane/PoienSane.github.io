'use strict';
/**
 * 初中物理题库爬虫 —— 主程序
 * 数据源：精英家教网(1010jiajiao.com) 初中物理题库（静态HTML，含题干/选项/答案/解析/图片/来源试卷）
 * 流程：列表页(随机抽样分页) → 详情页(答案解析) → 清洗/公式转LaTeX/KaTeX校验 → 下载图片 → 按 题型/板块 存盘
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');
const P = require('./parse');
const { createServer } = require('./server');

const ROOT = path.resolve(__dirname, '..');
const argv = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
  return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true];
}));

// ───────────────────────── 配置 ─────────────────────────
const DEFAULTS = {
  targetTotal: 6000,        // 目标题目总数
  minPerType: 500,          // 每种题型至少多少题（作图题等稀有题型会专门补抓）
  maxPerType: 1800,         // 每种题型最多多少题（防止选择题占满）
  concurrency: 5,           // 详情页并发
  scanConcurrency: 3,       // 列表页并发
  imageConcurrency: 6,      // 图片并发
  delayMs: 150,             // 每次请求之间的基础间隔（礼貌爬取）
  famousFirstPages: 1500,   // 前N个列表页只收"中考真题/名校/学校试卷"来源的题（名校优先）
  maxScanPages: 30000,      // 最多扫描多少个列表页（每页10题）
  requestTimeoutMs: 25000,
  downloadImages: true,
  port: 8765,
  openBrowser: true,
  outputDir: 'output',
};
const CONFIG_PATH = path.join(ROOT, 'config.json');
let userCfg = {};
try { userCfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); } catch { /* 首次运行 */ }
const cfg = { ...DEFAULTS, ...userCfg };
for (const k of ['targetTotal', 'minPerType', 'maxPerType', 'concurrency', 'maxScanPages', 'famousFirstPages', 'port', 'delayMs']) {
  if (argv[k] !== undefined) cfg[k] = Number(argv[k]);
}
if (argv.out) cfg.outputDir = String(argv.out);
if (argv['no-open']) cfg.openBrowser = false;
if (argv['no-images']) cfg.downloadImages = false;
if (!fs.existsSync(CONFIG_PATH) && !argv.selftest) {
  try { fs.writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULTS, null, 2)); } catch { /* ignore */ }
}
const OUT = path.isAbsolute(cfg.outputDir) ? cfg.outputDir : path.join(ROOT, cfg.outputDir);
const DIRS = {
  questions: path.join(OUT, 'questions'),
  byType: path.join(OUT, 'by_type'),
  images: path.join(OUT, 'images'),
  logs: path.join(OUT, 'logs'),
};
for (const d of [OUT, ...Object.values(DIRS)]) fs.mkdirSync(d, { recursive: true });

// ───────────────────────── 状态 / 事件 ─────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const startedAt = Date.now();
const S = {
  total: 0,
  perType: Object.fromEntries(P.TYPES.map((t) => [t, 0])),
  perTopic: Object.fromEntries(P.TOPIC_NAMES.map((t) => [t, 0])),
  perTier: { A: 0, B: 0, C: 0 },
  pending: Object.fromEntries(P.TYPES.map((t) => [t, 0])),
  scannedPages: 0,
  scannedItems: 0,
  skippedDup: 0,
  skippedQuota: 0,
  skippedTier: 0,
  detailOk: 0,
  detailFail: 0,
  noAnswer: 0,
  requests: 0,
  httpErrors: 0,
  imagesOk: 0,
  imagesFail: 0,
  formulas: 0,
  formulaFail: 0,
  withImages: 0,
  phase: 1,
  paused: false,
  stopped: false,
  finished: false,
  cursor: 0,
  startedAt,
  target: cfg.targetTotal,
  minPerType: cfg.minPerType,
  maxPerType: cfg.maxPerType,
  rate: 0,
  config: cfg,
};
const logBuf = [];
const recent = [];
let logStream = null;
const clients = new Set();

function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) { try { res.write(msg); } catch { clients.delete(res); } }
}
function ts() { return new Date().toLocaleTimeString('zh-CN', { hour12: false }); }
function log(level, msg, extra) {
  const line = { t: ts(), level, msg, ...(extra || {}) };
  logBuf.push(line);
  if (logBuf.length > 400) logBuf.shift();
  const plain = `${line.t} [${level}] ${msg}`;
  console.log(plain);
  try {
    if (!logStream) logStream = fs.createWriteStream(path.join(DIRS.logs, 'crawl.log'), { flags: 'a' });
    logStream.write(plain + '\n');
  } catch { /* ignore */ }
  broadcast('log', line);
}

// ───────────────────────── 已有数据（断点续爬） ─────────────────────────
const seenIds = new Set();
const seenText = new Set();
const ALL_JSONL = path.join(OUT, 'all_questions.jsonl');
const STATE_PATH = path.join(OUT, 'state.json');
const allQuestions = []; // 浏览用（内存中保存完整题目）

function loadExisting() {
  if (!fs.existsSync(ALL_JSONL)) return;
  const lines = fs.readFileSync(ALL_JSONL, 'utf8').split('\n').filter(Boolean);
  for (const l of lines) {
    try {
      const q = JSON.parse(l);
      seenIds.add(q.id);
      if (q.textHash) seenText.add(q.textHash);
      S.total++;
      S.perType[q.type] = (S.perType[q.type] || 0) + 1;
      S.perTopic[q.topic] = (S.perTopic[q.topic] || 0) + 1;
      S.perTier[q.tier] = (S.perTier[q.tier] || 0) + 1;
      allQuestions.push(q);
    } catch { /* 跳过坏行 */ }
  }
  let st = {};
  try { st = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')); } catch { /* none */ }
  S.cursor = st.cursor || 0;
  S.scannedPages = st.scannedPages || 0;
  S.scannedItems = st.scannedItems || 0;
  S.formulas = st.formulas || 0;
  S.formulaFail = st.formulaFail || 0;
  S.imagesOk = st.imagesOk || 0;
  S.imagesFail = st.imagesFail || 0;
  S.withImages = st.withImages || 0;
  log('info', `检测到已有数据：${S.total} 题，将从上次进度继续（游标 ${S.cursor}）`);
}
function saveState() {
  const st = { cursor: S.cursor, scannedPages: S.scannedPages, scannedItems: S.scannedItems, formulas: S.formulas, formulaFail: S.formulaFail, imagesOk: S.imagesOk, imagesFail: S.imagesFail, withImages: S.withImages, savedAt: new Date().toISOString() };
  try { fs.writeFileSync(STATE_PATH, JSON.stringify(st)); } catch { /* ignore */ }
}
function writeSummary() {
  const sum = {
    生成时间: new Date().toLocaleString('zh-CN'),
    题目总数: S.total,
    按题型: S.perType,
    按板块: S.perTopic,
    按来源等级: { 'A(中考真题/名校)': S.perTier.A, 'B(学校试卷)': S.perTier.B, 'C(其它)': S.perTier.C },
    图片下载成功: S.imagesOk,
    图片下载失败: S.imagesFail,
    公式总数: S.formulas,
    公式KaTeX校验失败回退为文本: S.formulaFail,
    目录说明: {
      'all_questions.jsonl': '全部题目（每行一题，JSON）',
      'by_type/<题型>.jsonl': '按题型汇总',
      'questions/<题型>/<板块>/<id>.json': '单题文件',
      'images/': '题目图片（题目JSON里相对路径 images/xx/xxx.png）',
      'logs/crawl.log': '爬取日志',
    },
  };
  try { fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(sum, null, 2)); } catch { /* ignore */ }
}

// ───────────────────────── 网络层 ─────────────────────────
const UAS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
];
let slowdown = 0; // 自适应降速
class Sem {
  constructor(n) { this.n = n; this.q = []; }
  async acquire() { if (this.n > 0) { this.n--; return; } await new Promise((r) => this.q.push(r)); }
  release() { const r = this.q.shift(); if (r) r(); else this.n++; }
}
async function waitIfPaused() {
  while (S.paused && !S.stopped) await sleep(300);
}
async function http(url, { binary = false, retries = 4, referer = P.SITE + '/' } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    if (S.stopped) throw new Error('stopped');
    await waitIfPaused();
    await sleep(cfg.delayMs + Math.random() * cfg.delayMs + slowdown);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), cfg.requestTimeoutMs);
    try {
      S.requests++;
      const res = await fetch(url, {
        signal: ac.signal,
        redirect: 'follow',
        headers: { 'user-agent': UAS[Math.floor(Math.random() * UAS.length)], accept: binary ? 'image/*,*/*;q=0.8' : 'text/html,application/xhtml+xml,*/*;q=0.8', 'accept-language': 'zh-CN,zh;q=0.9', referer },
      });
      if (res.status === 429 || res.status === 503 || res.status === 403) {
        slowdown = Math.min(slowdown * 1.6 + 300, 6000);
        throw new Error('HTTP ' + res.status + '（服务器限流，自动降速）');
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      slowdown = Math.max(0, slowdown * 0.9 - 10);
      return { buf, type: res.headers.get('content-type') || '' };
    } catch (e) {
      lastErr = e;
      S.httpErrors++;
      if (i < retries) await sleep(800 * (i + 1) + Math.random() * 500);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}
async function getHtml(url) {
  const { buf, type } = await http(url);
  return P.decodeBuffer(buf, type);
}

// 图片下载
const imgSem = new Sem(cfg.imageConcurrency);
const imgCache = new Map(); // url -> relative path | null
async function downloadImage(url) {
  if (imgCache.has(url)) return imgCache.get(url);
  const hash = crypto.createHash('sha1').update(url).digest('hex');
  let ext = (/\.(png|jpe?g|gif|webp|svg|bmp)(?:$|\?)/i.exec(url) || [])[1] || 'png';
  ext = ext.toLowerCase();
  const rel = `images/${hash.slice(0, 2)}/${hash}.${ext}`;
  const abs = path.join(OUT, rel);
  if (fs.existsSync(abs) && fs.statSync(abs).size > 0) { imgCache.set(url, rel); return rel; }
  await imgSem.acquire();
  try {
    const { buf, type } = await http(url, { binary: true, retries: 3 });
    if (!buf.length || /text\/html/i.test(type)) throw new Error('非图片内容');
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, buf);
    S.imagesOk++;
    imgCache.set(url, rel);
    broadcast('image', { rel, url, bytes: buf.length });
    return rel;
  } catch (e) {
    S.imagesFail++;
    log('warn', `图片下载失败：${url.slice(-70)}（${e.message}）`);
    imgCache.set(url, null);
    return null;
  } finally {
    imgSem.release();
  }
}
function escAttr(s) { return s.replace(/&/g, '&amp;'); }
async function localizeImages(html, urls) {
  let out = html;
  const map = {};
  await Promise.all(urls.map(async (u) => {
    const rel = cfg.downloadImages ? await downloadImage(u) : null;
    map[u] = rel;
  }));
  for (const [u, rel] of Object.entries(map)) {
    if (!rel) continue;
    out = out.split(`src="${u}"`).join(`src="${rel}"`).split(`src="${escAttr(u)}"`).join(`src="${rel}"`);
  }
  return { html: out, map };
}

// ───────────────────────── 抓取流程 ─────────────────────────
const detailQueue = [];
let totalPages = 235361;
let scanDone = false;
let activeDetail = 0;

function gcd(a, b) { return b ? gcd(b, a % b) : a; }
function makePager(N, seed) {
  let a = 100003 + (seed % 5000) * 2;
  while (gcd(a, N) !== 1) a += 2;
  const b = (seed * 7919) % N;
  return (k) => (a * (k % N) + b) % N;
}

function preType(it) {
  return P.classifyType({ listType: it.listType, stemText: it.stemPreview, answerText: '', optionsCount: /A[.．、]/.test(it.stemPreview) && /B[.．、]/.test(it.stemPreview) ? 4 : 0 });
}
function typesNeeded() {
  return P.TYPES.filter((t) => S.perType[t] + S.pending[t] < cfg.minPerType);
}
function canAccept(type) {
  if (S.perType[type] + S.pending[type] >= cfg.maxPerType) return false;
  if (S.total + sumPending() >= cfg.targetTotal) {
    // 已达总量：只补不足最低数量的题型
    return S.perType[type] + S.pending[type] < cfg.minPerType;
  }
  return true;
}
function sumPending() { return Object.values(S.pending).reduce((a, b) => a + b, 0); }
function isComplete() {
  if (S.total < cfg.targetTotal) return false;
  return P.TYPES.every((t) => S.perType[t] >= cfg.minPerType);
}

async function scanner(workerId, pager) {
  while (!S.stopped) {
    await waitIfPaused();
    if (isComplete()) break;
    if (S.scannedPages >= cfg.maxScanPages) break;
    if (detailQueue.length > 60) { await sleep(300); continue; }
    const k = S.cursor++;
    const page = pager(k);
    try {
      const html = await getHtml(`${P.SITE}/czwl/shiti_page_${page}`);
      const { items } = P.parseList(html);
      S.scannedPages++;
      S.phase = S.scannedPages < cfg.famousFirstPages ? 1 : 2;
      let acc = 0;
      for (const it of items) {
        S.scannedItems++;
        if (seenIds.has(it.id)) { S.skippedDup++; continue; }
        const info = P.analyzeSource(it.source);
        if (S.phase === 1 && info.tier === 'C') { S.skippedTier++; continue; }
        const ptype = preType(it);
        if (!canAccept(ptype)) { S.skippedQuota++; continue; }
        seenIds.add(it.id);
        S.pending[ptype]++;
        detailQueue.push({ ...it, ptype, info });
        acc++;
      }
      if (S.scannedPages % 10 === 0 || acc > 0 && S.scannedPages < 6) {
        log('info', `列表页 #${page}：${items.length} 题，入队 ${acc}（已扫描 ${S.scannedPages} 页，队列 ${detailQueue.length}，阶段${S.phase === 1 ? '①名校/真题优先' : '②全量补齐'}）`);
      }
    } catch (e) {
      if (e.message === 'stopped') break;
      log('error', `列表页 #${page} 抓取失败：${e.message}`);
    }
  }
  scanDone = true;
}

function saveQuestion(q) {
  const dirT = path.join(DIRS.questions, q.type, q.topic);
  fs.mkdirSync(dirT, { recursive: true });
  fs.writeFileSync(path.join(dirT, q.id + '.json'), JSON.stringify(q, null, 2));
  fs.appendFileSync(ALL_JSONL, JSON.stringify(q) + '\n');
  fs.appendFileSync(path.join(DIRS.byType, q.type + '.jsonl'), JSON.stringify(q) + '\n');
}

async function processItem(it) {
  let d;
  try {
    d = P.parseDetail(await getHtml(it.url), it.url);
  } catch (e) {
    S.pending[it.ptype]--;
    S.detailFail++;
    seenIds.delete(it.id);
    if (e.message !== 'stopped') log('error', `详情页失败：${it.url}（${e.message}）`);
    return;
  }
  S.pending[it.ptype]--;
  if (!d || (!d.stem.text && !d.stem.images.length)) {
    S.detailFail++;
    log('warn', `详情页无题目（跳过）：${it.url}`);
    return;
  }
  const hasAns = !!(d.answerHtml || d.analysisHtml || d.solution.images.length);
  if (!hasAns) { S.noAnswer++; log('warn', `无答案（跳过）：${it.id}`); return; }

  const answerText = P.htmlToText(d.answerHtml + ' ' + d.analysisHtml);
  const type = P.classifyType({ listType: it.listType, stemText: d.stem.text + ' ' + d.options.map((o) => o.text).join(' '), answerText, optionsCount: d.options.length, answerShort: P.htmlToText(d.answerHtml) });
  if (S.perType[type] >= cfg.maxPerType) { S.skippedQuota++; return; }
  const topic = P.classifyTopic(d.stem.text + ' ' + answerText);
  const textHash = crypto.createHash('sha1').update(d.stem.text.replace(/\s+/g, '') + d.options.map((o) => o.text).join('')).digest('hex').slice(0, 20);
  if (seenText.has(textHash)) { S.skippedDup++; return; }
  seenText.add(textHash);

  // 图片本地化
  const allImgs = [...new Set([...d.stem.images, ...d.options.flatMap((o) => o.images), ...d.solution.images])];
  const loc = await localizeImages(JSON.stringify({ stem: d.stem.html, options: d.options.map((o) => o.html), answer: d.answerHtml, analysis: d.analysisHtml }), allImgs);
  const L = JSON.parse(loc.html);
  const imgMap = {};
  for (const u of allImgs) imgMap[u] = loc.map[u] || null;

  const info = it.info;
  const formulas = [...d.stem.formulas, ...d.solution.formulas, ...d.options.flatMap((o) => (o.html.match(/\$[^$]+\$/g) || []))];
  const failedF = d.stem.failedFormulas + d.solution.failedFormulas;
  const q = {
    id: it.id,
    subject: '初中物理',
    type,
    topic,
    tier: info.tier,
    tierDesc: info.tier === 'A' ? '中考真题/名校' : info.tier === 'B' ? '学校试卷' : '其它来源',
    source: it.source || '',
    year: info.year,
    province: info.province,
    isZhongkao: info.isZhongkao,
    isFamous: info.isFamous,
    stem: L.stem,
    options: d.options.map((o, i) => ({ label: o.label, html: L.options[i] })),
    answer: L.answer,
    analysis: L.analysis,
    answerIsImage: !d.answerHtml.replace(/<img[^>]*>/g, '').replace(/<[^>]+>/g, '').trim() && d.solution.images.length > 0,
    stemText: d.stem.text,
    answerText,
    images: allImgs.map((u) => ({ url: u, local: imgMap[u] })),
    hasImage: allImgs.length > 0,
    formulaCount: formulas.length,
    formulaFailed: failedF,
    listType: it.listType,
    url: it.url,
    textHash,
    crawledAt: new Date().toISOString(),
  };
  saveQuestion(q);
  allQuestions.push(q);
  S.total++;
  S.perType[type]++;
  S.perTopic[topic]++;
  S.perTier[q.tier]++;
  S.detailOk++;
  S.formulas += formulas.length;
  S.formulaFail += failedF;
  if (q.hasImage) S.withImages++;
  const preview = { id: q.id, type, topic, tier: q.tier, tierDesc: q.tierDesc, source: q.source, stem: q.stem, options: q.options, answer: q.answer, analysis: q.analysis, images: q.images.length, formulas: formulas.length, url: q.url };
  recent.push(preview);
  if (recent.length > 15) recent.shift();
  broadcast('question', preview);
  log('ok', `✔ #${S.total} [${type}｜${topic}｜${q.tierDesc}] ${d.stem.text.replace(/\s+/g, ' ').slice(0, 42)}…  图${allImgs.length} 公式${formulas.length}`);
}

async function detailWorker() {
  while (!S.stopped) {
    await waitIfPaused();
    const it = detailQueue.shift();
    if (!it) {
      if (scanDone) break;
      await sleep(200);
      continue;
    }
    activeDetail++;
    try { await processItem(it); } catch (e) { log('error', `处理失败 ${it.id}：${e.message}`); } finally { activeDetail--; }
  }
}

// ───────────────────────── 启动 ─────────────────────────
function openBrowser(url) {
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

function snapshot() {
  const elapsed = (Date.now() - startedAt) / 1000;
  return { ...S, elapsed, recentLen: recent.length, queue: detailQueue.length, active: activeDetail, slowdown: Math.round(slowdown) };
}

async function main() {
  const browseOnly = !!argv.browse;
  loadExisting();

  const server = await createServer({
    port: cfg.port,
    root: ROOT,
    out: OUT,
    clients,
    getInit: () => ({ stats: snapshot(), logs: logBuf, recent, browseOnly }),
    getQuestions: () => allQuestions,
    meta: { types: P.TYPES, topics: P.TOPIC_NAMES },
    control: (action) => {
      if (action === 'pause') { S.paused = true; log('warn', '⏸ 已暂停'); }
      if (action === 'resume') { S.paused = false; log('info', '▶ 已继续'); }
      if (action === 'stop') { S.stopped = true; log('warn', '■ 收到停止指令，正在保存…'); }
      return { paused: S.paused, stopped: S.stopped };
    },
  });
  const url = `http://localhost:${server.port}/`;
  console.log('\n==============================================');
  console.log(' 实时监视页面：' + url);
  console.log(' 数据输出目录：' + OUT);
  console.log('==============================================\n');
  if (cfg.openBrowser) openBrowser(url);

  if (browseOnly) {
    log('info', '题库浏览模式（不爬取）。关闭窗口即可退出。');
    return new Promise(() => {});
  }

  log('info', `开始爬取：目标 ${cfg.targetTotal} 题，每种题型 ≥${cfg.minPerType} 题；名校/真题优先扫描前 ${cfg.famousFirstPages} 个列表页`);
  // 探测总页数
  try {
    const html = await getHtml(`${P.SITE}/czwl/shiti_page_0`);
    const { items, maxPage } = P.parseList(html);
    if (!items.length) throw new Error('列表页没有解析到题目');
    if (maxPage > 100) totalPages = maxPage + 1;
    log('ok', `站点连通 ✔ 初中物理题库共约 ${totalPages} 页（每页10题 ≈ ${(totalPages * 10 / 10000).toFixed(0)} 万题）`);
  } catch (e) {
    log('error', `无法连接题库站点：${e.message}。请检查网络后重试（程序会继续尝试）`);
  }
  let seed = 0;
  try { seed = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')).seed || 0; } catch { /* ignore */ }
  if (!seed) seed = 1 + Math.floor(Math.random() * 90000);
  fs.writeFileSync(STATE_PATH, JSON.stringify({ ...JSON.parse(fs.existsSync(STATE_PATH) ? fs.readFileSync(STATE_PATH, 'utf8') : '{}'), seed }));
  const pager = makePager(totalPages, seed);

  const tick = setInterval(() => {
    const el = (Date.now() - startedAt) / 60000;
    S.rate = el > 0 ? +(S.detailOk / el).toFixed(1) : 0;
    broadcast('stats', snapshot());
  }, 1000);
  const saver = setInterval(() => { saveState(); writeSummary(); }, 5000);

  const workers = [];
  for (let i = 0; i < cfg.scanConcurrency; i++) workers.push(scanner(i, pager));
  for (let i = 0; i < cfg.concurrency; i++) workers.push(detailWorker());
  await Promise.all(workers);

  clearInterval(tick);
  clearInterval(saver);
  S.finished = true;
  saveState();
  writeSummary();
  broadcast('stats', snapshot());
  const short = P.TYPES.filter((t) => S.perType[t] < cfg.minPerType);
  log('ok', `🎉 爬取结束：共 ${S.total} 题（A级真题/名校 ${S.perTier.A}，B级学校试卷 ${S.perTier.B}，其它 ${S.perTier.C}），图片 ${S.imagesOk} 张`);
  if (short.length) log('warn', `以下题型未达到 ${cfg.minPerType} 题：${short.map((t) => `${t}(${S.perType[t]})`).join('、')}。可把 config.json 里的 maxScanPages 调大后重新运行，会自动续爬。`);
  log('info', `数据已保存到：${OUT}`);
  if (argv.selftest || argv.exit) { server.close(); process.exit(0); }
  return new Promise(() => {});
}

process.on('SIGINT', () => { S.stopped = true; saveState(); writeSummary(); setTimeout(() => process.exit(0), 500); });
process.on('unhandledRejection', (e) => log('error', '未处理异常：' + (e && e.message)));
main().catch((e) => { console.error(e); process.exit(1); });
