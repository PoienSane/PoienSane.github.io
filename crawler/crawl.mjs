// 精英家教网(1010jiajiao.com) 初中物理 adapter —— 雪球式发现 + 本地缓存 + 断点续抓
// robots.txt: Allow: /  (已核对)。无登录/付费墙/验证码。遇到拦截(403/429/验证码)立即退避，连续失败则停止，不绕过。
// 用法: node crawler/crawl.mjs [目标页数=9000] [RPS=3]
import fs from 'node:fs';
import path from 'node:path';

const TARGET = Number(process.argv[2] || 9000);
const RPS = Number(process.argv[3] || process.env.CRAWL_RPS || 3);
const CONC = 4;
const ROOT = path.resolve('data');
const CACHE = path.join(ROOT, 'cache');
fs.mkdirSync(CACHE, { recursive: true });
const UA = 'Mozilla/5.0 (compatible; PhysicsStudyBot/1.0; educational research; contact: local)';
const BASE = 'https://www.1010jiajiao.com/czwl/shiti_id_';
const dec = new TextDecoder('gbk');
const idRe = /czwl\/shiti_id_([0-9a-f]{32})/g;

const seen = new Set(fs.readdirSync(CACHE).map((f) => f.replace('.html', '')));
const frontier = new Set();
const fails = new Map();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function harvest(html) {
  let m;
  idRe.lastIndex = 0;
  while ((m = idRe.exec(html))) if (!seen.has(m[1])) frontier.add(m[1]);
}
async function get(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9' }, signal: AbortSignal.timeout(15000) });
  if (r.status === 403 || r.status === 429 || r.status === 503) throw Object.assign(new Error('blocked ' + r.status), { blocked: true });
  if (!r.ok) throw new Error('http ' + r.status);
  return dec.decode(await r.arrayBuffer());
}

// 种子
const seeds = ['https://www.1010jiajiao.com/czwl/index.php', 'https://www.1010jiajiao.com/timu3.php', 'https://www.1010jiajiao.com/xiti.php', 'https://www.1010jiajiao.com/timu.php', 'https://www.1010jiajiao.com/shiti/searchlist/'];
// 断点续抓: 由缓存重建 frontier
for (const f of fs.readdirSync(CACHE)) harvest(fs.readFileSync(path.join(CACHE, f), 'utf8'));
log(`cache=${seen.size} frontier=${frontier.size} target=${TARGET} rps=${RPS}`);
if (frontier.size < 5) {
  for (const s of seeds) {
    try { harvest(await get(s)); } catch (e) { log('seed fail', s, e.message); }
  }
  log('seeded frontier', frontier.size);
}

let last = 0;
async function throttle() {
  const gap = 1000 / RPS;
  const now = Date.now();
  const at = Math.max(now, last + gap) + Math.random() * gap * 0.3; // 随机抖动
  last = at;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}
let blockedStreak = 0, ok = 0, bad = 0, stop = false;
const t0 = Date.now();
function pick() {
  const arr = frontier.size > 3000 ? null : [...frontier];
  let id;
  if (arr) id = arr[Math.floor(Math.random() * arr.length)];
  else { // 大集合: 取迭代器前若干个随机
    const k = Math.floor(Math.random() * 50); const it = frontier.values(); let v;
    for (let i = 0; i <= k; i++) v = it.next().value;
    id = v;
  }
  frontier.delete(id);
  return id;
}
async function worker() {
  while (!stop && seen.size < TARGET && frontier.size) {
    const id = pick();
    if (!id || seen.has(id)) continue;
    await throttle();
    try {
      const html = await get(BASE + id);
      if (!html.includes('timutext')) throw new Error('no-question-block');
      seen.add(id);
      fs.writeFileSync(path.join(CACHE, id + '.html'), html);
      harvest(html);
      ok++; blockedStreak = 0;
      if (ok % 100 === 0) log(`ok=${ok} total=${seen.size} frontier=${frontier.size} fail=${bad} ${(ok / ((Date.now() - t0) / 1000)).toFixed(2)}/s`);
    } catch (e) {
      bad++;
      if (e.blocked) {
        blockedStreak++;
        log('BLOCKED', e.message, '退避 30s');
        await new Promise((r) => setTimeout(r, 30000));
        if (blockedStreak >= 5) { log('连续被拦截，停止(不绕过)'); stop = true; }
      } else {
        const n = (fails.get(id) || 0) + 1; fails.set(id, n);
        if (n < 3) frontier.add(id);
      }
    }
  }
}
await Promise.all(Array.from({ length: CONC }, worker));
log(`DONE cached=${seen.size} ok=${ok} fail=${bad} frontier=${frontier.size} elapsed=${((Date.now() - t0) / 1000).toFixed(0)}s`);
