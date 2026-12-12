import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {reviewedFormula} from '../pipeline/crawler-formula-review.mjs';
import {convertQuestion,makeImageResolver} from '../pipeline/crawler-import.mjs';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const src=path.resolve(app,'../../physics-exam-question-crawler/physics-crawler/output');
const wanted=new Set(['6a1e6ac66d405a4758cf91b154ea3825','dd25d6cdbc935163a6d6f5ee4e49e79f']);
const sourceRows=fs.readFileSync(path.join(src,'all_questions.jsonl'),'utf8').split('\n').filter(Boolean).map(JSON.parse);
const switchQuestion=sourceRows.find(q=>q.id==='66c232fd98c548bf5a56874b24b14b5b');
assert(switchQuestion);
const switchReview=reviewedFormula(switchQuestion);
assert(switchReview.corrected);
assert.match(switchReview.question.stem,/\$S_\{1\}\$只控制/);
assert.match(switchReview.question.answer,/\$S_\{1\}\$只控制/);
assert(reviewedFormula({...switchQuestion,stem:switchQuestion.stem+'改变'}).stale);
const rows=sourceRows.filter(q=>wanted.has(q.id));
assert.equal(rows.length,2);
for(const q of rows){
 const reviewed=reviewedFormula(q); assert(reviewed.corrected); assert.match(reviewed.question.answer,/10\^\{3\}/); assert.match(reviewed.question.stem,/m\^\{3\}/);
 const changed={...q,stem:q.stem+' 改动'}; assert(reviewedFormula(changed).stale); assert.equal(reviewedFormula(changed).question.answer,q.answer);
 const row=convertQuestion(changed,()=>null); assert(row.quality_flags.includes('needs_review_formula_review_stale'));
}
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'formula-review-'));
try{
 const input=path.join(temp,'src'),stage=path.join(temp,'stage');fs.mkdirSync(input);fs.symlinkSync(path.join(src,'images'),path.join(input,'images'),'dir');fs.writeFileSync(path.join(input,'all_questions.jsonl'),[...rows,switchQuestion].map(q=>JSON.stringify(q)).join('\n')+'\n');
 const run=(name,args)=>spawnSync(process.execPath,[path.join(app,'scripts',name),...args],{cwd:app,encoding:'utf8'});
 const staged=run('stage-crawler.mjs',[input,stage]);assert.equal(staged.status,0,staged.stderr);
 const check=run('validate-crawler-roundtrip.mjs',[input,stage]);assert.equal(check.status,0,check.stdout+check.stderr);
 const out=JSON.parse(fs.readFileSync(path.join(stage,'questions.json'),'utf8'));assert(out.every(q=>q.quality_notes.some(x=>x.includes('已人工核对公式'))));
 // Any unreviewed modification must still be caught by roundtrip verification.
 out[0].answer=out[0].answer.replace('8.7','9.7');fs.writeFileSync(path.join(stage,'questions.json'),JSON.stringify(out));assert.notEqual(run('validate-crawler-roundtrip.mjs',[input,stage]).status,0);
 console.log('三题公式人工修订、源摘要绑定、改动阻断和往返验证通过');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
