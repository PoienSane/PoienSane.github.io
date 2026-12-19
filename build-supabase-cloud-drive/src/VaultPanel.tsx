import { useState } from "react";
import { Download, Trash2, Upload } from "lucide-react";
import { cfg, size, type Item } from "./drive";
import { seal, unseal, vault } from "./vault";
export default function VaultPanel({
  rows,
  refresh,
  remove,
}: {
  rows: Item[];
  refresh: () => Promise<void>;
  remove: (x: Item) => void;
}) {
  const [password, set] = useState(""),
    [file, F] = useState<File>(),
    [info, I] = useState(""),
    [busy, B] = useState(false);
  async function run(x?: Item) {
    if (busy) return;
    B(true);
    try {
      if (x) {
        I("正在解密");
        await unseal(x, password);
        I("已开始下载");
      } else if (file) {
        if (file.size > cfg.MAX_FILE_SIZE - 1024)
          throw Error("请为加密信息预留 1 KB 空间");
        I("正在加密");
        await seal(file, password, rows, (n) => I("上传 " + n + "%"));
        await refresh();
        I("已加密保存");
      } else I("请先选择文件");
    } catch (e: any) {
      I(e.message);
    } finally {
      set("");
      B(false);
    }
  }
  return (
    <div className="prose">
      <p>
        每个文件单独设置密码。文件名和内容都在本机加密，忘记密码无法恢复。下载时请先填入对应密码。
      </p>
      <input
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => set(e.target.value)}
        placeholder="文件密码，至少 8 位"
      />
      <input
        type="file"
        className="my-3"
        onChange={(e) => F(e.target.files?.[0])}
      />
      <button disabled={busy} className="primary" onClick={() => run()}>
        <Upload />
        加密上传
      </button>
      <p role="status">{info}</p>
      {rows
        .filter((x) => !x.deleted && vault(x))
        .map((x) => (
          <div className="flex items-center gap-1" key={x.id}>
            <small className="mr-auto">
              {new Date(x.updated).toLocaleString()}　{size(x.size)}
            </small>
            <button disabled={busy} title="解密下载" onClick={() => run(x)}>
              <Download />
            </button>
            <button
              title="移到回收站"
              disabled={busy}
              onClick={() => remove(x)}
            >
              <Trash2 />
            </button>
          </div>
        ))}
    </div>
  );
}
