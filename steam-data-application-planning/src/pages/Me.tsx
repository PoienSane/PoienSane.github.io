import { useEffect, useState } from "react";
import { Spark } from "../components/charts";
import { IBell, IClose, IDownload, IUser } from "../components/icons";
import { Btn, Card, Empty, GameImage, GameRow, IconBtn, PriceTag, Seg } from "../components/ui";
import { similar, useData } from "../lib/data";
import { date, download, num, yuan } from "../lib/format";
import { useStore } from "../lib/store";
import { SUPABASE_KEY, SUPABASE_URL, supabase } from "../lib/supabase";

function Account() {
  const s = useStore();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [github, setGithub] = useState(false);
  useEffect(() => {
    fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } }).then((r) => r.json()).then((d) => setGithub(!!d.external?.github)).catch(() => {});
  }, []);
  const redirect = location.origin + location.pathname;
  if (s.session)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <IUser size={16} /><span>{s.session.user.email}</span><span className="text-xs text-faint">{s.syncState}</span>
        <Btn className="ml-auto" onClick={() => supabase.auth.signOut()}>退出登录</Btn>
      </div>
    );
  return (
    <div>
      <p className="mb-2 text-xs text-sub">登录后关注列表、方案和偏好会跨设备同步。不登录也能使用全部浏览功能。</p>
      <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
        setBusy(false);
        setMsg(error ? "发送失败：" + error.message : "登录链接已发送，请在本浏览器中打开邮件里的链接。");
      }}>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="邮箱地址" aria-label="邮箱地址" className="min-w-56 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5" />
        <button type="submit" disabled={busy} className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-white">{busy ? "发送中…" : "发送登录链接"}</button>
        {github && <Btn onClick={() => supabase.auth.signInWithOAuth({ provider: "github", options: { redirectTo: redirect } })}>用 GitHub 登录</Btn>}
      </form>
      {msg && <p className="mt-2 text-xs text-sub" role="status">{msg}</p>}
    </div>
  );
}

function Track() {
  const s = useStore();
  const { byId } = useData();
  const [v, setV] = useState("");
  return (
    <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
      e.preventDefault();
      const id = Number(v.match(/app\/(\d+)/)?.[1] ?? v.trim());
      if (!Number.isInteger(id) || id <= 0) return s.toast("请输入 AppID 或商店链接");
      if (byId.has(id)) return s.toast("这款游戏已经在追踪中");
      if (!s.session) return s.toast("请先登录");
      const { error } = await supabase.from("track_requests").insert({ appid: id });
      s.toast(!error ? "已提交，下次每日采集时加入" : error.code === "23505" ? "你已经提交过这款游戏" : "提交失败（每天最多 5 次，且需先执行 SQL）");
      if (!error) setV("");
    }}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="商店链接或 AppID" aria-label="商店链接或 AppID" className="min-w-56 flex-1 rounded-lg border border-line bg-surface px-3 py-1.5" />
      <button type="submit" className="shrink-0 rounded-lg border border-line px-3 py-1.5 hover:bg-surface2">请求追踪</button>
    </form>
  );
}

export default function Me() {
  const s = useStore();
  const { byId, games } = useData();
  const list = s.watch.map((w) => ({ w, g: byId.get(w.id)! })).filter((x) => x.g);
  const hits = list.filter(({ w, g }) => w.target && g.pr && g.pr[0] <= w.target);
  const recs = (() => {
    const score = new Map<number, { score: number; because: string }>();
    for (const { g } of list) for (const x of similar(games, g, 10)) {
      if (s.isWatched(x.g.id)) continue;
      const cur = score.get(x.g.id);
      score.set(x.g.id, { score: (cur?.score ?? 0) + x.score, because: cur?.because ?? g.n });
    }
    return [...score].sort((a, b) => b[1].score - a[1].score).slice(0, 8).map(([id, v]) => ({ g: byId.get(id)!, why: `与你关注的《${v.because}》相似` }));
  })();
  const fallback = [...games].sort((a, b) => b.m.worth - a.m.worth).slice(0, 8).map((g) => ({ g, why: "高口碑与好价格兼顾（关注几款游戏后按你的喜好推荐）" }));

  return (
    <>
      <h1 className="text-2xl font-semibold">我的</h1>
      <Card title="账号"><Account /></Card>
      {hits.length > 0 && (
        <div className="rounded-xl border border-gold/60 bg-gold/10 p-4">
          <p className="mb-1 flex items-center gap-2 font-semibold text-gold"><IBell size={16} />{hits.length} 款游戏到达目标价</p>
          {hits.map(({ g }) => <GameRow key={g.id} g={g} right={<PriceTag g={g} />} />)}
        </div>
      )}
      <Card title={`关注列表（${list.length}）`}>
        {!list.length ? <Empty title="还没有关注的游戏" text="在任意游戏上点击书签图标即可关注。" action={<a href="#/rankings" className="text-accent">去榜单看看</a>} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead><tr className="border-b border-line text-xs text-faint"><th className="py-2 font-normal">游戏</th><th className="font-normal">当前价</th><th className="font-normal">关注以来</th><th className="font-normal">目标价</th><th className="font-normal">热度</th><th className="font-normal">在线</th><th /></tr></thead>
              <tbody>
                {list.map(({ w, g }) => {
                  const delta = w.seenPrice != null && g.pr ? g.pr[0] - w.seenPrice : 0;
                  return (
                    <tr key={g.id} className="border-b border-line/60 last:border-0 hover:bg-surface2">
                      <td className="py-2"><a href={`#/game/${g.id}`} className="flex items-center gap-2"><GameImage g={g} className="h-7 w-[60px] rounded" /><span className="max-w-48 truncate">{g.n}</span></a></td>
                      <td><PriceTag g={g} /></td>
                      <td className="text-xs">{delta < 0 ? <span className="text-up">降 {yuan(-delta)}</span> : delta > 0 ? <span className="text-down">涨 {yuan(delta)}</span> : <span className="text-faint">{date(w.at / 1000)} 起无变化</span>}</td>
                      <td><input type="number" min="0" step="0.01" aria-label={g.n + " 目标价"} key={w.target ?? 0} defaultValue={w.target ? w.target / 100 : ""} onBlur={(e) => s.setTarget(g.id, Number(e.target.value) > 0 ? Math.round(Number(e.target.value) * 100) : undefined)} className="w-20 rounded border border-line bg-surface px-2 py-0.5 text-xs" placeholder="—" /></td>
                      <td><Spark data={(g.dy ?? []).map((d) => d[1] + d[2])} w={80} /></td>
                      <td>{num(g.ccu)}</td>
                      <td><IconBtn label="取消关注" onClick={() => s.toggleWatch(g.id)}><IClose size={14} /></IconBtn></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-faint">目标价提醒仅在打开本站时显示，不发送邮件或推送。</p>
          </div>
        )}
      </Card>
      <Card title="为你推荐">
        <div className="grid gap-x-6 md:grid-cols-2">{(recs.length ? recs : fallback).map((r) => <GameRow key={r.g.id} g={r.g} sub={r.why} right={<PriceTag g={r.g} />} />)}</div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="保存的方案">
          {s.saved.length ? s.saved.map((p) => (
            <div key={p.at} className="flex items-center gap-2 border-b border-line py-2 last:border-0">
              <span className="text-xs text-faint">{p.kind === "compare" ? "对比" : "筛选"}</span><a href={"#" + p.to} className="min-w-0 flex-1 truncate hover:text-accent">{p.name}</a>
              <IconBtn label="删除" onClick={() => s.unsave(p.at)}><IClose size={14} /></IconBtn>
            </div>
          )) : <p className="text-xs text-faint">在对比页或发现页点击「保存方案」。</p>}
        </Card>
        <Card title="请求追踪新游戏"><Track /><p className="mt-2 text-xs text-faint">需要登录，每天最多 5 款。</p></Card>
        <Card title="偏好">
          <div className="space-y-3">
            <label className="flex justify-between">主题<Seg value={s.prefs.theme} onChange={(theme) => s.setPrefs({ theme })} items={[{ id: "dark", label: "深色" }, { id: "light", label: "浅色" }]} /></label>
            <label className="flex justify-between">榜单密度<Seg value={s.prefs.density} onChange={(density) => s.setPrefs({ density })} items={[{ id: "compact", label: "紧凑" }, { id: "cozy", label: "舒适" }]} /></label>
            <label className="flex justify-between">数字单位<Seg value={s.prefs.units} onChange={(units) => s.setPrefs({ units })} items={[{ id: "cn", label: "万 / 亿" }, { id: "en", label: "K / M" }]} /></label>
          </div>
        </Card>
        <Card title="数据">
          <div className="flex flex-wrap gap-2">
            <Btn onClick={() => download("playpulse-mydata.json", JSON.stringify({ watch: s.watch, saved: s.saved, prefs: s.prefs }, null, 2), "application/json")}><IDownload size={14} />导出我的数据</Btn>
            <Btn onClick={() => { if (confirm("确定清空关注列表和保存的方案？" + (s.session ? "云端副本也会同步清空。" : ""))) s.clearAll(); }}>清空关注与方案</Btn>
          </div>
        </Card>
      </div>
    </>
  );
}
