import { open,readFile } from 'node:fs/promises';
import path from 'node:path';
const root=path.join(process.cwd(),'bank');
let offsets:Promise<Record<string,[number,number]>>|undefined;
export async function GET(_:Request,{params}:{params:Promise<{name:string}>}){
 const {name}=await params;
 if(!/^[0-9a-f]{64}\.(png|gif|jpe?g|bmp|webp)$/.test(name))return new Response(null,{status:404});
 offsets??=readFile(path.join(root,'offsets.json'),'utf8').then(data=>JSON.parse(data));
 const range=(await offsets)[name]; if(!range)return new Response(null,{status:404});
 const [start,size]=range;
 const file=await open(path.join(root,name[0]+'.dat'),'r');
 try {const data=new Uint8Array(size);let read=0;while(read<size){const part=await file.read(data,read,size-read,start+read);if(!part.bytesRead)throw Error('incomplete image');read+=part.bytesRead}
 return new Response(data,{headers:{'Content-Type':'image/'+name.split('.')[1].replace(/^jpg$/,'jpeg'),'Cache-Control':'public, max-age=31536000, immutable'}});
 }finally{await file.close()}
}
