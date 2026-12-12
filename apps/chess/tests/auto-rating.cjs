const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
(async () => {
 const browser = await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1400,height:900});
  await page.evaluateOnNewDocument(()=>localStorage.setItem('chess-sf-settings-v1',JSON.stringify({side:'both',reviewDepth:10,analysisLevel:2,sound:false})));
  await page.goto(process.env.CHESS_URL || 'http://127.0.0.1:4203/chess/',{waitUntil:'networkidle2'});
  await page.waitForFunction(()=>document.body.innerText.includes('引擎已就绪'),{timeout:45000});
  page.on('dialog',d=>d.accept('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 *'));
  const click = t => page.evaluate(t=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===t);if(!b) throw Error('missing '+t); b.click()},t);
  await click('粘贴 PGN');
  await page.waitForSelector('.move-grade');
  await page.waitForFunction(()=>{const e=document.querySelector('.move-grade strong');return e && e.textContent.trim()}, {timeout:60000});
  const first=await page.$eval('.move-grade',e=>e.textContent); assert.match(first,/Nf6/);
  await click('棋谱复盘');
  assert(!await page.evaluate(()=>document.body.innerText.includes('同深度全盘复盘')));
  await page.click('button[aria-label="上一步"]');
  await page.waitForFunction(()=>document.querySelector('.move-grade')?.textContent.includes('Bc4'));
  await page.waitForFunction(()=>{const e=document.querySelector('.move-grade strong');return e && e.textContent.trim()}, {timeout:60000});
  const second=await page.$eval('.move-grade',e=>e.textContent); assert.match(second,/Bc4/);
  await page.click('button[aria-label="下一步"]');
  await page.waitForFunction(()=>document.querySelector('.move-grade')?.textContent.includes('Nf6'));
  assert(await page.$('.move-grade strong'), '缓存的着法评价应立即可用');
  for(const width of [320,390,1400]){await page.setViewport({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);}
  assert.deepEqual(errors,[]);
  console.log('自动评价当前着法、历史切换、缓存和移动布局通过');
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
