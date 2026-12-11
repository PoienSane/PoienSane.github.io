// 把 Stockfish 19 (lite, single-thread, NNUE) 的 JS + WASM 全部内联进页面，
// 运行时通过 Blob URL 启动 Web Worker —— 无需任何外部文件或特殊响应头，
// 即使从 file:// 打开也能工作（wasm 用 data: URL 提供，避免跨源 Blob 限制）。
import sfSource from "./sf.js.txt?raw";
import wasmB64 from "./sf.wasm.b64.txt?raw";

const PATTERN = "self.location.hash.substr(1)";

let cachedSource: { src: string; hash: string } | null = null;
export async function createStockfishWorker(): Promise<Worker> {
  if (!cachedSource) {
    const dataUrl = "data:application/wasm;base64," + wasmB64.trim();
    let src = sfSource;
    let hash = "";
    if (src.includes(PATTERN)) {
      src = src.replace(PATTERN, () => JSON.stringify(encodeURIComponent(dataUrl)));
    } else {
      hash = "#" + encodeURIComponent(dataUrl);
    }
    cachedSource = { src, hash };
  }
  const { src, hash } = cachedSource;
  const jsUrl = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
  try {
    const worker = new Worker(jsUrl + hash);
    const release = () => URL.revokeObjectURL(jsUrl);
    worker.addEventListener("message", release, { once: true });
    worker.addEventListener("error", release, { once: true });
    return worker;
  } catch (err) { URL.revokeObjectURL(jsUrl); throw err; }
}
