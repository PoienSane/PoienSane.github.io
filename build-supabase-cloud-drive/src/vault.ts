import { blob, download, node, put, type Item, uid } from "./drive";
const encoder = new TextEncoder();
const magic = encoder.encode("PAN1");
async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const raw = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
/** Separate random salt and nonce for each file. Names and content share one authenticated envelope. */
export async function seal(
  file: File,
  password: string,
  items: Item[],
  progress: (n: number) => void,
) {
  if (password.length < 8) throw Error("保险箱密码至少 8 位");
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt);
  const bytes = await new Blob([
    encoder.encode(file.name),
    new Uint8Array(1),
    file,
  ]).arrayBuffer();
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    bytes,
  );
  const name = uid() + ".panvault";
  return put(
    new File([magic, salt, iv, encrypted], name),
    { ...node(name, null, false), note: "pan-vault-v1", hidden: true },
    items,
    progress,
  );
}
export async function unseal(item: Item, password: string) {
  const bytes = new Uint8Array(await (await blob(item)).arrayBuffer());
  if (!magic.every((v, i) => bytes[i] === v)) throw Error("文件头无效");
  const key = await derive(password, bytes.slice(4, 20));
  try {
    const raw = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes.slice(20, 32) },
        key,
        bytes.slice(32),
      ),
    );
    const i = raw.indexOf(0);
    download(
      new Blob([raw.slice(i + 1)]),
      new TextDecoder().decode(raw.slice(0, i)),
    );
  } catch {
    throw Error("密码不正确或文件已损坏");
  }
}
export const vault = (x: Item) =>
  x.hidden && x.note === "pan-vault-v1" && x.name.endsWith(".panvault");
