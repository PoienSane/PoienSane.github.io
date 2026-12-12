// Production preview; set CHROMIUM_PATH and optionally CHESS_URL.
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const url = process.env.CHESS_URL || 'http://127.0.0.1:4190/chess/';
(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH, headless:true, args:['--no-sandbox','--disable-dev-shm-usage']});
  const errors = [];
  try {
    const page = await browser.newPage(); await page.setViewport({width:1400,height:1000}); page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('chess-sf-settings-v1', JSON.stringify({side:'ai',aiWhiteLevel:0,aiBlackLevel:8,humanLike:false,fixedMs:300,aiWhiteHumanLike:false,aiBlackHumanLike:false,aiWhiteFixedMs:300,aiBlackFixedMs:1000,aiWhiteStyle:'balanced',aiBlackStyle:'active',analysisLevel:1,sound:false}));
      const Native = window.Worker;
      window.uciCommands = [];
      window.Worker = class extends Native { postMessage(message, ...args) { if (typeof message === 'string') window.uciCommands.push(message); return super.postMessage(message,...args); } };
    });
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => document.body.innerText.includes('引擎已就绪'), {timeout:60000});
    await page.waitForFunction(() => document.body.innerText.includes('AI 对战已暂停')); console.log('AI ready');
    const click = label => page.evaluate(label => {const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label); if(!b) throw Error(label); b.click();},label);
    await click('棋谱复盘'); await click('继续对战');
    await page.waitForFunction(() => document.querySelectorAll('.inspector button.font-mono').length >= 4, {timeout:60000});
    console.log('four moves played'); await click('暂停对战');
    const count = await page.$$eval('.inspector button.font-mono', a=>a.length);
    await new Promise(r=>setTimeout(r,1200));
    assert.equal(await page.$$eval('.inspector button.font-mono', a=>a.length),count,'暂停后不能落子');
    const commands = await page.evaluate(() => window.uciCommands);
    assert(commands.includes('setoption name Skill Level value 0'));
    assert(commands.includes('setoption name Skill Level value 20'));
    assert(commands.includes('go movetime 300')); assert(commands.includes('go movetime 1000'));
    assert(commands.includes('setoption name MultiPV value 4'));
    await click('悔棋'); assert.equal(await page.$$eval('.inspector button.font-mono', a=>a.length),count-1);
    assert.match(await page.$eval('.game-status', e=>e.innerText), /暂停/);
    await click('重做'); assert.equal(await page.$$eval('.inspector button.font-mono', a=>a.length),count);
    await click('走一步');
    await page.waitForFunction(n => document.querySelectorAll('.inspector button.font-mono').length === n + 1 && document.body.innerText.includes('AI 对战已暂停'), {timeout:15000}, count);
    await new Promise(r=>setTimeout(r,800)); assert.equal(await page.$$eval('.inspector button.font-mono',a=>a.length),count+1);
    // Change parameters during an active engine search; stale results must not be played.
    await click('偏好设置');
    assert.equal(await page.$$eval('[aria-label="白方 AI 棋力"] option', a => a.length), 15);
    await page.select('[aria-label="白方 AI 棋力"]', '0');
    await page.select('[aria-label="黑方 AI 棋力"]', '0');
    await page.select('[aria-label="白方 AI 每步时间"]', '12000');
    await page.select('[aria-label="黑方 AI 每步时间"]', '12000');
    await click('继续对战');
    await page.waitForFunction(() => window.uciCommands.includes('go movetime 12000'), {timeout:15000});
    const searchCount = await page.evaluate(() => window.uciCommands.filter(c => c === 'go movetime 12000').length);
    await page.select('[aria-label="白方 AI 棋力"]', '1');
    await page.select('[aria-label="黑方 AI 棋力"]', '1');
    await page.waitForFunction(n => window.uciCommands.filter(c => c === 'go movetime 12000').length > n && window.uciCommands.includes('setoption name Skill Level value 3'), {timeout:15000}, searchCount);
    await click('暂停对战'); await click('棋谱复盘');
    assert.equal(await page.$$eval('.inspector button.font-mono', a=>a.length), count+1, '修改时不能提交过期着法');
    console.log('pause undo redo and live parameters passed'); await click('编辑'); await page.waitForSelector('[role=dialog][aria-label=局面编辑器]');
    assert((await page.$$eval('[aria-label="预设局面"] option', x => x.length)) >= 21);
    await page.select('[aria-label="编辑器字号"]', '18');
    assert.equal(await page.$eval('.editor-card', e => getComputedStyle(e).getPropertyValue('--editor-font').trim()), '18px');
    for (const width of [320, 390, 1400]) {
      await page.setViewport({width, height:900});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `编辑器 ${width}px 不应横向溢出`);
      assert.equal(await page.$eval('[aria-label="局面编辑器"]', e => e.scrollWidth <= e.clientWidth), true, `编辑器 ${width}px 内容不应横向溢出`);
    }
    await page.setViewport({width:1400,height:1000});
    await page.select('[aria-label="编辑器白方 AI 棋力"]', '3');
    await page.select('[aria-label="编辑器黑方 AI 棋力"]', '7');
    await page.select('[aria-label="编辑器白方 AI 棋风"]', 'knight');
    await page.select('[aria-label="编辑器黑方 AI 棋风"]', 'pawn');
    await page.select('[aria-label="编辑器白方 AI 思考方式"]', 'fixed');
    await page.select('[aria-label="编辑器白方 AI 每步时间"]', '1000');
    await click('将参数应用到当前对局');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('chess-sf-settings-v1')).aiWhiteLevel === 3);
    assert.equal(await page.$$eval('.inspector button.font-mono', a => a.length),count+1, '应用参数不能清除棋谱');
    assert.equal(await page.evaluate(() => localStorage.getItem('chess-editor-font')), '18');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('chess-sf-settings-v1')).aiWhiteStyle), 'knight');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('chess-sf-settings-v1')).aiBlackStyle), 'pawn');
    for (const width of [320, 1400]) {
      await page.setViewport({width,height:600});
      const layout = await page.$eval('.editor-overlay', e => {
        e.scrollTop = e.scrollHeight;
        const bottom = e.scrollTop, max = e.scrollHeight - e.clientHeight;
        const finish = e.querySelector('.editor-apply').getBoundingClientRect();
        e.scrollTop = 0;
        const top = e.scrollTop, head = e.querySelector('.editor-title').getBoundingClientRect();
        return {bottom, max, top, headTop:head.top, finishBottom:finish.bottom, height:e.clientHeight, bodyOverflow:getComputedStyle(document.body).overflow};
      });
      assert(layout.max > 0 && Math.abs(layout.bottom-layout.max) < 2);
      assert.equal(layout.top, 0); assert(layout.headTop >= 0); assert(layout.finishBottom <= layout.height + 2);
      assert.equal(layout.bodyOverflow, 'hidden');
    }
    await page.setViewport({width:1400,height:1000});
    const fen='r3k2r/8/8/3pP3/8/8/8/R3K2R w KQkq d6 17 42';
    await page.type('[aria-label="输入 FEN"]',fen); await click('载入');
    assert.equal(await page.$eval('[aria-label="当前 FEN"]',e=>e.value),fen);
    await click('交换颜色'); await click('交换颜色'); assert.equal(await page.$eval('[aria-label="当前 FEN"]',e=>e.value),fen);
    await page.click('[aria-label="白后"]');
    const board = await page.$('[aria-label="局面编辑器"] .aspect-square');
    await board.evaluate(e => e.scrollIntoView({block:'center'}));
    const box = await board.boundingBox();
    const pt = (file, rank) => [box.x + (file + .5) * box.width / 8, box.y + (8-rank+.5) * box.height / 8];
    await page.mouse.click(...pt(2,3));
    assert.match(await page.$eval('[aria-label="当前 FEN"]',e=>e.value), /2Q5/);
    await click('移动棋子');
    await page.mouse.move(...pt(2,3)); await page.mouse.down(); await page.mouse.move(...pt(2,4),{steps:8}); await page.mouse.up();
    assert.match(await page.$eval('[aria-label="当前 FEN"]',e=>e.value), /2Q5\/8\/8/);
    await click('撤销'); await click('撤销');
    assert.equal(await page.$eval('[aria-label="当前 FEN"]',e=>e.value),fen);
    await click('清空'); assert.match(await page.$eval('.editor-validation',e=>e.innerText),/尚不能开始/);
    await click('撤销'); assert.equal(await page.$eval('[aria-label="当前 FEN"]',e=>e.value),fen);
    console.log('editor controls passed'); await click('从此局面开始');
    await page.waitForFunction(() => !document.querySelector('[aria-label="局面编辑器"]'));
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.body).overflow), 'hidden');
    await page.waitForFunction(() => document.body.innerText.includes('暂停对战'), {timeout:15000});
    assert.deepEqual(errors,[]);
    // Compact viewport: controls remain within the modal width.
    const mobile = await browser.newPage(); await mobile.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
    await mobile.goto(url,{waitUntil:'domcontentloaded'}); await mobile.waitForSelector('.action-grid');
    await mobile.evaluate(() => [...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='编辑').click());
    assert.equal(await mobile.$eval('.editor-card', e=>e.scrollWidth <= e.clientWidth+1),true,'编辑器不应横向溢出');
    await mobile.close();
    console.log('编辑器 FEN、颜色交换、撤销与校验；不同棋力 AI 对战、暂停、悔棋和移动布局通过');
  } finally { await browser.close(); }
})().catch(e => {console.error(e);process.exitCode=1});
