"use client";
import { useCallback, useEffect, useState } from "react";
import { CN_FACTS, FACTS } from "@/lib/knowledge";
import { beep, haptic } from "@/lib/settings";

const names = new Intl.DisplayNames(["zh-CN"], { type: "region" });
type Q = { prompt: string[]; answer: string; options: string[] };
const shuffle = <T,>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);

function make(deck: string): Q {
  if (deck === "plate") {
    const [a, ...rest] = shuffle(CN_FACTS);
    return { prompt: [`车牌简称「${a.plate}」属于哪里？`], answer: a.name, options: shuffle([a, ...rest.slice(0, 3)]).map((x) => x.name) };
  }
  if (deck === "cn") {
    const [a, ...rest] = shuffle(CN_FACTS);
    return { prompt: [...a.tips, `气候：${a.climate}`], answer: a.name, options: shuffle([a, ...rest.slice(0, 3)]).map((x) => x.name) };
  }
  const all = shuffle(Object.values(FACTS));
  const a = all[0];
  const prompt = [a.tips[0], a.tips[1] ?? `气候：${a.climate}`, `车辆靠${a.drive === "L" ? "左" : "右"}行驶`];
  // distractors share driving side or script so the quiz stays meaningful
  const hard = all.slice(1).filter((f) => f.drive === a.drive && (f.script === a.script || f.climate === a.climate));
  const others = [...new Set([...hard, ...all.slice(1)])].slice(0, 3);
  return { prompt, answer: names.of(a.code)!, options: shuffle([a, ...others]).map((f) => names.of(f.code)!) };
}

export default function Drill() {
  const [deck, setDeck] = useState("world");
  const [q, setQ] = useState<Q | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0, streak: 0 });
  const next = useCallback(() => { setQ(make(deck)); setPicked(null); }, [deck]);
  useEffect(() => queueMicrotask(next), [next]);
  const pick = useCallback((o: string) => {
    if (!q || picked) return;
    setPicked(o);
    const ok = o === q.answer;
    beep(ok ? 740 : 220, 0.15); haptic(ok ? 18 : [30, 50]);
    setScore((s) => ({ right: s.right + (ok ? 1 : 0), total: s.total + 1, streak: ok ? s.streak + 1 : 0 }));
  }, [q, picked]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (q && /^[1-4]$/.test(e.key)) pick(q.options[Number(e.key) - 1]);
      if (picked && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); next(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [q, picked, pick, next]);
  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 className="mb-3 text-3xl font-bold">线索闪卡</h1>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {[["world", "国家速认"], ["cn", "省份速认"], ["plate", "车牌简称"]].map(([k, l]) => <button key={k} className={`btn btn-sm ${deck === k ? "btn-primary" : ""}`} onClick={() => setDeck(k)}>{l}</button>)}
        <span className="num ml-auto text-sm text-muted">{score.right}/{score.total} · 连对 {score.streak}</span>
      </div>
      {q && (
        <div className="card p-6">
          <ul className="mb-5 space-y-2">{q.prompt.map((p) => <li key={p} className="rounded-lg bg-s2 px-3 py-2 text-sm">{p}</li>)}</ul>
          <div className="grid grid-cols-2 gap-2">
            {q.options.map((o, i) => (
              <button key={o} onClick={() => pick(o)} className={`btn !py-4 ${picked && o === q.answer ? "!border-teal !bg-teal/20" : picked === o ? "!border-rose !bg-rose/20" : ""}`}><span className="num text-faint">{i + 1}</span>{o}</button>
            ))}
          </div>
          {picked && <button className="btn btn-primary mt-4 w-full" onClick={next}>{picked === q.answer ? "答对了" : `正确答案：${q.answer}`} · 下一题</button>}
        </div>
      )}
    </div>
  );
}
