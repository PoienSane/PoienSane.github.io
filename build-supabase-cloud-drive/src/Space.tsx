import { Thumb, Batch } from "./Extras";
import VaultPanel from "./VaultPanel";
import SharePanel from "./SharePanel";
import UploadKeyPanel from "./UploadKeyPanel";
import TransferPanel from "./TransferPanel";
import { vault } from "./vault";
import { useState, useRef, useEffect, type ReactNode } from "react";
import {
  Folder,
  Clock,
  Star,
  Image,
  Video,
  Music,
  FileText,
  FileArchive,
  Files,
  EyeOff,
  Trash2,
  HardDrive,
  Search,
  Menu,
  Upload,
  Plus,
  ChevronDown,
  ChevronRight,
  Download,
  Grid2X2,
  List,
  RefreshCw,
  LogOut,
  Settings,
  Ellipsis,
  ArrowUpDown,
  FolderPlus,
  Link,
  FilePlus,
  ArrowDownUp,
  X,
  Check,
  File as FileIcon,
  Lock,
  Cloud,
  Monitor,
  Undo2,
  FolderOpen,
} from "lucide-react";
import { Modal, Preview } from "./App";
import {
  type Item,
  blob,
  cloud,
  errorText,
  pauseTus,
  resumeTus,
  subscribe,
  load,
  node,
  put,
  save,
  purge,
  size,
  under,
  kind,
  cfg,
  download,
  uid,
  uploadIncoming,
  UPLOAD_INBOX_ID,
} from "./drive";
import { zipSync, strToU8 } from "fflate";
const icons: Record<string, typeof FileIcon> = {
  全部文件: Folder,
  最近使用: Clock,
  我的收藏: Star,
  图片: Image,
  视频: Video,
  文档: FileText,
  音频: Music,
  压缩包: FileArchive,
  其他: Files,
  隐藏文件: EyeOff,
  回收站: Trash2,
  空间清理: HardDrive,
  保险箱: Lock,
  传输中心: ArrowDownUp,
  访客文件: FolderOpen,
  上传文件: Upload,
  文件夹: Folder,
};
const colors: Record<string, string> = {
  文件夹: "#f5ae30",
  图片: "#13b599",
  视频: "#975de9",
  音频: "#ed6893",
  压缩包: "#ba893d",
  文档: "#397de9",
};
function Pic({ x }: { x: Item }) {
  const I = icons[kind(x)] || FileIcon;
  return (
    <I
      className="fileicon"
      fill={x.folder ? "#ffcc56" : "none"}
      color={/\.pdf$/i.test(x.name) ? "#ee544a" : colors[kind(x)] || "#86909c"}
    />
  );
}
const root = "全部文件",
  trash = "回收站";
const valid = (s: string) =>
  s.trim() &&
  s.length <= 240 &&
  !/[\\/:*?"<>|\x00-\x1f]/.test(s) &&
  ![".", ".."].includes(s.trim());
type ConflictChoice = "keep" | "skip" | "replace" | null;
/** 上传路径对应的现有同名文件；中间文件夹不存在时不会冲突。 */
function sameNameFile(f: File, base: string | null, rows: Item[]) {
  const parts = (f.webkitRelativePath || f.name).split("/").slice(0, -1);
  let p = base;
  for (const n of parts) {
    const d = rows.find(
      (x) => x.folder && !x.deleted && x.parent === p && x.name === n,
    );
    if (!d) return;
    p = d.id;
  }
  return rows.find(
    (x) =>
      !x.folder &&
      !x.deleted &&
      x.parent === p &&
      x.name.toLowerCase() === f.name.toLowerCase(),
  );
}
function unique(name: string, p: string | null, rows: Item[], ignore?: string) {
  let n = name,
    i = 1;
  const dot = name.lastIndexOf(".");
  while (
    rows.some(
      (x) =>
        !x.deleted &&
        x.id !== ignore &&
        x.parent === p &&
        x.name.toLowerCase() === n.toLowerCase(),
    )
  )
    n =
      (dot > 0 ? name.slice(0, dot) : name) +
      ` (${i++})` +
      (dot > 0 ? name.slice(dot) : "");
  return n;
}
const pathIndexes = new WeakMap<Item[], Map<string, Item>>();
function path(x: Item, rows: Item[]) {
  let index = pathIndexes.get(rows);
  if (!index) {
    index = new Map(rows.map((item) => [item.id, item]));
    pathIndexes.set(rows, index);
  }
  const a = [x];
  while (a[0].parent) {
    const p = index.get(a[0].parent);
    if (!p || a.includes(p)) break;
    a.unshift(p);
  }
  return a;
}
function loadHistory(admin: boolean) {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem("history" + admin) || "[]",
    );
    return Array.isArray(value)
      ? value
          .filter((id): id is string => typeof id === "string")
          .slice(0, 100)
      : [];
  } catch {
    return [];
  }
}
function highlight(text: string, query: string) {
  const term = query.trim();
  const index = term
    ? text.toLocaleLowerCase().indexOf(term.toLocaleLowerCase())
    : -1;
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark className="search-hit">
        {text.slice(index, index + term.length)}
      </mark>
      {text.slice(index + term.length)}
    </>
  );
}
async function readEntry(e: any): Promise<File[]> {
  if (e.isFile) {
    const f: File = await new Promise((res, rej) => e.file(res, rej));
    Object.defineProperty(f, "webkitRelativePath", {
      value: e.fullPath.slice(1),
    });
    return [f];
  }
  const r = e.createReader(),
    files: File[] = [];
  for (;;) {
    const a: any[] = await new Promise((res, rej) => r.readEntries(res, rej));
    if (!a.length) return files;
    for (const v of a) files.push(...(await readEntry(v)));
  }
}
export default function Space({
  admin,
  shareMode = false,
  uploadMode = false,
  logo,
  tools,
}: {
  admin: boolean;
  shareMode?: boolean;
  uploadMode?: boolean;
  logo: ReactNode;
  tools: ReactNode;
}) {
  const [paused, pause] = useState(false);
  const held = useRef(false),
    stopped = useRef(false),
    retry = useRef<Record<string, File>>({});
  const [rect, box] = useState<React.CSSProperties | null>(null),
    [clean, filter] = useState("全部"),
    [rows, set] = useState<Item[]>([]),
    [page, P] = useState(uploadMode ? "上传文件" : root),
    [folder, F] = useState<string | null>(null),
    [q, Q] = useState(""),
    [sel, S] = useState<string[]>([]),
    [modal, M] = useState(""),
    [menu, U] = useState(""),
    [toast, T] = useState(""),
    [loading, L] = useState(true),
    [connection, connectionState] = useState<"checking" | "ready" | "error">(
      cloud ? "checking" : "error",
    ),
    [grid, G] = useState(localStorage.grid === "true"),
    [reverse, setReverse] = useState(false),
    [sort, order] = useState("名称"),
    [mobile, B] = useState(false),
    [preview, V] = useState<Item | null>(null),
    [value, A] = useState(""),
    [doc, D] = useState(""),
    [target, H] = useState(""),
    [drag, W] = useState(false),
    [density, Y] = useState(localStorage.density || "紧凑"),
    [accent, C] = useState(localStorage.accent || "#2464ee"),
    [tasks, J] = useState<Record<string, string>>({}),
    [context, K] = useState([0, 0]),
    [history, Z] = useState<string[]>(() => loadHistory(admin)),
    [pending, busy] = useState(false),
    [conflict, askConflict] = useState<{
      names: string[];
      done: (choice: ConflictChoice) => void;
    } | null>(null);
  const file = useRef<HTMLInputElement>(null),
    dir = useRef<HTMLInputElement>(null),
    search = useRef<HTMLInputElement>(null),
    timer = useRef(0),
    running = useRef(false),
    undo = useRef<Item[]>([]),
    clip = useRef<{ mode: string; ids: string[] } | null>(null);
  const picked = rows.filter((f) => sel.includes(f.id)),
    one = picked[0],
    bin = page === trash && !q.trim(),
    used = [...new Map(rows.map((x) => [x.hash, x.size])).values()].reduce(
      (a, b) => a + b,
      0,
    ),
    current = rows.find((f) => f.id === folder);
  const connectionClass = !cloud
    ? "local"
    : connection === "ready"
      ? "connected"
      : connection;
  const connectionLabel = !cloud
    ? "本机存储"
    : connection === "ready"
      ? "云端已同步"
      : connection === "checking"
        ? "检查云端"
        : "云端连接异常";
  const live = rows.filter((x) => !path(x, rows).some((y) => y.deleted)),
    visible = live.filter((x) => !path(x, rows).some((y) => y.hidden)),
    pool =
      page === "隐藏文件" ||
      (current && path(current, rows).some((y) => y.hidden))
        ? live
        : visible;
  const copies = pool.filter(
    (x, i) => !x.folder && !!x.hash && pool.findIndex((y) => !y.folder && y.hash === x.hash && y.size === x.size) !== i,
  );
  const searchTerm = q.trim().toLocaleLowerCase();
  const matchesQuery = (x: Item) => searchTerm.split(/\s+/).every(token=>
    `${path(x, live).map((part) => part.name).join("/")} ${x.note}`
      .toLocaleLowerCase()
      .includes(token));
  const list = (
    searchTerm
      ? visible.filter((x) =>
          (page !== "访客文件" || x.parent === UPLOAD_INBOX_ID) &&
          matchesQuery(x),
        )
      : bin
        ? rows.filter((x) => x.deleted)
        : page === root
          ? pool.filter((x) => x.parent === folder)
          : page === "隐藏文件"
            ? live.filter((x) => x.hidden && !vault(x))
            : page === "我的收藏"
              ? pool.filter((x) => x.star)
              : page === "最近使用"
                ? pool.filter((x) => history.includes(x.id))
                : page === "访客文件"
                  ? live.filter((x) => x.parent === UPLOAD_INBOX_ID)
                  : page === "空间清理"
                    ? clean === "重复副本"
                      ? copies
                      : pool.filter(
                          (x) =>
                            !x.folder &&
                            (clean === "全部" || x.size >= 10 * 1048576),
                        )
                    : pool.filter((x) => kind(x) === page)
  ).sort((a, b) =>
    page === "最近使用"
      ? history.indexOf(a.id) - history.indexOf(b.id)
      : page === "空间清理" || sort === "大小"
        ? b.size - a.size
        : sort === "修改时间"
          ? b.updated - a.updated
          : Number(b.folder) - Number(a.folder) ||
            a.name.localeCompare(b.name, "zh-CN", { numeric: true }),
  );
  if(reverse)list.reverse();
  function say(msg: string, restore: Item[] = []) {
    undo.current = restore;
    T(msg);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => T(""), 5000);
  }
  function route() {
    const [, key, id] = location.hash.split("/");
    P(
      uploadMode
        ? key === "view" && ["上传文件", "传输中心"].includes(decodeURIComponent(id || ""))
          ? decodeURIComponent(id || "")
          : "上传文件"
        : key === "view"
          ? decodeURIComponent(id)
          : root,
    );
    F(key === "files" ? id || null : null);
    Q("");
    S([]);
    B(false);
    U("");
    V(null);
  }
  function go(p: string, id?: string) {
    location.hash =
      p === root ? "/files/" + (id || "") : "/view/" + encodeURIComponent(p);
    setTimeout(route);
  }
  async function refresh(initial = false) {
    L(true);
    try {
      let data = await load();
      if (initial && admin) {
        const expired = data.filter(
          (x) => x.deleted && Date.now() - x.deleted > 2592000000,
        );
        if (expired.length) {
          await purge(
            data.filter((x) => expired.some((y) => under(x, y.id, data))),
            data,
          );
          data = await load();
        }
      }
      set(data);
      if (cloud) connectionState("ready");
    } catch (e: unknown) {
      if (cloud) connectionState("error");
      say(errorText(e, "云端读取失败，请检查连接后重试"));
    } finally {
      L(false);
    }
  }
  useEffect(
    () =>
      subscribe(() => {
        if (!running.current) void refresh();
      }),
    [],
  );
  useEffect(() => {
    const offline = () => {
      if (cloud) connectionState("error");
      say("网络已断开，云端操作暂不可用");
    };
    const online = () => {
      say("网络已恢复，正在检查云端空间");
      if (cloud) void refresh();
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    route();
    refresh(true);
    if (!cloud) say("当前是本机空间，文件不会同步到云端");
    window.addEventListener("hashchange", route);
    const warn = (e: BeforeUnloadEvent) => {
      if (running.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      window.removeEventListener("hashchange", route);
      window.removeEventListener("beforeunload", warn);
    };
  }, []);
  async function update(changes: Item[], msg = "已保存", restore: Item[] = []) {
    if (!admin || pending) return;
    busy(true);
    try {
      await save(changes);
      set((old) => [
        ...old.filter((x) => !changes.some((y) => y.id === x.id)),
        ...changes,
      ]);
      M("");
      U("");
      S([]);
      say(msg, restore);
    } catch (e: any) {
      say("保存失败：" + e.message);
    } finally {
      busy(false);
    }
  }
  async function uploadIncomingFiles(files: File[]) {
    if (!files.length) return;
    if (running.current) return say("请等待当前文件处理完成");
    if (!cloud) return say("访客上传仅支持云端模式");
    running.current = true;
    U("");
    const seen = new Map<string, number>();
    let completed = 0;
    try {
      for (const file of files) {
        const prior = Object.keys(retry.current).find((name) => retry.current[name] === file);
        const count = (seen.get(file.name) || 0) + 1;
        seen.set(file.name, count);
        const name = prior || (count === 1 ? file.name : `${file.name} (${count})`);
        const task = (state: string) => J((old) => ({ ...old, [name]: state }));
        try {
          task("校验中");
          await uploadIncoming(file, (percent) => task(`${percent}%`));
          task("已完成");
          Object.keys(retry.current).forEach((key) => {
            if (retry.current[key] === file) delete retry.current[key];
          });
          completed++;
        } catch (error: unknown) {
          retry.current[name] = file;
          task("失败：" + errorText(error, "上传失败，请检查网络后重试"));
        }
      }
    } finally {
      running.current = false;
      say(`访客上传处理完成：成功 ${completed}/${files.length} 个文件；失败项可在传输中心重试`);
    }
  }
  async function upload(files: File[], replace?: Item) {
    if (uploadMode) return uploadIncomingFiles(files);
    if (!admin || !files.length) return;
    if (running.current) return say("请等待当前上传完成");
    running.current = true;
    const existing = new Map<File, Item>();
    if (!replace)
      for (const f of files) {
        const found = sameNameFile(f, folder, rows);
        if (found) existing.set(f, found);
      }
    if (existing.size) {
      const choice = await new Promise<ConflictChoice>((done) =>
        askConflict({
          names: [...existing.keys()].map((f) => f.webkitRelativePath || f.name),
          done,
        }),
      );
      askConflict(null);
      if (choice === "skip") files = files.filter((f) => !existing.has(f));
      if (choice !== "replace") existing.clear();
      if (!choice || !files.length) {
        running.current = false;
        say(choice ? "同名文件已全部跳过" : "已取消上传");
        return;
      }
    }
    held.current = false;
    stopped.current = false;
    pause(false);
    U("");
    go("传输中心");
    const items = [...rows];
    let done = 0;
    let processed = 0;
    try {
      for (const f of files) {
        while (held.current) await new Promise((r) => setTimeout(r, 200));
        if (stopped.current) break;
        processed++;
        const name = f.webkitRelativePath || f.name;
        delete retry.current[name];
        const task = (s: string) => J((old) => ({ ...old, [name]: s }));
        try {
          let p = folder;
          for (const n of name.split("/").slice(0, -1)) {
            if (!valid(n)) throw Error("文件夹名称无效");
            let d = items.find(
              (x) => x.parent === p && x.name === n && x.folder && !x.deleted,
            );
            if (!d) {
              d = node(unique(n, p, items), p);
              await save([d]);
              items.push(d);
            }
            p = d.id;
          }
          if (!valid(f.name)) throw Error("文件名包含非法字符");
          task("校验中");
          // 锁定文件不可替换，仍按“保留两份”处理。
          const found = existing.get(f);
          const old = found && !found.locked ? found : undefined;
          let x = await put(
            f,
            replace || {
              ...node(unique(f.name, p, items), p, false),
              ...(old && { star: old.star, note: old.note, hidden: old.hidden }),
            },
            items,
            (n) => task(n + "%"),
          );
          let status = items.some((y) => y.hash === x.hash)
            ? "秒传完成"
            : "已完成";
          let gone: Item | undefined;
          if (old) {
            // 同目录不允许重名，所以先以副本名写入，成功后再一次性换名：
            // 旧文件进回收站，新文件接管原名。换名失败时两份都保留。
            const trashed = { ...old, deleted: Date.now() };
            const renamed = { ...x, name: old.name };
            try {
              await save([trashed, renamed]);
              x = renamed;
              gone = trashed;
              const i = items.findIndex((y) => y.id === trashed.id);
              if (i >= 0) items[i] = trashed;
              status = "已替换，旧文件在回收站";
            } catch {
              status = "替换未完成，已保留两份";
            }
          }
          items.push(x);
          done++;
          const changed = gone ? [gone, x] : [x];
          set((prev) => [
            ...prev.filter((y) => !changed.some((z) => z.id === y.id)),
            ...changed,
          ]);
          task(status);
        } catch (e: unknown) {
          retry.current[name] = f;
          task("失败：" + errorText(e, "上传失败，请检查连接后重试"));
        }
      }
    } finally {
      running.current = false;
      await refresh();
      const failedCount = files.filter(
        (f) => retry.current[f.webkitRelativePath || f.name],
      ).length;
      const skipped = files.length - processed;
      say(
        stopped.current
          ? `已停止后续上传 · 成功 ${done} 个${skipped ? ` · 跳过 ${skipped} 个` : ""}`
          : failedCount
            ? `上传完成 ${done}/${files.length} · ${failedCount} 个失败，可在传输中心重试`
            : `上传完成 · ${done}/${files.length} 个文件`,
      );
    }
  }
  async function down(a: Item[]) {
    try {
      U("");
      if (a.length === 1 && !a[0].folder) {
        say("正在准备下载");
        download(await blob(a[0]), a[0].name);
      } else {
        const files = live.filter((x) => a.some((y) => under(x, y.id, live)));
        if (files.reduce((s, x) => s + x.size, 0) > 150 * 1048576)
          throw Error("打包超过 150 MB，请分批下载");
        say("正在打包");
        const data: Record<string, Uint8Array> = Object.create(null);
        for (const x of files) {
          const parts = path(x, live);
          const n = parts
            .slice(parts.findIndex((p) => a.some((y) => y.id === p.id)))
            .map((p) => p.name)
            .join("/");
          data[n + (x.folder ? "/" : "")] = x.folder
            ? strToU8("")
            : new Uint8Array(await (await blob(x)).arrayBuffer());
        }
        download(
          new Blob([new Uint8Array(zipSync(data, { level: 0 }))]),
          "云盘文件.zip",
        );
      }
      say("已开始下载");
    } catch (e: unknown) {
      say(errorText(e, "下载失败，请稍后重试"));
    }
  }
  function open(x: Item) {
    if (bin) return;
    if (x.folder) go(root, x.id);
    else if (shareMode) {
      void down([x]);
    } else {
      V(x);
      Z((old) => {
        const next = [x.id, ...old.filter((n) => n !== x.id)].slice(0, 100);
        localStorage.setItem("history" + admin, JSON.stringify(next));
        return next;
      });
    }
  }
  function choose(x: Item, shift = false) {
    if (shift && sel.length) {
      const a = list.findIndex((y) => y.id === sel[sel.length - 1]),
        b = list.indexOf(x);
      if (a >= 0) {
        S(list.slice(Math.min(a, b), Math.max(a, b) + 1).map((y) => y.id));
        return;
      }
    }
    S(sel.includes(x.id) ? sel.filter((n) => n !== x.id) : [...sel, x.id]);
  }
  function transfer(mode: string, items: Item[], dest: string | null) {
    if (!admin || !items.length) return;
    if (
      items.some(
        (x) =>
          x.locked ||
          (dest && live.some((y) => y.id === dest && under(y, x.id, live))),
      )
    )
      return say("文件已锁定或目标目录无效");
    const changes: Item[] = [];
    function add(x: Item, p: string | null) {
      const y = {
        ...x,
        parent: p,
        id: mode === "复制到" ? uid() : x.id,
        name: unique(
          x.name,
          p,
          [...rows, ...changes],
          mode === "移动到" ? x.id : undefined,
        ),
        updated: Date.now(),
      };
      changes.push(y);
      if (mode === "复制到" && x.folder)
        live.filter((c) => c.parent === x.id).forEach((c) => add(c, y.id));
    }
    items
      .filter((x) => !items.some((y) => x !== y && under(x, y.id, rows)))
      .forEach((x) => add(x, dest));
    update(changes, "操作完成");
  }
  const actions = bin
    ? ["还原", "彻底删除"]
    : [
        "下载",
        ...(admin
          ? [
              ...(picked.length === 1
                ? ["重命名", "详情与备注"]
                : ["批量重命名"]),
              "创建限时分享",
              "移动到",
              "复制到",
              one?.star ? "取消收藏" : "收藏",
              one?.hidden ? "取消隐藏" : "隐藏",
              one?.locked ? "解锁" : "锁定",
              "删除",
            ]
          : []),
      ];
  function act(a: string, items = picked) {
    U("");
    const x = items[0];
    if (!x) return;
    if (a === "下载") return down(items);
    if (!admin) return;
    if (
      items.some((y) => y.locked) &&
      !["解锁", "详情与备注"].includes(a)
    )
      return say("请先解锁文件");
    if (a === "还原")
      return update(
        items.map((y) => ({
          ...y,
          deleted: null,
          parent: live.some((p) => p.id === y.parent) ? y.parent : null,
          name: unique(
            y.name,
            live.some((p) => p.id === y.parent) ? y.parent : null,
            rows,
          ),
        })),
        "已还原",
      );
    if (a === "删除")
      return update(
        items.map((y) => ({ ...y, deleted: Date.now() })),
        "已移入回收站",
        items,
      );
    if (["收藏", "取消收藏", "隐藏", "取消隐藏", "锁定", "解锁"].includes(a))
      return update(
        items.map((y) => ({
          ...y,
          [a.includes("收藏")
            ? "star"
            : a.includes("隐藏")
              ? "hidden"
              : "locked"]: ["收藏", "隐藏", "锁定"].includes(a),
        })),
        "操作完成",
      );
    if (a === "创建限时分享") {
      if (!cloud) return say("本机文件无法创建限时分享");
      if (items.some((item) => item.hidden || item.deleted))
        return say("隐藏或已删除项目不能分享");
      M(a);
      return;
    }
    A(a === "重命名" ? x.name : a === "详情与备注" ? x.note : "");
    H("");
    M(a);
  }
  function create(a: string) {
    U("");
    A(
      a === "新建文件夹"
        ? "新建文件夹"
        : a === "新建文档"
          ? "新建文档.txt"
          : "",
    );
    D("");
    M(a);
  }
  async function submit() {
    if (pending) return;
    const v = value.trim();
    if (modal === "移动到" || modal === "复制到")
      return transfer(modal, picked, target || null);
    if (modal === "详情与备注") return update([{ ...one, note: value }]);
    if (modal === "彻底删除" || modal === "清空回收站") {
      if (modal === "清空回收站" && v !== "清空") return say("请输入清空");
      busy(true);
      try {
        await purge(
          rows.filter((x) =>
            (modal === "清空回收站" ? list : picked).some((y) =>
              under(x, y.id, rows),
            ),
          ),
          rows,
        );
        S([]);
        M("");
        say("已彻底删除");
      } catch (e: any) {
        say(e.message);
      } finally {
        busy(false);
        refresh();
      }
      return;
    }
    if (modal === "链接导入") {
      busy(true);
      try {
        const url = new URL(v);
        if (!/^https?:$/.test(url.protocol)) throw Error();
        const res = await fetch(url, {
          credentials: "omit",
          signal: AbortSignal.timeout(30000),
        });
        if (
          !res.ok ||
          Number(res.headers.get("content-length")) > cfg.MAX_FILE_SIZE
        )
          throw Error();
        await upload([
          new File(
            [await res.blob()],
            decodeURIComponent(url.pathname.split("/").pop() || "下载文件"),
            { type: res.headers.get("content-type") || "" },
          ),
        ]);
      } catch {
        say("导入失败，请检查文件大小、地址和跨域访问权限");
      } finally {
        busy(false);
      }
      return;
    }
    if (!valid(v)) return say("请输入有效名称，不能包含路径符号");
    if (modal === "重命名") {
      if (unique(v, one.parent, rows, one.id) !== v) return say("该名称已存在");
      return update([{ ...one, name: v, updated: Date.now() }]);
    }
    if (modal === "新建文档")
      return upload([
        new File([doc], /\.(md|txt)$/i.test(v) ? v : v + ".txt", {
          type: "text/plain",
        }),
      ]);
    update([node(unique(v, folder, rows), folder)], "文件夹已创建");
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        modal ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)
      )
        return;
      const k = e.key.toLowerCase(),
        ctrl = e.ctrlKey || e.metaKey;
      if (preview) {
        if (k === " ") {
          e.preventDefault();
          V(null);
        }
        return;
      }
      if (
        (ctrl && ["k", "f", "a"].includes(k)) ||
        (!ctrl && k === "/")
      ) {
        e.preventDefault();
        if (ctrl && k === "a") S(list.map((x) => x.id));
        else search.current?.focus();
      } else if (k === "escape") {
        S([]);
        U("");
      } else if (k === "backspace" && current) go(root, current.parent || "");
      else if (ctrl && admin && k === "v" && clip.current && !bin) {
        transfer(
          clip.current.mode,
          live.filter((x) => clip.current!.ids.includes(x.id)),
          folder,
        );
        clip.current = null;
      } else if (one) {
        if (k === " " || k === "enter") {
          e.preventDefault();
          open(one);
        } else if (admin && !bin) {
          if (k === "f2" && sel.length === 1) act("重命名");
          if (k === "delete") act("删除");
          if (ctrl && ["x", "c"].includes(k)) {
            clip.current = { mode: k === "x" ? "移动到" : "复制到", ids: sel };
            say("在目标目录按 Ctrl + V 粘贴");
          }
        }
      }
    }
    function paste(e: ClipboardEvent) {
      if (!modal && e.clipboardData?.files.length)
        upload([...e.clipboardData.files]);
    }
    window.addEventListener("keydown", key);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("paste", paste);
    };
  });
  const nav = (arr: string[]) =>
    arr.map((n) => {
      const Icon = icons[n];
      return (
        <button
          key={n}
          className={page === n ? "active" : ""}
          onClick={() => go(n)}
        >
          <Icon />
          {n}
        </button>
      );
    });
  const transferCenter = () => (
    <TransferPanel
      tasks={tasks}
      running={running.current}
      paused={paused}
      canControl={admin}
      onPause={() => {
        held.current = !paused;
        pause(!paused);
        if (paused) resumeTus();
        else void pauseTus();
      }}
      onStop={() => {
        stopped.current = true;
        held.current = false;
        resumeTus();
        pause(false);
        say("当前文件结束后停止后续上传");
      }}
      onClear={() => {
        J({});
        retry.current = {};
      }}
      onRetry={(name) => {
        const file = retry.current[name];
        if (file) void upload([file]);
      }}
    />
  );
  const creates = (
    <>
      <button onClick={() => file.current?.click()}>
        <Upload />
        上传文件
      </button>
      <button onClick={() => dir.current?.click()}>
        <FolderOpen />
        上传文件夹
      </button>
      {["新建文件夹", "新建文档", "链接导入"].map((n, i) => {
        const I = [FolderPlus, FilePlus, Link][i];
        return (
          <button key={n} onClick={() => create(n)}>
            <I />
            {n}
          </button>
        );
      })}
    </>
  );
  const options = actions.map((a) => (
    <button
      key={a}
      className={a.includes("删除") ? "red" : ""}
      onClick={() => act(a)}
    >
      {a}
    </button>
  ));
  const inputProps = {
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => A(e.target.value),
    autoFocus: true,
  };
  function marquee(e: React.MouseEvent<HTMLDivElement>) {
    if (e.button || e.currentTarget !== e.target) return;
    const area = e.currentTarget,
      x = e.clientX,
      y = e.clientY + area.scrollTop;
    let moved = false;
    const move = (v: MouseEvent) => {
      const bounds = area.getBoundingClientRect();
      if (v.clientY > bounds.bottom - 24) area.scrollTop += 14;
      else if (v.clientY < bounds.top + 24) area.scrollTop -= 14;
      const left = Math.min(x, v.clientX),
        right = Math.max(x, v.clientX),
        top = Math.min(y - area.scrollTop, v.clientY),
        bottom = Math.max(y - area.scrollTop, v.clientY);
      if (right - left + bottom - top < 5) return;
      moved = true;
      box({ left, top, width: right - left, height: bottom - top });
      const ids = Array.from(area.querySelectorAll<HTMLElement>(".item"))
        .filter((el) => {
          const b = el.getBoundingClientRect();
          return (
            b.top < bottom && b.bottom > top && b.left < right && b.right > left
          );
        })
        .map((el) => el.dataset.id!);
      S(ids);
    };
    const up = () => {
      if (moved)
        area.addEventListener("click", (ev) => ev.stopPropagation(), {
          capture: true,
          once: true,
        });
      box(null);
      window.removeEventListener("mousemove", move);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up, { once: true });
  }
  return (
    <div
      className="space"
      style={
        {
          "--accent": accent,
          "--row":
            density === "标准" ? "46px" : density === "紧凑" ? "37px" : "54px",
        } as React.CSSProperties
      }
      onClick={() => U("")}
      onDragOver={(e) => {
        e.preventDefault();
        if (admin && e.dataTransfer.types.includes("Files")) W(true);
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) W(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        W(false);
        try {
          const es = Array.from(e.dataTransfer.items)
            .map((i) => i.webkitGetAsEntry())
            .filter(Boolean);
          upload(
            es.length
              ? (await Promise.all(es.map(readEntry))).flat()
              : [...e.dataTransfer.files],
          );
        } catch {
          say("读取拖入文件失败");
        }
      }}
    >
      <header>
        <button
          className="hamb"
          aria-label={mobile ? "关闭导航" : "打开导航"}
          aria-expanded={mobile}
          onClick={() => B(!mobile)}
        >
          <Menu />
        </button>
        {logo}
        <div className="search">
          <Search />
          <input
            ref={search}
            type="search"
            aria-label="搜索文件、路径或备注"
            value={q}
            placeholder="搜索文件、路径或备注"
            onChange={(e) => {
              Q(e.target.value);
              S([]);
            }}
          />
          {q ? (
            <button aria-label="清除搜索" onClick={() => Q("")}>
              <X />
            </button>
          ) : (
            <kbd>Ctrl K · /</kbd>
          )}
        </div>
        <button title="刷新" aria-label="刷新文件列表" onClick={() => refresh()}>
          <RefreshCw className={loading ? "animate-spin" : ""} />
        </button>
        {(admin || uploadMode) && (
          <button title="传输中心" aria-label="打开传输中心" onClick={() => go("传输中心")}>
            <ArrowDownUp />
          </button>
        )}
        {tools}
        <button title="偏好设置" onClick={() => M("设置")}>
          <Settings />
        </button>
        <button title="锁定云盘" onClick={() => location.reload()}>
          <LogOut />
        </button>
      </header>
      {mobile && <div className="scrim" onClick={() => B(false)} />}
      <aside className={mobile ? "show" : ""}>
        <strong>
          {admin ? "管理员" : uploadMode ? "访客上传" : shareMode ? "限时访问" : "访客"}
          <small
            className={cloud ? "space-mode cloud" : "space-mode local"}
            role="status"
            aria-label={cloud ? "已连接云端空间" : "本机空间，文件不会同步到云端"}
          >
            {cloud ? <Cloud /> : <Monitor />}
            {cloud ? "云端空间" : "本机空间"}
          </small>
        </strong>
        {uploadMode ? (
          <div className="side-nav" aria-label="上传工作区">
            {nav(["上传文件", "传输中心"])}
          </div>
        ) : (
          <>
            {nav(admin ? [root, "最近使用", "我的收藏"] : [root, "最近使用"])}
            <hr />
            {nav(["图片", "视频", "文档", "音频", "压缩包", "其他"])}
            {admin && (
              <>
                <hr />
                {nav(["隐藏文件", "保险箱", "传输中心", "访客文件"])}
                {nav([trash])}
                <button className="capacity" onClick={() => go("空间清理")}>
                  <span>
                    <HardDrive />
                    空间清理
                  </span>
                  <progress max={cfg.DEFAULT_QUOTA} value={used} />
                  <small>
                    {size(used)} / {size(cfg.DEFAULT_QUOTA)}
                  </small>
                </button>
              </>
            )}
          </>
        )}
      </aside>
      <main className="panel">
        {shareMode && (
          <div className="share-access-banner">
            <Lock />
            <span>
              <strong>限时访问空间</strong>
              <small>
                仅访问管理员选定的文件；不会自动加载图片预览，每个文件下载计 1 次，额度用尽或到期后失效。
              </small>
            </span>
          </div>
        )}
        {[root, "最近使用", "我的收藏"].includes(page) && !folder && !searchTerm && (
          <section className="repo-overview" aria-label="云盘概览">
            <div className="repo-heading">
              <div className="repo-mark">
                <Cloud />
              </div>
              <div className="min-w-0">
                <div className="repo-title">
                  Pan <span className="repo-badge">私有文件空间</span>
                </div>
                <p className="repo-description">
                  你的文件工作区 · 预览、整理并安全分享
                </p>
              </div>
              <span
                role="status"
                className={`repo-connection ${connectionClass}`}
              >
                <i />
                {connectionLabel}
              </span>
            </div>
            <div className="repo-stats">
              <span>
                <FileIcon />
                {live.filter((x) => !x.folder).length} 个文件
              </span>
              <span>
                <Folder />
                {live.filter((x) => x.folder).length} 个文件夹
              </span>
              <span>
                <HardDrive />
                {size(used)} / {size(cfg.DEFAULT_QUOTA)}
              </span>
            </div>
            <nav className="repo-tabs" aria-label="云盘视图">
              <button
                aria-current={page === root ? "page" : undefined}
                className={page === root ? "active" : ""}
                onClick={() => go(root)}
              >
                <Folder />文件
              </button>
              <button
                aria-current={page === "最近使用" ? "page" : undefined}
                className={page === "最近使用" ? "active" : ""}
                onClick={() => go("最近使用")}
              >
                <Clock />最近使用
              </button>
              {admin && (
                <button
                  aria-current={page === "我的收藏" ? "page" : undefined}
                  className={page === "我的收藏" ? "active" : ""}
                  onClick={() => go("我的收藏")}
                >
                  <Star />收藏
                </button>
              )}
            </nav>
          </section>
        )}
        {admin && page === "访客文件" && <UploadKeyPanel />}
        {uploadMode ? (
          page === "传输中心" ? (
            <section className="workspace-page">
              <div className="workspace-page-heading">
                <ArrowDownUp />
                <div><h1>传输中心</h1><p>查看上传状态；失败的文件可以安全重试。</p></div>
              </div>
              {transferCenter()}
            </section>
          ) : (
            <section className="guest-upload-page">
              <div className="guest-upload-heading">
                <span><Upload /></span>
                <div><h1>提交文件</h1><p>文件将安全上传至管理员的“访客文件”目录。此 Key 只允许上传，不能查看或下载云盘内容。</p></div>
              </div>
              <div className="guest-upload-drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); upload([...event.dataTransfer.files]); }}>
                <Upload />
                <strong>将文件拖放到这里</strong>
                <span>单个文件最大 {size(cfg.MAX_FILE_SIZE)}；可一次选择多个文件</span>
                <button className="primary" onClick={() => file.current?.click()}>选择文件</button>
              </div>
            </section>
          )
        ) : admin && page === "保险箱" ? (
          <section className="workspace-page">
            <div className="workspace-page-heading"><Lock /><div><h1>保险箱</h1><p>文件名与内容在本机加密，使用上传时设置的密码解锁。</p></div></div>
            <VaultPanel rows={rows} refresh={() => refresh()} remove={(x) => act("删除", [x])} />
          </section>
        ) : admin && page === "传输中心" ? (
          <section className="workspace-page">
            <div className="workspace-page-heading"><ArrowDownUp /><div><h1>传输中心</h1><p>查看上传状态；失败的文件可以安全重试。</p></div></div>
            {transferCenter()}
          </section>
        ) : (
          <>
        <div className="bar">
          {picked.length ? (
            <>
              <button onClick={() => S([])}>
                <X />
                已选 {picked.length} 项
              </button>
              <button
                className="secondary"
                onClick={() => act(bin ? "还原" : "下载")}
              >
                {bin ? <Undo2 /> : <Download />}
                {bin ? "还原" : "下载"}
              </button>
              {admin && (
                <>
                  <button
                    className="red"
                    onClick={() => act(bin ? "彻底删除" : "删除")}
                  >
                    <Trash2 />
                    删除
                  </button>
                  <div className="relative">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        U(menu ? "" : "actions");
                      }}
                    >
                      <Ellipsis />
                    </button>
                    {menu === "actions" && (
                      <div className="popup">{options}</div>
                    )}
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div className="crumb">
                {searchTerm ? (
                  "搜索结果"
                ) : current ? (
                  <>
                    <button onClick={() => go(root)}>全部文件</button>
                    {path(current, rows).map((x) => (
                      <span key={x.id}>
                        <ChevronRight />
                        <button onClick={() => go(root, x.id)}>{x.name}</button>
                      </span>
                    ))}
                  </>
                ) : (
                  page
                )}
              </div>
              <small>{list.length} 项</small>
              <div className="flex ml-auto gap-1">
                {admin && !bin && (
                  <>
                    <button
                      title="新建文件夹"
                      onClick={() => create("新建文件夹")}
                    >
                      <FolderPlus />
                    </button>
                    <div className="relative">
                      <button
                        className="primary"
                        onClick={(e) => {
                          e.stopPropagation();
                          U(menu ? "" : "new");
                        }}
                      >
                        <Upload />
                        上传
                        <ChevronDown />
                      </button>
                      {menu === "new" && (
                        <div className="popup right-0">{creates}</div>
                      )}
                    </div>
                  </>
                )}
                {bin && admin && list.length > 0 && (
                  <button className="red" onClick={() => create("清空回收站")}>
                    清空回收站
                  </button>
                )}
                <button
                  className="secondary sort-button"
                  aria-label={`当前按${sort}排序，点击切换`}
                  title={`当前按${sort}排序，点击切换`}
                  onClick={() => {
                    const n =
                      sort === "名称"
                        ? "修改时间"
                        : sort === "修改时间"
                          ? "大小"
                          : "名称";
                    order(n);
                    say("按" + n + "排序");
                  }}
                >
                  <ArrowUpDown />
                  <span>排序：{sort}</span>
                </button>
                <button
                  title="切换视图"
                  aria-label={grid ? "切换到列表视图" : "切换到网格视图"}
                  onClick={() => {
                    localStorage.grid = String(!grid);
                    G(!grid);
                  }}
                >
                  {grid ? <List /> : <Grid2X2 />}
                </button>
              </div>
            </>
          )}
        </div>
        {!loading && <div className="file-summary"><span aria-live="polite">{list.length} 项 · 文件合计 {size(list.reduce((n,x)=>n+(x.folder?0:x.size),0))}</span><button onClick={()=>setReverse(!reverse)} aria-pressed={reverse}>{reverse?'↑ 恢复排序':'↓ 反转排序'}</button></div>}
        {page === "空间清理" && !searchTerm && (
          <div className="cleanup">
            {["全部", "大于 10 MB", "重复副本"].map((n) => (
              <button
                key={n}
                className={clean === n ? "active" : ""}
                onClick={() => {
                  filter(n);
                  S([]);
                }}
              >
                {n}
              </button>
            ))}
            {clean === "重复副本" && copies.length > 0 && (
              <button className="secondary" onClick={() => act("删除", copies)}>
                每组仅保留一份
              </button>
            )}
            <small>同内容副本共享存储</small>
          </div>
        )}
        <div className="tablehead row">
          <input
            type="checkbox"
            aria-label="全选"
            checked={!!list.length && list.every((x) => sel.includes(x.id))}
            onChange={(e) => S(e.target.checked ? list.map((x) => x.id) : [])}
          />
          <button onClick={() => order("名称")}>文件名</button>
          <button onClick={() => order("大小")}>大小</button>
          <button onClick={() => order("修改时间")}>
            {bin ? "剩余保留时间" : "修改时间"}
          </button>
          <div />
        </div>
        {rect && <div className="marquee" style={rect} />}
        <div
          onMouseDown={marquee}
          className={"contentsArea " + (grid ? "tiles" : "")}
          onContextMenu={(e) => {
            if (admin && !bin) {
              e.preventDefault();
              K([e.clientX, e.clientY]);
              U("blank");
            }
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) S([]);
          }}
        >
          {list.map((x) => (
            <div
              key={x.id}
              data-id={x.id}
              draggable={admin && !bin}
              onDragStart={(e) => e.dataTransfer.setData("pan", x.id)}
              onDrop={(e) => {
                const id = e.dataTransfer.getData("pan");
                if (id && x.folder) {
                  e.stopPropagation();
                  e.preventDefault();
                  transfer(
                    "移动到",
                    sel.includes(id) ? picked : rows.filter((y) => y.id === id),
                    x.id,
                  );
                }
              }}
              className={
                "row item " +
                (clip.current?.mode === "移动到" &&
                clip.current.ids.includes(x.id)
                  ? "cut "
                  : "") +
                (sel.includes(x.id) ? "selected" : "")
              }
              onClick={(e) => choose(x, e.shiftKey)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!sel.includes(x.id)) S([x.id]);
                K([e.clientX, e.clientY]);
                U("ctx");
              }}
            >
              <input
                aria-label={"选择" + x.name}
                type="checkbox"
                checked={sel.includes(x.id)}
                readOnly
              />
              <button
                className="filename"
                title={x.name}
                onClick={(e) => {
                  e.stopPropagation();
                  if (bin || e.shiftKey || e.metaKey || e.ctrlKey)
                    choose(x, e.shiftKey);
                  else open(x);
                }}
              >
                <Thumb x={x} enabled={!shareMode}>
                  <Pic x={x} />
                </Thumb>
                <span>{searchTerm ? highlight(x.name, searchTerm) : x.name}</span>
                {x.star && <Star color="#e59b20" fill="#ffcf55" />}
                {x.hidden && <EyeOff />}
                {x.locked && <Lock />}
              </button>
              <small>{x.folder ? "文件夹" : size(x.size)}</small>
              <small>
                {bin && x.deleted
                  ? Math.max(
                      0,
                      Math.ceil(
                        (x.deleted + 2592000000 - Date.now()) / 86400000,
                      ),
                    ) + " 天"
                  : new Date(x.updated).toLocaleString("zh-CN", {
                      month: "2-digit",
                      day: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
              </small>
              <button
                title="更多操作"
                className="more"
                onClick={(e) => {
                  e.stopPropagation();
                  S([x.id]);
                  K([e.clientX, e.clientY]);
                  U("ctx");
                }}
              >
                <Ellipsis />
              </button>
            </div>
          ))}
          {!list.length && (
            <div className="empty">
              <FolderOpen />
              <h2>
                {loading
                  ? "正在读取文件"
                  : searchTerm
                    ? "没有匹配的文件"
                    : bin
                      ? "回收站是空的"
                      : page === root
                        ? "还没有文件"
                        : "暂无内容"}
              </h2>
              {!loading && searchTerm && (
                <>
                  <p>可按文件名、完整目录路径或备注搜索。</p>
                  <button
                    className="secondary empty-search-action"
                    onClick={() => Q("")}
                  >
                    清除搜索
                  </button>
                </>
              )}
              {!loading && admin && page === root && !searchTerm && (
                <>
                  <p>将文件拖到此处，或从设备上传</p>
                  <button
                    className="primary"
                    onClick={() => file.current?.click()}
                  >
                    <Plus />
                    选择文件
                  </button>
                </>
              )}
            </div>
          )}
        </div>
          </>
        )}
      </main>
      {["ctx", "blank"].includes(menu) && (
        <div
          className="popup fixedmenu"
          style={{
            left: Math.max(8, Math.min(context[0], innerWidth - 168)),
            top: Math.max(8, Math.min(context[1], innerHeight - 424)),
          }}
        >
          {menu === "ctx" ? options : creates}
        </div>
      )}
      <input
        hidden
        ref={file}
        type="file"
        multiple
        onChange={(e) => {
          upload([...(e.target.files || [])]);
          e.target.value = "";
        }}
      />
      <input
        hidden
        ref={dir}
        type="file"
        multiple
        {...{ webkitdirectory: "" }}
        onChange={(e) => {
          upload([...(e.target.files || [])]);
          e.target.value = "";
        }}
      />
      {drag && (
        <div className="drop">松开即可上传到{current?.name || root}</div>
      )}
      {preview && (
        <Preview
          key={preview.id}
          x={preview}
          close={() => V(null)}
          step={(n) => {
            const files = list.filter((x) => !x.folder);
            if (files.length) {
              const currentIndex = files.findIndex((x) => x.id === preview.id);
              V(
                files[
                  currentIndex < 0
                    ? 0
                    : (currentIndex + files.length + n) % files.length
                ],
              );
            }
          }}
          edit={
            admin && !preview.locked
              ? (f) => {
                  V(null);
                  upload([f], preview);
                }
              : undefined
          }
        />
      )}
      {modal && (
        <Modal
          title={modal}
          close={() => M("")}
        >
          {modal === "批量重命名" ? (
            <Batch
              items={picked}
              submit={(changes) => {
                const other = rows.filter((x) => !sel.includes(x.id));
                if (
                  changes.some(
                    (x) =>
                      !valid(x.name) ||
                      unique(x.name, x.parent, [...other, ...changes], x.id) !==
                        x.name,
                  )
                )
                  return say("名称无效或重复，请调整");
                update(changes, "已批量修改名称");
              }}
            />
          ) : modal === "设置" ? (
            <div className="prose">
              <b>主题色</b>
              <div className="flex gap-3 my-3">
                {["#2464ee", "#7042db", "#008578", "#c75608"].map((c) => (
                  <button
                    key={c}
                    aria-label={c}
                    style={{ background: c, color: "white", width: 36 }}
                    onClick={() => {
                      localStorage.accent = c;
                      C(c);
                    }}
                  >
                    {accent === c && <Check />}
                  </button>
                ))}
              </div>
              <b>列表密度</b>
              <div className="flex gap-3 my-3">
                {["舒适", "标准", "紧凑"].map((d) => (
                  <button
                    key={d}
                    className={density === d ? "primary" : "secondary"}
                    onClick={() => {
                      localStorage.density = d;
                      Y(d);
                    }}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <p>
                {cloud
                  ? "已连接私有云盘"
                  : "仅保存在此浏览器，清除站点数据将丢失文件。本机模式不是安全隔离环境。"}
              </p>
              <p>GitHub Pages 同账号站点共享浏览器存储，建议使用独立域名。</p>
              {admin && (
                <button
                  className="secondary"
                  onClick={() =>
                    download(
                      new Blob([JSON.stringify(rows, null, 2)]),
                      "云盘清单.json",
                    )
                  }
                >
                  导出文件清单
                </button>
              )}
            </div>
          ) : modal === "创建限时分享" ? (
            <SharePanel ids={picked.map((item) => item.id)} />
          ) : (
            <form
              className="prose"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              {modal === "移动到" || modal === "复制到" ? (
                <select value={target} onChange={(e) => H(e.target.value)}>
                  <option value="">全部文件</option>
                  {live
                    .filter(
                      (x) =>
                        x.folder && !picked.some((y) => under(x, y.id, live)),
                    )
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {path(x, live)
                          .map((y) => y.name)
                          .join(" / ")}
                      </option>
                    ))}
                </select>
              ) : modal === "彻底删除" ? (
                <p>将永久删除选中的 {picked.length} 项及其内容，无法恢复。</p>
              ) : (
                <>
                  {modal === "清空回收站" && (
                    <p>所有回收站文件将永久删除。请输入“清空”确认。</p>
                  )}
                  {modal === "详情与备注" && one && (
                    <>
                      <p>
                        {path(one, rows)
                          .map((y) => y.name)
                          .join(" / ")}
                      </p>
                      <p>
                        {kind(one)}，
                        {size(
                          one.folder
                            ? live
                                .filter((x) => under(x, one.id, live))
                                .reduce((s, x) => s + x.size, 0)
                            : one.size,
                        )}
                      </p>
                      <p>{one.hash}</p>
                    </>
                  )}
                  <input
                    {...inputProps}
                    onFocus={(e) =>
                      e.target.setSelectionRange(
                        0,
                        modal === "重命名" && value.lastIndexOf(".") > 0
                          ? value.lastIndexOf(".")
                          : value.length,
                      )
                    }
                    placeholder={
                      modal === "链接导入"
                        ? "https://"
                        : modal === "详情与备注"
                          ? "添加备注"
                          : "请输入内容"
                    }
                  />
                  {modal === "新建文档" && (
                    <textarea
                      value={doc}
                      onChange={(e) => D(e.target.value)}
                      placeholder="输入正文"
                    />
                  )}
                </>
              )}
              <div className="flex gap-2 mt-5 justify-end">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => M("")}
                >
                  取消
                </button>
                <button className="primary" disabled={pending}>
                  {pending ? "处理中" : "确认"}
                </button>
              </div>
            </form>
          )}
          {toast && (
            <p role="status" className="mt-3">
              {toast}
            </p>
          )}
        </Modal>
      )}
      {conflict && (
        <Modal title="已有同名文件" close={() => conflict.done(null)}>
          <div className="prose">
            <p>
              当前位置已有 {conflict.names.length} 个同名文件：
              {conflict.names.slice(0, 5).join("、")}
              {conflict.names.length > 5 ? " 等" : ""}
            </p>
            <p>选择会应用于本次全部同名文件。替换时，旧文件会在新文件上传成功后移入回收站。</p>
            <div className="flex flex-wrap gap-2 mt-5 justify-end">
              <button className="secondary" onClick={() => conflict.done(null)}>
                取消上传
              </button>
              <button className="secondary" onClick={() => conflict.done("skip")}>
                跳过
              </button>
              <button className="secondary" onClick={() => conflict.done("replace")}>
                替换
              </button>
              <button className="primary" onClick={() => conflict.done("keep")}>
                保留两份
              </button>
            </div>
          </div>
        </Modal>
      )}
      {toast && !modal && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="toast"
        >
          {toast}
          {!!undo.current.length && (
            <button onClick={() => update(undo.current, "已撤销")}>撤销</button>
          )}
          <button onClick={() => T("")}>
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
