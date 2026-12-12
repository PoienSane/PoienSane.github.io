const puppeteer=require('puppeteer-core'), assert=require('node:assert/strict');
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  const p=await browser.newPage(), errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.setViewport({width:1400,height:900});
  await p.evaluateOnNewDocument(()=>{
    window.__searchWorkers=[]; const NativeWorker=window.Worker;
    window.Worker=class extends NativeWorker { constructor(...args){super(...args);this.__id=window.__searchWorkers.length;window.__searchWorkers.push([]);} postMessage(value,...args){if(typeof value==='string'&&value.startsWith('go'))window.__searchWorkers[this.__id].push(value);return super.postMessage(value,...args);} };
    if(!sessionStorage.getItem('settings-init')) {localStorage.setItem('chess-sf-settings-v1',JSON.stringify({side:'both',reviewDepth:10,depthCap:14,analysisLevel:2,sound:false}));sessionStorage.setItem('settings-init','1');}
  });
  await p.goto(process.env.CHESS_URL||'http://127.0.0.1:4210/chess/',{waitUntil:'networkidle2'});
  await p.waitForFunction(()=>document.body.innerText.includes('引擎已就绪'),{timeout:45000});
  p.on('dialog',d=>d.accept('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 *'));
  const click=t=>p.evaluate(t=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===t);if(!b)throw Error('missing '+t);b.click();},t);
  await click('粘贴 PGN');
  try { await p.waitForFunction(()=>{const x=JSON.parse(localStorage.getItem('chess-game-v1')||'{}'); return x.analysis?.evaluations?.length && x.analysis?.reviews?.length;},{timeout:60000}); } catch(e) { console.log('state', await p.evaluate(()=>({body:document.body.innerText.slice(-4500),saved:localStorage.getItem('chess-game-v1')?.slice(0,3000)}))); throw e; }
  const searches=await p.evaluate(()=>window.__searchWorkers); assert(searches.length>=2,'实时分析和棋评应使用不同的 Worker'); assert(searches.filter(x=>x.length>0).length>=2, '实时分析和棋评均应启动搜索');
  const before=await p.evaluate(()=>JSON.parse(localStorage.getItem('chess-game-v1')));
  assert.equal(before.plies.length,6); assert(before.analysis.evaluations.some(x=>x.fen===before.plies[5].fenAfter));
  assert(before.analysis.reviews.some(([k])=>JSON.parse(k)[1].length===6));
  await p.click('button[aria-label="上一步"]');
  await p.waitForFunction(()=>{const x=JSON.parse(localStorage.getItem('chess-game-v1')||'{}');return x.view===5 && x.analysis?.evaluations?.some(r=>r.fen===x.plies[4].fenAfter) && x.analysis?.reviews?.some(([k])=>JSON.parse(k)[1].length===5);},{timeout:60000});
  await p.reload({waitUntil:'networkidle2'});
  await p.waitForFunction(()=>document.body.innerText.includes('发现本机保存的对局'));
  await click('恢复对局');
  await p.waitForFunction(()=>document.querySelector('.move-grade strong')?.textContent.trim(),{timeout:15000});
  const text=await p.$eval('.move-grade',e=>e.textContent);assert.match(text,/Bc4/);
  const restored=await p.evaluate(()=>JSON.parse(localStorage.getItem('chess-game-v1')));
  assert(restored.analysis.evaluations.length>0);assert(restored.analysis.reviews.length>0);
  assert.deepEqual(errors,[]);console.log('实时分析与着法评价并行，刷新后恢复分析缓存和棋评通过');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
