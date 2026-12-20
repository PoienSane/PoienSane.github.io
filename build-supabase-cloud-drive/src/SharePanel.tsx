import { useState } from "react";
import {
  CalendarClock,
  Check,
  Copy,
  Download,
  KeyRound,
  ShieldCheck,
} from "lucide-react";
import { createShare, errorText } from "./drive";
export default function SharePanel({ ids }: { ids: string[] }) {
  const [hours, setHours] = useState(24);
  const [limit, setLimit] = useState(5);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    access_key: string;
    expires_at: string;
  }>();
  const [message, setMessage] = useState("");
  async function create() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const share = await createShare(ids, hours, limit);
      setResult(share);
      setMessage(
        "Key 已生成。数据库不保存明文；请立即复制并安全发送给接收者。",
      );
    } catch (e: unknown) {
      setMessage(errorText(e, "创建失败，请稍后重试"));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.access_key);
      setMessage("8 位访问 key 已复制；生成后无法再次查看，请妥善保存。");
    } catch {
      setMessage("复制失败，请手动复制 key。");
    }
  }
  return (
    <div className="share-create">
      <div className="share-summary">
        <ShieldCheck />
        <div>
          <strong>仅分享选中的项目</strong>
          <span>{ids.length} 个所选项目；接收者看不到云盘其他文件。</span>
        </div>
      </div>
      {!result ? (
        <>
          <div className="share-options">
            <label>
              <span>
                <CalendarClock />
                有效时间
              </span>
              <input
                type="number"
                min={1}
                max={720}
                value={hours}
                onChange={(e) =>
                  setHours(Math.max(1, Math.min(720, Number(e.target.value) || 1)))
                }
              />
              <small>小时（1–720）</small>
            </label>
            <label>
              <span>
                <Download />
                文件下载次数
              </span>
              <input
                type="number"
                min={1}
                max={10000}
                value={limit}
                onChange={(e) =>
                  setLimit(
                    Math.max(1, Math.min(10000, Number(e.target.value) || 1)),
                  )
                }
              />
              <small>每个文件下载计 1 次</small>
            </label>
          </div>
          <div className="share-security-note">
            <KeyRound />
            <span>
              生成随机 8 位 key；数据库不保存明文，以 SHA-256 索引并用 bcrypt
              校验。到期或下载次数用尽后，key 无法再次进入。
            </span>
          </div>
          <button
            className="primary share-submit"
            disabled={busy || !ids.length}
            onClick={() => void create()}
          >
            {busy ? "正在安全生成…" : "生成限时访问 Key"}
          </button>
        </>
      ) : (
        <div className="share-result">
          <span className="share-result-label">
            <Check />
            限时访问 Key 已创建
          </span>
          <code>{result.access_key}</code>
          <button className="primary" onClick={() => void copy()}>
            <Copy />
            复制 8 位 Key
          </button>
          <div className="share-result-meta">
            <span>可下载 {limit} 次</span>
            <span>
              失效时间：{new Date(result.expires_at).toLocaleString()}
            </span>
          </div>
          <p>
            接收者在云盘访问页输入此 Key。Key 只显示这一次；关闭窗口后不能找回。
          </p>
        </div>
      )}
      <p className="share-status" role="status" aria-live="polite">
        {message}
      </p>
    </div>
  );
}
