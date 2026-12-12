import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'review-ledger-'));
try {
  const stage=path.join(tmp,'stage'), output=path.join(tmp,'review.jsonl'); fs.mkdirSync(stage);
  const rows=[{id:'one',stem:'$1.5$',options:[],answer:'',analysis:'',type:'填空',difficulty:1,difficulty_reasons:[],tags:{},images:[],quality_flags:[]}];
  fs.writeFileSync(path.join(stage,'questions.json'),JSON.stringify(rows));
  const run = () => spawnSync(process.execPath,[path.join(app,'scripts/create-crawler-review-ledger.mjs'),stage,output],{encoding:'utf8'});
  let result=run(); assert.equal(result.status,0,result.stderr);
  const entry=JSON.parse(fs.readFileSync(output,'utf8')); assert.equal(entry.review.formulas,'pending'); assert.equal(entry.review.tags,'pending'); assert.match(entry.fingerprint,/^[a-f0-9]{64}$/);
  assert.notEqual(run().status,0,'do not overwrite prior reviews');
  fs.unlinkSync(output); rows[0].stem='$15$'; fs.writeFileSync(path.join(stage,'questions.json'),JSON.stringify(rows));
  result=run(); assert.equal(result.status,0,result.stderr); assert.notEqual(JSON.parse(fs.readFileSync(output,'utf8')).fingerprint,entry.fingerprint);
  console.log('crawler review ledger tests passed');
} finally {fs.rmSync(tmp,{recursive:true,force:true});}
