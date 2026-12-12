// Run against a production preview: CHROMIUM_PATH=... CHESS_URL=http://127.0.0.1:4173/chess/ node tests/offline.cjs
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1400, height: 1000 });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(process.env.CHESS_URL || 'http://127.0.0.1:4173/chess/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.innerText.includes('引擎已就绪'), { timeout: 60000 });
    await page.waitForFunction(() => document.body.innerText.includes('离线资源已备好'), { timeout: 120000 });
    const cachedWasm = await page.evaluate(async () => (await caches.keys()).some(() => true) && (await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).some(r => r.url.endsWith('.wasm'))))).some(Boolean));
    assert(cachedWasm, 'WASM must be cached');
    await page.setOfflineMode(true);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => document.body.innerText.includes('引擎已就绪') && document.body.innerText.includes('离线资源已备好'), { timeout: 60000 });
    await page.waitForSelector('.aspect-square.touch-none');
    const board = await page.$('.aspect-square.touch-none'); const box = await board.boundingBox();
    await page.mouse.click(box.x + 4.5 * box.width / 8, box.y + 6.5 * box.height / 8);
    await page.mouse.click(box.x + 4.5 * box.width / 8, box.y + 4.5 * box.height / 8);
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('棋谱复盘')).click());
    await page.waitForFunction(() => [...document.querySelectorAll('.inspector button.font-mono')].length >= 2, { timeout: 60000 });
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('局面分析')).click());
    await page.waitForSelector('.position-facts summary');
    await page.click('.position-facts summary');
    assert.equal(await page.$$('.position-fact').then(a => a.length), 18);
    assert.deepEqual(errors, []);
    console.log('离线缓存、断网重载、引擎启动与局面扫描通过');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
