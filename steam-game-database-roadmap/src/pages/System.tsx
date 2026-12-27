import { useState } from "react";
import { Check, Database, Download, LayoutGrid, RotateCcw } from "lucide-react";
import { Kpi, Panel, Seg } from "../components/ui";
import { dbStatus, forceSync, githubEnabled, sendFeedback, signInEmail, signInGitHub, signOut, syncState, useAsync, useSession, wipeCloud } from "../lib/cloud";
import { loadAll, retryInit, setAdultVisible, useData } from "../lib/data";
import { compare, recent, saved, searches, sets, watchlist } from "../lib/user";
import { ACCENTS, DEFAULT_SETTINGS, ago, applyPrefs, bytes, downloadFile, num, settings, storageBytes, toast, type Accent, type Density } from "../lib/util";

const DENSITY: [Density, string][] = [["compact", "紧凑"], ["cozy", "舒适"], ["roomy", "宽松"]];
const SQL_FILES: [string, string, string][] = [
  ["01_schema.sql", "01 · 建表", "追踪表、在线采样、日汇总、价格历史"],
  ["02_collector.sql", "02 · 采集与定时任务", "pg_cron 每 10 分钟采样、pp_live 实时查询"],
  ["03_plus.sql", "03 · 增量功能", "意见反馈、按需缓存、限流"],
  ["04_feedback_and_indexes.sql", "04 · 索引与体检", "反馈索引、pp_status 自检"],
  ["05_expand_and_new_games.sql", "05 · 扩展与新游", "更长区间、新游、各区价格"],
  ["06_full_catalog.sql", "06 · 全库持续爬取", "分钟级发现新游、降价动态（写入量较大）"],
  ["07_records.sql", "07 · 历史记录", "观测峰值与记录最低价"],
];

export default function System() {
  const data = useData();
  const prefs = settings.use();
  const session = useSession();
  const sync = syncState.use();
  const db = useAsync("db", dbStatus);
  const gh = useAsync("gh", githubEnabled);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const accent: Accent = prefs.accent === "indigo" ? "blue" : prefs.accent;

  const set = <K extends keyof typeof prefs>(k: K, v: (typeof prefs)[K]) => settings.set((s) => ({ ...s, [k]: v }));

  const backup = () => downloadFile("playpulse-backup.json", JSON.stringify({ watch: watchlist.get(), compare: compare.get(), saved: saved.get(), sets: sets.get(), settings: settings.get() }, null, 2));
  const restore = async (file?: File) => {
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      // 备份文件可能来自旧版本或被改坏：逐项校验，别让非法值把界面搞崩
      const ids = (v: unknown) => Array.isArray(v) && v.filter((x): x is number => typeof x === "number" && x > 0);
      if (Array.isArray(j.watch)) watchlist.set(j.watch.filter((x: { id?: unknown }) => typeof x.id === "number" && (x.id as number) > 0));
      const cmp = ids(j.compare);
      if (cmp) compare.set(cmp.slice(0, 6));
      if (Array.isArray(j.saved)) saved.set(j.saved.filter((x: { name?: unknown; hash?: unknown }) => typeof x?.name === "string" && typeof x?.hash === "string"));
      if (Array.isArray(j.sets)) sets.set(j.sets.filter((x: { name?: unknown; ids?: unknown }) => typeof x?.name === "string" && Array.isArray(x?.ids)));
      if (j.settings && typeof j.settings === "object") settings.set((s) => ({ ...s, ...j.settings }));
      toast("已导入");
    } catch { toast("文件格式不正确", undefined, "bad"); }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="page-title">设置与账号</h1>
        <span className="text-[13px] text-mute">外观、数据与同步都在这里</span>
        <button className="btn btn-sm ml-auto" onClick={() => { settings.set(DEFAULT_SETTINGS); applyPrefs(DEFAULT_SETTINGS); toast("已恢复默认外观"); }}><RotateCcw size={13} />恢复默认外观</button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        <Panel title="外观" extra={<span className="text-[12.5px] text-faint">即时生效，保存在本机</span>}>
          <div className="space-y-2.5">
            <Row label="主题"><Seg value={prefs.theme} onChange={(v) => set("theme", v)} options={[["system", "跟随系统"], ["dark", "深色"], ["light", "浅色"]]} /></Row>
            <Row label="强调色">
              <div className="flex flex-wrap gap-1.5">
                {ACCENTS.map(([k, name, hex]) => (
                  <button key={k} title={name} aria-label={name} aria-pressed={accent === k} onClick={() => set("accent", k)}
                    className="grid h-7 w-7 place-items-center rounded-full border-2 transition-transform hover:scale-110"
                    style={{ background: hex, borderColor: accent === k ? "var(--fg)" : "transparent" }}>
                    {accent === k && <Check size={13} strokeWidth={3.5} color="#04101f" />}
                  </button>
                ))}
              </div>
            </Row>
            <Row label="信息密度"><Seg value={prefs.density} onChange={(v) => set("density", v)} options={DENSITY} /></Row>
            <Row label="数字单位"><Seg value={prefs.unit} onChange={(v) => set("unit", v)} options={[["cn", "万 / 亿"], ["km", "K / M"]]} /></Row>
            <Row label="动画过渡"><Seg value={prefs.motion ? 1 : 0} onChange={(v) => set("motion", !!v)} options={[[1, "开"], [0, "关"]]} /></Row>
            <Row label="封面图"><Seg value={prefs.art ? 1 : 0} onChange={(v) => set("art", !!v)} options={[[1, "显示"], [0, "隐藏（省流量）"]]} /></Row>
            <Row label="卡片标签"><Seg value={prefs.showTags ? 1 : 0} onChange={(v) => set("showTags", !!v)} options={[[1, "显示"], [0, "隐藏"]]} /></Row>
            <Row label="成人内容"><Seg value={prefs.adult ? 1 : 0} onChange={(v) => { set("adult", !!v); setAdultVisible(!!v); }} options={[[1, "显示"], [0, "隐藏"]]} /></Row>
            <p className="m-0 rounded-md bg-raise px-2 py-1.5 text-[12.5px] leading-relaxed text-faint">
              <LayoutGrid size={12} className="mr-1 inline" />隐藏封面图后，弱网或流量受限时页面会更轻；密度只改变间距与卡片宽度，不改变信息本身。
            </p>
          </div>
        </Panel>

        <Panel title="账号与云同步">
          {session ? (
            <div className="space-y-2">
              <div>已登录：<b>{session.user.email ?? session.user.id}</b></div>
              <div className="text-mute">{sync.busy ? "同步中…" : sync.error ? <span className="text-down">{sync.error}</span> : sync.at ? `上次同步 ${ago(sync.at)}` : "尚未同步"}</div>
              <div className="flex flex-wrap gap-2"><button className="btn btn-main" onClick={() => void forceSync()}>立即同步</button><button className="btn" onClick={() => void signOut()}>退出</button><button className="btn" onClick={() => confirm("删除云端的收藏与偏好？本机数据保留。") && void wipeCloud().then(() => toast("云端数据已删除"))}>删除云端数据</button></div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="m-0 text-mute">用邮箱链接登录，收藏、目标价、笔记和对比组会跨设备同步。不登录也能正常使用，数据只存在当前浏览器。</p>
              <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const { error } = await signInEmail(email); if (error) toast(error.message, undefined, "bad"); else toast("登录链接已发送，请查收邮件"); }}>
                <input className="input flex-1" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                <button className="btn btn-main">发送链接</button>
              </form>
              {gh.data && <button className="btn" onClick={() => void signInGitHub()}>用 GitHub 登录</button>}
            </div>
          )}
        </Panel>

        <Panel title="本机数据" extra={<span className="text-[12.5px] text-faint">占用约 {bytes(storageBytes())}</span>}>
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={backup}>导出备份</button>
            <label className="btn cursor-pointer">导入备份<input type="file" accept="application/json" className="hidden" onChange={(e) => void restore(e.target.files?.[0])} /></label>
            <button className="btn" onClick={() => { recent.set([]); searches.set([]); toast("已清除浏览与搜索记录"); }}>清除浏览记录</button>
            <button className="btn" onClick={() => { const n = watchlist.get().length; if (!n) return toast("收藏夹已经是空的"); clearAll(); }}>清空收藏</button>
          </div>
          <p className="m-0 mt-2 text-[12.5px] leading-relaxed text-faint">备份包含收藏、目标价、状态、笔记、对比组与外观偏好，可在另一台设备上导入。</p>
        </Panel>

        <Panel title="意见反馈">
          <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); const err = await sendFeedback("suggestion", msg.trim(), location.hash.slice(0, 120)); if (err) toast(`提交失败：${err}`, undefined, "bad"); else { setMsg(""); toast("已收到，谢谢"); } }}>
            <textarea className="input !h-20 w-full py-2" required minLength={2} maxLength={1000} placeholder="哪里不好用、缺什么数据…" value={msg} onChange={(e) => setMsg(e.target.value)} />
            <button className="btn">提交</button>
          </form>
        </Panel>
      </div>

      <Panel title="云端数据库（可选）" extra={<span className="text-[12.5px] text-faint">{db.data?.state === "ready" ? "已连上" : "未部署也能用"}</span>}>
        <p className="m-0 text-[13px] leading-relaxed text-mute">
          不做任何事也能用：目录、榜单、特惠、详情都来自每天定时重建的静态数据。部署下面几个脚本后，才会多出
          <b> 每 10 分钟的在线采样、各区实时价、价格历史、跨设备同步与意见反馈</b>。
          在 Supabase 控制台的 <b>SQL Editor</b> 里按顺序整段粘贴运行即可，脚本可重复执行、不会删数据。
        </p>
        <div className="mt-2 grid gap-1.5 md:grid-cols-2">
          {SQL_FILES.map(([file, title, desc]) => (
            <a key={file} href={`sql/${file}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-start gap-2 rounded-lg bg-raise px-2.5 py-2 hover:brightness-110">
              <Download size={14} className="mt-0.5 shrink-0 text-accent" />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold">{title}</span>
                <span className="block text-[12.5px] leading-snug text-faint">{desc} · <span className="num">{file}</span></span>
              </span>
            </a>
          ))}
        </div>
        <p className="m-0 mt-2 flex items-center gap-1.5 text-[12.5px] leading-relaxed text-faint">
          <Database size={12} /> 顺序：01 → 02 → 03 → 04 → 05；02 会建 pg_cron 定时任务，需要项目已开启该扩展。
        </p>
      </Panel>

      <Panel title="数据状态" extra={db.data?.state === "ready" ? "云端正常" : db.loading ? "检查中…" : "云端不可用"}>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
          <Kpi label="目录游戏" value={num(data.meta.total)} sub={`已载入 ${num(data.games.length)}`} />
          <Kpi label="数据快照" value={data.meta.updatedAt ? snapTime(data.meta.updatedAt) : "—"} sub={data.meta.updatedAt ? ago(data.meta.updatedAt) : undefined} />
          <Kpi label="云端追踪游戏" value={num(db.data?.tracked)} />
          <Kpi label="数据库占用" value={db.data?.db_mb != null ? `${db.data.db_mb} MB` : "—"} />
          <Kpi label="成人内容 18+" value={data.meta.adult != null ? num(data.meta.adult) : "—"} sub="可在外观里隐藏" />
          <Kpi label="历史起点" value={db.data?.first_sample ? new Date(db.data.first_sample).toLocaleDateString("zh-CN") : "—"} />
        </div>
        {data.loadError ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-raise px-2.5 py-2 text-[12.5px]">
            <span className="text-down">部分分片没载入（{data.loadError}），已载入 {num(data.games.length)} 款。</span>
            <button className="btn btn-sm" onClick={() => { void retryInit().then(() => loadAll()); }}>重新加载目录</button>
          </div>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-1.5">{db.data?.jobs?.map((j) => <span key={j.job} className="tag"><i className="mr-1.5 h-2 w-2 rounded-full" style={{ background: j.ok ? "var(--up)" : "var(--down)" }} />{j.job} · {ago(Date.parse(j.ran_at) / 1000)}</span>)}</div>
        <p className="m-0 mt-2 rounded-md bg-raise px-2.5 py-2 text-[12.5px] leading-relaxed text-mute">
          <b>数据怎么来：</b>每天北京时间 03:17，GitHub Actions 会重新采集全量目录、补齐详情分桶后发布；数据本体走 Actions 缓存与 Pages 产物，
          <b>不会提交仓库</b>（否则每天几十 MB）。所以仓库里的 <span className="num">public/data/</span> 只是种子基线，判断新不新要看上面这个「数据快照」时间，
          或直接打开 <a className="text-accent" href="data/meta.json" target="_blank" rel="noreferrer">data/meta.json</a> 看 <span className="num">updatedAt</span>。
          超过 2 天没更新，说明每日采集失败了，可在 <a className="text-accent" href="https://github.com/PoienSane/PoienSane.github.io/actions/workflows/deploy-pages.yml" target="_blank" rel="noreferrer">Actions</a> 里手动重跑。
        </p>
        <p className="mb-0 mt-2 text-[12.5px] leading-relaxed text-faint">
          快捷键：<kbd>/</kbd> 或 <kbd>Ctrl</kbd>+<kbd>K</kbd> 搜索，<kbd>Esc</kbd> 关闭弹层，<kbd>←</kbd>/<kbd>→</kbd> 切换截图。
          目录每天全量采集；执行 05 号 SQL 后，热门游戏在线人数每 10 分钟、其余轮换采样，价格每半小时、新游每半小时由 Supabase 定时任务更新。目录包含成人内容（标 18+），可在上面关掉。
        </p>
      </Panel>
    </>
  );
}

const clearAll = () => {
  const before = watchlist.get();
  watchlist.set([]);
  toast(`已清空 ${before.length} 项收藏`, () => watchlist.set(before));
};

/** 快照时间用绝对时间（北京时间），相对时间放在副标题，避免“3 小时前”看不出是哪天的 */
const snapTime = (t: number) => new Date(t * 1000).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-mute">{label}</span>{children}</div>
);
