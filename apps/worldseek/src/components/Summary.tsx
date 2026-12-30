"use client";
import { Link } from "@/router";
import { useRouter } from "@/router";
import { useMemo, useState } from "react";
import { fmtDistance } from "@/lib/engine";
import { greatCircle, lineFC } from "@/lib/map-style";
import { CAMPAIGN, MODES, starsFor } from "@/lib/modes";
import { useSettings } from "@/lib/settings";
import MapView, { type Pin } from "./MapView";
import { grade, pae, useCount, Waterfall, type GameData } from "./Reveal";
import { apiFetch } from "@/lib/api";
import { ensureIdentity, setToken } from "@/lib/identity";

function shareCard(data: GameData, title: string, g: string) {
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1350;
  const x = c.getContext("2d")!;
  x.fillStyle = "#0a0e14"; x.fillRect(0, 0, 1080, 1350);
  x.strokeStyle = "#1a2332";
  for (let i = 0; i < 1080; i += 90) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 1350); x.stroke(); }
  for (let i = 0; i < 1350; i += 90) { x.beginPath(); x.moveTo(0, i); x.lineTo(1080, i); x.stroke(); }
  const txt = (s: string, px: number, py: number, size: number, color = "#e6edf7", weight = 600) => { x.fillStyle = color; x.font = `${weight} ${size}px "Space Grotesk Variable","PingFang SC",sans-serif`; x.fillText(s, px, py); };
  txt("寻界 WorldSeek", 80, 130, 44);
  txt(title, 80, 190, 32, "#8c9ab0", 400);
  txt(data.total.toLocaleString("en-US"), 80, 400, 180, "#e6edf7", 700);
  txt(`/ ${(data.rounds * 5000).toLocaleString("en-US")}　评级 ${g}`, 80, 470, 40, "#4c8dff");
  data.results.slice(0, 10).forEach((r, i) => {
    const y = 560 + i * 70;
    txt(`R${i + 1}`, 80, y + 22, 28, "#5c6b82");
    let at = 160;
    (["s1", "s2", "s3", "s4"] as const).forEach((k, j) => {
      const w = ((r.detail[k] ?? 0) / 5000) * 640;
      x.fillStyle = ["#4c8dff", "#2dd4bf", "#a78bfa", "#ffb454"][j];
      x.fillRect(at, y, w, 26);
      at += w;
    });
    txt(String(r.score), 840, y + 24, 30);
  });
  txt(`SEEK-Σ 引擎 ${data.engine}`, 80, 1290, 24, "#5c6b82", 400);
  const a = document.createElement("a");
  a.download = `worldseek-${data.id}.png`;
  a.href = c.toDataURL("image/png");
  a.click();
}

export default function Summary({ data }: { data: GameData }) {
  const s = useSettings();
  const router = useRouter();
  const [open, setOpen] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const total = useCount(data.total, 900);
  const played = data.results.length;
  const avg = data.results.reduce((a, r) => a + pae(r), 0) / (played || 1);
  const g = grade(avg, data.total / (data.rounds * 5000));
  const stage = CAMPAIGN.find((x) => x.id === data.modeId);
  const title = stage ? `${stage.chapter} · ${stage.name}` : data.kind === "daily" ? "每日挑战" : data.kind === "challenge" ? "好友挑战" : (MODES.find((m) => m.id === data.modeId)?.name ?? "自定义对局");

  const map = useMemo(() => {
    const pins: Pin[] = [];
    const lines: { coords: [number, number][] }[] = [];
    const fit: [number, number][] = [];
    for (const r of data.results) {
      if (open !== null && r.round !== open) continue;
      pins.push({ lat: r.truth.lat, lon: r.truth.lon, kind: "truth", label: `第 ${r.round + 1} 轮` });
      fit.push([r.truth.lon, r.truth.lat]);
      if (r.guess) {
        pins.push({ ...r.guess, kind: "guess" });
        fit.push([r.guess.lon, r.guess.lat]);
        lines.push({ coords: greatCircle([r.truth.lon, r.truth.lat], [r.guess.lon, r.guess.lat]) });
      }
    }
    return { pins, fit, overlays: { line: lineFC(lines) } };
  }, [data, open]);

  const over = data.results.filter((r) => (r.detail.rho ?? Infinity) * 4 < (r.detail.dEff ?? 0)).length;
  const countries = data.results.filter((r) => r.detail.guessPlace?.country === r.truth.country).length;

  const again = async () => {
    const body = data.kind === "campaign" ? { stageId: data.modeId } : data.kind === "challenge" && data.modeId.startsWith("vs:") ? { challengeOf: data.modeId.slice(3) } : data.modeId === "daily" ? { modeId: "classic" } : { modeId: data.modeId, rules: data.rules };
    await ensureIdentity();
    const res = await apiFetch("/api/game", { method: "POST", body: JSON.stringify(body) });
    const j = await res.json();
    if (j.token) setToken(j.token);
    if (j.id) router.push(`/game/${j.id}`);
    else setMsg(j.error);
  };
  const share = async () => {
    const url = `${location.origin}${import.meta.env?.BASE_URL ?? "/"}#/challenge/${data.modeId.startsWith("vs:") ? data.modeId.slice(3) : data.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setMsg("挑战链接已复制，发给朋友玩同一组题");
    } catch {
      setMsg(url);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">{title} · 对局总结</div>
          <div className="num font-display text-7xl font-bold tracking-tight">{total.toLocaleString("en-US")}</div>
          <div className="text-muted">满分 <span className="num">{(data.rounds * 5000).toLocaleString("en-US")}</span> · 评级 <b style={{ color: g.c }}>{g.g}</b> · 国家命中 {countries}/{played}{data.rules.survival && ` · 存活 ${data.results.filter((r) => r.detail.passed).length} 圈`}</div>
          {stage && <div className="mt-1 text-2xl text-amber">{"★".repeat(starsFor(stage, data.total))}<span className="text-faint">{"★".repeat(3 - starsFor(stage, data.total))}</span></div>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={again}>再来一局</button>
          <button className="btn" onClick={share}>复制挑战链接</button>
          <button className="btn" onClick={() => shareCard(data, title, g.g)}>生成分享卡</button>
          <Link className="btn" href="/">返回首页</Link>
        </div>
      </div>
      {msg && <p className="mt-2 break-all text-sm text-teal">{msg}</p>}
      <div className="card mt-6 h-[420px] overflow-hidden">
        <MapView labels={4} pins={map.pins} fit={map.fit} overlays={map.overlays} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.results.map((r) => (
          <button key={r.round} onClick={() => setOpen(open === r.round ? null : r.round)} className={`card card-hover p-4 text-left ${open === r.round ? "!border-brand" : ""}`}>
            <div className="flex justify-between"><span className="eyebrow">第 {r.round + 1} 轮</span><span className="num font-bold">{r.score}</span></div>
            <div className="mt-1 truncate text-sm font-semibold">{r.truth.country} {r.truth.province}</div>
            <div className="mb-3 text-xs text-muted">{r.guess ? fmtDistance(r.distance, s.unit) : "未落点"} · {Math.round(r.timeMs / 1000)} 秒</div>
            <Waterfall d={r.detail} total={r.score} />
          </button>
        ))}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-2 font-semibold">本局诊断</h2>
          <ul className="space-y-1 text-sm text-muted">
            <li>过度自信的轮次：<b className="num text-ink">{over}</b>{over > 1 && "，没把握时不要放得太大"}</li>
            <li>平均超预期值 PAE：<b className="num text-ink">{avg >= 0 ? "+" : ""}{avg.toFixed(2)}</b></li>
            <li>平均用时：<b className="num text-ink">{Math.round(data.results.reduce((a, r) => a + r.timeMs, 0) / (played || 1) / 1000)} 秒</b></li>
          </ul>
          <div className="mt-3 flex flex-wrap gap-2"><Link className="btn btn-sm" href="/play?start=weak">针对盲区训练</Link><Link className="btn btn-sm" href="/lab">打开分析实验室</Link></div>
        </div>
        {!!data.rivals?.length && (
          <div className="card p-5">
            <h2 className="mb-2 font-semibold">同题对比</h2>
            {[...data.rivals, { id: data.id, name: "你", total: data.total }].sort((a, b) => b.total - a.total).map((r, i) => (
              <div key={r.id} className={`flex justify-between border-b border-line py-1.5 text-sm ${r.id === data.id ? "text-brand" : ""}`}><span>{i + 1}. {r.name}</span><span className="num">{r.total}</span></div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
