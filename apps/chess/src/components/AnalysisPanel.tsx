import { useMemo, useState } from "react";
import { Chess } from "chess.js";
import { positionInsights } from "../lib/positionInsights";
import { positionLesson, moveLesson } from "../lib/coach";
import { variationSteps } from "../lib/variation";
import VariationLines from "./VariationLines";
import Icon from "./Icon";
import type { Color, EvalRec } from "../lib/types";
import { CLS_META, evalWords, explainMove, scoreStr, winPct, wdlPercent, type PlyReview } from "../lib/analysis";
import { materialInfo, sanOf, turnOf, COLOR_ZH } from "../lib/chessutil";

interface Props {
  level: number;
  rec?: EvalRec;
  fen: string;
  depthCap: number;
  running: boolean;
  reviewing: boolean;
  last?: { san: string; color: Color; uci: string; fenBefore: string; rev: PlyReview | null; author: "human" | "engine" | "imported" } | null;
  opening?: string | null;
  mat: ReturnType<typeof materialInfo>;
  gameOver: boolean;
  focused: number | null;
  locked: boolean;
  lockedSan: string | null;
  onClearFocus: () => void;
  onFocusLine: (multipv: number) => void;
  onPrevious: () => void;
  onLatest: () => void;
  isLatest: boolean;
  orientation: Color;
  theme: "light" | "dark";
  previewMs: number;
  animate: boolean;
}

function WdlBar({ wdl }: { wdl: [number, number, number] }) {
  const values = wdlPercent(wdl);
  if (!values) return null;
  const [w, d, l] = values;
  return <div className="wdl-summary" aria-label={`引擎模型估计：白胜 ${w.toFixed(1)}%，和棋 ${d.toFixed(1)}%，黑胜 ${l.toFixed(1)}%`}>
    <div className="wdl-title"><span>胜和负 · 引擎模型估计</span><span>非实际胜率</span></div>
    <div className="wdl-bar flex h-2 overflow-hidden rounded-full" aria-hidden="true">
      <div className="wdl-white" style={{ width: `${w}%` }} />
      <div className="wdl-draw" style={{ width: `${d}%` }} />
      <div className="wdl-black" style={{ width: `${l}%` }} />
    </div>
    <div className="wdl-labels"><span>白胜 {w.toFixed(1)}%</span><span>和 {d.toFixed(1)}%</span><span>黑胜 {l.toFixed(1)}%</span></div>
    <details className="wdl-help"><summary>如何理解</summary><p>这是引擎模型对当前局面的估计，不是实际对局胜率。左侧评估条是根据分数换算的胜势，两者不是同一指标。</p></details>
  </div>;
}

const fmt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? (n / 1e3).toFixed(0) + "k" : String(n));

export default function AnalysisPanel({ level, rec, fen, depthCap, running, reviewing, last, opening, mat, gameOver, focused, locked, lockedSan, onClearFocus, onFocusLine, onPrevious, onLatest, isLatest, orientation, theme, previewMs, animate }: Props) {
  const legalMoves = useMemo(() => { try { return new Chess(fen).moves().length; } catch { return 0; } }, [fen]);
  const facts = useMemo(() => level >= 2 ? positionInsights(fen) : [], [fen, level]);
  const position = useMemo(() => level >= 2 ? positionLesson(fen) : null, [fen, level]);
  const moveComment = useMemo(() => level >= 2 && last ? moveLesson(last.fenBefore, last.uci, last.rev) : null, [level, last?.fenBefore, last?.uci, last?.rev]);
  const pvKey = rec?.lines[0]?.pv.slice(0, 4).join(" ") ?? "";
  const continuation = useMemo(() => pvKey ? variationSteps(fen, pvKey.split(" "), 4).map(s => `${s.label}${s.label ? " " : ""}${s.san}`).join(" ") : "", [fen, pvKey]);
  if (level === 0) {
    return (
      <div className="space-y-2 p-4 text-sm text-zinc-300">
        <p>分析显示已关闭（纯对弈模式）。</p>
        <p className="text-zinc-400">点击棋盘下方的「提示」可临时查看最佳着法；在「设置」中可以随时调高分析挡位。</p>
      </div>
    );
  }
  const l0 = rec?.lines[0];
  const words = evalWords(l0);
  const turn = turnOf(fen);
  const nLines = level <= 2 ? (level === 1 ? 1 : 3) : level === 3 ? 5 : 6;
  const best = l0?.pv[0];
  const wdlW = l0?.wdl;
  // MultiPV completes a depth only when every available candidate has reached it.
  const expectedLines = Math.min(nLines, legalMoves);
  const completedDepth = rec?.terminal ? rec.depth : expectedLines && rec
    ? Math.min(...Array.from({length:expectedLines},(_,i)=>rec.lines.find(l=>l.multipv===i+1)?.depth ?? 0)) : 0;
  const progress = rec && depthCap < 99 ? Math.min(100, (completedDepth / depthCap) * 100) : 0;
  const moveNames = best ? explainMove(fen, best) : [];
  const toneCls = words.tone === "w" ? "text-zinc-100" : words.tone === "b" ? "text-sky-300" : "text-emerald-300";
  const stable = (() => {
    if (!rec || rec.hist.length < 3) return null;
    const h = rec.hist.slice(-4);
    return h.every((x) => x.best === h[0].best);
  })();

  return (
    <div className="space-y-3 p-3">
      {/* 评估总览 */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className={`font-mono text-4xl font-extrabold tracking-tight ${toneCls}`}>{l0 ? scoreStr(l0) : "…"}</div>
          <div className="mt-1 text-sm text-zinc-300">{words.text}</div>
        </div>
        <div className="text-right text-xs text-zinc-400">
          <div className="flex items-center justify-end gap-1.5">
            {running && <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400" />}
            {gameOver ? "对局结束" : running ? (reviewing ? "实时分析 · 着法评价中" : "引擎计算中") : reviewing ? "当前着法评价中" : rec ? "分析已暂停" : "等待分析"}
          </div>
          <div className="mt-0.5">
            完整变例深度 {completedDepth} / {depthCap >= 99 ? "∞" : depthCap}
          </div>
          {depthCap < 99 && <div className="mt-1 h-1 w-28 overflow-hidden rounded bg-white/10" role="progressbar" aria-label="搜索深度" aria-valuemin={0} aria-valuemax={depthCap} aria-valuenow={Math.min(completedDepth, depthCap)}>
            <div className="h-full bg-emerald-400 transition-all" style={{ width: `${progress}%` }} />
          </div>}
        </div>
      </div>


      {level >= 2 && !rec?.terminal && (l0 && l0.depth >= 8 && wdlPercent(wdlW)
        ? <WdlBar wdl={wdlW!} />
        : <div className="wdl-summary wdl-pending"><span>胜和负 · 引擎模型估计</span><small>{l0 && l0.depth >= 8 ? "引擎未提供数据" : "等待至少 8 层搜索"}</small></div>)}

      {/* 最佳着法 */}
      {best && !gameOver && (
        <div className="rounded-xl bg-emerald-500/10 p-3 ring-1 ring-emerald-400/30">
          <div className="flex items-center gap-1 text-xs text-emerald-300/80"><Icon name="hint" />{COLOR_ZH[turn]}推荐着法</div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white">{sanOf(fen, best)}</span>
          </div>
          {level >= 3 && moveNames.length > 0 && <div className="mt-1 text-xs text-zinc-400">{moveNames[0]}</div>}
          {level >= 2 && <div className="mt-2 flex items-start gap-1 text-[11px] text-zinc-400"><Icon name="chart" /><span>{stable === null ? "箭头为引擎候选，至少搜索 8 层才显示；不保证最优。" : stable ? "近期首选一致；箭头仍是引擎估计，不保证最优。" : "首选有变化；可等待更深搜索，仍不能保证最优。"}</span></div>}
        </div>
      )}
      {rec?.terminal && <div className="rounded-xl bg-white/5 p-3 text-sm text-zinc-200">{rec.terminal}</div>}

      {!isLatest && <button className="file-action" onClick={onLatest}>返回最新局面</button>}
      {/* 上一步点评 */}
      {level >= 2 && last && (
        <div className={`rounded-xl p-3 ring-1 ring-white/10 ${last.rev ? CLS_META[last.rev.cls].bg : "bg-white/5"}`}>
          <div className="text-xs text-zinc-400">
            上一步 · {COLOR_ZH[last.color]}（{last.author === "human" ? "你" : last.author === "engine" ? "引擎" : "导入棋谱"}）
          </div>
          <div className="mt-0.5 flex items-center gap-2">
            <span className="text-lg font-bold text-white">{last.san}</span>
            {last.rev ? (
              <span className={`text-sm font-semibold ${CLS_META[last.rev.cls].color}`}>
                {CLS_META[last.rev.cls].sym} {CLS_META[last.rev.cls].zh}
              </span>
            ) : (
              <span className="text-xs text-zinc-500">{reviewing ? "正在评价…" : "暂未评级（数据不足或不稳定）"}</span>
            )}
          </div>
          {moveComment && <div className="move-comment" data-move-comment><p>{moveComment.text}</p>{moveComment.warning && <p className="move-warning">{moveComment.warning}</p>}{moveComment.tips.length > 0 && <details className="move-lesson"><summary>学习提示</summary>{moveComment.tips.map(tip => <p key={tip}>{tip}</p>)}</details>}</div>}
          {last.rev && <div className="move-change"><div>{COLOR_ZH[last.color]}胜势估计 · 首选 / 实战 <strong>{last.rev.wpBefore.toFixed(1)}%</strong> → <strong>{last.rev.wpAfter.toFixed(1)}%</strong> <span>（{last.rev.wpAfter - last.rev.wpBefore >= 0 ? "+" : ""}{(last.rev.wpAfter - last.rev.wpBefore).toFixed(1)} 个百分点）</span></div><small>同一走前局面、同深度单线搜索；为分数换算，不是实际获胜概率。</small></div>}
          <div className="mt-2 flex flex-wrap gap-2"><button className="file-action" onClick={onPrevious}>查看走前局面</button></div>
          {last.rev && <div className="mt-1 text-[11px] text-zinc-400">同局面配对 · 深度 {last.rev.depthBefore} / {last.rev.depthAfter}</div>}
          {last.rev && last.rev.cls !== "best" && last.rev.cls !== "great" && last.rev.bestSan && (
            <div className="mt-1 text-sm text-zinc-300">
              走前引擎首选：<b className="text-white">{last.rev.bestSan}</b>
            </div>
          )}
        </div>
      )}

      {!gameOver && <Tactics key={fen} fen={fen}/> }
      {level >= 2 && position && <section className="position-coach" aria-label="局面点评">
        <div className="position-coach-title">局面点评 <span>规则观察</span></div>
        <div className="position-facts">{position.facts.map(fact => <span key={fact}>{fact}</span>)}</div>
        <p>{position.exercise}</p>
        <details className="forcing-list"><summary>查看合法强制着法</summary><p>将军：{position.checks.join("、") || "无"}</p><p>吃子：{position.captures.join("、") || "无"}</p><p>升变：{position.promotions.join("、") || "无"}</p><small>仅列出当前行棋方的合法着法，不代表这些着法一定有利；同一着法可出现在多个类别。</small></details>
        {continuation && <p>引擎示例：<strong>{continuation}</strong> <small>（当前搜索变例，可能变化）</small></p>}
      </section>}
      {locked && <div className="arrow-lock"><span>箭头锁定：{lockedSan ?? "所选着法"}</span><button type="button" onClick={onClearFocus}>解除锁定</button></div>}
      {level >= 2 && rec && rec.lines.length > 0 && <VariationLines fen={fen} lines={rec.lines.slice(0, nLines)} focused={focused} onFocusLine={onFocusLine} orientation={orientation} theme={theme} previewMs={previewMs} animate={animate} />}

      {/* 把技术信息收起，让着法和点评保持优先。 */}
      {level >= 3 && <details className="analysis-details"><summary>局面与搜索详情</summary>
      {moveNames.length > 1 && <p className="mb-2 text-xs text-zinc-400">着法说明：{moveNames.join("；")}</p>}
      {level >= 3 && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-black/25 p-2.5 ring-1 ring-white/5">
            <div className="text-zinc-400">子力对比</div>
            <div className="mt-0.5 text-sm text-zinc-100">
              白 {mat.wVal} · 黑 {mat.bVal}
              <span className="ml-1 text-zinc-400">
                ({mat.wVal === mat.bVal ? "相等" : mat.wVal > mat.bVal ? `白多 ${mat.wVal - mat.bVal}` : `黑多 ${mat.bVal - mat.wVal}`})
              </span>
            </div>
          </div>
          <div className="rounded-lg bg-black/25 p-2.5 ring-1 ring-white/5">
            <div className="text-zinc-400">开局 / 阶段</div>
            <div className="mt-0.5 text-sm text-zinc-100">{opening ?? (Number(fen.split(" ")[5]) <= 10 ? "开局阶段" : mat.total > 24 ? "中局" : mat.total > 12 ? "中残局" : "残局")}</div>
          </div>
          {rec && (
            <>
              <div className="rounded-lg bg-black/25 p-2.5 ring-1 ring-white/5">
                <div className="text-zinc-400">搜索量</div>
                <div className="mt-0.5 text-sm text-zinc-100">{fmt(rec.nodes)} 节点</div>
              </div>
              <div className="rounded-lg bg-black/25 p-2.5 ring-1 ring-white/5">
                <div className="text-zinc-400">速度 / 选择深度</div>
                <div className="mt-0.5 text-sm text-zinc-100">
                  {fmt(rec.nps)} n/s · sel {rec.seldepth}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {level >= 4 && rec && <div className="my-2 rounded-lg bg-black/25 p-2 text-xs text-zinc-400">
        <div className="mb-1 font-semibold">候选变例详情（白方视角）</div>
        {rec.lines.slice(0, nLines).map(ln => <div key={ln.multipv} className="flex flex-wrap justify-between gap-x-2 py-0.5"><span>第 {ln.multipv} 条 · 深度 {ln.depth}</span><span>胜势估计 {winPct(ln.cp).toFixed(0)}%{ln.wdl ? ` · 胜和负 ${ln.wdl.map(v => (v / 10).toFixed(0)).join("/")}%` : ""}</span></div>)}
      </div>}
      {level >= 4 && rec && (
        <div className="rounded-xl bg-black/25 p-3 ring-1 ring-white/5">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wider text-zinc-400">最佳着法随深度变化</span>
            {stable !== null && (
              <span className={stable ? "text-emerald-300" : "text-yellow-300"}>{stable ? "近期首选一致" : "近期首选变化"}</span>
            )}
          </div>
          <div className="max-h-40 overflow-y-auto font-mono text-xs">
            {rec.hist.slice(-14).map((h, i) => (
              <div key={i} className="flex justify-between border-b border-white/5 py-0.5 text-zinc-300">
                <span className="text-zinc-500">d{h.d}</span>
                <span>{sanOf(fen, h.best)}</span>
                <span>{scoreStr({ cp: h.cp, mate: h.mate })}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 text-[11px] text-zinc-500">
            Hash 占用 {rec.hashfull !== undefined ? (rec.hashfull / 10).toFixed(1) + "%" : "—"} · 耗时 {(rec.time / 1000).toFixed(1)}s · 引擎 Stockfish 19 Lite NNUE
          </div>
        </div>
      )}

      </details>}
      {level >= 2 && facts.length > 0 && <details className="position-facts"><summary>局面扫描 <span>{facts.length} 项规则事实</span></summary><p>仅描述当前局面，不代替引擎计算；攻击关系不等同于战术结论。</p><div className="position-facts-grid">{facts.map(f => <div key={f.label} className="position-fact"><div><strong>{f.label}</strong><span>{f.value}</span></div><small>{f.detail}</small></div>)}</div></details>}
      <p className="text-[11px] text-zinc-500">白方视角 · 显示约每秒更新，棋评和胜和负为估计，不含重复局面历史。</p>
    </div>
  );
}

function Tactics({fen}:{fen:string}){
 const key='study:'+fen
 const [show,toggle]=useState(false),[note,edit]=useState(()=>{try{return localStorage.getItem(key)||''}catch{return ''}}),[status,msg]=useState('')
 const report=useMemo(()=>{
 if(!show)return null
 const game=new Chess(fen),wins:string[]=[],risks:string[]=[],checks:string[]=[],draw:string[]=[]
 const options=game.moves({verbose:true})
 for(const m of options){
 if(m.san.endsWith('#')){wins.push(m.san);continue}
 if(m.san.endsWith('+'))checks.push(m.san)
 game.move(m);const replies=game.moves()
 if(game.isDraw())draw.push(m.san)
 else for(const r of replies)if(r.endsWith('#'))risks.push(m.san+' → '+r)
 game.undo()
 }
 return [['一步杀',wins],['允许对方一步杀',risks],['其余将军',checks],['触发和棋条件',draw]] as const
 },[fen,show])
 return <details style={{border:'1px solid #829aba55',borderRadius:14,padding:12,fontSize:13,lineHeight:1.8}}>
 <summary style={{cursor:'pointer',fontWeight:600}}>战术自测 · 局面笔记</summary>
 <p>先找将杀，再排除让对手一步将杀的走法。</p>
 <button style={{background:'#3469d5',color:'white',borderRadius:8,padding:'4px 12px',margin:'6px 0'}} onClick={()=>toggle(!show)}>{show?'隐藏结果':'检查全部合法着法'}</button>
 {report && <div aria-live="polite">{report.map(([title,rows])=><p key={title}><b>{title}</b> · {rows.join('，')||'无'}</p>)}<small>仅计算两层，不含之前的重复历史；未列入不代表安全。</small></div>}
 <textarea rows={2} maxLength={2000} value={note} placeholder="记录此局面的计划…" style={{width:'100%',padding:8,background:'#8ba0ba18',borderRadius:8,marginTop:10}} onChange={e=>{edit(e.target.value);msg('未保存')}}/>
 <button style={{textDecoration:'underline'}} onClick={()=>{try{note?localStorage.setItem(key,note):localStorage.removeItem(key);msg(note?'已保存至本机':'已清除')}catch{msg('浏览器存储不可用')}}}>保存笔记</button>　<span role="status">{status}</span></details>
}
