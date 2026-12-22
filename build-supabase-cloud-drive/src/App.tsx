import { download, validProject } from "./drive";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileQuestion,
  HelpCircle,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Moon,
  RotateCw,
  ShieldCheck,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { blob, cfg, configured, errorText, health, kind, size, unlock, type Item } from "./drive";
import Space from "./Space";
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={wide ? "wide" : ""}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2>{title}</h2>
          <button aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function Preview({
  x,
  close,
  step,
  edit,
}: {
  x: Item;
  close: () => void;
  step: (n: number) => void;
  edit?: (f: File) => void;
}) {
  const [url, setUrl] = useState(""),
    [content, text] = useState<string | null>(null),
    [error, fail] = useState(""),
    [zoom, z] = useState(1),
    [angle, rotate] = useState(0);
  const type = kind(x);
  useEffect(() => {
    let src = "",
      alive = true;
    blob(x)
      .then(async (b) => {
        if (!alive) return;
        src = URL.createObjectURL(
          /\.pdf$/i.test(x.name) ? b.slice(0, b.size, "application/pdf") : b,
        );
        setUrl(src);
        if (
          /\.(md|txt|js|css|html|json|svg|csv|xml|ts|py|log)$/i.test(x.name) &&
          x.size < 3000000
        ) {
          const t = await b.text();
          if (alive) text(t);
        }
      })
      .catch((e) => fail(e.message));
    return () => {
      alive = false;
      URL.revokeObjectURL(src);
    };
  }, [x.id]);
  return (
    <Modal wide title={x.name} close={close}>
      <div className="viewer">
        {error ||
          (!url ? (
            <LoaderCircle className="animate-spin" />
          ) : type === "图片" ? (
            <img
              style={{ transform: `scale(${zoom}) rotate(${angle}deg)` }}
              src={url}
            />
          ) : type === "视频" ? (
            <video src={url} controls />
          ) : type === "音频" ? (
            <audio src={url} controls />
          ) : /\.pdf$/i.test(x.name) ? (
            <iframe title={x.name} src={url} />
          ) : content !== null ? (
            <textarea
              readOnly={!edit}
              value={content}
              onChange={(e) => text(e.target.value)}
            />
          ) : (
            <div className="text-center">
              <FileQuestion className="mx-auto mb-3" size={40} />
              此类型暂不支持在线预览，请下载后打开
            </div>
          ))}
      </div>
      <div className="flex items-center gap-2 mt-4 flex-wrap">
        <button title="上一项" onClick={() => step(-1)}>
          <ChevronLeft />
        </button>
        <button title="下一项" onClick={() => step(1)}>
          <ChevronRight />
        </button>
        {type === "图片" && (
          <>
            <button onClick={() => z(Math.min(5, zoom + 0.25))}>
              <ZoomIn />
            </button>
            <button onClick={() => z(Math.max(0.25, zoom - 0.25))}>
              <ZoomOut />
            </button>
            <button onClick={() => rotate(angle + 90)}>
              <RotateCw />
            </button>
          </>
        )}
        <small className="ml-auto">{size(x.size)}</small>
        {edit && content !== null && (
          <button
            className="secondary"
            onClick={() => edit(new File([content], x.name, { type: x.mime }))}
          >
            保存修改
          </button>
        )}
        <a className="primary" href={url} download={x.name}>
          <Download />
          下载
        </a>
      </div>
    </Modal>
  );
}
export default function App() {
  const [caps, setCaps] = useState(false);
  const [url, changeURL] = useState(cfg.SUPABASE_URL || ""),
    [publish, changeKey] = useState(cfg.SUPABASE_PUBLISHABLE_KEY || "");
  const [dark, theme] = useState(localStorage.theme === "dark"),
    [open, setOpen] = useState<boolean | "share" | "upload" | null>(null),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [err, error] = useState(""),
    [modal, dialog] = useState(location.hash === "#/setup" && !configured ? "setup" : ""),
    [status, test] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    document.title = cfg.APP_NAME + " - 私人文件空间";
    const hide = () => setShow(false);
    window.addEventListener("blur", hide);
    const restore = (e:PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow",restore);
    return () => {window.removeEventListener("blur", hide);window.removeEventListener("pageshow",restore)};
  }, []);
  const logo = (
    <div className="brand">
      <img src="./logo.svg" alt="" />
      {cfg.APP_NAME}
    </div>
  );
  const tools = (
    <div className="tools">
      <button
        title={dark ? "浅色模式" : "深色模式"}
        aria-label="切换主题"
        onClick={() => theme(!dark)}
      >
        {dark ? <Sun /> : <Moon />}
      </button>
      {open === true && <i />}
      {open === true && (
        <button onClick={() => dialog("help")}>
          <HelpCircle />
          使用帮助
        </button>
      )}
    </div>
  );
  return (
    <>
      {open === null ? (
        <main className="gate">
          <header>
            {logo}
            {tools}
          </header>
          <article>
            <div
              className="art"
              style={{ backgroundImage: "url(./island.jpg)" }}
              role="img"
              aria-label="云端浮岛上的文件空间"
            />
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const k = input.current!.value;
                if (!k) {
                  error("请输入访问密钥");
                  input.current?.focus();
                  return;
                }
                if(!navigator.onLine){ error("当前设备离线，请联网后重试");return; }
                setBusy(true);
                error("");
                setShow(false);
                try {
                  setOpen(await unlock(k));
                } catch (e: unknown) {
                  error(errorText(e, "无法验证访问 Key，请稍后重试"));
                  input.current?.select();
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="lock">
                <LockKeyhole />
              </div>
              <h1>访问云盘</h1>
              <p>使用管理、访客或临时密钥进入文件空间</p>
              <label htmlFor="key">访问密钥</label>
              <div className={"field " + (err ? "bad" : "")}>
                <KeyRound />
                <input
                  id="key" onKeyUp={e=>setCaps(e.getModifierState("CapsLock"))} onBlur={()=>setCaps(false)}
                  ref={input}
                  type={show ? "text" : "password"}
                  placeholder="请输入访问密钥"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={() => error("")}
                />
                <button
                  type="button"
                  title="按住显示密钥"
                  aria-label="按住显示密钥"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setShow(true);
                  }}
                  onLostPointerCapture={() => setShow(false)}
                  onPointerUp={() => setShow(false)}
                  onPointerCancel={() => setShow(false)}
                  onKeyDown={(e) => {
                    if (e.key === " ") setShow(true);
                  }}
                  onKeyUp={() => setShow(false)}
                  onBlur={() => setShow(false)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </div>
              <div className="error" role="alert">
                {err || (caps ? "大写锁定已开启" : "")}
              </div>
              <button className="primary enter" disabled={busy}>
                {busy ? (
                  <>
                    <LoaderCircle className="animate-spin" />
                    正在验证
                  </>
                ) : (
                  <>
                    进入云盘
                    <ArrowRight />
                  </>
                )}
              </button>
              <div className="tip">
                <ShieldCheck />
                每次访问都需要验证密钥
              </div>
            </form>
          </article>
        </main>
      ) : (
        <Space
          admin={open === true}
          shareMode={open === "share"}
          uploadMode={open === "upload"}
          logo={logo}
          tools={tools}
        />
      )}
      {modal && (open === true || (!configured && modal === "setup")) && (
        <Modal
          title={modal === "help" ? "使用帮助" : "云端自检"}
          close={() => {
            dialog("");
            if (location.hash === "#/setup") location.hash = "/";
          }}
        >
          {modal === "help" ? (
            <div className="prose">
              <b>如何访问？</b>
              <p>
                向云盘管理员获取 Access
                Key，区分大小写。按住眼睛可以临时查看输入，松开即隐藏。刷新后需重新验证。
              </p>
              <b>访问权限</b>
              <p>
                管理员可以管理全部文件。访客只能浏览、预览和下载公开给访客的文件。
              </p>
              <b>访客上传</b>
              <p>
                管理员可在“访客文件”页面创建限时上传 Key，限定有效期与文件数量。持 Key 的访客只可提交文件；收到的文件集中显示在“访客文件”目录，单文件最大 50 MiB。
              </p>
              <b>常用快捷键</b>
              <p>
                Ctrl + K 或 / 搜索文件名、目录路径和备注；空格预览，F2 重命名，Delete 移到回收站，Esc 关闭。
              </p>
              <button className="secondary" onClick={() => dialog("setup")}>
                云端自检
              </button>
            </div>
          ) : (
            <div className="prose">
              <b>第一步：核对配置</b>
              <input
                aria-label="项目网址"
                value={url}
                onChange={(e) => changeURL(e.target.value.trim())}
                className="my-2"
                placeholder="项目网址"
              />
              <input
                aria-label="公开密钥"
                value={publish}
                onChange={(e) => changeKey(e.target.value.trim())}
                placeholder="sb_publishable_"
              />
              <button
                className="secondary my-3"
                onClick={() => {
                  if (!validProject(url, publish))
                    return test("请检查项目网址和公开密钥");
                  download(
                    new Blob([
                      "window.DRIVE = " +
                        JSON.stringify(
                          {
                            ...cfg,
                            SUPABASE_URL: url,
                            SUPABASE_PUBLISHABLE_KEY: publish,
                            CLOUD_ONLY: true,
                          },
                          null,
                          2,
                        ) +
                        ";",
                    ]),
                    "config.js",
                  );
                  test("请用下载文件替换站点的 config.js，再刷新检查。");
                }}
              >
                下载云端配置
              </button>
              <br />
              <b>第二步：启用服务并执行 SQL</b>
              <p>
                在 Supabase 启用匿名访问，并在 SQL Editor 重新执行新版 setup.sql（含限时分享与下载次数限制）。不要执行全开放 Allow all 策略。自检使用站点当前的 config.js。
              </p>
              <p>当前项目：{cfg.SUPABASE_URL || "未配置"}</p>
              <b>第三步：检查连接</b>
              <div className="flex flex-wrap gap-2 mt-2">
                <button
                  className="secondary"
                  onClick={async () => {
                    try {
                      const res = await fetch("./setup.sql");
                      if (!res.ok) throw Error();
                      await navigator.clipboard.writeText(await res.text());
                      test("SQL 已复制");
                    } catch {
                      test("请下载 SQL 后手动复制");
                    }
                  }}
                >
                  复制 SQL
                </button>
                <a className="secondary" href="./setup.sql" download>
                  下载 SQL
                </a>
                <button
                  className="primary"
                  onClick={async () => {
                    test("检查中");
                    try {
                      await health();
                      test("私有桶和访问密钥已配置");
                    } catch (e: unknown) {
                      test("未就绪：" + errorText(e, "连接检查失败"));
                    }
                  }}
                >
                  检查连接
                </button>
              </div>
              <p role="status">{status}</p>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
