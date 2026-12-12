"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const NAV = [
  { href: "/", label: "题库", icon: "▤" },
  { href: "/paper", label: "组卷", icon: "▧" },
  { href: "/wrong", label: "错题本", icon: "◈" },
  { href: "/stats", label: "数据", icon: "▥" },
];
const THEMES = [
  ["light", "浅色", "☀"],
  ["dark", "深色", "☾"],
  ["sepia", "护眼", "◐"],
] as const;
const SHORTCUTS: [string, string][] = [
  ["R", "随机下一题（按当前筛选）"],
  ["J / K", "下一题 / 上一题"],
  ["Space", "展开或收起答案"],
  ["F / M", "收藏 / 标记掌握"],
  ["1-4 · A-D", "选择题作答"],
  ["?", "打开这个面板"],
  ["Esc", "关闭弹层"],
];

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [theme, setTheme] = useState("light");
  const [fs, setFs] = useState(15.5);
  const [appearanceReady, setAppearanceReady] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const t = localStorage.getItem("pb.theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const f = Number(localStorage.getItem("pb.fs") || 15.5);
    setTheme(["light", "dark", "sepia"].includes(t) ? t : "light");
    setFs(Number.isFinite(f) ? Math.min(20, Math.max(13, f)) : 15.5);
    setAppearanceReady(true);
  }, []);
  useEffect(() => {
    // 初始化前不得将默认值写回，否则首次挂载（尤其严格模式）会覆盖已保存的设置。
    if (!appearanceReady) return;
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.setProperty("--fs", fs + "px");
    localStorage.setItem("pb.theme", theme);
    localStorage.setItem("pb.fs", String(fs));
  }, [theme, fs, appearanceReady]);

  // A failed request is not proof that the image was never imported. Keep the
  // original element and address so the exact same image can be retried.
  useEffect(() => {
    const failures = new WeakMap<HTMLImageElement, HTMLElement>();
    const onErr = (e: Event) => {
      const img = e.target as HTMLImageElement | null;
      if (!img || img.tagName !== "IMG" || !img.closest(".qc") || failures.has(img)) return;
      const ph = document.createElement("span");
      ph.className = "img-load-error";
      ph.setAttribute("role", "status");
      const text = document.createElement("span"); text.textContent = "题图加载失败";
      const retry = document.createElement("button"); retry.type = "button"; retry.textContent = "重试";
      retry.addEventListener("click", () => {
        const url = new URL(img.currentSrc || img.src, location.href);
        if (url.origin !== location.origin || !url.pathname.startsWith("/physic/img/")) return;
        url.searchParams.set("retry", String(Date.now()));
        failures.delete(img); ph.remove(); img.style.removeProperty("display");
        img.loading = "eager"; img.src = url.toString();
      });
      ph.append(text, retry); img.style.display = "none"; img.after(ph); failures.set(img, ph);
    };
    const onLoad = (e: Event) => {
      const img = e.target as HTMLImageElement | null;
      if (!img || img.tagName !== "IMG" || !failures.has(img)) return;
      failures.get(img)?.remove(); failures.delete(img); img.style.removeProperty("display");
    };
    document.addEventListener("error", onErr, true);
    document.addEventListener("load", onLoad, true);
    return () => { document.removeEventListener("error", onErr, true); document.removeEventListener("load", onLoad, true); };
  }, []);

  useEffect(() => {
    const click = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "IMG" && el.closest(".qc") && !el.closest(".sheet")) setZoom((el as HTMLImageElement).src);
    };
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.key === "Escape") { setZoom(null); setHelp(false); }
      if (e.key === "?" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") setHelp((h) => !h);
    };
    document.addEventListener("click", click);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("click", click); document.removeEventListener("keydown", key); };
  }, []);

  // 切换页面时收起弹层，避免遮罩残留
  useEffect(() => { setZoom(null); setHelp(false); }, [path]);

  return (
    <>
      <header className="glass app-header noprint sticky top-0 z-40 border-b">
        <div className="app-header-inner mx-auto flex h-14 max-w-[1440px] items-center gap-2 px-4 sm:px-6">
          <Link href="/" className="mr-1 flex items-center gap-2.5" style={{ color: "var(--fg)" }}>
            <span
              className="grid h-[27px] w-[27px] shrink-0 place-items-center rounded-[9px] text-[12.5px] font-bold text-white"
              style={{
                background: "linear-gradient(145deg, color-mix(in srgb, var(--ac) 82%, #7cc0ff 18%), var(--ac))",
                boxShadow: "0 1px 2px color-mix(in srgb, var(--ac) 40%, transparent), inset 0 1px 0 rgba(255,255,255,.25)",
              }}
            >
              物
            </span>
            <span className="brand-copy hidden sm:flex"><strong>物理题库</strong><small>PHYSICS WORKSPACE</small></span>
          </Link>

          <nav className="flex min-w-0 items-center gap-0.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {NAV.map((n) => {
              const on = n.href === "/" ? path === "/" : path === n.href || path.startsWith(n.href + "/");
              return (
                <Link key={n.href} href={n.href} className={"navlink " + (on ? "act" : "")} aria-current={on ? "page" : undefined}>
                  <span className="nav-icon" aria-hidden>{n.icon}</span>{n.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <div className="seg hidden sm:flex" role="group" aria-label="正文字号">
              <button onClick={() => setFs((v) => Math.max(13, +(v - 0.5).toFixed(1)))} aria-label="减小字号" title="减小字号">A−</button>
              <button onClick={() => setFs((v) => Math.min(20, +(v + 0.5).toFixed(1)))} aria-label="增大字号" title="增大字号">A+</button>
            </div>
            <div className="seg max-sm:hidden" role="group" aria-label="主题">
              {THEMES.map(([k, label, icon]) => (
                <button
                  key={k}
                  className={theme === k ? "on" : ""}
                  onClick={() => setTheme(k)}
                  aria-pressed={theme === k}
                  title={label}
                  aria-label={label}
                >
                  <span aria-hidden>{icon}</span>
                  <span className="ml-1 hidden md:inline">{label}</span>
                </button>
              ))}
            </div>
            {/* 小屏：一个按钮循环切换主题，省掉三连按钮 */}
            <button
              className="btn sm sm:hidden"
              onClick={() => {
                const i = THEMES.findIndex(([k]) => k === theme);
                setTheme(THEMES[(i + 1) % THEMES.length][0]);
              }}
              aria-label="切换主题"
              title="切换主题"
            >
              <span aria-hidden>{THEMES.find(([k]) => k === theme)?.[2] ?? "☀"}</span>
            </button>
            <button className="btn sm" onClick={() => setHelp(true)} title="键盘快捷键 (?)" aria-label="键盘快捷键">
              ?
            </button>
          </div>
        </div>
      </header>

      <main className="app-main mx-auto max-w-[1440px] px-4 py-4 sm:px-6 sm:py-5">{children}</main>

      <footer className="noprint mx-auto max-w-[1440px] px-5 pb-8 pt-4 text-center text-[0.76rem] leading-relaxed" style={{ color: "var(--subtle)" }}>
        题目来源于公开试卷与题库网站（精英家教网），仅供学习交流，版权归原作者所有，每题均附原题链接。
        <span className="mx-2 opacity-40">·</span>
        <a href="/" className="hover:underline">← 返回站点导航</a>
      </footer>

      {zoom && (
        <div className="lightbox" onClick={() => setZoom(null)}>
          <img src={zoom} alt="题图放大预览" />
        </div>
      )}

      {help && (
        <div className="lightbox" onClick={() => setHelp(false)} style={{ cursor: "default" }}>
          <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="键盘快捷键">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-[1.05rem] font-semibold">键盘快捷键</h3>
                <p className="mt-1 text-[0.82rem]" style={{ color: "var(--mut)" }}>在列表和刷题模式里都可用，输入框内不触发。</p>
              </div>
              <button className="btn sm ghost" onClick={() => setHelp(false)} aria-label="关闭">✕</button>
            </div>
            <dl className="grid gap-2">
              {SHORTCUTS.map(([k, d]) => (
                <div key={k} className="flex items-center justify-between gap-4 rounded-[10px] px-3 py-2" style={{ background: "var(--bg2)" }}>
                  <dt><span className="kbd">{k}</span></dt>
                  <dd className="text-[0.86rem]" style={{ color: "var(--mut)" }}>{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </>
  );
}
