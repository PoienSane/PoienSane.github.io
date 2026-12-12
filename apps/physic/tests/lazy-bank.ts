import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import type {Q} from '../src/lib/types';
import {loadBank, listQuestions, hydrateQuestions} from '../src/lib/data';
const all=JSON.parse(readFileSync('data/questions.json','utf8')) as Q[];
const sample=all.slice(0,20), version='a'.repeat(20), calls:string[]=[];
let fail=true;
globalThis.fetch=(async (input:RequestInfo|URL)=>{
 const url=String(input);calls.push(url);
 const json = url.endsWith('questions-manifest.json') ? {format:1,version,count:sample.length} : url.endsWith(`questions-index-${version}.json`) ? sample.map(q=>({...q,answer:'',analysis:'',ans_text:'',images:[],search:''})) : null;
 if (json) return {ok:true,status:200,json:async()=>json} as Response;
 const bucket=/\/([a-f0-9]{2})\.json$/.exec(url)?.[1];
 if (bucket) {if(fail){fail=false;return {ok:false,status:503} as Response} return {ok:true,status:200,json:async()=>sample.filter(q=>q.id.slice(8,10)===bucket).map(({id,answer,analysis,ans_text,images})=>({id,answer,analysis,ans_text,images}))} as Response;}
 throw Error(`Unexpected fetch ${url}`);
}) as typeof fetch;
async function main(){
 const bank=await loadBank();assert.equal(bank.length,20);assert.equal(calls.length,2);assert.equal(bank[0].answer,'');
 await assert.rejects(hydrateQuestions([bank[0]]));
 const [a,b]=await Promise.all([hydrateQuestions([bank[0]]),hydrateQuestions([bank[0]])]);
 assert.equal(a[0].answer,sample[0].answer);assert.equal(b[0].analysis,sample[0].analysis);
 assert.equal(calls.filter(x=>/\/details\//.test(x)).length,2,'concurrent detail requests should share retry');
 const page=await listQuestions({ids:[sample[0].id]},{limit:1,offset:0});assert.equal(page.items[0].answer,sample[0].answer);
 const stripped=await listQuestions({ids:[sample[0].id]},{limit:1,offset:0,stripAnswers:true});assert.equal(stripped.items[0].answer,'');
 console.log('题库索引与按需详情、错误重试及并发复用通过');
}
main().catch(e=>{console.error(e);process.exitCode=1});
