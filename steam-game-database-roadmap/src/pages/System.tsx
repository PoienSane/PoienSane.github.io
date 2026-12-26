import { Bell, Check, Copy, Download, ExternalLink, KeyRound, LogOut, Mail, RefreshCw, Send, Trash2, Upload } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import {
  clearCache, dbStatus, forceSync, githubEnabled, recentRuns, sendFeedback, signInEmail, signInGitHub, signOut, syncState, useAsync, useSession, wipeCloud,
} from "../lib/cloud";
import { loadChanges, retryInit, useData } from "../lib/data";
import { compare, recent, saved, sets, watchlist } from "../lib/user";
import {
  ago, askNotify, bytes, cn, copyText, DEFAULT_SETTINGS, downloadFile, notifySupported, num, settings, storageBytes, timeOf, toast,
} from "../lib/util";
import { NAV } from "../components/shell";
import { Empty, PageHead, Section, Seg, Skeleton, Stat } from "../components/ui";

function Row({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 last:border-0">
      <div className="min-w-0">
        <div className="text-[13px]">{title}</div>
        {hint && <div className="text-[11px] leading-4 text-faint">{hint}</div>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-1.5">{children}</div>}
    </div>
  );
}

// ---------- 反馈 ----------
const FEEDBACK_KINDS: [string, string][] = [["idea", "功能建议"], ["bug", "问题反馈"], ["data", "数据错误"], ["other", "其它"]];
function Feedback() {
  const [kind, setKind] = useState("idea");
  const [msg, setMsg] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [err, setErr] = useState("");
  const submit = async () => {
    if (msg.trim().length < 3) return toast("请至少写 3 个字", undefined, "warn");
    setState("sending");
    const e = await sendFeedback(kind, msg.trim().slice(0, 2000), location.hash.slice(0, 300));
    if (e) {
      setErr(e);
      setState("error");
      toast("提交失败，可以复制内容发到 GitHub", undefined, "bad");
    } else {
      setState("done");
      setMsg("");
      toast("已收到反馈，谢谢！");
    }
  };
  return (
    <Section title="意见反馈" sub="写入 Supabase 的 pp_feedback 表（需要先执行 03 号 SQL）；提交失败时不会丢失你的文字。" dense>
      <div className="flex flex-wrap items-center gap-1.5">
        {FEEDBACK_KINDS.map(([k, label]) => (
          <button key={k} className={cn("chip !h-7", kind === k && "!border-accent/50 !text-accent")} data-on={kind === k} onClick={() => setKind(k)}>{label}</button>
        ))}
      </div>
      <textarea
        className="input mt-1.5 !h-24 !py-1.5 !text-[12.5px]"
        placeholder="遇到什么问题、希望增加什么功能？如果与某个游戏有关，写上游戏名或 AppID。"
        value={msg}
        maxLength={2000}
        onChange={(e) => setMsg(e.target.value)}
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <button className="btn btn-primary !h-8" disabled={state === "sending" || !msg.trim()} onClick={submit}><Send size={12} />{state === "sending" ? "提交中…" : "提交反馈"}</button>
        <button className="btn !h-8" onClick={() => void copyText(msg, "反馈内容已复制，可以粘贴到 GitHub Issue")} disabled={!msg.trim()}><Copy size={12} />复制内容</button>
        <a className="btn !h-8" href="https://github.com/PoienSane/PoienSane.github.io/issues/new" target="_blank" rel="noreferrer">GitHub Issue<ExternalLink size={11} /></a>
        <span className="text-[11px] text-faint">{msg.length} / 2000</span>
      </div>
      {state === "done" && <p className="mt-1.5 flex items-center gap-1 text-[11.5px] text-good"><Check size={12} />已提交，感谢你的反馈。</p>}
      {state === "error" && <p className="mt-1.5 text-[11.5px] text-bad">提交失败：{err}。可以复制内容发到 GitHub Issue。</p>}
    </Section>
  );
}

// ---------- 数据状态 ----------
export function StatusPage() {
  const data = useData();
  const changes = useAsync("changes", loadChanges);
  const [tick, setTick] = useState(0);
  const db = useAsync(`dbstatus-${tick}`, dbStatus);
  const runs = useAsync(`runs-${tick}`, recentRuns);
  const st = db.data;
  const jobs = latestByJob(runs.data ?? []);

  const refresh = () => {
    clearCache();
    setTick((t) => t + 1);
    void retryInit().then(() => toast("已重新读取目录"));
  };

  return (
    <>
      <PageHead title="数据状态" sub="这里说明目录、增量与云端采集是否正常，以及下一步该做什么。">
        <button className="btn !h-8" onClick={refresh}><RefreshCw size={12} />刷新全部</button>
      </PageHead>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="目录更新" value={data.meta.updatedAt ? ago(data.meta.updatedAt) : "—"} sub={data.meta.updatedAt ? timeOf(data.meta.updatedAt) : "读取中"} />
        <Stat label="收录 / 已加载" value={`${num(data.games.length)}`} sub={`共 ${num(data.meta.total)} 款 · 分片 ${data.loadedShards}/${data.meta.shards.length}`} />
        <Stat label="详情覆盖" value={num(data.meta.details ?? 0)} sub={`精细档 ${num(data.meta.richDetails ?? 0)} 款（含评价历史/公告/成就）`} />
        <Stat
          label="数据库"
          value={db.loading ? "检测中" : st?.state === "ready" ? "已连接" : st?.state === "missing" ? "未初始化" : "不可用"}
          sub={st?.state === "ready" ? `${st.db_mb ?? 0} MB · 追踪 ${num(st.tracked ?? 0)} 款` : "云端历史、账号同步需要它"}
          tone={st?.state === "ready" ? "good" : st?.state === "missing" ? "bad" : undefined}
        />
      </div>

      <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Section title="最近采集任务" sub="Supabase pg_cron 的执行记录（pp_runs）" dense extra={<button className="btn-ghost !h-7" onClick={() => { clearCache("runs"); setTick((t) => t + 1); }}>重新读取</button>}>
          {db.loading || runs.loading ? <Skeleton h={120} /> : !runs.data?.length ? (
            <Empty
              compact
              title={st?.state === "ready" ? "还没有采集记录" : "未检测到数据库"}
              hint={st?.state === "ready" ? "执行 02 号 SQL 后，pg_cron 每 10–30 分钟会写入记录。" : "在 Supabase SQL Editor 执行 supabase/sql 下的脚本后，这里会显示任务记录。"}
              action={<a className="btn" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">打开 Supabase<ExternalLink size={11} /></a>}
            />
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {jobs.map((j) => (
                  <div key={j.job} className="rounded-md border border-line px-2 py-1">
                    <div className="flex items-center gap-1 text-[11px] text-mute"><i className={cn("h-1.5 w-1.5 rounded-full", j.ok ? "bg-good" : "bg-bad")} />{j.job}</div>
                    <div className="text-[11px] text-faint">{ago(j.at)} · {j.ok ? `${num(j.rows)} 行` : "失败"}</div>
                  </div>
                ))}
              </div>
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-[11.5px]">
                  <thead className="text-left text-faint"><tr><th className="py-1 font-normal">任务</th><th className="py-1 font-normal">时间</th><th className="py-1 text-right font-normal">行数</th><th className="py-1 text-right font-normal">结果</th></tr></thead>
                  <tbody>
                    {(runs.data ?? []).slice(0, 40).map((r, i) => (
                      <tr key={i} className="border-t border-line/60">
                        <td className="py-0.5">{r.job}</td>
                        <td className="py-0.5 text-faint">{timeOf(Math.floor(new Date(r.ran_at).getTime() / 1000))}</td>
                        <td className="py-0.5 text-right">{num(r.rows)}</td>
                        <td className={cn("py-0.5 text-right", r.ok ? "text-good" : "text-bad")}>{r.ok ? "成功" : (r.error ?? "失败")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Section>

        <div className="space-y-2.5">
          <Section title="目录与增量" dense>
            <Row title="本次部署的目录" hint={`${num(data.meta.coreCount)} 款热门库 + ${data.meta.shards.length} 个长尾分片`}>
              <span className={cn("text-[11.5px]", data.status === "ready" ? "text-good" : "text-gold")}>{data.status === "ready" ? "正常" : data.status === "fallback" ? "离线样本" : "读取中"}</span>
            </Row>
            <Row title="爬取增量文件" hint={changes.data ? `${changes.data.counts.priceDown} 条降价 · ${changes.data.counts.added} 条新收录` : "data/changes.json"}>
              <span className={cn("text-[11.5px]", changes.data ? "text-good" : "text-faint")}>{changes.loading ? "读取中" : changes.data ? ago(changes.data.to) : "无"}</span>
            </Row>
            <Row title="数据源" hint="本地 data/ 优先，失败时回退到 poiensane.github.io">
              <span className="text-[11.5px] text-faint">{data.loadError || "正常"}</span>
            </Row>
            <Row title="本地存储占用" hint="收藏、设置、视图与最近浏览">
              <span className="text-[11.5px] text-faint">{bytes(storageBytes())}</span>
            </Row>
          </Section>

          <Section title="要让云端功能上线" dense>
            <ol className="space-y-1 text-[12px] leading-[1.6] text-mute">
              <li>1. 打开 Supabase → SQL Editor，依次执行基础脚本：<code className="rounded bg-raise px-1">supabase/sql/01_schema.sql</code>、<code className="rounded bg-raise px-1">02_collector.sql</code>。</li>
              <li>2. 再执行 <code className="rounded bg-raise px-1">supabase/sql/03_plus.sql</code>（反馈限流、长期在线日汇总、收藏自动进入优先采集名单）和 <code className="rounded bg-raise px-1">supabase/sql/04_feedback_and_indexes.sql</code>（反馈表、查询索引、偏好表触发器；结尾会打印自检结果，全部 true 即完成）。</li>
              <li>3. 执行后 pg_cron 会自动采集；等 30 分钟就能看到在线异动与价格历史。</li>
              <li>4. 账号同步需要 Authentication → URL Configuration 里填入本站地址（见帮助页）。</li>
            </ol>
            <a className="btn mt-1.5 !h-8" href="#/help">查看完整部署步骤</a>
          </Section>

          <Section title="数据库脚本一键复制" sub="在 Supabase 控制台 → SQL Editor 里按顺序执行；全部脚本可重复运行，不会删除已有数据" dense>
            {SQL_SCRIPTS.map(([file, desc, tag]) => (
              <Row key={file} title={file} hint={`${desc} · ${tag}`}>
                <button
                  className="btn !h-7 !px-2 !text-[11.5px]"
                  onClick={async () => {
                    try {
                      const r = await fetch(`sql/${file}`);
                      if (!r.ok) throw new Error();
                      await copyText(await r.text(), `${file} 已复制，去 SQL Editor 粘贴执行`);
                    } catch {
                      toast("读取脚本失败", undefined, "warn");
                    }
                  }}
                ><Copy size={11} />复制</button>
              </Row>
            ))}
          </Section>
        </div>
      </div>

      <Feedback />
    </>
  );
}

const SQL_SCRIPTS: [string, string, string][] = [
  ["01_schema.sql", "表结构与访问权限（收藏同步、偏好、追踪名单）", "基础"],
  ["02_collector.sql", "数据库内定时采集（在线 / 价格 / 评测）", "基础"],
  ["03_plus.sql", "反馈限流、长期在线日汇总、收藏优先采集", "增量"],
  ["04_feedback_and_indexes.sql", "反馈表、查询索引、偏好表触发器", "增量"],
];

function latestByJob(runs: { job: string; ran_at: string; ok: boolean; rows: number }[]) {
  const map = new Map<string, { job: string; at: number; ok: boolean; rows: number }>();
  for (const r of runs) {
    if (map.has(r.job)) continue;
    map.set(r.job, { job: r.job, at: Math.floor(new Date(r.ran_at).getTime() / 1000), ok: r.ok, rows: r.rows });
  }
  return [...map.values()];
}

// ---------- 设置 ----------
export function SettingsPage() {
  const s = settings.use();
  const session = useSession();
  const sync = syncState.use();
  const gh = useAsync("gh", githubEnabled);
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const file = useRef<HTMLInputElement>(null);

  const exportAll = () =>
    downloadFile(
      `playpulse-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify({ settings: settings.get(), watch: watchlist.get(), compare: compare.get(), saved: saved.get(), sets: sets.get(), recent: recent.get(), at: Date.now() }, null, 2),
      "application/json",
    );
  const importAll = async (f: File) => {
    try {
      const raw = JSON.parse(await f.text()) as Record<string, unknown>;
      if (raw.settings) settings.set({ ...DEFAULT_SETTINGS, ...(raw.settings as object) });
      if (Array.isArray(raw.watch)) watchlist.set(raw.watch as never);
      if (Array.isArray(raw.compare)) compare.set(raw.compare as never);
      if (Array.isArray(raw.saved)) saved.set(raw.saved as never);
      if (Array.isArray(raw.sets)) sets.set(raw.sets as never);
      if (Array.isArray(raw.recent)) recent.set(raw.recent as never);
      toast("已从备份恢复");
    } catch (e) {
      toast(`恢复失败：${e instanceof Error ? e.message : "文件格式不对"}`, undefined, "bad");
    }
  };

  return (
    <>
      <PageHead title="设置" sub="外观、单位、账号同步与数据备份。所有偏好都保存在这个浏览器里。" />
      <div className="grid gap-2.5 xl:grid-cols-2">
        <Section title="外观" dense>
          <Row title="主题" hint="跟随系统时会随操作系统的深浅色自动切换">
            <Seg value={s.theme} onChange={(v) => settings.set((x) => ({ ...x, theme: v }))} items={[["system", "跟随系统"], ["light", "浅色"], ["dark", "深色"]]} />
          </Row>
          <Row title="强调色" hint="影响按钮、链接与图表主色">
            <div className="flex gap-1.5">
              {([["indigo", "#4a54d8"], ["blue", "#2a6fdb"], ["teal", "#0d7f76"], ["rose", "#bb3f6c"], ["amber", "#98650c"]] as const).map(([k, c]) => (
                <button
                  key={k}
                  className={cn("h-6 w-6 rounded-full border-2 transition-transform", s.accent === k ? "scale-110 border-fg" : "border-transparent hover:scale-105")}
                  style={{ background: c }}
                  aria-label={`强调色 ${k}`}
                  aria-pressed={s.accent === k}
                  onClick={() => settings.set((x) => ({ ...x, accent: k }))}
                />
              ))}
            </div>
          </Row>
          <Row title="密度" hint="紧凑更适合浏览大列表；宽松更适合慢慢挑">
            <Seg value={s.density} onChange={(v) => settings.set((x) => ({ ...x, density: v }))} items={[["compact", "紧凑"], ["cozy", "舒适"], ["roomy", "宽松"]]} />
          </Row>
          <Row title="默认视图" hint="游戏库、榜单与折扣页的默认呈现方式">
            <Seg value={s.view} onChange={(v) => settings.set((x) => ({ ...x, view: v }))} items={[["list", "表格"], ["grid", "卡片"]]} />
          </Row>
          <Row title="动效" hint="关闭后减少过渡与入场动画">
            <Seg value={s.motion ? "on" : "off"} onChange={(v) => settings.set((x) => ({ ...x, motion: v === "on" }))} items={[["on", "开启"], ["off", "关闭"]]} />
          </Row>
          <Row title="封面图" hint="弱网或省流量时可以关闭，改用渐变占位">
            <Seg value={s.art ? "on" : "off"} onChange={(v) => settings.set((x) => ({ ...x, art: v === "on" }))} items={[["on", "显示"], ["off", "关闭"]]} />
          </Row>
          <Row title="显示标签" hint="卡片视图里是否显示前 3 个标签">
            <Seg value={s.showTags ? "on" : "off"} onChange={(v) => settings.set((x) => ({ ...x, showTags: v === "on" }))} items={[["on", "显示"], ["off", "隐藏"]]} />
          </Row>
        </Section>

        <div className="space-y-2.5">
          <Section title="数字与单位" dense>
            <Row title="数量单位" hint="中文用「万 / 亿」，英文用 K / M">
              <Seg value={s.unit} onChange={(v) => settings.set((x) => ({ ...x, unit: v }))} items={[["cn", "万 / 亿"], ["km", "K / M"]]} />
            </Row>
            <Row title="浏览器提醒" hint={notifySupported() ? "到价与打折时弹出桌面通知（需授权）" : "当前浏览器不支持桌面通知"}>
              <button className="btn !h-7 !px-2 !text-[11.5px]" disabled={!notifySupported()} onClick={() => void askNotify().then((ok) => toast(ok ? "已开启" : "未授权", undefined, ok ? "ok" : "warn"))}><Bell size={11} />申请权限</button>
            </Row>
          </Section>

          <Section title="账号与同步" sub="可选：不登录也能完整使用，数据保存在本机。" dense>
            {session ? (
              <>
                <Row title={session.user.email ?? "已登录"} hint={sync.error ? `同步出错：${sync.error}` : sync.at ? `上次同步 ${ago(sync.at)}` : "收藏、笔记、视图与对比组会自动同步"}>
                  <button className="btn !h-7 !px-2 !text-[11.5px]" disabled={sync.busy} onClick={() => void forceSync()}><RefreshCw size={11} />{sync.busy ? "同步中" : "立即同步"}</button>
                  <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={() => void signOut()}><LogOut size={11} />退出</button>
                </Row>
                <Row title="删除云端数据" hint="清除本账号在云端的收藏与偏好，本机数据保留">
                  <button className="btn btn-bad !h-7 !px-2 !text-[11.5px]" onClick={() => { if (confirm("确定删除云端的收藏与偏好吗？此操作无法撤销。")) void wipeCloud().then(() => toast("云端数据已删除")); }}>删除</button>
                </Row>
              </>
            ) : (
              <>
                <form
                  className="flex flex-wrap items-center gap-1.5"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setState("sending");
                    const { error } = await signInEmail(email);
                    if (error) { toast(`发送失败：${error.message}`, undefined, "bad"); setState("idle"); } else setState("sent");
                  }}
                >
                  <input type="email" required className="input !h-8 max-w-64 flex-1" placeholder="邮箱地址" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="邮箱" />
                  <button className="btn btn-primary !h-8" disabled={state === "sending"}><Mail size={12} />{state === "sending" ? "发送中…" : "发送登录链接"}</button>
                </form>
                {state === "sent" && <p className="mt-1.5 flex items-center gap-1 text-[11.5px] text-good"><Check size={12} />邮件已发送，请在本浏览器打开其中的链接。</p>}
                {gh.data && <button className="btn mt-1.5 !h-8" onClick={() => void signInGitHub()}><KeyRound size={12} />用 GitHub 登录</button>}
                <p className="mt-1.5 text-[11px] text-faint">同步需要 Supabase 已执行 01 号 SQL，并在 Authentication 里配置好重定向地址。未配置时邮箱登录会失败，但不影响本地功能。</p>
              </>
            )}
          </Section>

          <Section title="数据备份" dense>
            <Row title="导出全部本地数据" hint="收藏、笔记、对比组、视图与设置">
              <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={exportAll}><Download size={11} />导出 JSON</button>
            </Row>
            <Row title="从备份恢复" hint="会覆盖同名的收藏与设置">
              <>
                <input ref={file} type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importAll(f); e.target.value = ""; }} />
                <button className="btn !h-7 !px-2 !text-[11.5px]" onClick={() => file.current?.click()}><Upload size={11} />选择文件</button>
              </>
            </Row>
            <Row title="清空本机数据" hint="包括收藏、视图、最近浏览和偏好，不影响云端">
              <button
                className="btn btn-bad !h-7 !px-2 !text-[11.5px]"
                onClick={() => {
                  if (!confirm("清空本机的收藏、视图、最近浏览与设置？此操作无法撤销。")) return;
                  watchlist.set([]);
                  compare.set([]);
                  saved.set([]);
                  sets.set([]);
                  recent.set([]);
                  settings.set(DEFAULT_SETTINGS);
                  toast("已清空本机数据");
                }}
              >
                <Trash2 size={11} />清空
              </button>
            </Row>
          </Section>
        </div>
      </div>
      <p className="text-[11px] text-faint">版本 {__BUILD__} · 数据与页面的说明见帮助页；所有数值均为估算或来源快照，不构成购买建议。</p>
    </>
  );
}

// ---------- 帮助 ----------
const FAQ: [string, ReactNode][] = [
  ["数据从哪里来？多久更新一次？", <>目录、价格、在线人数与评测都来自 Steam 公开接口：采集脚本每周一自动跑一次（也放在仓库的 Actions 里），结果打包进静态文件；网页不依赖任何 API Key。更细的实时数据（在线曲线、价格历史、评测日快照）来自你自己的 Supabase 采集，每 10–30 分钟一次。</>],
  ["为什么有些游戏没有截图或简介？", <>静态数据对约 4000 款热门游戏打包了简介与截图，其中约 900 款还有评价历史、公告和成就。其余游戏在打开详情时会尝试向 Steam 商店接口实时读取；若网络或接口拦截，就会显示「暂无」，不影响价格与口碑数据。</>],
  ["好评率和「修正」是什么？", <>好评率是 Steam 全部评测的好评占比。小样本容易虚高，因此排行与排序使用 Wilson 95% 下界作为修正值；它是一个保守估计，不是官方评分。</>],
  ["入手分怎么算？", <>口碑 60% + 折扣力度 25% + 价格门槛 15%，满分 100。它只是排序参考，不构成推荐或投资建议。</>],
  ["收藏和提醒存在哪里？", <>默认保存在浏览器 localStorage；登录后收藏、状态、笔记、对比组与筛选视图会同步到 Supabase 的 pp_watchlist / pp_prefs，受行级权限保护，只有你自己能读写。</>],
  ["为什么对比栏在手机上挡内容？", <>对比栏只在你选了游戏后出现，位于底部导航之上；点右侧的 × 可以清空，或用设置里的「清空对比」操作。</>],
  ["如何让云端功能上线？", <>在 Supabase SQL Editor 依次执行 01_schema.sql、02_collector.sql、03_plus.sql、04_feedback_and_indexes.sql，然后在 Authentication → URL Configuration 里把本站地址（例如 https://poiensane.github.io/playpulse/）加入 Site URL 与 Redirect URLs。GitHub 登录还需要一个 OAuth App，回调地址是 Supabase 的 /auth/v1/callback。</>],
  ["数据口径与限制", <>价格为国区人民币，国区未发售的游戏不显示价格；全库约 18.5 万款，已过滤纯成人内容；在线人数覆盖 Steam 热门榜与评测数靠前的约 8000 款，其余游戏显示 —。历史只从开始采集起累积，不做插值或模拟。</>],
];

export function HelpPage() {
  const shortcuts: [string, string][] = [
    ["⌘K / Ctrl+K / /", "打开搜索面板（游戏、页面、操作）"],
    ["g 然后 h / p / r / d / l / x / c / s", "依次跳到总览、增量、榜单、折扣、游戏库、选游台、对比、收藏夹"],
    ["?", "快捷键说明"],
    ["Esc", "关闭弹窗、抽屉或搜索面板"],
    ["↑ / ↓ / Enter", "在搜索结果中移动与打开"],
    ["Shift + 点击", "在新标签页打开游戏（浏览器行为）"],
  ];
  return (
    <>
      <PageHead title="帮助与反馈" sub="使用说明、数据口径、快捷键与部署步骤都在这里。" />
      <div className="grid gap-2.5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-2.5">
          <Section title="常见问题" dense>
            <div className="divide-y divide-line">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group py-1.5">
                  <summary className="flex cursor-pointer items-center gap-1 text-[13px] font-medium marker:content-none">
                    <span className="text-faint transition-transform group-open:rotate-90">▸</span>{q}
                  </summary>
                  <div className="mt-1 pl-4 text-[12px] leading-[1.7] text-mute">{a}</div>
                </details>
              ))}
            </div>
          </Section>
          <Feedback />
          <Section title="数据来源与免责声明" dense>
            <ul className="space-y-1 text-[12px] leading-[1.7] text-mute">
              <li>· 游戏名称、价格、评测、在线人数、截图与公告的版权归 Valve 与相应开发商所有，本站仅做聚合展示。</li>
              <li>· 站点为纯静态托管，所有统计在浏览器端计算；没有服务端追踪，也不收集你的游戏库。</li>
              <li>· 数据可能存在延迟或缺失，购买前请以 Steam 商店页面为准。</li>
            </ul>
          </Section>
        </div>
        <div className="space-y-2.5">
          <Section title="键盘快捷键" dense>
            <dl className="space-y-1">
              {shortcuts.map(([k, v]) => (
                <div key={k} className="flex flex-wrap items-baseline gap-1.5">
                  <dt className="font-mono text-[11px] text-accent">{k}</dt>
                  <dd className="min-w-0 flex-1 text-[11.5px] text-mute">{v}</dd>
                </div>
              ))}
            </dl>
          </Section>
          <Section title="页面导航" dense>
            <ul className="space-y-0.5 text-[12px]">
              {NAV.flatMap((g) => g.items).map(([path, label]) => (
                <li key={path}><a className="text-mute hover:text-accent" href={`#/${path}`}>{label}</a></li>
              ))}
            </ul>
          </Section>
          <Section title="自己部署 / 刷新数据" dense>
            <ol className="space-y-1 text-[11.5px] leading-[1.6] text-mute">
              <li>1. 仓库根目录的 Deploy static site 工作流会构建本站并发布到 /playpulse/。</li>
              <li>2. 数据刷新：运行 Actions 里的 PlayPulse data refresh，或每周一自动跑。</li>
              <li>3. Supabase：按顺序执行 supabase/sql 下的 01_schema.sql、02_collector.sql、03_plus.sql、04_feedback_and_indexes.sql（全部可重复运行）。</li>
              <li>4. 本地预览：在目录里 npm install && npm run dev。</li>
            </ol>
          </Section>
        </div>
      </div>
    </>
  );
}
