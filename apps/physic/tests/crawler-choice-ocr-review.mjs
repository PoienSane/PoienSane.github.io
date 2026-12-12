import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import {spawnSync} from 'node:child_process'; import {fileURLToPath} from 'node:url';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'); const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'choice-ocr-review-'));
try {
  const name='a'.repeat(64)+'.gif'; const stage=path.join(tmp,'stage'); fs.mkdirSync(stage);
  fs.writeFileSync(path.join(stage,'questions.json'),JSON.stringify([{id:'q1',answer:`<img src="/api/img/${name}">`,quality_flags:['needs_review_choice_answer']},{id:'q2',answer:'',quality_flags:['needs_review_choice_answer']}]));
  const ocr=path.join(tmp,'ocr.jsonl'),out=path.join(tmp,'report.jsonl');
  fs.writeFileSync(ocr,JSON.stringify({id:'q1',name,text:'C\n解析\n故选B'})+'\n');
  const run=()=>spawnSync(process.execPath,[path.join(app,'scripts/build-choice-ocr-review.mjs'),stage,ocr,out],{encoding:'utf8'});
  let x=run(); assert.equal(x.status,0,x.stderr); const records=fs.readFileSync(out,'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(records[0].conflict,true); assert.equal(records[0].status,'pending'); assert.equal(records[1].ocr_status,'unavailable_or_changed');
  assert.notEqual(run().status,0); fs.unlinkSync(out);
  fs.writeFileSync(ocr,JSON.stringify({id:'q1',name:'b'.repeat(64)+'.gif',text:'A'})+'\n');
  x=run(); assert.equal(x.status,0,x.stderr); assert.equal(JSON.parse(fs.readFileSync(out,'utf8').split('\n')[0]).ocr_status,'unavailable_or_changed');
  console.log('choice OCR review tests passed');
} finally {fs.rmSync(tmp,{recursive:true,force:true})}
