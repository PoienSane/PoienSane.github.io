"use client";
import { Check, Copy, KeyRound, LogOut, Mail, RefreshCw, Send } from "lucide-react";
import { useEffect, useState } from "react";
import { clearCache, dbStatus, githubEnabled, recentRuns, sendFeedback, signInEmail, signInGitHub, signOut, syncState, useAsync, useSession, wipeCloud } from "../lib/cloud";
import { loadChanges, useData } from "../lib/data";
import { compare, recent, saved, sets, watchlist } from "../lib/user";
import { ago, cn, copyText, downloadFile, num, settings, timeOf, toast } from "../lib/util";
import { Bars, ChartEmpty } from "../components/charts";
import { NAV } from "../components/shell";
import { Empty, PageHead, Section, Seg, Skeleton, Stat } from "../components/ui";

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3.5 last:border-0">
      <div><div className="text-[13px]">{title}</div>{hint && <div className="text-xs text-faint">{hint}</div>}</div>
      {children}
    </div>
  );
}

function Account() {
  const session = useSession();
  const sync = syncState.use();
  const gh = useAsync("gh", githubEnabled);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  if (session)
    return (
      <Section title="账号">
        <Row title={session.user.email ?? "已登录"} hint={sync.error ? `同步出错：${sync.error}` : sync.at ? `上次同步 ${ago(sync.at)}` : "收藏、笔记、视图和对比组会自动同步"}>
          <button className="btn" onClick={() => void signOut()}><LogOut size={13} />退出</button>
        </Row>
        <Row title="删除云端数据" hint="清除本账号在云端的收藏和偏好，本机数据保留">
          <button className="btn !text-bad" onClick={() => { if (confirm("确定删除云端的收藏与偏好吗？此操作无法撤销。")) void wipeCloud().then(() => toast("云端数据已删除")); }}>删除</button>
        </Row>
      </Section>
    );
  return (
    <Section title="登录并同步" sub="可选。不登录也能使用全部功能，数据保存在本机。">
      <form className="flex max-w-md gap-2" onSubmit={async (e) => {
        e.preventDefault();
        setState("sending");
        const { error } = await signInEmail(email);
        if (error) { toast(`发送失败：${error.message}`); setState("idle"); } else setState("sent");
      }}>
        <input type="email" required className="input flex-1" placeholder="邮箱地址" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn btn-primary" disabled={state === "sending"}><Mail size={13} />{state === "sending" ? "发送中…" : "发送登录链接"}</button>
      </form>
      {state === "sent" && <p className="rise mt-3 flex items-center gap-1.5 text-xs text-good"><Check size={13} />邮件已发送，请在本浏览器打开其中的链接。</p>}
      {gh.data && <button className="btn mt-3" onClick={() => void signInGitHub()}><KeyRound size={13} />用 GitHub 登录</button>}
    </Section>
  );
}

export function SettingsPage() {
  const s = settings.use();
  return (
    <>
      <PageHead title="设置" sub="外观、账号与本机数据。" />
      <Account />
      <Section title="外观">
        <Row title="主题"><Seg value={s.theme} onChange={(v) => settings.set((x) => ({ ...x, theme: v }))} items={[["system", "跟随系统"], ["light", "浅色"], ["dark", "深色"]]} /></Row>
        <Row title="强调色">
          <div className="flex gap-2">
            {(["indigo", "teal", "rose", "amber"] as const).map((a) => (
              <button key={a} data-accent={a} aria-label={a} aria-pressed={s.accent === a} onClick={() => settings.set((x) => ({ ...x, accent: a }))} className={cn("grid h-7 w-7 place-items-center rounded-full bg-accent text-white transition-transform", s.accent === a ? "scale-110" : "opacity-60")}>
                {s.accent === a && <Check size={14} />}
              </button>
            ))}
          </div>
        </Row>
        <Row title="数字单位"><Seg value={s.unit} onChange={(v) => settings.set((x) => ({ ...x, unit: v }))} items={[["cn", "万 / 亿"], ["km", "K / M"]]} /></Row>
        <Row title="动画效果"><Seg value={s.motion ? "on" : "off"} onChange={(v) => settings.set((x) => ({ ...x, motion: v === "on" }))} items={[["on", "开启"], ["off", "关闭"]]} /></Row>
        <Row title="浏览器提醒" hint="打开网站时，对到价的收藏弹出系统通知">
          <button className="btn" onClick={() => { if (typeof Notification === "undefined") return toast("当前浏览器不支持"); void Notification.requestPermission().then((p) => toast(p === "granted" ? "已开启提醒" : "未获得通知权限")); }}>开启</button>
        </Row>
      </Section>
      <Section title="本机数据">
        <Row title="备份全部数据" hint="收藏、对比组、筛选视图和设置">
          <button className="btn" onClick={() => downloadFile("playpulse-backup.json", JSON.stringify({ watchlist: watchlist.get(), sets: sets.get(), saved: saved.get(), compare: compare.get(), settings: settings.get() }, null, 2), "application/json")}>下载</button>
        </Row>
        <Row title="恢复备份">
          <label className="btn cursor-pointer">选择文件
            <input type="file" accept="application/json" className="sr-only" onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try {
                const d = JSON.parse(await file.text());
                if (!Array.isArray(d.watchlist)) throw new Error();
                watchlist.set(d.watchlist);
                if (Array.isArray(d.sets)) sets.set(d.sets);
                if (Array.isArray(d.saved)) saved.set(d.saved);
                if (Array.isArray(d.compare)) compare.set(d.compare);
                if (d.settings) settings.set((x) => ({ ...x, ...d.settings }));
                toast("备份已恢复");
              } catch { toast("这不是有效的备份文件"); }
            }} />
          </label>
        </Row>
        <Row title="清除浏览记录"><button className="btn" onClick={() => { recent.set([]); toast("已清除"); }}>清除</button></Row>
        <Row title="重置本机数据" hint="不影响云端">
          <button className="btn !text-bad" onClick={() => { if (confirm("确定清空本机的收藏、视图和对比组吗？")) { watchlist.set([]); sets.set([]); saved.set([]); compare.set([]); recent.set([]); toast("已重置"); } }}>重置</button>
        </Row>
      </Section>
    </>
  );
}

const SQL: [string, string, string][] = [
  ["01_schema.sql", "表结构与权限", "基础"],
  ["02_collector.sql", "数据库内定时采集", "基础"],
  ["03_plus.sql", "反馈、长期汇总、收藏优先采集", "本次新增"],
];
const JOBS: Record<string, string> = { site: "全站在线", players: "游戏在线", prices: "价格与评测", seed: "追踪名单", rollup: "汇总清理" };

export function StatusPage() {
  const data = useData();
  const [tick, setTick] = useState(0);
  const db = useAsync(`db${tick}`, dbStatus);
  const runs = useAsync(`runs${tick}`, recentRuns);
  const changes = useAsync("changes", loadChanges);
  const d = db.data;
  const list = runs.data ?? [];
  const ok = list.filter((r) => r.ok).length;
  const stale = data.meta.updatedAt && Date.now() / 1000 - data.meta.updatedAt > 10 * 86400;
  return (
    <>
      <PageHead title="数据状态" sub="每份数据从哪来、多新、有没有出错。">
        <button className="btn" onClick={() => { clearCache(); setTick((t) => t + 1); }}><RefreshCw size={13} />重新检查</button>
      </PageHead>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="静态目录" value={data.meta.updatedAt ? ago(data.meta.updatedAt) : "—"} sub={stale ? "超过 10 天未更新，请检查 Actions" : "GitHub Actions 每周采集"} />
        <Stat label="Supabase" value={db.loading ? "检查中" : d?.state === "ready" ? "正常" : d?.state === "missing" ? "未初始化" : "连接失败"} sub={d?.state === "ready" ? `追踪 ${num(d.tracked ?? 0)} 款游戏` : "实时功能暂不可用"} />
        <Stat label="数据库占用" value={d?.db_mb != null ? `${d.db_mb} MB` : "—"} sub="免费版上限 500 MB">
          {d?.db_mb != null && <div className="h-1 rounded-full bg-raise"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(1, (d.db_mb / 500) * 100)}%` }} /></div>}
        </Stat>
        <Stat label="任务成功率" value={list.length ? `${Math.round((ok / list.length) * 100)}%` : "—"} sub={`最近 ${list.length} 次运行`} />
      </div>
      <Section title="定时任务">
        {db.loading ? <Skeleton h={160} /> : !d?.jobs?.length ? <Empty title="还没有任务记录" hint="执行 02_collector.sql 后会自动开始。" /> : (
          <ul>
            {d.jobs.map((j) => (
              <li key={j.job} className="flex items-center gap-3 border-b border-line py-3 text-[13px] last:border-0">
                <i className={cn("h-2 w-2 rounded-full", j.ok ? "bg-good" : "bg-bad")} />
                <span className="w-24">{JOBS[j.job] ?? j.job}</span>
                <span className="text-mute">{ago(Date.parse(j.ran_at) / 1000)}</span>
                <span className="ml-auto text-faint">{j.rows} 行</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="最近的采集写入量" sub="每根柱子是一次运行">
        {list.filter((r) => r.job === "players" || r.job === "prices").length ? (
          <Bars height={200} data={list.filter((r) => r.job === "players" || r.job === "prices").slice(0, 36).reverse().map((r) => ({ label: timeOf(Date.parse(r.ran_at) / 1000).split(" ")[1] ?? "", value: r.rows, color: r.job === "players" ? "var(--c1)" : "var(--c2)", hint: `${JOBS[r.job]} · ${timeOf(Date.parse(r.ran_at) / 1000)} · ${r.rows} 行${r.error ? " · " + r.error : ""}` }))} />
        ) : <ChartEmpty height={200} />}
      </Section>
      {changes.data && (
        <Section title="静态数据更新记录">
          <ul className="text-[13px]">
            {[...changes.data.runs].reverse().map((r) => (
              <li key={r.at} className="flex flex-wrap gap-x-4 border-b border-line py-2.5 last:border-0">
                <span>{timeOf(r.at)}</span><span className="text-mute">总量 {num(r.total)}</span><span className="ml-auto text-faint">新增 {r.added} · 降价 {r.priceDown} · 开始打折 {r.saleStart}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="数据库脚本" sub="在 Supabase 控制台 → SQL Editor 里按顺序执行。全部可重复运行。"
        extra={<a className="btn" href="https://supabase.com/dashboard/project/uvtjqjupolxopneaeftd/sql/new" target="_blank" rel="noreferrer">打开 SQL Editor</a>}>
        {SQL.map(([file, desc, tag]) => (
          <Row key={file} title={file} hint={`${desc} · ${tag}`}>
            <button className="btn" onClick={async () => {
              try {
                const r = await fetch(`sql/${file}`);
                if (!r.ok) throw new Error();
                await copyText(await r.text(), `${file} 已复制`);
              } catch { toast("读取脚本失败"); }
            }}><Copy size={13} />复制</button>
          </Row>
        ))}
      </Section>
    </>
  );
}

export function HelpPage() {
  const [kind, setKind] = useState("idea");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [msg]);
  return (
    <>
      <PageHead title="帮助与反馈" />
      <Section title="反馈" sub="问题、数据错误或想要的功能">
        <form className="max-w-xl space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const error = await sendFeedback(kind, msg.trim(), location.hash);
          setBusy(false);
          if (error) { setFailed(true); toast("提交失败"); } else { setMsg(""); toast("收到了，谢谢！"); }
        }}>
          <Seg value={kind} onChange={setKind} items={[["idea", "建议"], ["bug", "问题"], ["data", "数据错误"], ["other", "其他"]]} />
          <textarea required minLength={3} maxLength={2000} rows={4} className="input !h-auto w-full py-2.5" placeholder="说说看…" value={msg} onChange={(e) => setMsg(e.target.value)} />
          <div className="flex items-center gap-3">
            <button className="btn btn-primary" disabled={busy || msg.trim().length < 3}><Send size={13} />{busy ? "提交中…" : "提交"}</button>
            <span className="text-xs text-faint">{msg.length}/2000</span>
          </div>
          {failed && <p className="text-xs text-bad">暂时提交不了（可能尚未执行 03_plus.sql）。也可以到 <a className="underline" href="https://github.com/PoienSane/PoienSane.github.io/issues/new" target="_blank" rel="noreferrer">GitHub Issues</a> 反馈。</p>}
        </form>
      </Section>
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="键盘快捷键">
          <Row title="搜索 / 命令面板"><span><kbd className="kbd">⌘/Ctrl K</kbd> <kbd className="kbd">/</kbd></span></Row>
          {NAV.flatMap((g) => g.items).map(([, label, , key]) => <Row key={key} title={`前往${label}`}><span><kbd className="kbd">g</kbd> <kbd className="kbd">{key}</kbd></span></Row>)}
        </Section>
        <div className="space-y-5">
          <Section title="常见问题">
            {([
              ["数据多久更新一次？", "全库目录每周由 GitHub Actions 采集；追踪名单内的在线、价格和评测由 Supabase 定时任务每 10–60 分钟采集。"],
              ["“本站最低价”是史低吗？", "不是。只从开始采集时记录，不做插值或模拟。"],
              ["入手分怎么算？", "口碑（Wilson 95% 下界）60% + 折扣力度 25% + 价格门槛 15%。"],
              ["为什么某些游戏没有在线曲线？", "打开详情页后会进入追踪名单（上限 5000 款），半小时后开始有数据。"],
              ["增量数据从哪来？", "每次采集时与上一版目录逐项比对生成；云端实时部分来自数据库里的连续采样。"],
            ] as const).map(([q, a]) => (
              <details key={q} className="border-b border-line py-3 text-[13px] last:border-0"><summary className="cursor-pointer">{q}</summary><p className="mt-2 text-xs leading-5 text-mute">{a}</p></details>
            ))}
          </Section>
          <Section title="隐私">
            <p className="text-xs leading-6 text-mute">不登录时，收藏和设置只存在你的浏览器里。登录后，邮箱、收藏、目标价和笔记保存在 Supabase，受行级安全保护，只有你自己能读取，可随时在设置页删除。本站不使用广告或第三方统计。游戏图片直接来自 Steam CDN；地区价格换算会请求 open.er-api.com。</p>
          </Section>
          <Section title="更新日志">
            <ul className="space-y-2 text-xs leading-5 text-mute">
              <li><b className="font-medium text-fg">3.0</b> 全新界面；增量动态；对比升级到 6 款并支持发售对齐；标签分析；收藏夹状态、笔记与预算规划；通知中心；意见反馈。</li>
              <li><b className="font-medium text-fg">2.0</b> 全库 18 万款、实时查询、云端同步。</li>
            </ul>
          </Section>
        </div>
      </div>
      <p className="text-center text-[11px] text-faint">非 Valve 或 Steam 官方产品。Steam 及游戏素材版权归各自所有者。</p>
    </>
  );
}
