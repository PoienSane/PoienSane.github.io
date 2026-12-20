import { useState } from "react";
import { CalendarClock, Check, Copy, FileUp, KeyRound, ShieldCheck } from "lucide-react";
import { createUploadKey, errorText } from "./drive";

export default function UploadKeyPanel() {
  const [hours, setHours] = useState(24);
  const [limit, setLimit] = useState(10);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ access_key: string; expires_at: string }>();
  const [message, setMessage] = useState("");

  async function create() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      setResult(await createUploadKey(hours, limit));
      setMessage("Key 只显示一次，请复制后发给访客；访客提交的文件会统一进入“访客文件”文件夹。");
    } catch (error: unknown) {
      setMessage(errorText(error, "创建上传 Key 失败，请检查连接后重试"));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.access_key);
      setMessage("上传 Key 已复制。请只发送给可信任的访客。");
    } catch {
      setMessage("复制失败，请手动复制 Key。");
    }
  }

  return (
    <section className="upload-key-panel" aria-labelledby="upload-key-heading">
      <div className="upload-key-intro">
        <span className="upload-key-icon"><ShieldCheck /></span>
        <div>
          <h2 id="upload-key-heading">访客上传 Key</h2>
          <p>仅允许向云端提交文件，不可浏览、下载或修改云盘内容。每个文件最多 50 MiB。</p>
        </div>
      </div>
      {!result ? (
        <>
          <div className="upload-key-fields">
            <label>
              <span><CalendarClock />有效时间</span>
              <input type="number" min={1} max={720} value={hours} onChange={(event) => setHours(Math.max(1, Math.min(720, Number(event.target.value) || 1)))} />
              <small>小时（1–720）</small>
            </label>
            <label>
              <span><FileUp />最多接收文件</span>
              <input type="number" min={1} max={10000} value={limit} onChange={(event) => setLimit(Math.max(1, Math.min(10000, Number(event.target.value) || 1)))} />
              <small>按文件数量计（1–10,000）</small>
            </label>
          </div>
          <button className="primary" disabled={busy} onClick={() => void create()}>
            <KeyRound />{busy ? "正在生成…" : "生成 8 位上传 Key"}
          </button>
        </>
      ) : (
        <div className="upload-key-result">
          <span><Check />上传 Key 已创建</span>
          <code aria-label="8 位访客上传 Key">{result.access_key}</code>
          <button className="secondary" onClick={() => void copy()}><Copy />复制 Key</button>
          <div className="upload-key-meta">
            <span>最多接收 {limit} 个文件</span>
            <span>到期：{new Date(result.expires_at).toLocaleString()}</span>
          </div>
          <button className="upload-key-again" onClick={() => { setResult(undefined); setMessage(""); }}>创建另一把 Key</button>
        </div>
      )}
      <p className="upload-key-status" role="status" aria-live="polite">{message}</p>
    </section>
  );
}
