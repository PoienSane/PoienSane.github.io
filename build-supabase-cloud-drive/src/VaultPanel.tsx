import { useMemo, useState } from "react";
import {
  Archive,
  ArrowDownToLine,
  FileLock2,
  KeyRound,
  ListFilter,
  LockKeyhole,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { cfg, download, size, type Item } from "./drive";
import { decrypt, seal, vault } from "./vault";

type VaultTab = "files" | "upload";
export default function VaultPanel({
  rows,
  refresh,
  remove,
}: {
  rows: Item[];
  refresh: () => Promise<void>;
  remove: (x: Item) => void;
}) {
  const [tab, setTab] = useState<VaultTab>("files");
  const [password, setPassword] = useState("");
  const [file, setFile] = useState<File>();
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [unlocked, setUnlocked] = useState<
    Record<string, { name: string; content: Blob }>
  >({});
  const [query, setQuery] = useState("");
  const files = useMemo(
    () =>
      rows
        .filter((x) => !x.deleted && vault(x))
        .sort((a, b) => b.updated - a.updated),
    [rows],
  );
  const shown = files.filter((x) =>
    (unlocked[x.id]?.name || "加密文件")
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );

  async function unlockAll() {
    if (!password || busy) return;
    setBusy(true);
    setInfo("正在用密码匹配保险箱文件…");
    const revealed: Record<string, { name: string; content: Blob }> = {};
    let succeeded = 0;
    try {
      for (const [index, item] of files.entries()) {
        setInfo(`正在检查文件 ${index + 1}/${files.length}…`);
        try {
          const result = await decrypt(item, password);
          revealed[item.id] = {
            name: result.name,
            content: new Blob([result.content], {
              type: item.mime || "application/octet-stream",
            }),
          };
          succeeded++;
        } catch {
          // A wrong password is expected for files sealed with another password.
        }
      }
      if (!succeeded) throw Error("没有找到对应密码的文件，请检查密码");
      setUnlocked((old) => ({ ...old, ...revealed }));
      setInfo(`已解锁 ${succeeded} 个文件。名称仅在当前保险箱窗口中显示。`);
    } catch (e: any) {
      setInfo(e.message);
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  async function upload() {
    if (busy) return;
    if (!file) return setInfo("请先选择文件");
    if (file.size > cfg.MAX_FILE_SIZE - 1024)
      return setInfo("请为加密信息预留 1 KB 空间");
    if (password.length < 8) return setInfo("保险箱密码至少 8 位");
    setBusy(true);
    try {
      setInfo("正在本机加密文件…");
      await seal(file, password, rows, (n) => setInfo(`加密并上传 ${n}%`));
      await refresh();
      setFile(undefined);
      const picker = document.getElementById(
        "vault-file",
      ) as HTMLInputElement | null;
      if (picker) picker.value = "";
      setInfo("加密完成。名称和内容仅凭对应密码解锁。");
      setTab("files");
    } catch (e: any) {
      setInfo(e.message);
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <div className="vault-panel">
      <div className="vault-intro">
        <div className="vault-intro-icon">
          <ShieldCheck />
        </div>
        <div>
          <strong>端到端加密保险箱</strong>
          <p>
            文件名与内容均在本机加密；只有输入上传时设置的密码，才能解锁同密码文件。
          </p>
        </div>
        <span className="vault-count">
          <FileLock2 />
          {files.length} 项
        </span>
      </div>
      <div className="vault-tabs" role="tablist" aria-label="保险箱操作">
        <button
          role="tab"
          aria-selected={tab === "files"}
          className={tab === "files" ? "active" : ""}
          onClick={() => setTab("files")}
        >
          <Archive /> 文件列表
        </button>
        <button
          role="tab"
          aria-selected={tab === "upload"}
          className={tab === "upload" ? "active" : ""}
          onClick={() => setTab("upload")}
        >
          <Upload /> 加密上传
        </button>
      </div>
      {tab === "files" ? (
        <>
          <div className="vault-toolbar">
            <label className="vault-search">
              <ListFilter />
              <input
                aria-label="筛选已解锁文件"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="解锁后可按文件名筛选"
              />
            </label>
            <div className="vault-unlock">
              <KeyRound />
              <input
                aria-label="保险箱密码"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setUnlocked({});
                }}
                onKeyDown={(e) => e.key === "Enter" && void unlockAll()}
                placeholder="输入密码，解锁该密码的文件"
              />
              <button
                className="primary"
                disabled={busy || !password}
                onClick={() => void unlockAll()}
              >
                {busy ? "处理中…" : "解锁"}
              </button>
            </div>
          </div>
          <div className="vault-table" role="table" aria-label="保险箱文件">
            <div className="vault-table-head" role="row">
              <span>文件名称</span>
              <span>大小</span>
              <span>加密时间</span>
              <span>操作</span>
            </div>
            {shown.map((item) => (
              <div className="vault-row" role="row" key={item.id}>
                <span className="vault-name">
                  <span className="vault-file-icon">
                    <FileLock2 />
                  </span>
                  <span>
                    <strong>
                      {unlocked[item.id]?.name || "••••••••••••••"}
                    </strong>
                    <small>
                      {unlocked[item.id]
                        ? "已解锁 · 名称仅在本次打开期间显示"
                        : "名称已加密 · 输入对应密码解锁"}
                    </small>
                  </span>
                </span>
                <span>{size(item.size)}</span>
                <span>{new Date(item.updated).toLocaleDateString()}</span>
                <span className="vault-actions">
                  {unlocked[item.id] && (
                    <button
                      className="icon-button"
                      title="解密下载"
                      aria-label={`下载 ${unlocked[item.id].name}`}
                      onClick={() =>
                        download(
                          unlocked[item.id].content,
                          unlocked[item.id].name,
                        )
                      }
                    >
                      <ArrowDownToLine />
                    </button>
                  )}
                  <button
                    className="icon-button"
                    title="移到回收站"
                    aria-label="移到回收站"
                    disabled={busy}
                    onClick={() => remove(item)}
                  >
                    <Trash2 />
                  </button>
                </span>
              </div>
            ))}
            {!shown.length && (
              <div className="vault-empty">
                <FileLock2 />
                <strong>
                  {files.length ? "没有匹配的文件" : "保险箱还是空的"}
                </strong>
                <span>
                  {files.length
                    ? "清除筛选条件，或解锁对应密码的文件。"
                    : "加密上传文件后，会在这里以隐藏名称的形式列出。"}
                </span>
                {!files.length && (
                  <button
                    className="secondary"
                    onClick={() => setTab("upload")}
                  >
                    <Upload />
                    加密上传
                  </button>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="vault-upload">
          <label className="vault-file-picker">
            <Upload />
            <span>
              <strong>{file?.name || "选择要加密的文件"}</strong>
              <small>
                {file
                  ? size(file.size)
                  : `单文件上限 ${size(cfg.MAX_FILE_SIZE - 1024)}`}
              </small>
            </span>
            <input
              id="vault-file"
              type="file"
              onChange={(e) => setFile(e.target.files?.[0])}
            />
          </label>
          <label className="vault-password">
            <span>
              <KeyRound />
              设置保险箱密码
            </span>
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="至少 8 位；相同密码可解锁同组文件"
            />
            <small>
              忘记密码无法恢复。文件名和内容在上传前使用 AES-GCM 加密。
            </small>
          </label>
          <button
            className="primary"
            disabled={busy || !file || password.length < 8}
            onClick={() => void upload()}
          >
            <LockKeyhole />
            {busy ? "正在加密…" : "加密并上传"}
          </button>
        </div>
      )}
      <div className="vault-status" role="status" aria-live="polite">
        {info}
      </div>
    </div>
  );
}
