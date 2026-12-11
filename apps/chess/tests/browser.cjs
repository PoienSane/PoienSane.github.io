// 先启动 npm run dev -- --host 0.0.0.0；CHROMIUM_PATH 指向本机 Chromium。
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Chess } = require('chess.js');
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
    await click('局面分析');
    await page.waitForFunction(() => document.querySelector('.inspector')?.innerText.includes('上一步 · 黑方（引擎）') && document.querySelector('.inspector')?.innerText.includes('估算 · 前'), { timeout: 45000 });
    await click('棋谱复盘');
    await click('悔棋');
    await page.waitForFunction(() => document.body.innerText.includes('还没有着法'), { timeout: 10000 });
    await click('重做');
    await page.waitForFunction(() => document.body.innerText.includes('e4'), { timeout: 10000 });
    let prompts = 0;
    page.on('dialog', d => { prompts++; return d.type() === 'prompt' ? d.accept('[Event "Test"]\n\n1. e4 e5 2. Nf3 Nc6 *') : d.accept(); });
    await click('粘贴 PGN');
    await page.waitForFunction(() => document.body.innerText.includes('Nf3') && document.body.innerText.includes('Nc6'), { timeout: 10000 });
    assert.equal(prompts, 2); // 内容和替换确认
    const fixture = path.join(os.tmpdir(), `chess-browser-${process.pid}.pgn`);
    fs.writeFileSync(fixture, '1. d4 d5 2. c4 e6 *');
    try {
      const input = await page.$('input[type=file]'); assert(input);
      await input.uploadFile(fixture);
      await page.waitForFunction(() => document.body.innerText.includes('d4') && document.body.innerText.includes('c4'), { timeout: 10000 });
      assert.equal(prompts, 3);
    } finally { fs.rmSync(fixture, { force: true }); }
    await click('局面分析');
    await page.waitForFunction(() => document.querySelector('.inspector')?.innerText.includes('估算 · 前'), { timeout: 45000 });
    assert.match(await page.$eval('.inspector', e => e.innerText), /导入棋谱/);
    await page.waitForSelector('button[aria-label="聚焦第 2 条变例"]', { timeout: 30000 });
    await page.click('button[aria-label="聚焦第 2 条变例"]');
    assert.equal(await page.$eval('button[aria-label="聚焦第 2 条变例"]', e => e.getAttribute('aria-pressed')), 'true');
    assert.equal(await page.$$eval('svg polygon', e => e.length), 1);
    await page.waitForSelector('.candidate-line:first-child .variation-move');
    const mainPieces = () => page.$$eval('.aspect-square.touch-none > div.pointer-events-none.absolute > div[style*="background-image"]', els => els.map(el => [el.parentElement.getAttribute('style'), el.getAttribute('style')]));
    const beforePreview = await mainPieces();
    await page.hover('.candidate-line:first-child .variation-move');
    await page.waitForSelector('[data-variation-preview]');
    const previewText = await page.$eval('.variation-header span', e => e.innerText);
    const san = previewText.split('·')[1].trim().replace(/^\d+\.(?:\.\.)?\s*/, '');
    const game = new Chess(); game.loadPgn('1. d4 d5 2. c4 e6 *'); game.move(san);
    assert.equal(await page.$eval('.mini-board', e => e.dataset.fen), game.fen());
    assert.equal(await page.$eval('.mini-piece-moving', e => getComputedStyle(e).animationName), 'mini-move');
    await page.click('[aria-label="预览下一步"]');
    const secondFen = await page.$eval('.mini-board', e => e.dataset.fen);
    assert.notEqual(secondFen, game.fen());
    await page.click('[aria-label="预览上一步"]');
    assert.equal(await page.$eval('.mini-board', e => e.dataset.fen), game.fen());
    await page.focus('.variation-play');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.$eval('.mini-board', e => e.dataset.fen), secondFen);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.$eval('.mini-board', e => e.dataset.fen), game.fen());
    await page.click('.variation-play');
    await page.waitForFunction(fen => document.querySelector('.mini-board')?.dataset.fen !== fen, {timeout: 5000}, game.fen());
    assert.deepEqual(await mainPieces(), beforePreview);
    await page.keyboard.press('Escape');
    assert.equal(await page.$('[data-variation-preview]'), null);
    const mobile = await browser.newPage();
    try {
      await mobile.setViewport({width: 320, height: 720, isMobile: true, hasTouch: true});
      await mobile.goto(process.env.CHESS_URL || 'http://127.0.0.1:5173/chess/', { waitUntil: 'networkidle2' });
      await mobile.waitForSelector('.candidate-line:first-child .variation-move', {timeout:45000});
      await mobile.tap('.candidate-line:first-child .variation-move');
      await mobile.waitForSelector('[data-variation-preview]');
      const bounds = await mobile.$eval('[data-variation-preview]', el => { const r = el.getBoundingClientRect(); return {left:r.left, top:r.top, right:r.right, bottom:r.bottom, width:innerWidth, height:innerHeight}; });
      assert(bounds.left >= 0 && bounds.top >= 0 && bounds.right <= bounds.width && bounds.bottom <= bounds.height);
      await mobile.click('[aria-label="关闭变例预览"]');
    } finally { await mobile.close(); }
    await click('查看走前局面');
    await page.waitForFunction(() => document.body.innerText.includes('返回最新局面'));
    await click('返回最新局面');
    await page.reload({ waitUntil: 'networkidle2' });
    await page.waitForFunction(() => document.body.innerText.includes('引擎已就绪'), { timeout: 45000 });
    await page.focus('[role="application"]');
    await page.keyboard.press('Enter'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
    await click('棋谱复盘');
    await page.waitForFunction(() => document.body.innerText.includes('e4'), { timeout: 10000 });
    assert(await page.$('svg.geo-icon'));
    assert(!/[\u{1F300}-\u{1FAFF}]/u.test(await page.evaluate(() => document.body.innerText)));
    await page.setViewport({ width: 390, height: 844 });
    const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: innerWidth }));
    assert.equal(dimensions.scroll, dimensions.width);
    for (const theme of ['浅色模式', '深色模式']) {
      await page.click(`button[aria-label="${theme}"]`);
      const expected = theme === '浅色模式' ? 'light' : 'dark';
      assert.equal(await page.$eval('.chess-app', el => el.dataset.theme), expected);
      await page.reload({ waitUntil: 'networkidle2' });
      assert.equal(await page.$eval('.chess-app', el => el.dataset.theme), expected);
      for (const width of [320, 390, 1440]) {
        await page.setViewport({ width, height: 900 });
        for (const tab of ['局面分析', '棋谱复盘', '偏好设置']) {
          await click(tab);
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          const clipped = await page.evaluate(() => [...document.querySelectorAll('button')].flatMap(el => {
            const b = el.getBoundingClientRect(), style = getComputedStyle(el);
            if (!b.width || !b.height || style.visibility === 'hidden') return [];
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), bad = [];
            while (walker.nextNode()) {
              if (!walker.currentNode.textContent.trim()) continue;
              const range = document.createRange(); range.selectNodeContents(walker.currentNode);
              for (const r of range.getClientRects()) if (r.width && (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1)) bad.push(walker.currentNode.textContent.trim());
            }
            return bad;
          }));
          assert.deepEqual(clipped, [], `${theme} ${width}px ${tab} 按钮文字越界`);
        }
      }
    }
    assert.deepEqual(errors, []);
    console.log('浏览器：真实引擎对局、点评、棋谱导入、变例悬停/动画/播放/触屏、键盘、主题及移动布局通过');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
