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
    // 引擎未响应时，界面和棋盘仍应独立呈现。
    const slow = await browser.newPage();
    try {
      await slow.evaluateOnNewDocument(() => { window.Worker = class extends EventTarget { postMessage() {} terminate() {} }; });
      await slow.goto(process.env.CHESS_URL || 'http://127.0.0.1:5173/chess/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await slow.waitForSelector('.aspect-square.touch-none', {timeout: 15000});
      assert.match(await slow.$eval('.engine-badge', el => el.innerText), /引擎载入中/);
    } finally { await slow.close(); }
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
    const imgs = await page.$$eval('.aspect-square.touch-none > div.pointer-events-none.absolute > div[style*="background-image"]', async els => Promise.all(els.map(el => new Promise(resolve => { const m = el.style.backgroundImage.match(/^url\(["']?(.*?)["']?\)$/); const img = new Image(); img.onload = () => resolve(img.naturalWidth > 0); img.onerror = () => resolve(false); img.src = m ? m[1] : ''; }))));
    assert.equal(imgs.length, 32); assert(imgs.every(Boolean), '棋子 SVG 必须能解码显示');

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
    assert.match(await page.$eval('[data-move-comment]', e => e.innerText), /引擎首选|深度不足/);
    await page.$eval('.move-lesson summary', el => el.click());
    assert.match(await page.$eval('.move-lesson', el => el.innerText), /检查|比较/);
    assert.match(await page.$eval('.position-coach', e => e.innerText), /合法着法/);
    await page.$eval('.forcing-list summary', el => el.click());
    assert.match(await page.$eval('.forcing-list', el => el.innerText), /将军：.*吃子：/s);
    await page.waitForSelector('button[aria-label="聚焦第 2 条变例"]', { timeout: 30000 });
    assert.equal(await page.$('.candidate-comparison'), null);
    assert(!await page.evaluate(() => document.body.innerText.includes('比较前两条候选')));
    await page.click('button[aria-label="聚焦第 2 条变例"]');
    assert.equal(await page.$eval('button[aria-label="聚焦第 2 条变例"]', e => e.getAttribute('aria-pressed')), 'true');
    assert.equal(await page.$$eval('svg polygon', e => e.length), 1);
    await page.waitForFunction(() => document.querySelector('.wdl-summary')?.getAttribute('aria-label')?.includes('白胜'), {timeout:30000});
    await page.$eval('.wdl-help summary', e => e.click());
    assert.match(await page.$eval('.wdl-help', e => e.innerText), /不是实际对局胜率/);
    const wdlLabel = await page.$eval('.wdl-summary', e => e.getAttribute('aria-label'));
    const wdlNumbers = [...wdlLabel.matchAll(/([0-9.]+)%/g)].map(m => Number(m[1]));
    assert.equal(wdlNumbers.length, 3); assert(Math.abs(wdlNumbers.reduce((a,b)=>a+b, 0) - 100) < .2);
    assert.match(await page.$eval('.arrow-lock', e => e.innerText), /箭头锁定/);
    const lockedArrow = await page.$eval('svg polygon', e => [e.dataset.from, e.dataset.to]);
    await new Promise(resolve => setTimeout(resolve, 2200));
    assert.deepEqual(await page.$eval('svg polygon', e => [e.dataset.from, e.dataset.to]), lockedArrow);
    await click('解除锁定');
    assert.equal(await page.$('.arrow-lock'), null);
    await page.waitForSelector('.candidate-line:first-child .variation-move');
    const mainPieces = () => page.$$eval('.aspect-square.touch-none > div.pointer-events-none.absolute > div[style*="background-image"]', els => els.map(el => [el.parentElement.getAttribute('style'), el.getAttribute('style')]));
    const beforePreview = await mainPieces();
    await page.hover('.candidate-line:first-child .variation-move');
    await new Promise(r => setTimeout(r, 200));
    assert.equal(await page.$('[data-variation-preview]'), null, 'hover preview must not open immediately');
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
    await page.keyboard.press('ArrowLeft');
    const initial = new Chess(); initial.loadPgn('1. d4 d5 2. c4 e6 *');
    assert.equal(await page.$eval('.mini-board', e => e.dataset.fen), initial.fen());
    await page.keyboard.press('ArrowRight');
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
    const beforeE6 = new Chess(); beforeE6.loadPgn('1. d4 d5 2. c4 *');
    for (const [from, to] of await page.$$eval('svg polygon', es => es.map(e => [e.dataset.from, e.dataset.to]))) assert(new Chess(beforeE6.fen()).move({from, to}));
    await click('返回最新局面');
    await click('棋谱复盘');
    await page.$eval('.eval-graph', el => el.focus());
    const graphBefore = await page.$eval('.eval-graph', e => Number(e.getAttribute('aria-valuenow')));
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(n => Number(document.querySelector('.eval-graph')?.getAttribute('aria-valuenow')) === n - 1, {}, graphBefore);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(n => Number(document.querySelector('.eval-graph')?.getAttribute('aria-valuenow')) === n, {}, graphBefore);
    await click('偏好设置');
    await page.select('[aria-label="全盘复盘深度"]', '10');
    await click('棋谱复盘');
    await click('全盘复盘分析');
    await page.waitForFunction(() => !document.querySelector('.review-progress') && document.querySelector('.coach-heading')?.innerText.includes('4 / 4'), {timeout:90000});
    assert(!await page.evaluate(() => document.body.innerText.includes('复盘未完成')));
    await click('偏好设置');
    await page.select('[aria-label="全盘复盘深度"]', '24');
    await click('棋谱复盘');
    await click('全盘复盘分析');
    await page.waitForSelector('.review-progress');
    assert.match(await page.$eval('.review-progress', e => e.innerText), /深度.*24/);
    await click('停止复盘');
    await page.waitForFunction(() => !document.querySelector('.review-progress'));
    await click('偏好设置'); await page.select('[aria-label="全盘复盘深度"]', '10'); await click('棋谱复盘');
    await click('全盘复盘分析');
    await page.waitForFunction(() => !document.querySelector('.review-progress') && document.querySelector('.coach-heading')?.innerText.includes('4 / 4'), {timeout:90000});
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
    // 参数可扩展且能持久保存，不改变旧有默认等级索引。
    await click('偏好设置');
    await page.evaluate(() => [...document.querySelectorAll('summary')].find(e => e.textContent.includes('更多棋力参数')).click());
    await click('最多三条'); await click('1550'); assert(await page.$('[aria-label="微调 UCI 棋力"]')); await click('64 MB'); await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '慢').click());
    await page.select('[aria-label="全盘复盘深度"]', '20');
    await page.reload({waitUntil:'networkidle2'});
    const savedSettings = await page.evaluate(() => JSON.parse(localStorage.getItem('chess-sf-settings-v1')));
    assert.equal(savedSettings.level, 10); assert.equal(savedSettings.arrowCount, 3); assert.equal(savedSettings.hashMb, 64); assert.equal(savedSettings.previewMs, 1400); assert.equal(savedSettings.reviewDepth, 20);

    // 用真实引擎复盘实际将杀案例，教学提示必须能从棋规验证并跳转。
    const lesson = await browser.newPage();
    try {
      await lesson.goto(process.env.CHESS_URL || 'http://127.0.0.1:5173/chess/', {waitUntil:'networkidle2'});
      await lesson.waitForFunction(() => document.body.innerText.includes('引擎已就绪'), {timeout:45000});
      lesson.on('dialog', d => d.accept('1. f3 e5 2. g4 Qh4#'));
      const lessonClick = text => lesson.evaluate(t => [...document.querySelectorAll('button')].find(b => b.textContent.includes(t)).click(), text);
      await lessonClick('粘贴 PGN'); await lessonClick('偏好设置');
      await lesson.select('[aria-label="全盘复盘深度"]', '10');
      await lessonClick('棋谱复盘'); await lessonClick('全盘复盘分析');
      await lesson.waitForFunction(() => !document.querySelector('.review-progress') && document.querySelector('.coach-card')?.innerText.includes('Qh4#'), {timeout:90000});
      await lesson.click('[aria-label="回到开局"]');
      assert.equal(await lesson.$eval('.review-navigation button:nth-child(1)', b => b.disabled), true);
      await lesson.waitForFunction(() => !document.querySelector('.review-navigation button:nth-child(2)').disabled);
      await lessonClick('下一个问题');
      const problemView = await lesson.$eval('.eval-graph', e => Number(e.getAttribute('aria-valuenow')));
      assert(problemView > 0);
      await lessonClick('查看本步点评');
      assert.match(await lesson.$eval('.inspector', e => e.innerText), /上一步/);
      await lessonClick('棋谱复盘');
      await lesson.click('.coach-moment');
      await lesson.waitForFunction(() => document.querySelector('.inspector')?.innerText.includes('返回最新局面'));
    } finally { await lesson.close(); }

    // 复盘期间棋谱发生变化时，应立即取消旧快照，不能误报已完成。
    const changing = await browser.newPage();
    try {
      await changing.setViewport({width:1400, height:1000});
      await changing.goto(process.env.CHESS_URL || 'http://127.0.0.1:5173/chess/', {waitUntil:'networkidle2'});
      await changing.waitForFunction(() => document.body.innerText.includes('引擎已就绪'), {timeout:45000});
      changing.on('dialog', d => d.accept('1. e4 e5 *'));
      const clickOn = text => changing.evaluate(t => [...document.querySelectorAll('button')].find(b => b.textContent.includes(t)).click(), text);
      await clickOn('粘贴 PGN'); await clickOn('偏好设置');
      await changing.select('[aria-label="全盘复盘深度"]', '32');
      await clickOn('棋谱复盘'); await clickOn('全盘复盘分析');
      await changing.waitForSelector('.review-progress');
      const rect = await (await changing.$('.aspect-square.touch-none')).boundingBox();
      await changing.mouse.click(rect.x + 6.5 * rect.width / 8, rect.y + 7.5 * rect.height / 8);
      await changing.mouse.click(rect.x + 5.5 * rect.width / 8, rect.y + 5.5 * rect.height / 8);
      await changing.waitForFunction(() => !document.querySelector('.review-progress') && document.body.innerText.includes('棋谱发生变化，复盘已停止'), {timeout:10000});
      assert.match(await changing.$eval('.inspector', e => e.innerText), /Nf3/);
    } finally { await changing.close(); }

    // 快速变化的引擎输出应合并为限频显示，结束时刷新最终值，不改变原始搜索。
    const rapid = await browser.newPage();
    try {
      await rapid.evaluateOnNewDocument(() => {
        window.Worker = class extends EventTarget {
          onmessage = null; onerror = null; onmessageerror = null; timer = null;
          emit(data) { const e = new MessageEvent('message', {data}); this.onmessage?.(e); this.dispatchEvent(e); }
          postMessage(cmd) {
            if (cmd === 'uci') setTimeout(() => this.emit('uciok'), 0);
            else if (cmd === 'isready') setTimeout(() => this.emit('readyok'), 0);
            else if (typeof cmd === 'string' && cmd.startsWith('go')) {
              let i = 0;
              this.timer = setInterval(() => {
                i++; const move = i % 2 ? 'd2d4' : 'e2e4';
                this.emit(`info depth ${8+i} seldepth ${8+i} multipv 1 score cp ${i} wdl 100 800 100 nodes 100 nps 1000 time ${i*100} pv ${move}`);
                const other = i % 2 ? 'e2e4' : 'd2d4';
                this.emit(`info depth ${8+i} seldepth ${8+i} multipv 2 score cp 0 wdl 90 800 110 nodes 100 nps 1000 time ${i*100} pv ${other}`);
                if (i === 40) { clearInterval(this.timer); this.emit('bestmove e2e4'); }
              }, 100);
            } else if (cmd === 'stop') { clearInterval(this.timer); setTimeout(() => this.emit('bestmove e2e4'), 0); }
          }
          terminate() { clearInterval(this.timer); }
        };
      });
      await rapid.goto(process.env.CHESS_URL || 'http://127.0.0.1:5173/chess/', {waitUntil:'networkidle2'});
      await rapid.waitForSelector('.analysis-arrow', {timeout:15000});
      const observed = await rapid.evaluate(() => new Promise(resolve => {
        const changes = []; let previous = '';
        const t = setInterval(() => { const a = document.querySelector('.analysis-arrow'); const next = a ? `${a.dataset.from}-${a.dataset.to}` : ''; if (next !== previous) { changes.push([performance.now(), next]); previous = next; } }, 50);
        setTimeout(() => { clearInterval(t); resolve(changes); }, 1850);
      }));
      assert(observed.length <= 3, `快速输出导致过多箭头变化：${JSON.stringify(observed)}`);
      for (let i = 1; i < observed.length; i++) assert(observed[i][0] - observed[i-1][0] >= 750, '箭头变化间隔过短');
      await rapid.waitForSelector('button[aria-label="聚焦第 2 条变例"]');
      await rapid.click('button[aria-label="聚焦第 2 条变例"]');
      const chosen = await rapid.$eval('.analysis-arrow', e => `${e.dataset.from}-${e.dataset.to}`);
      await new Promise(resolve => setTimeout(resolve, 1300));
      assert.equal(await rapid.$eval('.analysis-arrow', e => `${e.dataset.from}-${e.dataset.to}`), chosen, '候选排序变化不应改变锁定箭头');
      await rapid.evaluate(() => [...document.querySelectorAll('button')].find(e => e.textContent.includes('解除锁定')).click());
      await rapid.waitForFunction(() => document.querySelector('.analysis-arrow')?.dataset.from === 'e2' && document.body.innerText.includes('分析已暂停'), {timeout:10000});
      await rapid.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'reduce'}]);
      assert.equal(await rapid.$eval('.analysis-arrow', e => getComputedStyle(e).animationName), 'none');
    } finally { await rapid.close(); }

    // 拟人模式仍交由所选 UCI 棋力的真实引擎选择着法，不注入替代落子。
    const human = await browser.newPage();
    try {
      await human.evaluateOnNewDocument(() => {
        localStorage.setItem('chess-sf-settings-v1', JSON.stringify({level:10, humanLike:true, side:'w'}));
        const Original = window.Worker; window.__humanCommands = [];
        window.Worker = class extends Original { postMessage(cmd, ...rest) { window.__humanCommands.push(cmd); return super.postMessage(cmd, ...rest); } };
      });
      await human.goto(process.env.CHESS_URL || 'http://127.0.0.1:5173/chess/', {waitUntil:'networkidle2'});
      await human.waitForFunction(() => document.body.innerText.includes('引擎已就绪'), {timeout:45000});
      await human.focus('[role="application"]');
      await human.keyboard.press('Enter'); await human.keyboard.press('ArrowUp'); await human.keyboard.press('ArrowUp'); await human.keyboard.press('Enter');
      await human.waitForFunction(() => window.__humanCommands.some(c => c === 'setoption name UCI_Elo value 1550') && window.__humanCommands.some(c => c === 'go infinite'), {timeout:15000});
      await human.waitForFunction(() => window.__humanCommands.some(c => c === 'stop'), {timeout:20000});
      assert(!await human.evaluate(() => window.__humanCommands.some(c => String(c).includes('searchmoves'))));
    } finally { await human.close(); }

    // stop 已发出后迟到的引擎信息不能继续修改本步计时或理由。
    const late = await browser.newPage();
    try {
      await late.evaluateOnNewDocument(() => {
        localStorage.setItem('chess-sf-settings-v1', JSON.stringify({side:'b', humanLike:true}));
        let next = 0; window.__lateStopped = false;
        window.Worker = class extends EventTarget {
          onmessage = null; onerror = null; onmessageerror = null;
          constructor() { super(); this.id = next++; }
          emit(data) { const e = new MessageEvent('message', {data}); this.onmessage?.(e); this.dispatchEvent(e); }
          postMessage(cmd) {
            if (cmd === 'uci') setTimeout(() => this.emit('uciok'), 0);
            else if (cmd === 'isready') setTimeout(() => this.emit('readyok'), 0);
            else if (cmd === 'stop') {
              if (this.id === 0) {
                window.__lateStopped = true;
                this.emit('info depth 8 multipv 1 score cp 0 pv e2e4');
                this.emit('info depth 9 multipv 1 score cp 0 pv d2d4');
                this.emit('info depth 10 multipv 1 score cp 0 pv e2e4');
                setTimeout(() => this.emit('bestmove e2e4'), 350);
              } else setTimeout(() => this.emit('bestmove e2e4'), 0);
            }
          }
          terminate() {}
        };
      });
      await late.goto(process.env.CHESS_URL || 'http://127.0.0.1:5173/chess/', {waitUntil:'domcontentloaded'});
      await late.waitForFunction(() => window.__lateStopped, {timeout:15000});
      await new Promise(r => setTimeout(r, 100));
      assert(!await late.evaluate(() => document.body.innerText.includes('搜索首选多次变化')), 'stop 后不应重设计时计划');
      await late.waitForFunction(() => document.body.innerText.includes('轮到你走棋'), {timeout:10000});
    } finally { await late.close(); }

    // 引擎返回空着法时显示可恢复错误；重试后仍由引擎落子。
    const retry = await browser.newPage();
    try {
      await retry.evaluateOnNewDocument(() => {
        localStorage.setItem('chess-sf-settings-v1', JSON.stringify({side:'b', humanLike:true}));
        let count = 0;
        window.Worker = class extends EventTarget {
          onmessage = null; onerror = null; onmessageerror = null; searches = 0;
          constructor() { super(); this.id = count++; }
          emit(data) { const e = new MessageEvent('message', {data}); this.onmessage?.(e); this.dispatchEvent(e); }
          postMessage(cmd) {
            if (cmd === 'uci') setTimeout(() => this.emit('uciok'), 0);
            else if (cmd === 'isready') setTimeout(() => this.emit('readyok'), 0);
            else if (typeof cmd === 'string' && cmd.startsWith('go') && this.id === 0) {
              this.searches++;
              setTimeout(() => this.emit(this.searches === 1 ? 'bestmove 0000' : 'bestmove e2e4'), 30);
            } else if (cmd === 'stop' && this.id !== 0) setTimeout(() => this.emit('bestmove e2e4'), 0);
          }
          terminate() {}
        };
      });
      await retry.goto(process.env.CHESS_URL || 'http://127.0.0.1:5173/chess/', {waitUntil:'domcontentloaded'});
      await retry.waitForFunction(() => document.body.innerText.includes('引擎未返回合法着法'), {timeout:15000});
      await retry.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('重试引擎走棋')).click());
      await retry.waitForFunction(() => document.body.innerText.includes('轮到你走棋') && !document.body.innerText.includes('引擎未返回合法着法'), {timeout:10000});
    } finally { await retry.close(); }

    // 人为触发 Worker 异常：复盘必须退出并显示错误，不能无限停留在进度界面。
    const fault = await browser.newPage();
    try {
      await fault.evaluateOnNewDocument(() => { const Original = window.Worker; window.__testWorkers = []; window.Worker = class extends Original { constructor(...args) { super(...args); window.__testWorkers.push(this); } }; });
      await fault.goto(process.env.CHESS_URL || 'http://127.0.0.1:5173/chess/', {waitUntil: 'networkidle2'});
      await fault.waitForFunction(() => document.body.innerText.includes('引擎已就绪'), {timeout:45000});
      fault.on('dialog', d => d.accept('1. e4 e5 2. Nf3 Nc6 *'));
      await fault.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('粘贴 PGN')).click());
      await fault.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('全盘复盘分析')).click());
      await fault.waitForSelector('.review-progress');
      await fault.evaluate(() => window.__testWorkers[1].dispatchEvent(new ErrorEvent('error', {message:'测试故障'})));
      await fault.waitForFunction(() => !document.querySelector('.review-progress') && document.body.innerText.includes('测试故障'), {timeout:10000});
    } finally { await fault.close(); }
    assert.deepEqual(errors, []);
    console.log('浏览器：真实引擎对局、胜和负与箭头限频/锁定、复盘、键盘、触屏、主题与移动布局通过');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
