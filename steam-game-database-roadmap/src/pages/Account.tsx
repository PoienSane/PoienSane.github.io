import { useEffect, useMemo, useState } from "react";
import { ago, dateOf, downloadFile, go, num, saved, settings, toast, toggleWatch, watchlist, yuan } from "../lib/app";
import { loadAll, similar, useData, type Game } from "../lib/data";
import { checkDb, signInEmail, signInGitHub, signOut, useDb, useSession } from "../lib/supabase";
import { Empty, GameCard, GameImage, Price, Rating, Section, Stat } from "../components/ui";
import { ICheck, IClose, ICopy, ILibrary, ISettings, IStatus, IUser, IWatch, IAlert, IThumb } from "../components/icons";
import schema from "../../supabase/sql/01_schema.sql?raw";
import collector from "../../supabase/sql/02_collector.sql?raw";

export function Me() {
  const data = useData();
  const list = watchlist.use();
  const s = settings.use();
  const user = useSession();
  const [email, setEmail] = useState("");
  const rows = list.map((w) => ({ w, g: data.byId.get(w.id) })).filter((r): r is { w: (typeof list)[number]; g: Game } => !!r.g);
  useEffect(() => { if (data.status === "ready" && rows.length < list.length) void loadAll(); }, [data.status, list.length]);
  const hits = rows.filter((r) => r.w.target && r.g.price >= 0 && r.g.price <= r.w.target);
  const recs = useMemo(() => {
    const score = new Map<number, { g: Game; s: number; why: string }>();
    for (const r of rows.slice(-8)) for (const x of similar(r.g, 8)) if (!list.some((w) => w.id === x.g.id)) {
      const prev = score.get(x.g.id);
      score.set(x.g.id, { g: x.g, s: (prev?.s ?? 0) + x.s, why: `与你关注的 ${r.g.name} 相似` });
    }
    return [...score.values()].sort((a, b) => b.s - a.s).slice(0, 8);
  }, [data.version, list.length]);
  const auth = async (p: Promise<{ error: { message: string } | null }>, ok?: string) => {
    const { error } = await p;
    if (error) toast("登录失败：" + error.message);
    else if (ok) toast(ok);
  };
  return (
    <>
      <h1 className="text-xl font-semibold">我的</h1>
      {hits.length > 0 && <div className="card flex flex-wrap items-center gap-2 border-gold p-3 text-sm"><IAlert className="text-gold" />{hits.length} 款游戏已到目标价：{hits.map((h) => <a key={h.g.id} className="chip" href={`#/game/${h.g.id}`}>{h.g.name} {yuan(h.g.price)}</a>)}</div>}
      <Section title={`关注列表（${list.length}）`} icon={<IWatch />}>
        {!rows.length ? <Empty title="还没有关注任何游戏" hint="在榜单或详情页点击书签图标即可关注。" action={<a className="btn btn-primary" href="#/rank">去看榜单</a>} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="text-left text-xs text-mute"><tr><th className="pb-2">游戏</th><th>现价</th><th>关注以来</th><th>目标价</th><th>好评</th><th>在线</th><th /></tr></thead>
              <tbody>{rows.map(({ w, g }) => {
                const diff = w.price >= 0 && g.price >= 0 ? g.price - w.price : 0;
                return (
                  <tr key={g.id} className="cursor-pointer border-t border-line hover:bg-raise" onClick={() => go(`/game/${g.id}`)}>
                    <td className="py-2"><span className="flex items-center gap-3"><GameImage g={g} className="h-9 w-20" /><span className="max-w-60 truncate">{g.name}</span></span></td>
                    <td><Price g={g} /></td>
                    <td className={diff < 0 ? "text-up" : diff > 0 ? "text-down" : "text-faint"}>{diff ? `${diff < 0 ? "降" : "涨"} ${yuan(Math.abs(diff))}` : "无变化"}</td>
                    <td onClick={(e) => e.stopPropagation()}><input type="number" min="0" className="field w-24" aria-label="目标价" placeholder="¥" defaultValue={w.target ? w.target / 100 : ""} onBlur={(e) => watchlist.set(watchlist.get().map((x) => (x.id === g.id ? { ...x, target: Number(e.target.value) > 0 ? Math.round(Number(e.target.value) * 100) : undefined } : x)))} /></td>
                    <td><Rating pct={g.pct} count={g.count} showCount={false} /></td>
                    <td>{num(g.players)}</td>
                    <td><button className="icon-btn" aria-label="取消关注" onClick={(e) => { e.stopPropagation(); toggleWatch(g.id, g.price); }}><IClose /></button></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-faint">目标价仅在打开网站时提示，不发送邮件或推送。</p>
      </Section>
      {recs.length > 0 && <Section title="为你推荐" icon={<IThumb />}><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{recs.map((r) => <GameCard key={r.g.id} g={r.g} sub={<span className="truncate">{r.why}</span>} />)}</div></Section>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="账号同步" icon={<IUser />}>
          {user ? (
            <div className="space-y-3"><p className="text-mute">已登录 {user.user.email ?? user.user.user_metadata?.user_name}，关注列表自动同步。</p><button className="btn" onClick={() => void signOut()}>退出登录</button></div>
          ) : (
            <div className="space-y-3">
              <p className="text-mute">不登录也能使用全部功能，数据保存在本机。登录后跨设备同步关注列表。</p>
              <button className="btn" onClick={() => void auth(signInGitHub())}>使用 GitHub 登录</button>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void auth(signInEmail(email), "登录链接已发送，请查收邮件"); }}>
                <input type="email" required className="field min-w-0 flex-1" placeholder="邮箱" value={email} onChange={(e) => setEmail(e.target.value)} />
                <button className="btn">发送登录链接</button>
              </form>
              <p className="text-xs text-faint">需要先按“部署与设置”页配置 Auth。</p>
            </div>
          )}
        </Section>
        <Section title="偏好与数据" icon={<ISettings />}>
          <div className="space-y-3">
            {([["主题", "theme", [["system", "跟随系统"], ["dark", "深色"], ["light", "浅色"]]], ["数字单位", "unit", [["cn", "万 / 亿"], ["km", "K / M"]]]] as const).map(([label, key, opts]) => (
              <label key={key} className="flex items-center justify-between"><span className="text-mute">{label}</span>
                <select className="field" value={s[key]} onChange={(e) => settings.set({ ...s, [key]: e.target.value })}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            ))}
            <label className="flex items-center justify-between"><span className="text-mute">紧凑表格</span><input type="checkbox" checked={s.dense} onChange={(e) => settings.set({ ...s, dense: e.target.checked })} /></label>
            <div className="flex gap-2">
              <button className="btn" onClick={() => downloadFile("playpulse-my-data.json", JSON.stringify({ watchlist: list, saved: saved.get(), settings: s }, null, 2), "application/json")}>导出我的数据</button>
              <button className="btn" onClick={() => { if (confirm("清空本机关注、方案和偏好？")) { localStorage.clear(); location.reload(); } }}>清空本地数据</button>
            </div>
          </div>
        </Section>
      </div>
    </>
  );
}

const JOBS: Record<string, string> = { site: "全站在线", players: "游戏在线", prices: "价格与评价", seed: "追踪名单", rollup: "汇总清理" };
export function Status() {
  const { meta, games, status } = useData();
  const db = useDb();
  return (
    <>
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">数据状态</h1><button className="btn" onClick={() => void checkDb()}>重新检测</button></div>
      <div className="card grid grid-cols-2 md:grid-cols-4">
        <Stat label="收录游戏" value={meta.total.toLocaleString()} sub={`当前已载入 ${games.length.toLocaleString()}`} />
        <Stat label="目录采集时间" value={ago(meta.updatedAt)} sub={new Date(meta.updatedAt * 1000).toLocaleString("zh-CN")} />
        <Stat label="支持简中" value={meta.cn.toLocaleString()} sub="图片加载失败时自动降级为首字占位" />
        <Stat label="数据文件" value={status === "ready" ? "正常" : status === "loading" ? "载入中" : "不可用"} sub={status === "fallback" ? "正在显示内置样本" : `${meta.shards.length + 1} 个分片`} />
      </div>
      <Section title="Supabase 数据库" icon={<IStatus />}>
        {db.state === "ready" ? (
          <>
            <div className="grid grid-cols-3"><Stat label="容量" value={`${db.db_mb} MB`} sub="免费版上限 500 MB" /><Stat label="追踪游戏" value={num(db.tracked ?? 0)} /><Stat label="历史起点" value={db.first_sample ? dateOf(Date.parse(db.first_sample) / 1000) : "—"} /></div>
            <div className="h-2 rounded-full bg-raise"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (db.db_mb ?? 0) / 5)}%`, background: (db.db_mb ?? 0) > 400 ? "var(--down)" : "var(--accent)" }} /></div>
            <table className="mt-3 w-full text-sm"><tbody>{db.jobs?.map((j) => {
              const stale = Date.now() - Date.parse(j.ran_at) > 3 * 3600000 && !["seed", "rollup"].includes(j.job);
              return <tr key={j.job} className="border-t border-line"><td className="py-2">{JOBS[j.job] ?? j.job}</td><td className={j.ok && !stale ? "text-up" : "text-down"}>{!j.ok ? "失败" : stale ? "延迟超过 3 小时" : "正常"}</td><td className="text-mute">{j.rows} 行</td><td className="text-right text-mute">{ago(Date.parse(j.ran_at) / 1000)}</td></tr>;
            })}</tbody></table>
          </>
        ) : (
          <Empty title={db.state === "checking" ? "检测中…" : db.state === "missing" ? "数据库尚未初始化" : "暂时连不上 Supabase"}
            hint={db.state === "missing" ? "连接正常，但还没有执行 SQL。目录浏览不受影响，历史曲线、实时查询和同步需要执行后才可用。" : "目录浏览不受影响。免费项目长期无活动可能被暂停，可在 Supabase 控制台恢复。"}
            action={<a className="btn btn-primary" href="#/setup">查看设置步骤</a>} />
        )}
      </Section>
      <Section title="数据口径" icon={<ILibrary />}>
        <ul className="list-disc space-y-1 pl-5 text-mute">
          <li>目录、价格、评测来自 Steam 商店接口（国区、简体中文；国区未发售的游戏由美区与日本区目录补齐，不显示价格），过滤了纯成人内容。每周一自动重新采集，也可在仓库 Actions 手动运行 PlayPulse data refresh。</li>
          <li>修正好评率为 Wilson 95% 置信下界。入手分 = 口碑 60% + 折扣力度 25% + 价格门槛 15%。</li>
          <li>价格位置 =（当前价 − 记录最低）÷（记录最高 − 记录最低），记录不足 30 天不下结论。</li>
          <li>在线与价格历史从数据库开始采集那天累积，不使用任何模拟数据。评价历史来自 Steam 官方直方图。</li>
        </ul>
      </Section>
    </>
  );
}

function SqlBlock({ title, sql, note }: { title: string; sql: string; note: string }) {
  const [done, setDone] = useState(false);
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <b className="mr-auto">{title}</b>
        <button className="btn" onClick={() => setOpen(!open)}>{open ? "收起" : "预览"}</button>
        <button className="btn btn-primary" onClick={() => navigator.clipboard.writeText(sql).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => { setOpen(true); toast("无法自动复制，请在预览中手动全选"); })}>{done ? <ICheck /> : <ICopy />}{done ? "已复制" : "复制 SQL"}</button>
      </div>
      <p className="mt-1 text-xs text-mute">{note}</p>
      {open && <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-raise p-3 text-xs">{sql}</pre>}
    </div>
  );
}
export function Setup() {
  const db = useDb();
  return (
    <>
      <h1 className="text-xl font-semibold">部署与设置</h1>
      <Section title="第 1 步：执行 SQL" icon={<ISettings />} extra={<span className={db.state === "ready" ? "text-up" : "text-mute"}>{db.state === "ready" ? "数据库已就绪" : "尚未检测到"}</span>}>
        <p className="mb-3 text-mute">打开 <a className="text-accent" target="_blank" rel="noreferrer" href="https://supabase.com/dashboard/project/uvtjqjupolxopneaeftd/sql/new">Supabase SQL Editor</a>，按顺序粘贴并点击 Run。不需要任何密钥，重复执行也安全。</p>
        <div className="space-y-2">
          <SqlBlock title="01_schema.sql" sql={schema} note="建 pp_ 开头的表和权限。预期结果：“01 完成”。" />
          <SqlBlock title="02_collector.sql" sql={collector} note="启用 http 与 pg_cron，建立定时采集。预期结果：site、seed 两条记录且 ok 为 true；在线人数和价格会在 1 小时内自动开始采集。" />
        </div>
      </Section>
      <Section title="第 2 步：发布到 GitHub Pages">
        <ol className="list-decimal space-y-1 pl-5 text-mute"><li>本站已集成在 PoienSane.github.io 的 /playpulse/ 下，随主站提交到 main 后自动发布。</li><li>仓库 Settings → Pages → Source 选择 GitHub Actions（已选择则无需再动）。</li><li>需要刷新数据时，在 Actions 页手动运行 “PlayPulse data refresh”；每周一也会自动运行，并把新数据提交回 main。</li></ol>
      </Section>
      <Section title="第 3 步（可选）：登录功能">
        <ol className="list-decimal space-y-1 pl-5 text-mute">
          <li>Supabase → Authentication → URL Configuration：Site URL 与 Redirect URLs 填本站地址（https://poiensane.github.io/playpulse/）。</li>
          <li>邮箱链接登录默认可用。GitHub 登录需在 GitHub 创建 OAuth App，回调地址 https://uvtjqjupolxopneaeftd.supabase.co/auth/v1/callback，再把 Client ID 与 Secret 填到 Supabase → Providers → GitHub。</li>
        </ol>
      </Section>
    </>
  );
}
