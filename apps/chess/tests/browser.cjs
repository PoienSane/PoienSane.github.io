// 先启动 npm run dev -- --host 0.0.0.0；CHROMIUM_PATH 指向本机 Chromium。
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
(async () => {
  if (!process.env.CHROMIUM_PATH) throw new Error('请设置 CHROMIUM_PATH');
  const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 1400, height: 1000 });
    await page.goto(process.env.CHESS_URL || 'http://127.0.0.1:5173/chess/', { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForFunction(() => document.body.innerText.includes('引擎已就绪'), { timeout: 45000 });
    const click = async label => page.evaluate(label => {
      const button = [...document.querySelectorAll('button')].find(e => e.textContent.includes(label));
      if (!button) throw new Error('缺少按钮：' + label);
      button.click();
    }, label);
    const board = await page.$('.aspect-square.touch-none');
    assert(board); const box = await board.boundingBox(); assert(box);
    const square = async (file, rank) => page.mouse.click(box.x + (file + .5) * box.width / 8, box.y + (8 - rank + .5) * box.height / 8);
    await square(4, 2); await square(4, 4);
    await click('棋谱复盘');
    // 等待黑方应对真实落子，而不仅是初始状态中的“轮到你走棋”。
    await page.waitForFunction(() => {
      const panel = document.querySelector('.inspector');
      const moves = [...(panel?.querySelectorAll('button.font-mono') || [])].map(b => b.textContent.trim());
      return moves.length >= 2 && moves[0].startsWith('e4');
    }, { timeout: 45000 });
    await click('悔棋');
    await page.waitForFunction(() => document.body.innerText.includes('还没有着法'), { timeout: 10000 });
    await click('重做');
    await page.waitForFunction(() => document.body.innerText.includes('e4'), { timeout: 10000 });
    let prompts = 0;
    page.on('dialog', d => { prompts++; return d.type() === 'prompt' ? d.accept('[Event "Test"]\n\n1. e4 e5 2. Nf3 Nc6 *') : d.accept(); });
    await click('导入 PGN');
    await page.waitForFunction(() => document.body.innerText.includes('Nf3') && document.body.innerText.includes('Nc6'), { timeout: 10000 });
    assert.equal(prompts, 2); // 内容和替换确认
    await page.setViewport({ width: 390, height: 844 });
    const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
    assert.equal(dimensions.scroll, dimensions.width);
    assert.deepEqual(errors, []);
    console.log('浏览器：引擎就绪、合法走棋及电脑应对、悔棋重做、PGN 导入和移动端宽度通过');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
