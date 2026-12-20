import { useState } from "react";
import {
  CircleAlert,
  CircleCheck,
  Pause,
  Play,
  RotateCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";

type TransferPanelProps = {
  tasks: Record<string, string>;
  running: boolean;
  paused: boolean;
  onPause: () => void;
  onStop: () => void;
  onClear: () => void;
  onRetry: (name: string) => void;
  canControl?: boolean;
};
export default function TransferPanel({
  tasks,
  running,
  paused,
  onPause,
  onStop,
  onClear,
  onRetry,
  canControl = true,
}: TransferPanelProps) {
  const [view, setView] = useState("全部");
  const entries = Object.entries(tasks);
  const failedCount = entries.filter(([, state]) =>
    state.startsWith("失败："),
  ).length;
  const doneCount = entries.filter(
    ([, state]) => state === "已完成" || state === "秒传完成",
  ).length;
  const visible = entries.filter(([, state]) => {
    const failed = state.startsWith("失败：");
    const done = state === "已完成" || state === "秒传完成";
    return (
      view === "全部" ||
      (view === "进行中" && !failed && !done) ||
      (view === "失败" && failed) ||
      (view === "已完成" && done)
    );
  });

  return (
    <section className="transfer-panel">
      <div className="transfer-summary">
        <div>
          <strong>{entries.length}</strong>
          <span>文件任务</span>
        </div>
        <div>
          <strong>{failedCount}</strong>
          <span>失败待处理</span>
        </div>
        <div>
          <strong>{doneCount}</strong>
          <span>已完成</span>
        </div>
        <span className={`transfer-live ${running ? "working" : ""}`}>
          <i />
          {running ? (paused ? "队列已暂停" : "正在传输") : "队列空闲"}
        </span>
      </div>
      <div className="transfer-toolbar">
        <div
          className="transfer-filters"
          role="tablist"
          aria-label="传输任务筛选"
        >
          {["全部", "进行中", "失败", "已完成"].map((item) => (
            <button
              key={item}
              role="tab"
              aria-selected={view === item}
              className={view === item ? "active" : ""}
              onClick={() => setView(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="transfer-controls">
          {running && canControl && (
            <>
              <button className="secondary" onClick={onPause}>
                {paused ? <Play /> : <Pause />}
                {paused ? "继续" : "暂停"}
              </button>
              <button className="secondary" onClick={onStop}>
                <X />
                停止
              </button>
            </>
          )}
          {!!entries.length && (
            <button className="secondary" disabled={running} onClick={onClear}>
              <Trash2 />
              清除记录
            </button>
          )}
        </div>
      </div>
      <div className="transfer-table">
        <div className="transfer-table-head">
          <span>文件</span>
          <span>状态 / 进度</span>
          <span>操作</span>
        </div>
        {visible.map(([name, state]) => {
          const failed = state.startsWith("失败：");
          const done = state === "已完成" || state === "秒传完成";
          const progress = state.endsWith("%") ? Number.parseInt(state, 10) : 0;
          const detail = failed
            ? state.slice(3)
            : done
              ? state === "秒传完成"
                ? "内容已存在，秒传完成"
                : "上传完成"
              : state === "校验中"
                ? "正在检查文件与云端空间"
                : state === "等待中"
                  ? "等待上传"
                  : "安全上传到云端";
          return (
            <div className="transfer-row" key={name}>
              <span className="transfer-file">
                <span
                  className={`transfer-file-icon ${failed ? "failed" : done ? "done" : ""}`}
                >
                  {failed ? (
                    <CircleAlert />
                  ) : done ? (
                    <CircleCheck />
                  ) : (
                    <Upload />
                  )}
                </span>
                <span>
                  <strong title={name}>{name}</strong>
                  <small>{detail}</small>
                </span>
              </span>
              <span className="transfer-progress">
                {state.endsWith("%") ? (
                  <>
                    <div className="transfer-progress-label">
                      <span>{paused ? "已暂停" : "上传中"}</span>
                      <b>{progress}%</b>
                    </div>
                    <progress value={progress} max={100} />
                  </>
                ) : (
                  <span
                    className={`transfer-state ${failed ? "failed" : done ? "done" : ""}`}
                  >
                    {failed ? "上传失败" : done ? "已完成" : state}
                  </span>
                )}
              </span>
              <span className="transfer-actions">
                {failed && (
                  <button
                    className="secondary"
                    disabled={running}
                    onClick={() => onRetry(name)}
                  >
                    <RotateCw />
                    重试
                  </button>
                )}
                {done && <CircleCheck className="transfer-check" />}
              </span>
            </div>
          );
        })}
        {!visible.length && (
          <div className="transfer-empty">
            <Upload />
            <strong>
              {entries.length ? "当前筛选没有任务" : "还没有传输记录"}
            </strong>
            <span>
              {entries.length
                ? "选择其他状态查看任务。"
                : "上传文件后，进度、失败原因和重试入口都会显示在这里。"}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
