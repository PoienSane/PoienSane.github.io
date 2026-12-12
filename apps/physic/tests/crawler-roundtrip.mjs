import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { convertQuestion, makeImageResolver } from '../pipeline/crawler-import.mjs';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'crawler-roundtrip-'));
try {
  const source=path.join(root,'src'),stage=path.join(root,'stage');
  const url='https://example.test/a.png', digest=crypto.createHash('sha1').update(url).digest('hex');
  const local=`images/${digest.slice(0,2)}/${digest}.png`;
  fs.mkdirSync(path.join(source,path.dirname(local)),{recursive:true}); fs.mkdirSync(stage);
  // A small deterministic GIF fixture (extension mismatch is intentional).
  fs.writeFileSync(path.join(source,local),Buffer.concat([Buffer.from('GIF89a'),Buffer.alloc(32)]));
  const input={id:'a'.repeat(32),type:'填空题',stem:`题目 $x+1.5$ <u> </u><img src="${url}">`,answer:'答案',analysis:'',options:[],images:[{url,local}]};
  fs.writeFileSync(path.join(source,'all_questions.jsonl'),JSON.stringify(input)+'\n');
  const q=convertQuestion(input,makeImageResolver(source,path.join(stage,'images')));
  fs.writeFileSync(path.join(stage,'questions.json'),JSON.stringify([q]));
  const command=[path.join(app,'scripts/validate-crawler-roundtrip.mjs'),source,stage];
  assert.equal(spawnSync(process.execPath,command).status,0,'完整题图/公式应通过');
  q.stem=q.stem.replace('x+1.5','x+15');
  fs.writeFileSync(path.join(stage,'questions.json'),JSON.stringify([q]));
  assert.notEqual(spawnSync(process.execPath,command).status,0,'丢改公式必须被发现');
  q.stem=q.stem.replace('x+15','x+1.5').replace(/<img[^>]*>/,'');
  fs.writeFileSync(path.join(stage,'questions.json'),JSON.stringify([q]));
  assert.notEqual(spawnSync(process.execPath,command).status,0,'漏图必须被发现');
  console.log('crawler roundtrip tests passed');
} finally { fs.rmSync(root,{recursive:true,force:true}); }
