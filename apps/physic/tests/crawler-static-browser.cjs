// Test an independently built full-data static preview. Never intercept its data.
// CHROMIUM=/path/to/chromium TEST_URL=http://localhost:5184/physic/ node tests/crawler-static-browser.cjs
const assert = require('node:assert/strict');
const puppeteer = require('../../chess/node_modules/puppeteer-core');
if (!process.env.CHROMIUM) throw Error('需要设置 CHROMIUM');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM, args:['--no-sandbox'], env:process.env });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({width:1400,height:1000});
    await page.goto(process.env.TEST_URL || 'http://localhost:5184/physic/', {waitUntil:'networkidle0',timeout:60000});
    await page.waitForSelector('article.card', {timeout:30000});
    const result = await page.evaluate(async () => {
      const imgs = [...document.querySelectorAll('article.card img')];
      for (const image of imgs) image.loading = 'eager';
      await Promise.all(imgs.map(image => image.decode().catch(() => {})));
      return { body:document.body.innerText, cards:document.querySelectorAll('article.card').length, math:document.querySelectorAll('article.card .katex').length, images:imgs.map(i => ({src:i.getAttribute('src'), loaded:i.naturalWidth>0})) };
    });
    assert(result.body.includes('7,282'), '未加载预期题库总数');
    assert(result.cards > 0 && result.math > 0, '题目或公式未显示');
    assert(result.images.length > 0 && result.images.every(i => i.src.startsWith('/physic/img/') && i.loaded), '题图地址或加载异常');
    assert.deepEqual(errors, []);
    console.log(`static preview passed: ${result.cards} cards, ${result.math} formulas, ${result.images.length} images`);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
