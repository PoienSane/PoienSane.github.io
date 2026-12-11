// 首屏不再内联 WASM；构建产物通过同源、带哈希的 URL 按需加载和缓存。
import sfSource from "./sf.js.txt?raw";
import wasmUrl from "./stockfish.wasm?url";

const PATTERN = "self.location.hash.substr(1)";

let cachedSource: { src: string; hash: string } | null = null;
export async function createStockfishWorker(): Promise<Worker> {
  if (!cachedSource) {
    const assetUrl = new URL(wasmUrl, window.location.href).href;
    let src = sfSource;
    let hash = "";
    if (src.includes(PATTERN)) {
      src = src.replace(PATTERN, () => JSON.stringify(encodeURIComponent(assetUrl)));
    } else {
      hash = "#" + encodeURIComponent(assetUrl);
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
