"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QuestionCard from "@/components/QuestionCard";
import type { Q } from "@/lib/types";
import { toggleFav, toggleMastered, useStore } from "@/lib/store";
import { apiGet } from "@/lib/api";

type KV = { k: string | number; n: number };
interface Meta { total: number; withImg: number; withSourceTag: number; grade: KV[]; type: KV[]; level: KV[]; domain: KV[]; unit: KV[]; year: KV[]; examType: KV[]; topic: KV[]; method: KV[]; scene: KV[] }
type F = { grade: string[]; type: string[]; level: string[]; domain: string[]; unit: string[]; topic: string[]; method: string[]; scene: string[]; year: string[]; examType: string[]; img: string; q: string; src: boolean };
const EMPTY: F = { grade: [], type: [], level: [], domain: [], unit: [], topic: [], method: [], scene: [], year: [], examType: [], img: "", q: "", src: false };
const GRADE_ORDER = ["八上", "八下", "九上", "九下", "中考综合"];
const TYPE_ORDER = ["单选", "多选", "填空", "作图", "实验探究", "计算", "综合分析"];
const LVN: Record<string, string> = { "2": "L2 中档偏基础", "3": "L3 中档", "4": "L4 较难", "5": "L5 压轴" };

function qs(f: F, extra: Record<string, string | number> = {}, ids?: string[]) {
  const p = new URLSearchParams();
  (["grade", "type", "level", "domain", "unit", "topic", "method", "scene", "year", "examType"] as const).forEach((k) => f[k].length && p.set(k, f[k].join(",")));
  if (f.img) p.set("img", f.img);
  if (f.q) p.set("q", f.q);
  if (f.src) p.set("hasSource", "1");
  if (ids) p.set("ids", ids.length ? ids.slice(0, 300).join(",") : "none");
  Object.entries(extra).forEach(([k, v]) => p.set(k, String(v)));
  return p.toString();
}

function Group({ title, items, sel, onToggle, fmt, limit = 8, sort }: { title: string; items: KV[]; sel: string[]; onToggle: (k: string) => void; fmt?: (k: string) => string; limit?: number; sort?: string[] }) {
  const [all, setAll] = useState(false);
  const list = useMemo(() => {
    const l = [...items];
    if (sort) l.sort((a, b) => sort.indexOf(String(a.k)) - sort.indexOf(String(b.k)));
    return l;
  }, [items, sort]);
  const shown = all ? list : list.slice(0, limit);
  if (!list.length) return null;
  return (
    <div className="mb-3">
      <div className="mb-1 text-[0.72rem] font-semibold uppercase tracking-wider" style={{ color: "var(--mut)" }}>{title}</div>
      <div className="flex flex-wrap gap-1">
        {shown.map((i) => {
          const k = String(i.k), on = sel.includes(k);
          return (
            <button key={k} className={"chip " + (on ? "ac" : "")} style={on ? { borderColor: "var(--ac)" } : undefined} onClick={() => onToggle(k)}>
              {fmt ? fmt(k) : k}<span className="ml-1 opacity-60">{i.n}</span>
            </button>
          );
        })}
        {list.length > limit && <button className="chip" onClick={() => setAll(!all)}>{all ? "收起" : `更多 ${list.length - limit}`}</button>}
      </div>
    </div>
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
  const loadingRef = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const ids = useMemo(() => {
    if (flag === "fav") return st.fav;
    if (flag === "wrong") return Object.entries(st.rec).filter(([id, r]) => r.r === 0 && !st.mastered.includes(id)).map(([id]) => id);
    return undefined;
  }, [flag, st.fav, st.rec, st.mastered]);
  const idsKey = ids?.join(",");

  useEffect(() => { apiGet("/api/meta").then((m) => setMeta(m as Meta)); }, []);
  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const init: Partial<F> = {};
    (["topic", "unit", "grade", "type", "domain"] as const).forEach((k) => { const v = sp.get(k); if (v) init[k] = [v]; });
    if (Object.keys(init).length) setF((x) => ({ ...x, ...init }));
  }, []);
  useEffect(() => { const t = setTimeout(() => setF((x) => (x.q === qtext ? x : { ...x, q: qtext })), 250); return () => clearTimeout(t); }, [qtext]);

  const key = qs(f, {}, ids) + "|" + mode + "|" + seed;
  const fetchPage = useCallback(async (offset: number, reset: boolean) => {
    if (loadingRef.current) return;
    loadingRef.current = true; setLoading(true);
    try {
      const lim = mode === "practice" ? 1 : 20;
      const r = await apiGet("/api/questions?" + qs(f, { limit: lim, offset, ...(mode === "practice" ? { seed } : {}) }, ids)) as { total: number; items: Q[] };
      setTotal(r.total);
      setItems((p) => (reset ? r.items : [...p, ...r.items]));
      if (reset) setCur(0);
    } finally { loadingRef.current = false; setLoading(false); }
  }, [f, ids, mode, seed]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadingRef.current = false; setItems([]); setPi(0); fetchPage(0, true); }, [key, idsKey]);
  useEffect(() => { if (mode === "practice" && pi > 0) { loadingRef.current = false; fetchPage(pi, true); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pi]);
  useEffect(() => {
    if (mode !== "list" || !sentinel.current) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && items.length < total && !loadingRef.current) fetchPage(items.length, false); }, { rootMargin: "600px" });
    io.observe(sentinel.current);
    return () => io.disconnect();
  }, [items.length, total, mode, fetchPage]);

  const shown = useMemo(() => (hideDone ? items.filter((q) => !st.rec[q.id]) : items), [items, hideDone, st.rec]);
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
  const active = (["grade", "type", "level", "domain", "unit", "topic", "method", "scene", "year", "examType"] as const).flatMap((k) => f[k].map((v) => [k, v] as const));
  const nFilters = active.length + (f.img ? 1 : 0) + (f.q ? 1 : 0) + (f.src ? 1 : 0) + (flag ? 1 : 0);
  const dstyle = dens === "std" ? "" : "dens-" + dens;

  return (
    <div className="grid gap-4 md:grid-cols-[264px_minmax(0,1fr)]">
      <aside className={"panel noprint thin-scroll h-fit p-3 md:sticky md:top-[60px] md:max-h-[calc(100vh-5rem)] md:overflow-y-auto " + (sideOpen ? "" : "max-md:hidden")}>
        <div className="mb-2 flex items-center justify-between">
          <b>筛选</b>
          {nFilters > 0 && <button className="btn sm" onClick={() => { setF(EMPTY); setQtext(""); setFlag(""); }}>清除 {nFilters}</button>}
        </div>
        {meta ? (
          <>
            <Group title="年级 / 册(沪粤口径)" items={meta.grade} sel={f.grade} onToggle={tog("grade")} sort={GRADE_ORDER} />
            <Group title="题型" items={meta.type} sel={f.type} onToggle={tog("type")} sort={TYPE_ORDER} />
            <Group title="难度" items={meta.level} sel={f.level} onToggle={tog("level")} fmt={(k) => LVN[k] ?? k} />
            <Group title="板块" items={meta.domain} sel={f.domain} onToggle={tog("domain")} />
            <Group title="单元标签" items={meta.unit} sel={f.unit} onToggle={tog("unit")} limit={6} />
            <Group title="专题标签" items={meta.topic} sel={f.topic} onToggle={tog("topic")} limit={12} />
            <Group title="方法标签" items={meta.method} sel={f.method} onToggle={tog("method")} />
            <Group title="情境标签" items={meta.scene} sel={f.scene} onToggle={tog("scene")} />
            <Group title="题干标注年份" items={meta.year} sel={f.year} onToggle={tog("year")} limit={8} />
            <Group title="考试类型(题干标注)" items={meta.examType} sel={f.examType} onToggle={tog("examType")} />
          </>
        ) : <div className="skeleton h-40" />}
        <div className="mb-1 text-[0.72rem] font-semibold uppercase tracking-wider" style={{ color: "var(--mut)" }}>其他</div>
        <div className="flex flex-wrap gap-1">
          <button className={"chip " + (f.img === "1" ? "ac" : "")} onClick={() => setF({ ...f, img: f.img === "1" ? "" : "1" })}>有图</button>
          <button className={"chip " + (f.img === "0" ? "ac" : "")} onClick={() => setF({ ...f, img: f.img === "0" ? "" : "0" })}>无图</button>
          <button className={"chip " + (f.src ? "ac" : "")} onClick={() => setF({ ...f, src: !f.src })}>题干含年份来源</button>
          <button className={"chip " + (flag === "fav" ? "ac" : "")} onClick={() => setFlag(flag === "fav" ? "" : "fav")}>★ 收藏 {st.fav.length}</button>
          <button className={"chip " + (flag === "wrong" ? "ac" : "")} onClick={() => setFlag(flag === "wrong" ? "" : "wrong")}>错题</button>
          <button className={"chip " + (hideDone ? "ac" : "")} onClick={() => setHideDone(!hideDone)}>排除已做</button>
        </div>
      </aside>

      <section className="min-w-0">
        <div className="panel noprint mb-3 flex flex-wrap items-center gap-2 px-2.5 py-2">
          <button className="btn sm md:hidden" onClick={() => setSideOpen(!sideOpen)}>筛选</button>
          <input className="input min-w-[180px] flex-1" placeholder="搜索题干 / 关键词（空格分隔多词）" value={qtext} onChange={(e) => setQtext(e.target.value)} />
          <span style={{ color: "var(--mut)" }} className="text-[0.85rem]">{loading && !items.length ? "加载中…" : `${total.toLocaleString()} 题${meta ? ` / 共 ${meta.total.toLocaleString()}` : ""}`}</span>
          <div className="flex gap-1">
            <button className={"btn sm " + (mode === "list" ? "on" : "")} onClick={() => setMode("list")}>列表</button>
            <button className={"btn sm " + (mode === "practice" ? "on" : "")} onClick={() => { setMode("practice"); setPi(0); setSeed(String(Math.random()).slice(2, 10)); }}>刷题 <span className="kbd">R</span></button>
          </div>
          {mode === "list" && (
            <>
              <select className="select !py-0 text-[0.85rem]" value={dens} onChange={(e) => setDens(e.target.value as typeof dens)} aria-label="密度">
                <option value="compact">紧凑</option><option value="std">标准</option><option value="roomy">宽松</option>
              </select>
              <button className="btn sm" onClick={() => { const all = shown.every((q) => rev[q.id]); setRev(Object.fromEntries(shown.map((q) => [q.id, !all]))); }}>展开/收起全部答案</button>
            </>
          )}
        </div>
        {active.length > 0 && (
          <div className="noprint mb-2 flex flex-wrap gap-1">
            {active.map(([k, v]) => <button key={k + v} className="chip ac" onClick={() => tog(k)(v)}>{v} ×</button>)}
          </div>
        )}

        {mode === "practice" ? (
          <div className="mx-auto max-w-[820px]">
            <div className="noprint mb-2 flex items-center justify-between text-[0.85rem]" style={{ color: "var(--mut)" }}>
              <span>随机刷题 · 第 {total ? pi + 1 : 0} / {total} 题（按当前筛选，不重复）</span>
              <span className="flex gap-1"><button className="btn sm" disabled={pi === 0} onClick={() => setPi(pi - 1)}>← 上一题 <span className="kbd">K</span></button><button className="btn sm pri" onClick={() => setPi(Math.min(total - 1, pi + 1))}>下一题 <span className="kbd">J</span></button></span>
            </div>
            {items[0] ? <QuestionCard key={items[0].id} q={items[0]} focused revealed={!!rev[items[0].id]} onToggle={() => setRev((r) => ({ ...r, [items[0].id]: !r[items[0].id] }))} onTag={onTag} />
              : loading ? <div className="skeleton h-48" /> : <Empty />}
            <div className="mt-2 text-[0.8rem]" style={{ color: "var(--mut)" }}>
              本次已做 {Object.keys(st.rec).length} 题 · 正确率 {Object.keys(st.rec).length ? Math.round((Object.values(st.rec).filter((r) => r.r).length / Object.keys(st.rec).length) * 100) : 0}%（全部历史记录）
            </div>
          </div>
        ) : (
          <div className={"flex flex-col gap-2.5 " + dstyle}>
            {shown.map((q, i) => (
              <div key={q.id} onClick={() => setCur(i)}>
                <QuestionCard q={q} focused={cur === i} revealed={!!rev[q.id]} onToggle={() => setRev((r) => ({ ...r, [q.id]: !r[q.id] }))} onTag={onTag} no={i + 1} />
              </div>
            ))}
            {loading && <div className="skeleton h-40" />}
            {!loading && !shown.length && <Empty />}
            <div ref={sentinel} className="h-4" />
          </div>
        )}
      </section>
    </div>
  );
}
function Empty() {
  return <div className="panel p-10 text-center" style={{ color: "var(--mut)" }}>没有符合条件的题目，试试清除部分筛选。</div>;
}
