import { useEffect, useState } from "react";
import StartButton from "@/components/StartButton";
import { apiFetch } from "@/lib/api";
import { CAMPAIGN, LABELS, MOVES, starsFor } from "@/lib/modes";

type Game={modeId:string;total:number;done:boolean;kind:string};
export default function Campaign(){
 const [games,setGames]=useState<Game[]>([]); useEffect(()=>{apiFetch("/api/me?export=1").then(r=>r.json()).then(j=>setGames(j.games??[])).catch(()=>{})},[]);
 const best=new Map<string,number>(); for(const g of games)if(g.kind==="campaign"&&g.done)best.set(g.modeId,Math.max(best.get(g.modeId)??0,g.total));
 const chapters=[...new Set(CAMPAIGN.map(s=>s.chapter))]; const stars=CAMPAIGN.reduce((a,s)=>a+starsFor(s,best.get(s.id)??0),0);
 return <div className="mx-auto max-w-4xl px-4 py-8 pb-24 md:pb-8"><div className="eyebrow">世界巡游战役</div><h1 className="text-3xl font-bold">已收集 <span className="num text-amber">{stars}</span> / <span className="num">{CAMPAIGN.length*3}</span> 颗星</h1><p className="mb-8 text-muted">每章三关逐级收紧规则；上一关拿到 1 星即解锁下一关。</p>{chapters.map((c,ci)=>{const list=CAMPAIGN.filter(s=>s.chapter===c);return <section key={c} className="relative mb-6 border-l-2 border-dashed border-line pl-6"><span className="num absolute -left-4 top-0 grid h-8 w-8 place-items-center rounded-full border-2 border-brand bg-bg text-sm">{ci+1}</span><h2 className="mb-3 pt-1 font-semibold">{c}</h2><div className="grid gap-3 sm:grid-cols-3">{list.map((s,i)=>{const locked=i>0&&starsFor(list[i-1],best.get(list[i-1].id)??0)===0;const got=starsFor(s,best.get(s.id)??0);return <div key={s.id} className={`card p-4 ${locked?"opacity-50":"card-hover"}`}><div className="flex justify-between"><b>{s.name}</b><span className="text-amber">{"★".repeat(got)}<span className="text-faint">{"★".repeat(3-got)}</span></span></div><p className="my-2 text-xs text-muted">{MOVES[s.rules.move??"free"]} · {LABELS[s.rules.labels??3]}{s.rules.time?` · ${s.rules.time} 秒`:""}<br/>目标 <span className="num">{s.stars.join(" / ")}</span>{best.has(s.id)&&<> · 最佳 <span className="num">{best.get(s.id)}</span></>}</p>{locked?<span className="chip">🔒 未解锁</span>:<StartButton body={{stageId:s.id}} className="btn btn-sm w-full">{got?"再战":"出发"}</StartButton>}</div>})}</div></section>})}</div>;
}
