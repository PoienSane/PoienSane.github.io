import { useEffect, useState } from "react";
import { Link } from "@/router";
import StartButton from "@/components/StartButton";
import { apiFetch } from "@/lib/api";
import { supabaseConfigured } from "@/lib/config";

type Game = { id:string; total:number; done:boolean; day:string|null };
export default function Daily() {
  const day = new Date(Date.now()+8*3600000).toISOString().slice(0,10); const [mine,setMine]=useState<Game|null>(null); const [games,setGames]=useState<Game[]>([]);
  useEffect(()=>{apiFetch("/api/me?export=1").then(r=>r.json()).then(j=>{setGames(j.games??[]);setMine((j.games??[]).find((g:Game)=>g.day===day)??null)}).catch(()=>{})},[day]);
  return <div className="mx-auto max-w-3xl px-4 py-10 pb-24 md:pb-8"><div className="card p-6 text-center"><div className="eyebrow">每日挑战 · {day}（北京时间）</div><h1 className="my-2 text-3xl font-bold">全球同题，一天一次</h1><p className="mb-5 text-muted">5 轮 · 不可移动 · 每轮 2 分钟 · 无提示 · {supabaseConfigured ? "服务端计时判分" : "本地演示计时判分"}</p>{mine?.done ? <Link className="btn btn-primary" href={`/game/${mine.id}`}>今日已完成 · {mine.total} 分 · 查看复盘</Link> : <StartButton body={{daily:true}}>{mine ? "继续今日挑战" : "开始今日挑战"}</StartButton>}</div><h2 className="mb-3 mt-8 font-semibold">我的今日记录</h2><div className="card divide-y divide-line">{games.filter(g=>g.day===day).length===0 && <p className="p-5 text-center text-muted">今天还没有记录，来当第一个。</p>}{games.filter(g=>g.day===day).map((g)=><div key={g.id} className="flex justify-between px-5 py-3"><Link href={`/game/${g.id}`}>{g.done?"已完成":"进行中"}</Link><span className="num font-bold">{g.total.toLocaleString("en-US")}</span></div>)}</div><p className="mt-4 text-xs text-faint">每日题序由服务端日期种子确定；同一天重复 opening 会继续原对局，不会重复计分。</p></div>;
}
