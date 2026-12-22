import { db } from '@/db';
import { reports } from '@/db/schema';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
let valid: Set<string>|undefined;
export async function POST(request:Request){
 const invalid=()=>Response.json({ok:false},{status:400});
 if(!request.headers.get('content-type')?.startsWith('application/json')||Number(request.headers.get('content-length'))>512)return invalid();
 const body=await request.json().catch(()=>null);
 if(typeof body?.question!=='string'||!/^crawler_[a-f0-9]{32}$/.test(body.question)||!['难度偏高','难度偏低','单元或标签有误','题干或配图异常','答案有误'].includes(body.issue))return invalid();
 valid??=new Set((await readFile(path.join(process.cwd(),'bank/ids.txt'),'utf8')).split('\n'));
 if(!valid.has(body.question))return invalid();
 try{
 const rows=await db.insert(reports).values({question:body.question,issue:body.issue}).onConflictDoNothing().returning();
 return Response.json({ok:true,created:!!rows.length});
 }catch{return Response.json({ok:false},{status:503})}
}
