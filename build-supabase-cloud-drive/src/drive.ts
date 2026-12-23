import { createClient } from "@supabase/supabase-js";
import { get, set, del, values, createStore } from "idb-keyval";
import { Upload } from "tus-js-client";
export const cfg = {
  APP_NAME: "云盘",
  BUCKET: "pan",
  MAX_FILE_SIZE: 52428800,
  DEFAULT_QUOTA: 1073741824,
  ...(window as any).DRIVE,
};
export function errorText(error: unknown, fallback = "操作失败，请重试") {
  const text = error instanceof Error ? error.message : error;
  if (typeof text === "string" && text.trim()) {
    if (/abort|timed? ?out|signal timed out/i.test(`${error instanceof Error ? error.name : ""} ${text}`))
      return "网络请求超时，请检查连接后重试";
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === "object") return errorText(parsed, fallback);
      if (parsed === null || parsed === "{}") return fallback;
    } catch {
      // Keep ordinary server messages intact.
    }
    if (text.trim() !== "{}" && text.trim() !== "[object Object]") return text;
  }
  if (error && typeof error === "object") {
    const item = error as Record<string, unknown>;
    const diagnostic = `${item.message || ""} ${item.code || ""} ${item.details || ""}`;
    if (/row-level security|permission denied|not authorized|unauthorized/i.test(diagnostic))
      return "访问被拒绝：请确认 Key 未过期、额度仍有效，并确认云端已运行新版 setup.sql";
    for (const key of ["message", "error_description", "details", "hint"]) {
      if (typeof item[key] === "string" && item[key].trim())
        return errorText(item[key], fallback);
    }
    const status = item.status;
    if (status === 401 || status === 403 || /row-level security|permission denied/i.test(String(item.code || "")))
      return "访问被拒绝：请确认 Key 未过期、额度仍有效，并确认云端已运行新版 setup.sql";
  }
  return fallback;
}
export function validProject(url: string, key: string) {
  return (
    /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) &&
    /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
  );
}
export const configured = validProject(
  cfg.SUPABASE_URL,
  cfg.SUPABASE_PUBLISHABLE_KEY,
);
if (!configured) location.hash = "/setup";
export const UPLOAD_INBOX_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";
export type Item = {
  id: string;
  name: string;
  parent: string | null;
  folder: boolean;
  hash: string | null;
  size: number;
  mime: string;
  updated: number;
  deleted: number | null;
  hidden: boolean;
  star: boolean;
  note: string;
  locked: boolean;
};
/** 失效时间带上时区，避免跨时区接收者误读。 */
export const expiryText = (at: string) =>
  new Date(at).toLocaleString("zh-CN", {
    dateStyle: "medium",
    timeStyle: "short",
  }) +
  `（${new Intl.DateTimeFormat("zh-CN", { timeZoneName: "short" })
    .formatToParts(new Date(at))
    .find((p) => p.type === "timeZoneName")?.value}）`;
export const uid = () => crypto.randomUUID();
export function node(name: string, parent: string | null, folder = true): Item {
  return {
    id: uid(),
    name,
    parent,
    folder,
    hash: null,
    size: 0,
    mime: "",
    updated: Date.now(),
    deleted: null,
    hidden: false,
    star: false,
    note: "",
    locked: false,
  };
}
const db = createStore("pan-meta", "files");
const client = createClient(
  configured ? cfg.SUPABASE_URL : "https://not-configured.invalid",
  configured ? cfg.SUPABASE_PUBLISHABLE_KEY : "not-configured",
  {
    auth: { persistSession: false, detectSessionInUrl: false },
  },
);
const storage = client.storage.from(cfg.BUCKET);
let activeUploadKey = "";
let activeLimitedShare = false;
export let cloud = false;
let admin = false;
const hex = (x: ArrayBuffer) =>
  Array.from(new Uint8Array(x), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
const enc = new TextEncoder();
async function role(k: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(k),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const s = hex(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: enc.encode("pan-v1"),
        iterations: 210000,
        hash: "SHA-256",
      },
      key,
      256,
    ),
  );
  return s ===
    "e0a940dde8a57c602559d26c0ec7a49518f7942f23f4f0b984eb8a359f4f318b"
    ? "admin"
    : s === "8b994fa9971d5f4200fd56138aecee795dc57820d0c01f7a9eced621d16af4f7"
      ? "guest"
      : "";
}
export async function health() {
  if (!configured) throw Error("请先下载并替换 config.js");
  const { data, error } = await client.rpc("app_health");
  if (error) throw Error(error.message);
  if (data !== "pan-ready") throw Error("请在 Supabase SQL Editor 执行新版 setup.sql，配置私有存储、限时分享和访客上传");
  return true;
}
export async function unlock(k: string): Promise<boolean | "share" | "upload"> {
  let r = await role(k);
  const required = localStorage.cloudReady === "yes" || cfg.CLOUD_ONLY;
  try {
    cloud = await Promise.race([
      health(),
      new Promise<boolean>((_, reject) =>
        setTimeout(reject, required ? 8000 : 1800),
      ),
    ]);
    localStorage.cloudReady = "yes";
  } catch {
    if (required) throw Error("云端连接失败，请检查网络或配置");
    cloud = false;
  }
  if (cloud) {
    const auth = (await client.auth.getSession()).data.session
      ? { error: null }
      : await client.auth.signInAnonymously();
    if (auth.error) throw Error("请先在 Supabase 启用匿名访问");
    const { data, error } = await client.rpc("pan_unlock", { pass: k });
    if (error) throw Error(error.message);
    r = data;
  }
  if (r !== "admin" && r !== "guest" && r !== "share" && r !== "upload")
    throw Error("访问 Key 无效、已过期或额度已用尽；请核对完整字符后重试");
  admin = r === "admin";
  activeUploadKey = r === "upload" ? k : "";
  activeLimitedShare = r === "share";
  return r === "share" || r === "upload" ? r : admin;
}
const rowIndexes = new WeakMap<Item[], Map<string, Item>>();
function rowIndex(list: Item[]) {
  let index = rowIndexes.get(list);
  if (!index) {
    index = new Map(list.map((x) => [x.id, x]));
    rowIndexes.set(list, index);
  }
  return index;
}
export function under(f: Item, id: string, list: Item[]) {
  const index = rowIndex(list);
  let p: Item | undefined = f;
  const seen = new Set<string>();
  while (p && !seen.has(p.id)) {
    if (p.id === id) return true;
    seen.add(p.id);
    p = p.parent ? index.get(p.parent) : undefined;
  }
  return false;
}
export async function load(): Promise<Item[]> {
  if (cloud) {
    const rows: Item[] = [];
    for (let i = 0; ; i += 200) {
      const { data, error } = await client
        .from("pan_files")
        .select("*")
        .order("id")
        .range(i, i + 199);
      if (error) throw Error(error.message);
      rows.push(...data);
      if (data.length < 200) return rows;
    }
  }
  const rows = await values<Item>(db);
  if (admin) return rows;
  const index = rowIndex(rows);
  return rows.filter((x) => {
    const seen = new Set<string>();
    let item: Item | undefined = x;
    while (item && !seen.has(item.id)) {
      if (item.hidden || item.deleted) return false;
      seen.add(item.id);
      item = item.parent ? index.get(item.parent) : undefined;
    }
    return true;
  });
}
export async function createShare(fileIds: string[], hours: number, downloads: number) {
  if (!cloud || !admin) throw Error("只有云端管理员可以创建限时分享");
  const { data, error } = await client.rpc("pan_create_share", {
    file_ids: fileIds,
    valid_hours: hours,
    max_downloads: downloads,
  });
  if (error) throw Error(errorText(error, "创建限时访问 Key 失败"));
  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.access_key) throw Error("分享 key 创建失败");
  return result as { access_key: string; share_id: string; expires_at: string };
}
export async function createUploadKey(hours: number, maxFiles: number) {
  if (!cloud || !admin) throw Error("只有云端管理员可以创建访客上传 Key");
  const { data, error } = await client.rpc("pan_create_upload_key", {
    valid_hours: hours,
    max_files: maxFiles,
  });
  if (error) throw Error(errorText(error, "创建访客上传 Key 失败"));
  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.access_key || !result?.expires_at)
    throw Error("上传 Key 创建失败，请确认云端已更新访客上传 SQL");
  return result as { access_key: string; expires_at: string };
}
export async function uploadIncoming(
  file: File,
  progress: (percent: number) => void,
) {
  if (!cloud) throw Error("访客上传仅支持云端模式");
  if (file.size > cfg.MAX_FILE_SIZE)
    throw Error("每个上传文件不能超过 50 MiB");
  if (
    !file.name.trim() ||
    file.name.length > 240 ||
    /[\\/:*?\"<>|\x00-\x1f]/.test(file.name) ||
    [".", ".."].includes(file.name.trim())
  )
    throw Error("文件名无效，请重命名后重试");
  if (!activeUploadKey) throw Error("请重新输入有效的访客上传 Key");
  const hash = hex(
    await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
  );
  const requestDigest = hex(
    await crypto.subtle.digest(
      "SHA-256",
      enc.encode(`${activeUploadKey}:${hash}`),
    ),
  );
  const requestId = `${requestDigest.slice(0, 8)}-${requestDigest.slice(8, 12)}-5${requestDigest.slice(13, 16)}-8${requestDigest.slice(17, 20)}-${requestDigest.slice(20, 32)}`;
  const { error: reserveError } = await client.rpc("pan_reserve_upload", {
    object_path: hash,
    request_id: requestId,
  });
  if (reserveError) throw Error(errorText(reserveError, "无法预留上传额度"));
  progress(10);
  const { error: storageError } = await storage.upload(hash, file, {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (storageError && !/already exists|duplicate/i.test(storageError.message)) {
    await client.rpc("pan_cancel_upload", { request_id: requestId });
    throw Error(errorText(storageError, "文件上传失败，请检查网络后重试"));
  }
  progress(85);
  const { data, error } = await client.rpc("pan_register_upload", {
    object_path: hash,
    request_id: requestId,
    display_name: file.name,
    object_size: file.size,
    object_mime: file.type || "application/octet-stream",
  });
  if (error)
    throw Error(errorText(error, "云端登记失败；保留此上传任务并重试即可"));
  if (!data) throw Error("云端未确认收到文件，请在传输中心重试");
  progress(100);
  return data as string;
}
export async function save(files: Item[]) {
  if (!admin) throw Error("仅管理员可编辑");
  if (!files.length) return;
  if (cloud) {
    const { error } = await client.from("pan_files").upsert(files);
    if (error) throw Error(error.message);
  } else await Promise.all(files.map((x) => set(x.id, x, db)));
}
export async function purge(files: Item[], all: Item[]) {
  if (!admin) throw Error("仅管理员可删除");
  const ids = files.map((x) => x.id);
  if (cloud) {
    const { error } = await client.from("pan_files").delete().in("id", ids);
    if (error) throw Error(error.message);
  } else await Promise.all(ids.map((x) => del(x, db)));
  const unused = [
    ...new Set(
      files
        .map((x) => x.hash)
        .filter(
          (h): h is string =>
            !!h && !all.some((y) => y.hash === h && !ids.includes(y.id)),
        ),
    ),
  ];
  if (unused.length) {
    if (cloud) {
      const { error } = await storage.remove(unused);
      if (error) throw Error(error.message);
    } else await Promise.all(unused.map((x) => del(x)));
  }
}
export async function blob(x: Item): Promise<Blob> {
  if (!x.hash) throw Error("没有文件内容");
  if (!cloud) {
    const b = await get(x.hash);
    if (!b) throw Error("本机文件不存在");
    return b;
  }
  if (!/^[a-f0-9]{64}$/i.test(x.hash)) throw Error("文件云端标识无效，无法下载");
  let reserved = false;
  if (activeLimitedShare) {
    const { data: authorized, error: authError } = await client.rpc(
      "pan_authorize_download",
      { object_path: x.hash },
    );
    if (authError) throw Error(errorText(authError, "分享 Key 无法授权此文件下载"));
    if (!authorized) throw Error("分享 Key 无法授权此文件下载，请重新登录后重试");
    reserved = true;
  }
  try {
    const { data, error } = await storage.download(x.hash);
    if (error)
      throw Error(errorText(error, "下载失败，请确认分享 Key 未过期且仍有额度"));
    if (!(data instanceof Blob)) throw Error("云端未返回有效文件内容，请稍后重试");
    if (x.size > 0 && data.size !== x.size)
      throw Error("下载内容不完整，请检查网络后重试；本次未保存文件");
    return data;
  } finally {
    if (reserved) {
      try {
        await client.rpc("pan_finish_download", { object_path: x.hash });
      } catch {
        // The database authorization expires automatically after five minutes.
      }
    }
  }
}
let currentTask: Upload | null = null;
export async function pauseTus() {
  if (currentTask) await currentTask.abort(false);
}
export function resumeTus() {
  currentTask?.start();
}
export function subscribe(cb: () => void) {
  if (!cloud || !admin) return () => {};
  let id = 0;
  const channel = client
    .channel("pan-files")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "pan_files" },
      () => {
        clearTimeout(id);
        id = window.setTimeout(cb, 500);
      },
    )
    .subscribe();
  return () => {
    clearTimeout(id);
    void client.removeChannel(channel);
  };
}
export async function put(
  file: File,
  item: Item,
  rows: Item[],
  progress: (n: number) => void,
) {
  if (!admin) throw Error("无编辑权限");
  if (file.size > cfg.MAX_FILE_SIZE) throw Error("文件超过单个上传限制");
  const hash = hex(
    await crypto.subtle.digest("SHA-256", await file.arrayBuffer()),
  );
  progress(10);
  const used = new Map(rows.map((x) => [x.hash, x.size]));
  if (!used.has(hash)) {
    if (
      [...used.values()].reduce((s, n) => s + n, 0) + file.size >
      cfg.DEFAULT_QUOTA
    )
      throw Error("空间不足，请先清理文件");
    if (!cloud) await set(hash, file);
    else if (file.size <= 6291456) {
      const { error } = await storage.upload(hash, file);
      if (error && !/already exists|duplicate/i.test(error.message))
        throw Error(error.message);
    } else {
      const { data } = await client.auth.getSession();
      await new Promise<void>((resolve, reject) => {
        const task = new Upload(file, {
          endpoint: cfg.SUPABASE_URL + "/storage/v1/upload/resumable",
          headers: {
            authorization: "Bearer " + data.session?.access_token,
            apikey: cfg.SUPABASE_PUBLISHABLE_KEY,
          },
          metadata: {
            bucketName: cfg.BUCKET,
            objectName: hash,
            contentType: file.type || "application/octet-stream",
            cacheControl: "3600",
          },
          chunkSize: 6291456,
          retryDelays: [0, 1000, 3000, 5000, 10000],
          uploadDataDuringCreation: true,
          removeFingerprintOnSuccess: true,
          onProgress: (a, b) => progress(Math.floor(10 + (85 * a) / b)),
          onSuccess: () => {
            currentTask = null;
            resolve();
          },
          onError: (e) => {
            currentTask = null;
            reject(e);
          },
        });
        currentTask = task;
        task
          .findPreviousUploads()
          .then((prev) => {
            const match = prev.find((v) => v.metadata?.objectName === hash);
            if (match) task.resumeFromPreviousUpload(match);
            task.start();
          })
          .catch(reject);
      });
    }
  }
  const row = {
    ...item,
    folder: false,
    size: file.size,
    mime: file.type,
    hash,
    updated: Date.now(),
  };
  await save([row]);
  progress(100);
  return row;
}
export function download(b: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = name;
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export const size = (n: number) =>
  n >= 1073741824
    ? (n / 1073741824).toFixed(1) + " GB"
    : n >= 1048576
      ? (n / 1048576).toFixed(1) + " MB"
      : n >= 1024
        ? (n / 1024).toFixed(1) + " KB"
        : n + " B";
export function kind(x: Item) {
  if (x.folder) return "文件夹";
  const e = x.name.split(".").pop()?.toLowerCase() || "";
  return (
    Object.entries({
      图片: "png jpg jpeg webp avif gif bmp",
      视频: "mp4 webm mov m4v mkv",
      音频: "mp3 wav ogg m4a flac",
      文档: "pdf txt md doc docx xls xlsx ppt pptx csv json xml html svg js css ts py",
      压缩包: "zip rar gz 7z tar",
    }).find(([, v]) => v.split(" ").includes(e))?.[0] || "其他"
  );
}
