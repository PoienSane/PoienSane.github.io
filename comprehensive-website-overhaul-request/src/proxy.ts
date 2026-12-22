import { NextRequest, NextResponse } from 'next/server';
const entries=new Set(['/pan','/lexis','/ocr','/chess','/markdown','/physic','/physic/stats','/physic/paper','/physic/wrong']);
export function proxy(req:NextRequest){
 const url=new URL(req.url);
 if(entries.has(url.pathname)){url.pathname+='/'; const host=req.headers.get("host");if(host){url.port="";url.host=host;} if(req.headers.get("x-forwarded-proto")==="https")url.protocol="https:";return NextResponse.redirect(url);}
 return NextResponse.next();
}
export const config={matcher:['/pan','/lexis','/ocr','/chess','/markdown','/physic','/physic/stats','/physic/paper','/physic/wrong']};
