import { useCallback, useEffect, useRef, useState } from 'react';
import type { Color } from './types';

type Clock = { control:string; w:number; b:number; increment:number; running:Color|null; since:number; expired:Color|null };
export const CLOCKS = [
  {id:'off',label:'无计时',base:0,increment:0}, {id:'3+0',label:'3 分钟',base:180000,increment:0},
  {id:'5+0',label:'5 分钟',base:300000,increment:0}, {id:'10+0',label:'10 分钟',base:600000,increment:0},
  {id:'3+2',label:'3 分钟 + 2 秒',base:180000,increment:2000}, {id:'5+3',label:'5 分钟 + 3 秒',base:300000,increment:3000},
  {id:'custom',label:'自定义',base:0,increment:0},
] as const;
export function remaining(s: Clock, now:number):Clock {
  if (!s.running) return s;
  const side = s.running, left = Math.max(0, s[side] - Math.max(0, now - s.since));
  return {...s, [side]:left, since:now, ...(left <= 0 ? {running:null,expired:side} : {})};
}
const initial = ():Clock => ({control:'off',w:0,b:0,increment:0,running:null,since:0,expired:null});
export function useChessClock() {
  const [clock,setClock] = useState<Clock>(initial); const ref = useRef(clock); ref.current = clock;
  const update = useCallback((fn:(s:Clock)=>Clock) => { const next=fn(ref.current); ref.current=next; setClock(next); return next; }, []);
  const select = useCallback((id:string) => { const x=CLOCKS.find(c=>c.id===id) ?? CLOCKS[0]; update(()=>({control:x.id,w:x.base,b:x.base,increment:x.increment,running:null,since:0,expired:null})); },[update]);
  const configureCustom = useCallback((minutes:number, incrementSeconds:number) => {
    const base = Math.round(minutes * 60_000), increment = Math.round(incrementSeconds * 1_000);
    if (!Number.isFinite(base) || base < 60_000 || base > 180 * 60_000 || !Number.isFinite(increment) || increment < 0 || increment > 60_000) return false;
    update(()=>({control:'custom',w:base,b:base,increment,running:null,since:0,expired:null}));
    return true;
  },[update]);
  const pause = useCallback(() => update(s=>({...remaining(s,performance.now()),running:null})),[update]);
  const start = useCallback((turn:Color) => update(s=>s.control==='off'||s.expired||s.running ? s : {...s,running:turn,since:performance.now()}),[update]);
  const move = useCallback((side:Color) => {
    const now=performance.now(), current=remaining(ref.current,now);
    if (current.control==='off') return true;
    if (current.expired || current.running!==side) {update(()=>current); return false;}
    update(()=>({...current,[side]:current[side]+current.increment,running:side==='w'?'b':'w',since:now}));
    return true;
  },[update]);
  useEffect(()=>{ if (!clock.running) return; const id=window.setInterval(()=>update(s=>remaining(s,performance.now())),250); return ()=>clearInterval(id); },[clock.running,update]);
  return {clock, select, configureCustom, pause, start, move};
}
export function clockText(ms:number) { const s=Math.ceil(Math.max(0,ms)/1000); return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`; }
