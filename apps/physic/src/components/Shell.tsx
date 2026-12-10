"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const NAV = [
  { href: "/", label: "题库 / 刷题" },
  { href: "/paper", label: "组卷" },
  { href: "/wrong", label: "错题本" },
  { href: "/stats", label: "数据后台" },
];
const THEMES = [["light", "浅色"], ["dark", "深色"], ["sepia", "护眼"]] as const;

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [theme, setTheme] = useState("light");
  const [fs, setFs] = useState(15);
  const [zoom, setZoom] = useState<string | null>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const t = localStorage.getItem("pb.theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const f = Number(localStorage.getItem("pb.fs") || 15);
    setTheme(t); setFs(f);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.setProperty("--fs", fs + "px");
    localStorage.setItem("pb.theme", theme);
    localStorage.setItem("pb.fs", String(fs));
  }, [theme, fs]);
  // 题图资源尚未导入时，把 404 的图片换成占位提示，避免整页破图标
  useEffect(() => {
    const onErr = (e: Event) => {
      const img = e.target as HTMLImageElement | null;
      if (!img || img.tagName !== "IMG" || img.dataset.missing === "1") return;
      img.dataset.missing = "1";
      const ph = document.createElement("span");
      ph.className = "img-ph";
      ph.textContent = "题图暂未导入";
      img.replaceWith(ph);
    };
    document.addEventListener("error", onErr, true);
    return () => document.removeEventListener("error", onErr, true);
  }, []);

  useEffect(() => {
    const click = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "IMG" && el.closest(".qc") && !el.closest(".sheet")) setZoom((el as HTMLImageElement).src);
    };
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.key === "Escape") { setZoom(null); setHelp(false); }
      if (e.key === "?" && tag !== "INPUT" && tag !== "TEXTAREA") setHelp((h) => !h);
    };
    document.addEventListener("click", click);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("click", click); document.removeEventListener("keydown", key); };
  }, []);

  return (
    <>
      <header className="noprint sticky top-0 z-40 border-b" style={{ background: "color-mix(in srgb, var(--bg) 88%, transparent)", backdropFilter: "blur(12px)", borderColor: "var(--bd)" }}>
        <div className="mx-auto flex h-12 max-w-[1180px] items-center gap-1.5 px-4">
          <Link href="/" className="mr-1.5 flex items-center gap-2 font-semibold tracking-[-0.01em]" style={{ color: "var(--fg)" }}>
            <span className="grid h-[22px] w-[22px] place-items-center rounded-[7px] text-[11.5px] font-bold text-white" style={{ background: "linear-gradient(140deg, var(--ac), color-mix(in srgb, var(--ac) 65%, #1f2328))" }}>物</span>
            <span className="max-sm:hidden">初中物理真题库</span>
          </Link>
          <nav className="flex min-w-0 gap-0.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none]">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className={"navlink " + (path === n.href ? "act" : "")}>{n.label}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <button className="btn sm max-sm:hidden" onClick={() => setFs((v) => Math.max(13, v - 1))} aria-label="减小字号">A−</button>
            <button className="btn sm max-sm:hidden" onClick={() => setFs((v) => Math.min(20, v + 1))} aria-label="增大字号">A+</button>
            <select className="select !py-0 text-[0.85rem]" value={theme} onChange={(e) => setTheme(e.target.value)} aria-label="主题">
              {THEMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <button className="btn sm" onClick={() => setHelp(true)} title="快捷键">?</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1180px] px-4 py-4">{children}</main>
      <footer className="noprint mx-auto max-w-[1180px] px-4 pb-10 pt-4 text-center text-[0.78rem]" style={{ color: "var(--mut)" }}>
        题目来源于公开试卷/题库网站(精英家教网)，仅供学习交流，版权归原作者所有，侵权请联系删除。每题均附原题链接。
        <span className="mx-2 opacity-50">·</span>
        <a href="/" className="hover:underline">← 返回站点导航</a>
      </footer>
      {zoom && <div className="lightbox" onClick={() => setZoom(null)}><img src={zoom} alt="放大" /></div>}
      {help && (
        <div className="lightbox" onClick={() => setHelp(false)} style={{ cursor: "default" }}>
          <div className="panel p-5" style={{ minWidth: 300 }} onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-2 font-semibold">键盘快捷键</h3>
            <table className="text-[0.95rem]"><tbody>
              {[["R", "随机下一题(按当前筛选)"], ["J / K", "下一题 / 上一题"], ["Space", "展开/收起答案"], ["F", "收藏"], ["M", "标记已掌握"], ["1-4 / A-D", "选择选项(刷题模式)"], ["?", "显示/隐藏本面板"], ["Esc", "关闭弹层"]].map(([k, d]) => (
                <tr key={k}><td className="pr-4 py-0.5"><span className="kbd">{k}</span></td><td>{d}</td></tr>
              ))}
            </tbody></table>
          </div>
        </div>
      )}
    </>
  );
}
