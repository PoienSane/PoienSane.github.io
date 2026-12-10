"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import QuestionCard from "@/components/QuestionCard";
import type { Q } from "@/lib/types";
import { clearAll, exportJSON, importJSON, toggleMastered, useStore } from "@/lib/store";
import { loadBank } from "@/lib/data";

export default function WrongPage() {
  const st = useStore();
  const [items, setItems] = useState<Q[]>([]);
  const [rev, setRev] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const wrongIds = useMemo(
    () => Object.entries(st.rec).filter(([id, r]) => r.r === 0 && !st.mastered.includes(id)).sort((a, b) => b[1].t - a[1].t).map(([id]) => id),
    [st.rec, st.mastered],
  );
  const key = wrongIds.join(",");
  useEffect(() => {
    let active = true;
    if (!wrongIds.length) { setItems([]); setLoading(false); setLoadError(false); return; }
    setLoading(true); setLoadError(false);
    loadBank()
      .then((res) => {
        const m = new Map(res.map((q) => [q.id, q]));
        if (active) setItems(wrongIds.map((id) => m.get(id)).filter(Boolean) as Q[]);
      })
      .catch(() => { if (active) { setItems([]); setLoadError(true); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const recs = Object.values(st.rec);
  const acc = recs.length ? Math.round((recs.filter((r) => r.r).length / recs.length) * 100) : 0;
  const weak = useMemo(() => {
    const m: Record<string, { n: number; w: number }> = {};
    recs.forEach((r) => r.topics.forEach((t) => { (m[t] ||= { n: 0, w: 0 }).n++; if (!r.r) m[t].w++; }));
    return Object.entries(m).map(([t, v]) => ({ t, ...v, priority: v.w * (v.w + 1) / (v.n + 2) })).filter((x) => x.w > 0).sort((a, b) => b.priority - a.priority || b.w - a.w || a.t.localeCompare(b.t)).slice(0, 10);
  }, [recs]);
  const byUnit = useMemo(() => {
    const m: Record<string, { n: number; ok: number }> = {};
    recs.forEach((r) => { const u = r.unit ?? "未分类"; (m[u] ||= { n: 0, ok: 0 }).n++; m[u].ok += r.r; });
    return Object.entries(m).sort((a, b) => b[1].n - a[1].n);
  }, [recs]);

  const download = () => {
    const blob = new Blob([exportJSON()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "physbank-backup.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  return (
    <div className="mx-auto flex max-w-[1040px] flex-col gap-6">
      <header className="report-header flex flex-wrap items-end justify-between gap-3">
        <div className="report-eyebrow"><span className="status-dot" /> 学习工作台 <span className="workspace-divider">/</span> 学习复盘</div>
        <div>
          <h1 className="text-[1.45rem] font-semibold tracking-[-0.02em]">错题本与学习报告</h1>
          <p className="mt-1 text-[0.88rem]" style={{ color: "var(--mut)" }}>数据保存在本浏览器，随时可导出备份或换设备导入。</p>
        </div>
        <div className="noprint flex flex-wrap gap-2">
          <button className="btn sm" onClick={download}>导出备份</button>
          <button className="btn sm" onClick={() => file.current?.click()}>导入备份</button>
          <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f && confirm("导入备份会覆盖当前本地学习数据，建议先导出备份。确定继续？")) { try { importJSON(await f.text()); } catch { alert("备份文件无法解析"); } }
            e.target.value = "";
          }} />
          <button className="btn sm" onClick={() => window.print()}>导出错题 PDF</button>
          <button className="btn sm" onClick={() => confirm("清空全部本地学习数据？") && clearAll()}>清空</button>
        </div>
      </header>

      <div className="noprint grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {([["已做", recs.length, ""], ["最近作答正确率", acc + "%", ""], ["待巩固错题", wrongIds.length, "bad"], ["收藏", st.fav.length, "ac"]] as const).map(([k, v, tone]) => (
          <div key={k} className={"panel flex flex-col gap-1 px-5 py-4"}>
            <span className="text-[0.76rem]" style={{ color: "var(--subtle)" }}>{k}</span>
            <span className="text-[1.7rem] font-semibold leading-none tracking-[-0.02em] tabular-nums" style={{ color: tone === "bad" ? "var(--bad)" : tone === "ac" ? "var(--ac)" : "var(--fg)" }}>{v}</span>
          </div>
        ))}
      </div>

      <div className="noprint grid gap-4 lg:grid-cols-2">
        <section className="panel">
          <div className="panel-head"><b className="text-[0.95rem]">各单元最近作答正确率</b><span className="text-[0.76rem]" style={{ color: "var(--subtle)" }}>按题目数排序</span></div>
          <div className="grid gap-3 p-4">
            {byUnit.length === 0 && (
              <div className="py-6 text-center text-[0.86rem]" style={{ color: "var(--mut)" }}>
                还没有作答记录，去 <Link href="/" className="underline">刷题</Link> 吧。
              </div>
            )}
            {byUnit.slice(0, 8).map(([u, v]) => {
              const pct = Math.round((v.ok / v.n) * 100);
              return (
                <div key={u} className="grid grid-cols-[minmax(0,150px)_1fr_58px] items-center gap-3 text-[0.82rem]">
                  <span className="truncate" title={u}>{u}</span>
                  <div className="bar"><i style={{ width: `${Math.max(3, pct)}%`, background: pct < 60 ? "linear-gradient(90deg, #e8a1a5, var(--bad))" : undefined }} /></div>
                  <span className="text-right tabular-nums" style={{ color: "var(--mut)" }}>{pct}%<span className="ml-1 opacity-60">{v.ok}/{v.n}</span></span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><b className="text-[0.95rem]">薄弱点</b><span className="text-[0.76rem]" style={{ color: "var(--subtle)" }}>按错题数与样本量排序，点标签练习</span></div>
          <div className="p-4">
            {weak.length === 0
              ? <div className="py-6 text-center text-[0.86rem]" style={{ color: "var(--mut)" }}>暂无错题记录，继续保持。</div>
              : <div className="flex flex-wrap gap-2">
                  {weak.map((w) => (
                    <Link key={w.t} href={`/?topic=${encodeURIComponent(w.t)}`} className="chip warn" style={{ textDecoration: "none", height: 30 }}>
                      {w.t}<span className="num">错 {w.w}/{w.n}{w.n < 3 ? " · 样本少" : ""} ↗</span>
                    </Link>
                  ))}
                </div>}
            <p className="mt-4 text-[0.76rem] leading-relaxed" style={{ color: "var(--subtle)" }}>
              基于每题最近一次作答，优先展示错题较多的专题；样本少时仅供参考，不代表真实掌握程度。“掌握”标记不会删除作答记录。
            </p>
          </div>
        </section>
      </div>

      <header className="flex items-baseline justify-between gap-3">
        <h2 className="text-[1.1rem] font-semibold">错题列表</h2>
        <span className="text-[0.82rem]" style={{ color: "var(--subtle)" }}>{wrongIds.length} 题</span>
      </header>

      <div className="flex flex-col gap-4">
        {loading && <div className="skeleton h-40" />}
        {items.map((q, i) => (
          <div key={q.id}>
            <QuestionCard q={q} no={i + 1} revealed={!!rev[q.id]} onToggle={() => setRev((r) => ({ ...r, [q.id]: !r[q.id] }))} />
            <div className="mt-2 flex justify-end">
              <button className="btn sm" onClick={() => toggleMastered(q.id)}>✓ 已掌握，移出错题本</button>
            </div>
          </div>
        ))}
        {loadError && <div className="panel pad" role="alert">题库加载失败，请刷新页面重试；本机记录未被删除。</div>}
        {!loading && !loadError && !items.length && (
          <div className="panel flex flex-col items-center gap-2 px-6 py-16 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-full text-[1.1rem]" style={{ background: "var(--ok-bg)", color: "var(--ok)" }}>✓</span>
            <div className="text-[0.95rem] font-medium">错题本是空的</div>
            <p className="text-[0.84rem]" style={{ color: "var(--mut)" }}>答错的题会自动收进来，也可以把已掌握的题标记后从这里移出。</p>
            <Link href="/" className="btn sm mt-1">去刷题</Link>
          </div>
        )}
      </div>
    </div>
  );
}
