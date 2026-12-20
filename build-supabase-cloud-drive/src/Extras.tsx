import { useEffect, useState, useRef, type ReactNode } from "react";
import { blob, kind, type Item } from "./drive";
/** Resolve previews only as an image approaches the viewport. */
export function Thumb({
  x,
  children,
  enabled = true,
}: {
  x: Item;
  children: ReactNode;
  enabled?: boolean;
}) {
  const el = useRef<HTMLDivElement>(null),
    [url, change] = useState("");
  useEffect(() => {
    if (!enabled || !el.current || kind(x) !== "图片" || x.size > 12 * 1048576) return;
    let alive = true,
      src = "";
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        blob(x)
          .then(async (b) => {
            if (!alive) return;
            const bitmap = await createImageBitmap(b);
            const c = document.createElement("canvas"),
              scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
            c.width = bitmap.width * scale;
            c.height = bitmap.height * scale;
            c.getContext("2d")?.drawImage(bitmap, 0, 0, c.width, c.height);
            bitmap.close();
            c.toBlob((t) => {
              if (t && alive) {
                src = URL.createObjectURL(t);
                change(src);
              }
            }, "image/webp");
          })
          .catch(() => {});
      },
      { rootMargin: "80px" },
    );
    observer.observe(el.current);
    return () => {
      alive = false;
      observer.disconnect();
      URL.revokeObjectURL(src);
    };
  }, [enabled, x.hash]);
  return (
    <div className="shrink-0" ref={el}>
      {url ? <img className="thumb" alt="" src={url} /> : children}
    </div>
  );
}
export function Batch({
  items,
  submit,
}: {
  items: Item[];
  submit: (items: Item[]) => void;
}) {
  const [prefix, a] = useState(""),
    [suffix, b] = useState(""),
    [find, c] = useState(""),
    [replace, d] = useState(""),
    [num, e] = useState(false);
  const next = items.map((x, i) => {
    const dot = x.folder ? -1 : x.name.lastIndexOf(".");
    const base = dot > 0 ? x.name.slice(0, dot) : x.name;
    return {
      ...x,
      name:
        prefix +
        (find ? base.split(find).join(replace) : base) +
        suffix +
        (num ? String(i + 1).padStart(2, "0") : "") +
        (dot > 0 ? x.name.slice(dot) : ""),
      updated: Date.now(),
    };
  });
  return (
    <div className="prose">
      <div className="grid grid-cols-2 gap-3 mb-4">
        <input placeholder="添加前缀" onChange={(v) => a(v.target.value)} />
        <input placeholder="添加后缀" onChange={(v) => b(v.target.value)} />
        <input placeholder="查找文字" onChange={(v) => c(v.target.value)} />
        <input placeholder="替换为" onChange={(v) => d(v.target.value)} />
      </div>
      <button className="secondary" onClick={() => e(!num)}>
        {num ? "移除序号" : "追加序号"}
      </button>
      <div className="batchpreview">
        {next.map((x) => (
          <div key={x.id}>{x.name}</div>
        ))}
      </div>
      <button className="primary" onClick={() => submit(next)}>
        确认修改 {next.length} 项
      </button>
    </div>
  );
}
