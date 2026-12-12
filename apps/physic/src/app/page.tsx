"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QuestionCard from "@/components/QuestionCard";
import type { Q } from "@/lib/types";
import { toggleFav, toggleMastered, useStore } from "@/lib/store";
import { apiGet } from "@/lib/api";
import { topicInsights } from "@/lib/learningInsights";

type KV = { k: string | number; n: number };
interface Meta { total: number; withImg: number; withSourceTag: number; grade: KV[]; type: KV[]; level: KV[]; domain: KV[]; unit: KV[]; year: KV[]; examType: KV[]; topic: KV[]; method: KV[]; scene: KV[] }
type F = { grade: string[]; type: string[]; level: string[]; domain: string[]; unit: string[]; topic: string[]; method: string[]; scene: string[]; year: string[]; examType: string[]; img: string; q: string; src: boolean };
const EMPTY: F = { grade: [], type: [], level: [], domain: [], unit: [], topic: [], method: [], scene: [], year: [], examType: [], img: "", q: "", src: false };
const GRADE_ORDER = ["八上", "八下", "九上", "九下", "中考综合"];
const TYPE_ORDER = ["单选", "多选", "填空", "作图", "实验探究", "计算", "综合分析"];
const LVN: Record<string, string> = { "1": "L1 · 基础", "2": "L2 · 中档偏基础", "3": "L3 · 中档", "4": "L4 · 较难", "5": "L5 · 规则高档" };
const FILTER_KEYS = ["grade", "type", "level", "domain", "unit", "topic", "method", "scene", "year", "examType"] as const;

function qs(f: F, extra: Record<string, string | number> = {}, ids?: string[]) {
  const p = new URLSearchParams();
  FILTER_KEYS.forEach((k) => f[k].length && p.set(k, f[k].join(",")));
  if (f.img) p.set("img", f.img);
  if (f.q) p.set("q", f.q);
  if (f.src) p.set("hasSource", "1");
  if (ids) p.set("ids", ids.length ? ids.join(",") : "none");
  Object.entries(extra).forEach(([k, v]) => p.set(k, String(v)));
  return p.toString();
}

function Group({ title, items, sel, onToggle, fmt, limit = 8, sort, hint }: {
  title: string; items: KV[]; sel: string[]; onToggle: (k: string) => void;
  fmt?: (k: string) => string; limit?: number; sort?: string[]; hint?: string;
}) {
  const [all, setAll] = useState(false);
  const list = useMemo(() => {
    const l = [...items];
    if (sort) l.sort((a, b) => sort.indexOf(String(a.k)) - sort.indexOf(String(b.k)));
    return l;
  }, [items, sort]);
  const shown = all ? list : list.slice(0, limit);
  if (!list.length) return null;
  const hidden = list.length - limit;
  return (
    <div className="side-group">
      <div className="h">
        <span className="eyebrow">{title}</span>
        {hidden > 0 && (
          <button className="btn sm ghost" onClick={() => setAll(!all)} style={{ height: 22, padding: "0 6px", fontSize: "0.74rem" }}>
            {all ? "收起" : `+${hidden}`}
          </button>
        )}
      </div>
      <div className="chips">
        {shown.map((i) => {
          const k = String(i.k), on = sel.includes(k);
          return (
            <button key={k} className={"chip " + (on ? "ac" : "")} onClick={() => onToggle(k)} aria-pressed={on} title={hint}>
              {fmt ? fmt(k) : k}<span className="num">{i.n}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden style={{ color: "var(--subtle)" }}>
      <circle cx="7" cy="7" r="4.6" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10.6 10.6 14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export default function Page() {
  const st = useStore();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [f, setF] = useState<F>(EMPTY);
  const [flag, setFlag] = useState<"" | "fav" | "wrong">("");
  const [hideDone, setHideDone] = useState(false);
  const [mode, setMode] = useState<"list" | "practice">("list");
  const [dens, setDens] = useState<"compact" | "std" | "roomy">("std");
  const [items, setItems] = useState<Q[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [rev, setRev] = useState<Record<string, boolean>>({});
  const [cur, setCur] = useState(0);
  const [seed, setSeed] = useState("1");
  const [pi, setPi] = useState(0);
  const [qtext, setQtext] = useState("");
  const [sideOpen, setSideOpen] = useState(false);
  const [searchMode, setSearchMode] = useState<"exact" | "approximate">("exact");
  const [loadError, setLoadError] = useState(false);
  const loadingRef = useRef(false);
  const requestRef = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);

  const nextTopic = useMemo(() => topicInsights(st)[0], [st.rec, st.mastered]);
  const ids = useMemo(() => {
    if (flag === "fav") return st.fav;
    if (flag === "wrong") return Object.entries(st.rec).filter(([id, r]) => r.r === 0 && !st.mastered.includes(id)).map(([id]) => id);
    return undefined;
  }, [flag, st.fav, st.rec, st.mastered]);
  const idsKey = ids?.join(",");
  const excluded = useMemo(() => hideDone ? Object.keys(st.rec) : [], [hideDone, st.rec]);
  const excludeKey = excluded.join(",");

  useEffect(() => { apiGet("/api/meta").then((m) => setMeta(m as Meta)); }, []);
  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const init: Partial<F> = {};
    (["topic", "unit", "grade", "type", "domain"] as const).forEach((k) => { const v = sp.get(k); if (v) init[k] = [v]; });
    if (Object.keys(init).length) setF((x) => ({ ...x, ...init }));
  }, []);
  useEffect(() => { const t = setTimeout(() => setF((x) => (x.q === qtext ? x : { ...x, q: qtext })), 250); return () => clearTimeout(t); }, [qtext]);

  const key = qs(f, {}, ids) + "|" + mode + "|" + seed + "|" + excludeKey;
  const fetchPage = useCallback(async (offset: number, reset: boolean) => {
    if (loadingRef.current) return;
    loadingRef.current = true; setLoading(true);
    const request = ++requestRef.current;
    try {
      const lim = mode === "practice" ? 1 : 20;
      const r = await apiGet("/api/questions?" + qs(f, { limit: lim, offset, ...(excluded.length ? { excludeIds: excludeKey } : {}), ...(mode === "practice" ? { seed } : {}) }, ids)) as { total: number; items: Q[]; searchMode: "exact" | "approximate" };
      if (request !== requestRef.current) return;
      setLoadError(false); setSearchMode(r.searchMode);
      setTotal(r.total);
      setItems((p) => {
        if (reset) return r.items;
        // 防御性去重：快速滚动时可能用旧 offset 触发第二次分页
        const seen = new Set(p.map((x) => x.id));
        return [...p, ...r.items.filter((x) => !seen.has(x.id))];
      });
      if (reset) setCur(0);
    } catch { if (request === requestRef.current) setLoadError(true); } finally { if (request === requestRef.current) { loadingRef.current = false; setLoading(false); } }
  }, [f, ids, mode, seed, excluded, excludeKey]);
  // 条件变化（筛选 / 搜索 / 模式 / 种子）时回到第一题，避免页码与内容错位
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadingRef.current = false; setItems([]); setPi(0); fetchPage(0, true); }, [key, idsKey]);
  useEffect(() => { if (mode === "practice") { loadingRef.current = false; fetchPage(pi, true); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pi]);
  useEffect(() => {
    if (mode !== "list" || !sentinel.current) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && items.length < total && !loadingRef.current) fetchPage(items.length, false); }, { rootMargin: "600px" });
    io.observe(sentinel.current);
    return () => io.disconnect();
  }, [items.length, total, mode, fetchPage]);

  const shown = items;
  useEffect(() => {
    if (cur > 0 && cur >= shown.length) setCur(Math.max(0, shown.length - 1));
  }, [shown.length, cur]);
  const curQ = mode === "practice" ? items[0] : shown[cur];

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "r") { setMode("practice"); setSeed(String(Math.random()).slice(2, 10)); setPi(0); window.scrollTo({ top: 0 }); }
      else if (k === "j" || k === "k") {
        const d = k === "j" ? 1 : -1;
        if (mode === "practice") setPi((p) => Math.max(0, Math.min(total - 1, p + d)));
        else setCur((c) => { const n = Math.max(0, Math.min(shown.length - 1, c + d)); document.getElementById("q-" + shown[n]?.id)?.scrollIntoView({ block: "start", behavior: "smooth" }); return n; });
      } else if (e.key === " " && curQ) { e.preventDefault(); setRev((r) => ({ ...r, [curQ.id]: !r[curQ.id] })); }
      else if (k === "f" && curQ) toggleFav(curQ.id);
      else if (k === "m" && curQ) toggleMastered(curQ.id);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [mode, total, shown, curQ]);

  const tog = (k: keyof F) => (v: string) => setF((x) => ({ ...x, [k]: (x[k] as string[]).includes(v) ? (x[k] as string[]).filter((y) => y !== v) : [...(x[k] as string[]), v] }));
  const onTag = (kind: string, v: string) => { setF((x) => ({ ...x, [kind]: [v] })); setMode("list"); };
  const active = FILTER_KEYS.flatMap((k) => f[k].map((v) => [k, v] as const));
  const nFilters = active.length + (f.img ? 1 : 0) + (f.q ? 1 : 0) + (f.src ? 1 : 0) + (flag ? 1 : 0) + (hideDone ? 1 : 0);
  const dstyle = dens === "std" ? "" : "dens-" + dens;
  const clearAll = () => { setF(EMPTY); setQtext(""); setFlag(""); setHideDone(false); };
  const countLabel = loading && !items.length
    ? "加载中…"
    : nFilters > 0
      ? `筛出 ${total.toLocaleString()} 题${meta ? ` · 全库 ${meta.total.toLocaleString()}` : ""}`
      : `共 ${total.toLocaleString()} 题`;

  return (
    <div className="workspace">
      <div className="workspace-heading noprint">
        <div className="workspace-title"><div className="workspace-kicker"><span className="status-dot" /> 学习工作台 <span className="workspace-divider">/</span> 题库</div><h1>找到下一道好题</h1><p>筛选、练习与复盘，让每一次学习都有迹可循。</p></div>
        <div className="workspace-overview" aria-label="题库与学习概览">
          <div><span>题库收录</span><strong>{meta ? meta.total.toLocaleString() : "—"}</strong><small>道题目</small></div>
          <div><span>已练题目</span><strong>{Object.keys(st.rec).length}</strong><small>道 · 本机记录</small></div>
          <div><span>待巩固</span><strong>{Object.entries(st.rec).filter(([id, r]) => !r.r && !st.mastered.includes(id)).length}</strong><small>道错题</small></div>
          <Link href="/wrong" className="overview-link">查看学习报告 <span>↗</span></Link>
        </div>
      </div>
      {nextTopic && <div className="noprint panel mb-4 flex flex-wrap items-center justify-between gap-2 px-4 py-3" aria-label="练习建议">
        <span className="text-[0.8rem]" style={{color:"var(--mut)"}}>练习建议 · {nextTopic.topic}：{nextTopic.actionable} 道待巩固，最近记录错 {nextTopic.wrong}/{nextTopic.n}{nextTopic.n < 3 ? "（样本少）" : ""}。仅供参考。</span>
        <span className="flex gap-2"><button className="btn sm" onClick={() => { setF({...EMPTY, topic:[nextTopic.topic]}); setQtext(""); setFlag(""); setHideDone(false); setMode("practice"); setSeed(String(Math.random()).slice(2,10)); }}>练习此专题</button><Link className="btn sm" href="/wrong">查看依据 ↗</Link></span>
      </div>}
      <div className="workspace-grid grid items-start gap-4 lg:grid-cols-[274px_minmax(0,1fr)]">
      {/* ---------------- 筛选栏 ---------------- */}
      <aside
        className={
          "noprint thin-scroll panel h-fit p-0 lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-104px)] lg:overflow-y-auto " +
          (sideOpen ? "" : "max-lg:hidden")
        }
      >
        <div className="panel-head lg:sticky lg:top-0 z-10" style={{ background: "var(--bg)", borderTopLeftRadius: "var(--r)", borderTopRightRadius: "var(--r)" }}>
          <div className="flex items-baseline gap-2">
            <b className="text-[0.95rem]">筛选题目</b>
            {nFilters > 0 && <span className="text-[0.76rem]" style={{ color: "var(--subtle)" }}>{nFilters} 项生效</span>}
          </div>
          <div className="flex items-center gap-1">
            {nFilters > 0 && <button className="btn sm ghost" onClick={clearAll}>清除</button>}
            <button className="btn sm ghost lg:hidden" onClick={() => setSideOpen(false)} aria-label="收起筛选">✕</button>
          </div>
        </div>
        <div className="px-4 pb-4 pt-1">
          {meta ? (
            <>
              <Group title="年级 / 册" items={meta.grade} sel={f.grade} onToggle={tog("grade")} sort={GRADE_ORDER} hint="沪粤版口径，括号内为人教版对应册" />
              <Group title="题型" items={meta.type} sel={f.type} onToggle={tog("type")} sort={TYPE_ORDER} />
              <Group title="难度" items={meta.level} sel={f.level} onToggle={tog("level")} fmt={(k) => LVN[k] ?? k} />
              <Group title="板块" items={meta.domain} sel={f.domain} onToggle={tog("domain")} />
              <Group title="单元" items={meta.unit} sel={f.unit} onToggle={tog("unit")} limit={6} />
              <Group title="专题" items={meta.topic} sel={f.topic} onToggle={tog("topic")} limit={10} />
              <Group title="方法" items={meta.method} sel={f.method} onToggle={tog("method")} />
              <Group title="情境" items={meta.scene} sel={f.scene} onToggle={tog("scene")} />
              <Group title="题干年份" items={meta.year} sel={f.year} onToggle={tog("year")} limit={8} />
              <Group title="考试类型" items={meta.examType} sel={f.examType} onToggle={tog("examType")} />
            </>
          ) : (
            <div className="grid gap-3 pt-3">
              <div className="skeleton h-6" /><div className="skeleton h-16" /><div className="skeleton h-6" /><div className="skeleton h-24" />
            </div>
          )}
          <div className="side-group">
            <div className="h"><span className="eyebrow">其他</span></div>
            <div className="chips">
              <button className={"chip " + (f.img === "1" ? "ac" : "")} onClick={() => setF({ ...f, img: f.img === "1" ? "" : "1" })}>有图</button>
              <button className={"chip " + (f.img === "0" ? "ac" : "")} onClick={() => setF({ ...f, img: f.img === "0" ? "" : "0" })}>无图</button>
              <button className={"chip " + (f.src ? "ac" : "")} onClick={() => setF({ ...f, src: !f.src })}>含年份来源</button>
              <button className={"chip " + (flag === "fav" ? "ac" : "")} onClick={() => setFlag(flag === "fav" ? "" : "fav")}>★ 收藏<span className="num">{st.fav.length}</span></button>
              <button className={"chip " + (flag === "wrong" ? "ac" : "")} onClick={() => setFlag(flag === "wrong" ? "" : "wrong")}>错题</button>
              <button className={"chip " + (hideDone ? "ac" : "")} onClick={() => setHideDone(!hideDone)}>排除已做</button>
            </div>
          </div>
        </div>
      </aside>

      {/* ---------------- 主区 ---------------- */}
      <section className="min-w-0">
        <div className="panel search-toolbar noprint mb-3 flex flex-wrap items-center gap-2 px-3 py-2.5">
          <button className="btn sm lg:hidden" onClick={() => setSideOpen(!sideOpen)} aria-expanded={sideOpen}>
            筛选{nFilters > 0 && <span className="chip ac" style={{ height: 18, padding: "0 6px", fontSize: "0.72rem" }}>{nFilters}</span>}
          </button>
          <label className="relative min-w-[180px] flex-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"><SearchIcon /></span>
            <input
              className="input search-input w-full"
              placeholder="搜索题干、知识点、题号（空格分隔）"
              value={qtext}
              onChange={(e) => setQtext(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") { setQtext(""); (e.target as HTMLInputElement).blur(); } }}
              aria-label="搜索题目"
            />
            {qtext && (
              <button
                className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full"
                style={{ color: "var(--subtle)", background: "transparent" }}
                onClick={() => setQtext("")}
                aria-label="清空搜索"
              >✕</button>
            )}
          </label>
          <span className="tabular-nums text-[0.82rem]" style={{ color: "var(--mut)" }}>{countLabel}</span>
          <div className="seg" role="group" aria-label="浏览模式">
            <button className={mode === "list" ? "on" : ""} onClick={() => setMode("list")} aria-pressed={mode === "list"}>列表</button>
            <button className={mode === "practice" ? "on" : ""} onClick={() => { setMode("practice"); setPi(0); setSeed(String(Math.random()).slice(2, 10)); }} aria-pressed={mode === "practice"}>刷题</button>
          </div>
          {mode === "list" && (
            <>
              <select className="select" value={dens} onChange={(e) => setDens(e.target.value as typeof dens)} aria-label="卡片密度" style={{ height: 32 }}>
                <option value="compact">紧凑</option><option value="std">标准</option><option value="roomy">宽松</option>
              </select>
              <button className="btn sm" onClick={() => { const all = shown.every((q) => rev[q.id]); setRev(prev => ({ ...prev, ...Object.fromEntries(shown.map((q) => [q.id, !all])) })); }}>
                {shown.length > 0 && shown.every(q => rev[q.id]) ? "收起答案" : "展开答案"}
              </button>
            </>
          )}
        </div>

        {active.length > 0 && (
          <div className="noprint mb-4 flex flex-wrap items-center gap-1.5">
            <span className="text-[0.78rem]" style={{ color: "var(--subtle)" }}>已选</span>
            {active.map(([k, v]) => (
              <button key={k + v} className="chip ac" onClick={() => tog(k)(v)} title="点击移除">{v}<span aria-hidden style={{ opacity: 0.6 }}>✕</span></button>
            ))}
            <button className="btn sm ghost" onClick={clearAll}>全部清除</button>
          </div>
        )}

        <div className="result-heading noprint"><div><span className="result-icon" aria-hidden>▤</span><strong>{mode === "practice" ? "专注练习" : "题目列表"}</strong><span className="result-count">{countLabel}</span></div><span className="result-hint">{mode === "practice" ? "按当前筛选随机练习" : "选择标签，可快速缩小范围"}</span></div>
        <div className="quick-scopes noprint" role="group" aria-label="快捷题集">
          <span className="quick-label">快捷题集</span>
          <button className={flag === "" ? "selected" : ""} onClick={() => setFlag("")} aria-pressed={flag === ""}>全部题目</button>
          <button className={flag === "fav" ? "selected" : ""} onClick={() => setFlag(flag === "fav" ? "" : "fav")} aria-pressed={flag === "fav"}>☆ 我的收藏 <span>{st.fav.length}</span></button>
          <button className={flag === "wrong" ? "selected" : ""} onClick={() => setFlag(flag === "wrong" ? "" : "wrong")} aria-pressed={flag === "wrong"}>◈ 待巩固 <span>{Object.entries(st.rec).filter(([id, r]) => !r.r && !st.mastered.includes(id)).length}</span></button>
          <Link className="quick-paper" href="/paper">▧ 智能组卷 <span>↗</span></Link>
        </div>
        {searchMode === "approximate" && f.q && <div className="search-note noprint">没有完全匹配的结果，以下为文字相近的题目，请核对题意。</div>}
        {loadError && <div className="search-note noprint" role="alert">题库加载失败，请刷新页面重试。</div>}
        {mode === "practice" ? (
          <div className="mx-auto max-w-[860px]">
            <div className="noprint mb-3 flex flex-wrap items-center justify-between gap-2 text-[0.84rem]" style={{ color: "var(--mut)" }}>
              <span>
                随机刷题 · {total ? `${pi + 1} / ${total.toLocaleString()}` : "0 / 0"}
                <span className="ml-2" style={{ color: "var(--subtle)" }}>按当前筛选，不重复</span>
              </span>
              <span className="flex gap-2">
                <button className="btn sm" disabled={pi === 0} onClick={() => setPi(Math.max(0, pi - 1))}>← 上一题 <span className="kbd">K</span></button>
                <button className="btn sm pri" disabled={total === 0 || pi >= total - 1} onClick={() => setPi(Math.min(total - 1, pi + 1))}>下一题 <span className="kbd">J</span></button>
              </span>
            </div>
            {items[0]
              ? <QuestionCard key={items[0].id} q={items[0]} focused revealed={!!rev[items[0].id]} onToggle={() => setRev((r) => ({ ...r, [items[0].id]: !r[items[0].id] }))} onTag={onTag} />
              : loading ? <div className="skeleton h-64" /> : <Empty onClear={clearAll} />}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8rem]" style={{ color: "var(--subtle)" }}>
              <span>累计已做 {Object.keys(st.rec).length} 题</span>
              <span>正确率 {Object.keys(st.rec).length ? Math.round((Object.values(st.rec).filter((r) => r.r).length / Object.keys(st.rec).length) * 100) : 0}%（历史累计）</span>
              <span>收藏 {st.fav.length}</span>
            </div>
          </div>
        ) : (
          <div className={"question-list flex flex-col gap-3 " + dstyle}>
            {shown.map((q, i) => (
              <div key={q.id} onClick={() => setCur(i)}>
                <QuestionCard q={q} focused={cur === i} revealed={!!rev[q.id]} onToggle={() => setRev((r) => ({ ...r, [q.id]: !r[q.id] }))} onTag={onTag} no={i + 1} />
              </div>
            ))}
            {loading && <div className="skeleton h-48" />}
            {!loading && !shown.length && <Empty onClear={clearAll} />}
            <div ref={sentinel} className="h-4" />
            {!loading && shown.length > 0 && shown.length >= total && (
              <div className="py-6 text-center text-[0.8rem]" style={{ color: "var(--subtle)" }}>已经到底了 · 共 {total.toLocaleString()} 题</div>
            )}
          </div>
        )}
      </section>
      </div>
    </div>
  );
}

function Empty({ onClear }: { onClear: () => void }) {
  return (
    <div className="panel flex flex-col items-center gap-3 px-6 py-16 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-full text-[1.1rem]" style={{ background: "var(--bg3)", color: "var(--mut)" }}>⌕</span>
      <div className="text-[0.95rem] font-medium">没有符合条件的题目</div>
      <div className="text-[0.84rem]" style={{ color: "var(--mut)" }}>试试减少几个筛选条件，或换个关键词。</div>
      <button className="btn sm mt-1" onClick={onClear}>清除全部筛选</button>
    </div>
  );
}
