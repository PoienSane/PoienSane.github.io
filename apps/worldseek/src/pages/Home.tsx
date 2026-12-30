import { useEffect, useState } from "react";
import { Link } from "@/router";
import StartButton from "@/components/StartButton";
import { apiFetch } from "@/lib/api";
import { supabaseConfigured } from "@/lib/config";
import { tier } from "@/lib/tiers";
import { MODES, sanitizeRules } from "@/lib/modes";

type ExportData = { player?: { name: string; sr: number; answered: number }; games?: { id: string; total: number; done: boolean; day: string | null; createdAt: string; modeId: string }[]; memory?: { region: string; stability: number; last: string }[] };
type Bank = { world: number; cn: number; total: number; mode?: string; countries?: number; provinces?: number };

export default function Home() {
  const [data, setData] = useState<ExportData>({}); const [bank, setBank] = useState<Bank>({world:0,cn:0,total:0,mode:"loading"});
  useEffect(() => { apiFetch("/api/me?export=1").then((r) => r.json()).then(setData).catch(() => {}); apiFetch("/api/bank").then((r) => r.json()).then(setBank).catch(() => {}); }, []);
  const me = data.player, games = data.games ?? [], memory = data.memory ?? [];
  const due = memory.filter((m) => 1/(1+(Date.now()-new Date(m.last).getTime())/86400000/(9*Math.max(.05,m.stability))) < .85);
  const day = new Date(Date.now()+8*3600000).toISOString().slice(0,10), dailyDone = games.some((g) => g.day === day && g.done);
  const recent = [...games].filter((g) => g.done).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0,5);
  const plan: [string,boolean,string][] = [["完成今日每日挑战",dailyDone,"/daily"],[due.length ? `复习 ${due.length} 个快要遗忘的地区` : "建立记忆档案：玩一局任意模式",false,"/play"],[due[0] ? `突击薄弱区：${due[0].region}` : "认识新线索：浏览百科",false,"/learn"]];
  return <div className="mx-auto max-w-[1280px] px-4 pb-24 md:pb-8">
    <section className="grid items-center gap-8 py-8 lg:grid-cols-12 lg:py-12">
      <div className="rise lg:col-span-6"><div className="eyebrow">制图师的天文台</div><h1 className="my-3 text-4xl font-bold leading-tight sm:text-5xl">看一眼街道，<br/>推断你站在地球何处。</h1><p className="max-w-lg text-muted">360° 全景、纯矢量地图、四分量可解释评分、个人能力画像与自适应出题。一个人就能练到精。</p>
        {me && <p className="mt-3 text-sm">{me.name} · SR <b className="num">{me.sr}</b> <span className="text-amber">{tier(me.sr)}</span></p>}
        {!supabaseConfigured && <p className="mt-3 inline-flex rounded-full border border-amber/40 px-3 py-1 text-xs text-amber">离线演示模式 · 生产部署连接 Supabase 后启用服务端判分</p>}
        <div className="card mt-5 p-5"><div className="eyebrow mb-2">今日训练计划</div>{plan.map(([t,ok,href],i) => <Link key={t} href={href} className="flex items-center gap-3 border-b border-line py-2.5 text-sm hover:text-brand"><span className={`num grid h-6 w-6 place-items-center rounded-full border text-xs ${ok ? "border-teal bg-teal text-black" : "border-line"}`}>{ok ? "✓" : i+1}</span><span className={ok ? "text-faint line-through" : ""}>{t}</span><span className="ml-auto text-faint">→</span></Link>)}<div className="mt-4 flex flex-wrap gap-2"><StartButton body={{modeId:"pilot"}} className="btn btn-primary !px-6 !py-3">开始今日训练</StartButton><Link href="/play" className="btn !py-3">全部模式</Link></div></div>
      </div><div className="lg:col-span-6">
        <div className="relative overflow-hidden rounded-[28px] border border-line bg-s1 shadow-2xl shadow-black/20">
          <img src={`${import.meta.env?.BASE_URL ?? "/"}demo-pano.jpg`} alt="AI 生成的离线演示街道全景" className="aspect-[2/1] w-full object-cover" loading="eager" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07101c]/95 via-[#07101c]/10 to-transparent" />
          <div className="absolute left-5 top-5 rounded-full border border-white/20 bg-black/35 px-3 py-1 text-[10px] font-semibold tracking-[0.18em] text-white/80 backdrop-blur">FIELD NOTES · 01</div>
          <div className="absolute right-5 top-5 rounded-full border border-amber/40 bg-amber/15 px-3 py-1 text-[10px] font-semibold text-amber backdrop-blur">AI 演示</div>
          <div className="absolute inset-x-5 bottom-5 text-white">
            <div className="eyebrow !text-white/60">从街道线索到空间判断</div>
            <div className="mt-1 text-xl font-bold">看细节，也看关系。</div>
            <p className="mt-1 text-xs text-white/65">拖动全景 · 矢量地图 · 可解释评分</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[["06", "核心模式"], ["10k", "演示训练点"], ["L0–L7", "地图标注"]].map(([value, label]) => <div key={label} className="card px-3 py-3 text-center"><div className="num text-lg font-bold text-brand">{value}</div><div className="mt-0.5 text-[11px] text-muted">{label}</div></div>)}
        </div>
      </div>
    </section>
    <section className="mt-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div><div className="eyebrow">六种训练路径</div><h2 className="mt-1 text-2xl font-bold">每次练习，都有不同的判断目标</h2></div>
        <Link href="/play" className="text-sm text-brand hover:underline">查看完整规则与高级组合器 →</Link>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{MODES.map((mode, i) => {
        const rules = sanitizeRules(mode.rules);
        return <article key={mode.id} className="card card-hover flex flex-col p-5">
          <div className="flex items-start justify-between gap-3"><div><div className="eyebrow">0{i + 1} · {mode.series}</div><h3 className="mt-1 text-xl font-bold">{mode.name}</h3></div><span className="num text-xs text-faint">{rules.rounds} rounds</span></div>
          <p className="my-3 min-h-10 text-sm leading-6 text-muted">{mode.blurb}</p>
          <div className="mb-4 flex flex-wrap gap-2 text-[11px] text-faint"><span className="chip">{rules.time ? `${rules.time}s / round` : "无限时"}</span><span className="chip">{rules.move}</span><span className="chip">{rules.scheme}</span></div>
          <StartButton body={{ modeId: mode.id }} className="btn mt-auto w-full">开始这套训练 <span aria-hidden>→</span></StartButton>
        </article>;
      })}</div>
    </section>
    <section className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[["01", "观察", "旋转全景，寻找文字、道路与环境线索"], ["02", "定位", "在街道级矢量地图上落下猜测点"], ["03", "解释", "查看距离、层级、语义与校准分"], ["04", "成长", "记忆曲线调整下一批弱项"]].map(([n, title, body]) => <div key={n} className="rounded-2xl border border-line bg-s1/60 p-4"><div className="num text-xs text-brand">{n}</div><div className="mt-1 font-semibold">{title}</div><p className="mt-1 text-xs leading-5 text-muted">{body}</p></div>)}
    </section>
    <section className="mt-8 grid gap-4 lg:grid-cols-3"><div className="card p-5"><div className="eyebrow">题库 {bank.mode === "local-demo" && <span className="ml-2 normal-case tracking-normal">演示</span>}</div><div className="mt-2 flex gap-8"><div><div className="num text-3xl font-bold">{bank.world.toLocaleString("en-US")}</div><div className="text-xs text-muted">海外区 · {bank.countries ?? 0} 国家/地区</div></div><div><div className="num text-3xl font-bold">{bank.cn.toLocaleString("en-US")}</div><div className="text-xs text-muted">中国区 · {bank.provinces ?? 0} 省级地区</div></div></div><p className="mt-3 text-xs text-faint">{bank.mode === "loading" ? "正在读取题库状态…" : bank.mode === "local-demo" ? "当前为 10,000 个离线演示训练点；生产题库仅导入经过授权与审核的实景。" : bank.total ? "已审核生产题库，揭晓后显示署名与许可。" : "尚未导入已审核的生产实景题库。"}</p></div><div className="card p-5"><div className="eyebrow">继续战役</div><div className="mt-2 font-bold">世界巡游 · 8 章 24 关</div><p className="mb-3 text-sm text-muted">逐级收紧移动、标注与计时规则。</p><Link href="/campaign" className="btn btn-sm">查看战役地图 →</Link></div><div className="card p-5"><div className="eyebrow">最近对局</div>{recent.length === 0 && <p className="mt-2 text-sm text-muted">还没有对局记录。</p>}{recent.map((g) => <Link key={g.id} href={`/game/${g.id}`} className="flex justify-between border-b border-line py-1.5 text-sm hover:text-brand"><span className="text-muted">{new Date(g.createdAt).toLocaleDateString("zh-CN")}</span><span className="num">{g.total.toLocaleString("en-US")}</span></Link>)}</div></section>
    <footer className="mt-10 flex flex-wrap gap-4 border-t border-line py-6 text-xs text-faint"><Link href="/about">版权署名与隐私</Link><Link href="/scoring">评分规则</Link><Link href="/settings">设置</Link><Link href="/admin">审核台</Link></footer>
  </div>;
}
