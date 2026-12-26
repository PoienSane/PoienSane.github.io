import { useState } from "react";
import { Kpi, Panel, Seg } from "../components/ui";
import { dbStatus, forceSync, githubEnabled, sendFeedback, signInEmail, signInGitHub, signOut, syncState, useAsync, useSession, wipeCloud } from "../lib/cloud";
import { useData } from "../lib/data";
import { compare, recent, saved, searches, sets, watchlist } from "../lib/user";
import { ago, downloadFile, num, settings, toast } from "../lib/util";

export default function System() {
  const data = useData();
  const prefs = settings.use();
  const session = useSession();
  const sync = syncState.use();
  const db = useAsync("db", dbStatus);
  const gh = useAsync("gh", githubEnabled);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");

  const backup = () => downloadFile("playpulse-backup.json", JSON.stringify({ watch: watchlist.get(), compare: compare.get(), saved: saved.get(), sets: sets.get() }, null, 2));
  const restore = async (file?: File) => {
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      if (Array.isArray(j.watch)) watchlist.set(j.watch.filter((x: { id?: unknown }) => typeof x.id === "number"));
      if (Array.isArray(j.compare)) compare.set(j.compare);
      if (Array.isArray(j.saved)) saved.set(j.saved);
      if (Array.isArray(j.sets)) sets.set(j.sets);
      toast("已导入");
    } catch { toast("文件格式不正确", undefined, "bad"); }
  };

  return (
    <>
      <h1 className="m-0 text-[20px] font-extrabold">设置与账号</h1>
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        <Panel title="账号与云同步">
          {session ? (
            <div className="space-y-2">
              <div>已登录：<b>{session.user.email ?? session.user.id}</b></div>
              <div className="text-mute">{sync.busy ? "同步中…" : sync.error ? <span className="text-down">{sync.error}</span> : sync.at ? `上次同步 ${ago(sync.at)}` : "尚未同步"}</div>
              <div className="flex flex-wrap gap-2"><button className="btn btn-main" onClick={() => void forceSync()}>立即同步</button><button className="btn" onClick={() => void signOut()}>退出</button><button className="btn" onClick={() => confirm("删除云端的收藏与偏好？本机数据保留。") && void wipeCloud().then(() => toast("云端数据已删除"))}>删除云端数据</button></div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="m-0 text-mute">用邮箱链接登录，收藏、目标价、笔记和对比组会跨设备同步。</p>
              <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const { error } = await signInEmail(email); if (error) toast(error.message, undefined, "bad"); else toast("登录链接已发送，请查收邮件"); }}>
                <input className="input flex-1" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                <button className="btn btn-main">发送链接</button>
              </form>
              {gh.data && <button className="btn" onClick={() => void signInGitHub()}>用 GitHub 登录</button>}
            </div>
          )}
        </Panel>
        <Panel title="显示偏好">
          <div className="space-y-2.5">
            <Row label="主题"><Seg value={prefs.theme} onChange={(theme) => settings.set((s) => ({ ...s, theme }))} options={[["system", "跟随系统"], ["dark", "深色"], ["light", "浅色"]]} /></Row>
            <Row label="动画"><Seg value={prefs.motion ? 1 : 0} onChange={(v) => settings.set((s) => ({ ...s, motion: !!v }))} options={[[1, "开"], [0, "关"]]} /></Row>
          </div>
        </Panel>
        <Panel title="本机数据">
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={backup}>导出备份</button>
            <label className="btn cursor-pointer">导入备份<input type="file" accept="application/json" className="hidden" onChange={(e) => void restore(e.target.files?.[0])} /></label>
            <button className="btn" onClick={() => { recent.set([]); searches.set([]); toast("已清除浏览与搜索记录"); }}>清除浏览记录</button>
          </div>
        </Panel>
        <Panel title="意见反馈">
          <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); const err = await sendFeedback("suggestion", msg.trim(), location.hash.slice(0, 120)); if (err) toast(`提交失败：${err}`, undefined, "bad"); else { setMsg(""); toast("已收到，谢谢"); } }}>
            <textarea className="input !h-20 w-full py-2" required minLength={2} maxLength={1000} placeholder="哪里不好用、缺什么数据…" value={msg} onChange={(e) => setMsg(e.target.value)} />
            <button className="btn">提交</button>
          </form>
        </Panel>
      </div>
      <Panel title="数据状态" extra={db.data?.state === "ready" ? "云端正常" : db.loading ? "检查中…" : "云端不可用"}>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <Kpi label="目录游戏" value={num(data.meta.total)} sub={`已载入 ${num(data.games.length)}`} />
          <Kpi label="目录更新" value={data.meta.updatedAt ? ago(data.meta.updatedAt) : "—"} />
          <Kpi label="云端追踪游戏" value={num(db.data?.tracked)} />
          <Kpi label="数据库占用" value={db.data?.db_mb != null ? `${db.data.db_mb} MB` : "—"} />
          <Kpi label="历史起点" value={db.data?.first_sample ? new Date(db.data.first_sample).toLocaleDateString("zh-CN") : "—"} />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">{db.data?.jobs?.map((j) => <span key={j.job} className="tag"><i className="mr-1.5 h-2 w-2 rounded-full" style={{ background: j.ok ? "var(--up)" : "var(--down)" }} />{j.job} · {ago(Date.parse(j.ran_at) / 1000)}</span>)}</div>
        <p className="mb-0 mt-2 text-[13px] text-faint">快捷键：/ 或 Ctrl+K 搜索。目录每天全量采集；执行 05 号 SQL 后，热门游戏在线人数每 10 分钟、其余轮换采样，价格每半小时、新游每半小时由 Supabase 定时任务更新。已过滤成人内容。</p>
      </Panel>
    </>
  );
}
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-mute">{label}</span>{children}</div>;
