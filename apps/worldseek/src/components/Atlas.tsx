"use client";
import { Link } from "@/router";
import type { FeatureCollection } from "geojson";
import { useEffect, useMemo, useState } from "react";
import MapView from "./MapView";
import StartButton from "./StartButton";
import { apiFetch } from "@/lib/api";

type Region = { cc: string; name: string; n: number; hits: number; stars: number };
export default function Atlas() {
  const [data, setData] = useState<(FeatureCollection & { regions: Region[] }) | null>(null);
  const [tab, setTab] = useState<"world" | "cn">("world");
  const [sel, setSel] = useState<Region | null>(null);
  useEffect(() => { apiFetch("/api/atlas").then((r) => r.json()).then(setData); }, []);
  const overlays = useMemo(() => ({ areas: data?.features ? data : undefined }), [data]);
  const list = (data?.regions ?? []).filter((r) => (tab === "cn" ? r.cc === "CN" : r.cc !== "CN")).sort((a, b) => b.stars - a.stars || b.n - a.n);
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="eyebrow">精通度地图集 · 图鉴</div>
          <h1 className="text-3xl font-bold">已踏足 <span className="num">{data?.regions.length ?? 0}</span> 个地区</h1>
          <p className="text-sm text-muted">星级取命中率的置信下界：样本太少不会被判定为精通。</p>
        </div>
        <div className="flex gap-1">{(["world", "cn"] as const).map((t) => <button key={t} className={`btn btn-sm ${tab === t ? "btn-primary" : ""}`} onClick={() => { setTab(t); setSel(null); }}>{t === "world" ? "世界" : "中国"}</button>)}</div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="card h-[520px] overflow-hidden">
          <MapView labels={3} overlays={overlays} fit={tab === "cn" ? [[73, 17], [136, 54]] : [[-160, -55], [170, 72]]} />
        </div>
        <aside className="card flex max-h-[520px] flex-col p-4">
          <div className="mb-2 flex flex-wrap gap-2 text-[11px] text-muted">{["#ff6b7a", "#ff9f5a", "#ffb454", "#c9d65c", "#6fd58a", "#2dd4bf"].map((c, i) => <span key={c} className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />{i}★</span>)}</div>
          {sel && (
            <div className="rise mb-3 rounded-xl bg-s2 p-3">
              <b>{sel.name}</b>
              <div className="my-1 text-xs text-muted">命中 {sel.hits}/{sel.n}</div>
              <div className="flex gap-2">
                <StartButton className="btn btn-sm btn-primary" body={{ modeId: "custom", rules: { scope: sel.cc === "CN" ? `cnp:${sel.name.slice(0, 2)}` : `cc:${sel.cc}` } }}>用该地区练习</StartButton>
                <Link className="btn btn-sm" href={sel.cc === "CN" ? "/learn/cn" : `/learn/country/${sel.cc}`}>百科</Link>
              </div>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {data && list.length === 0 && <p className="py-8 text-center text-sm text-muted">还没有记录，去玩一局吧。</p>}
            {list.map((r) => (
              <button key={r.cc + r.name} onClick={() => setSel(r)} className="flex w-full justify-between border-b border-line px-1 py-2 text-left text-sm hover:bg-s2">
                <span>{r.name} <span className="num text-faint">{r.hits}/{r.n}</span></span>
                <span className="text-amber">{"★".repeat(r.stars)}<span className="text-faint">{"★".repeat(5 - r.stars)}</span></span>
              </button>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
