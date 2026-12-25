import { useEffect, useState } from "react";
import sql from "../../supabase/sql/01_playpulse.sql?raw";
import { ICheck, ICopy, IAlert, IExternal } from "../components/icons";
import { Btn, Card, Stat } from "../components/ui";
import { useData } from "../lib/data";
import { ago, date, dateTime, num } from "../lib/format";
import { useStore } from "../lib/store";
import { supabase } from "../lib/supabase";

interface Run { id: number; job: string; ok: boolean; rows: number; message: string | null; finished_at: string }

export default function Status() {
  const { cat, games, dbReady } = useData();
  const s = useStore();
  const [runs, setRuns] = useState<Run[]>([]);
  const [size, setSize] = useState<number | null>(null);
  useEffect(() => {
    supabase.from("sync_runs").select("*").order("finished_at", { ascending: false }).limit(12).then(({ data }) => setRuns((data as Run[]) ?? []));
    supabase.rpc("db_size_bytes").then(({ data }) => setSize(typeof data === "number" ? data : null));
  }, []);
  const cover = (f: (g: (typeof games)[0]) => unknown) => Math.round((games.filter(f).length / games.length) * 100) + "%";
  const late = Date.now() / 1000 - cat.at > 3 * 3600;
  const days = Math.floor((cat.at - cat.start) / 86400);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold">数据状态</h1>
      {late && <p className="flex items-center gap-2 rounded-xl border border-gold/60 bg-gold/10 p-3 text-sm"><IAlert size={16} />数据超过 3 小时未更新，定时采集尚未配置或出现延迟。</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="最后更新" value={ago(cat.at)} sub={dateTime(cat.at)} />
        <Stat label="追踪游戏" value={games.length} sub={`在线数据覆盖 ${cover((g) => g.ccu != null)}`} />
        <Stat label="封面覆盖率" value={cover((g) => g.h_)} sub="缺失时显示字母占位" />
        <Stat label="数据已积累" value={`${days} 天`} sub={`始于 ${date(cat.start)}`} />
        <Stat label="评价历史覆盖" value={cover((g) => g.mo?.length)} />
        <Stat label="拥有者估算覆盖" value={cover((g) => g.own)} sub="SteamSpy" />
        <Stat label="地区价格覆盖" value={cover((g) => Object.keys(g.reg).length)} sub="付费游戏" />
        <Stat label="数据库占用" value={size != null ? num(size / 1048576) + " MB" : "—"} sub={size != null ? (size > 4e8 ? "超过 80%，请清理" : "免费额度 500 MB") : "执行 SQL 后显示"} />
      </div>

      <Card title="数据库连接">
        {dbReady == null ? <p className="text-sub">正在检查…</p> : dbReady ? (
          <p className="flex items-center gap-2 text-up"><ICheck size={16} />Supabase 已连接，表结构已就绪。</p>
        ) : (
          <div className="space-y-3">
            <p className="flex items-center gap-2"><IAlert size={16} />还没检测到数据表。当前页面使用内置的真实数据快照，历史曲线和云端同步需要先建表。</p>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-sub"><li>点击「复制 SQL」</li><li>打开 SQL Editor，粘贴后点 Run（看到 Success 即完成）</li><li>刷新本页</li></ol>
            <div className="flex flex-wrap gap-2">
              <Btn primary onClick={() => navigator.clipboard?.writeText(sql).then(() => s.toast("SQL 已复制"), () => s.toast("复制失败，请打开 supabase/sql/01_playpulse.sql"))}><ICopy size={14} />复制 SQL</Btn>
              <a className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5" target="_blank" rel="noreferrer" href="https://supabase.com/dashboard/project/uvtjqjupolxopneaeftd/sql/new">打开 SQL Editor<IExternal size={14} /></a>
            </div>
          </div>
        )}
      </Card>

      <Card title="最近采集任务">
        {runs.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr className="border-b border-line text-xs text-faint"><th className="py-2 font-normal">时间</th><th className="font-normal">任务</th><th className="font-normal">结果</th><th className="font-normal">游戏数</th><th className="font-normal">备注</th></tr></thead>
          <tbody>{runs.map((r) => <tr key={r.id} className="border-b border-line/60 last:border-0"><td className="py-1.5">{dateTime(Date.parse(r.finished_at) / 1000)}</td><td>{r.job === "full" ? "每日全量" : "实时更新"}</td><td className={r.ok ? "text-up" : "text-down"}>{r.ok ? "成功" : "失败"}</td><td>{r.rows}</td><td className="max-w-52 truncate text-xs text-faint" title={r.message ?? ""}>{r.message === "{}" ? "" : r.message}</td></tr>)}</tbody>
        </table></div> : <p className="text-sm text-sub">还没有记录。配置好 GitHub Actions 密钥并运行一次采集后显示。</p>}
      </Card>

      <Card title="数据口径">
        <ul className="list-disc space-y-1 pl-5 text-sm text-sub">
          <li>在线人数、榜单、价格、评价、公告、成就来自 Steam 公开接口。</li>
          <li>拥有者与游玩时长是 SteamSpy 的第三方估算。</li>
          <li>Steam 没有公开的历史接口，在线与价格历史从本站开始采集时起算；评价历史来自 Steam 评价直方图。</li>
          <li>「本站低价」只代表本站记录范围内的最低价，不是历史史低。</li>
          <li>采样点为实际采集时刻；活跃时段按北京时间统计。</li>
        </ul>
      </Card>
    </div>
  );
}
