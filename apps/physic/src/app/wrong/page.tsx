"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import QuestionCard from "@/components/QuestionCard";
import type { Q } from "@/lib/types";
import { clearAll, exportJSON, importJSON, toggleMastered, useStore } from "@/lib/store";
import { apiGet } from "@/lib/api";

export default function WrongPage() {
  const st = useStore();
  const [items, setItems] = useState<Q[]>([]);
  const [rev, setRev] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const wrongIds = useMemo(() => Object.entries(st.rec).filter(([id, r]) => r.r === 0 && !st.mastered.includes(id)).sort((a, b) => b[1].t - a[1].t).map(([id]) => id), [st.rec, st.mastered]);
  const key = wrongIds.join(",");
  useEffect(() => {
    if (!wrongIds.length) { setItems([]); return; }
    setLoading(true);
    apiGet("/api/questions?limit=100&ids=" + wrongIds.slice(0, 100).join(",")).then((res) => {
      const m = new Map(((res as { items: Q[] }).items).map((q) => [q.id, q]));
      setItems(wrongIds.map((id) => m.get(id)).filter(Boolean) as Q[]);
    }).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const recs = Object.values(st.rec);
  const acc = recs.length ? Math.round((recs.filter((r) => r.r).length / recs.length) * 100) : 0;
  const weak = useMemo(() => {
    const m: Record<string, { n: number; w: number }> = {};
    recs.forEach((r) => r.topics.forEach((t) => { (m[t] ||= { n: 0, w: 0 }).n++; if (!r.r) m[t].w++; }));
    return Object.entries(m).map(([t, v]) => ({ t, ...v, rate: v.w / v.n })).filter((x) => x.w > 0).sort((a, b) => b.rate - a.rate || b.n - a.n).slice(0, 10);
  }, [recs]);
  const byUnit = useMemo(() => {
    const m: Record<string, { n: number; ok: number }> = {};
    recs.forEach((r) => { const u = r.unit ?? "未分类"; (m[u] ||= { n: 0, ok: 0 }).n++; m[u].ok += r.r; });
    return Object.entries(m).sort((a, b) => b[1].n - a[1].n);
  }, [recs]);

  return (
    <div className="mx-auto max-w-[980px]">
      <div className="noprint panel mb-3 grid gap-3 p-3 md:grid-cols-[1fr_1fr]">
        <div>
          <b>学习报告</b>
          <div className="mt-2 grid grid-cols-4 gap-2 text-center">
            {[["已做", recs.length], ["正确率", acc + "%"], ["待巩固错题", wrongIds.length], ["收藏", st.fav.length]].map(([k, v]) => (
              <div key={k} className="rounded-lg p-2" style={{ background: "var(--bg2)" }}><div className="text-xl font-semibold">{v}</div><div className="text-[0.78rem]" style={{ color: "var(--mut)" }}>{k}</div></div>
            ))}
          </div>
          <div className="mt-3 text-[0.85rem]"><b>各单元得分率</b></div>
          <div className="mt-1 grid gap-1">
            {byUnit.length === 0 && <span style={{ color: "var(--mut)" }}>还没有作答记录，去<Link href="/">刷题</Link>吧。</span>}
            {byUnit.slice(0, 8).map(([u, v]) => (
              <div key={u} className="grid grid-cols-[150px_1fr_60px] items-center gap-2 text-[0.82rem]"><span className="truncate">{u}</span><div className="bar"><i style={{ width: `${(v.ok / v.n) * 100}%` }} /></div><span className="text-right">{v.ok}/{v.n}</span></div>
            ))}
          </div>
        </div>
        <div>
          <b>薄弱点（按专题错误率）</b>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {weak.length === 0 && <span style={{ color: "var(--mut)" }}>暂无</span>}
            {weak.map((w) => <Link key={w.t} href={`/?topic=${encodeURIComponent(w.t)}`} className="chip warn" style={{ textDecoration: "none" }}>{w.t} · 错{w.w}/{w.n} · 同专题再练 →</Link>)}
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            <button className="btn sm" onClick={() => { const b = new Blob([exportJSON()], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "physbank-backup.json"; a.click(); }}>导出备份 JSON</button>
            <button className="btn sm" onClick={() => file.current?.click()}>导入备份</button>
            <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { importJSON(await f.text()); } catch { alert("备份文件无法解析"); } } }} />
            <button className="btn sm" onClick={() => window.print()}>导出错题 PDF</button>
            <button className="btn sm" onClick={() => confirm("清空全部本地学习数据？") && clearAll()}>清空数据</button>
          </div>
          <p className="mt-2 text-[0.78rem]" style={{ color: "var(--mut)" }}>学习数据仅保存在本浏览器 localStorage，可导出备份。</p>
        </div>
      </div>
      <h2 className="mb-2 font-semibold">错题本（{wrongIds.length}）</h2>
      <div className="flex flex-col gap-2">
        {loading && <div className="skeleton h-32" />}
        {items.map((q, i) => (
          <div key={q.id}>
            <QuestionCard q={q} no={i + 1} revealed={!!rev[q.id]} onToggle={() => setRev((r) => ({ ...r, [q.id]: !r[q.id] }))} />
            <div className="noprint mt-1 text-right"><button className="btn sm" onClick={() => toggleMastered(q.id)}>✓ 已掌握，移出错题本</button></div>
          </div>
        ))}
        {!loading && !items.length && <div className="panel p-10 text-center" style={{ color: "var(--mut)" }}>错题本是空的。</div>}
      </div>
    </div>
  );
}
