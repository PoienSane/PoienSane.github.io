const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
(async () => {
 const browser = await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  const page = await browser.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1400,height:900});
  await page.evaluateOnNewDocument(() => localStorage.setItem('chess-sf-settings-v1', JSON.stringify({reviewDepth:10,side:'both',sound:false})));
  await page.goto(process.env.CHESS_URL || 'http://127.0.0.1:4197/chess/',{waitUntil:'networkidle2'});
  await page.waitForFunction(()=>document.body.innerText.includes('引擎已就绪'),{timeout:45000});
  page.on('dialog', d => d.accept('1. e4 e5 2. Qh5 Nc6 3. Qxf7+ Kxf7 *'));
  const click = text => page.evaluate(t=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===t); if(!b)throw Error('missing '+t);b.click();},text);
  await click('粘贴 PGN'); await click('棋谱复盘'); await click('同深度全盘复盘');
  await page.waitForSelector('.moment-board',{timeout:90000});
  await page.waitForFunction(()=>!document.querySelector('.review-progress'),{timeout:90000});
  const board = () => page.$eval('.moment-board', e=>e.dataset.fen);
  const initial = await board(); assert.equal((await page.$$('.moment-board .mini-piece')).length > 0,true);
  await page.$eval('.moment-controls button:nth-child(2)',e=>e.click()); const actual = await board(); assert.notEqual(initial,actual);
  await page.$eval('.moment-controls button:nth-child(3)',e=>e.click()); const alt = await board(); assert.notEqual(initial,alt); assert.notEqual(actual,alt);
  await page.$eval('.moment-controls button:nth-child(1)',e=>e.click()); assert.equal(await board(),initial);
  await page.focus('.moment-board');
  const mainView = await page.$eval('.eval-graph', e=>e.getAttribute('aria-valuenow'));
  await page.keyboard.press('ArrowRight'); assert.equal(await board(), actual);
  await page.keyboard.press('ArrowRight'); assert.equal(await board(), alt);
  await page.keyboard.press('ArrowLeft'); assert.equal(await board(), actual);
  await page.keyboard.press('ArrowLeft'); assert.equal(await board(), initial);
  assert.equal(await page.$eval('.eval-graph',e=>e.getAttribute('aria-valuenow')),mainView, '小棋盘键盘不可更改主棋盘历史');
  assert(await page.$('.moment-arrow')); await page.$eval('.moment-more summary',e=>e.click()); await click('候选箭头'); assert.equal(await page.$('.moment-arrow'),null);
  const oldPos=await page.$eval('.moment-board .mini-piece',e=>e.style.left+e.style.top); await click('翻转棋盘'); assert.notEqual(await page.$eval('.moment-board .mini-piece',e=>e.style.left+e.style.top),oldPos);
  for (const mode of ['浅色模式','深色模式']) {
    await page.click(`button[aria-label="${mode}"]`);
    const ratio=await page.$eval('.moment-filters button[aria-pressed="true"]', e=>{const x=getComputedStyle(e), rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number), lum=a=>a.map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);const a=lum(rgb(x.color)),b=lum(rgb(x.backgroundColor));return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)});
    assert(ratio >= 4.5,`筛选按钮对比度不足 ${ratio}`);
  }
  for (const width of [320,390,1400]) {await page.setViewport({width,height:900}); assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);}
  await click('偏好设置');
  await page.select('[aria-label="引擎棋风"]','active');
  assert.equal(await page.$eval('[aria-label="引擎棋风"]',e=>e.value),'active');
  assert.equal(await page.$eval('.settings-intro-mark',e=>e.textContent.trim()),'');
  const play = await browser.newPage();
  try {
   await play.evaluateOnNewDocument(() => {localStorage.setItem('chess-sf-settings-v1', JSON.stringify({side:'b', engineStyle:'exchange',humanLike:false,fixedMs:1000, sound:false})); const Native=window.Worker; window.commands=[]; window.Worker=class extends Native {postMessage(msg,...rest){window.commands.push(msg);return super.postMessage(msg,...rest);}};});
   await play.goto(process.env.CHESS_URL || 'http://127.0.0.1:4197/chess/',{waitUntil:'networkidle2'});
   await play.waitForFunction(()=>document.body.innerText.includes('轮到你走棋'),{timeout:30000});
   assert(await play.evaluate(()=>window.commands.includes('setoption name MultiPV value 4')));
   assert(!await play.evaluate(()=>document.body.innerText.includes('引擎返回的着法与当前局面不符')));
  } finally {await play.close();}
  assert.deepEqual(errors, []); console.log('复盘小棋盘、走前/实战/候选、箭头、翻转、移动端及棋风设置通过');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
