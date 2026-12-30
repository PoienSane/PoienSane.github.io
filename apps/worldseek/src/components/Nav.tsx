"use client";
import { Link } from "@/router";
import { usePathname } from "@/router";
import { saveSettings, useSettings } from "@/lib/settings";
import { supabaseConfigured } from "@/lib/config";

const LINKS = [["/play", "玩法", "◎"], ["/daily", "每日", "☀"], ["/campaign", "战役", "⚑"], ["/atlas", "地图集", "⬡"], ["/lab", "实验室", "∿"], ["/learn", "学习", "✦"], ["/leaderboard", "榜单", "♛"]];

export function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="13" fill="none" stroke="var(--brand)" strokeWidth="2" />
      <ellipse cx="16" cy="16" rx="6" ry="13" fill="none" stroke="var(--brand)" strokeWidth="1" opacity=".6" />
      <path d="M3 16h26" stroke="var(--brand)" strokeWidth="1" opacity=".6" />
      <path d="M16 6l3.2 10L16 26l-3.2-10z" fill="var(--amber)" />
    </svg>
  );
}

export function Nav() {
  const path = usePathname();
  const s = useSettings();
  if (path.startsWith("/game/")) return null;
  const on = (h: string) => path === h || path.startsWith(h + "/");
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-line bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-6 px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo />
            <span className="font-display text-lg font-bold tracking-wide">寻界</span>
            <span className="eyebrow hidden sm:inline">WorldSeek</span>
          </Link>
          <nav className="hidden flex-1 gap-1 md:flex">
            {LINKS.map(([h, l]) => <Link key={h} href={h} className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${on(h) ? "bg-s3 font-semibold" : "text-muted hover:text-ink"}`}>{l}</Link>)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/scoring" className="hidden text-sm text-muted hover:text-ink lg:inline">评分规则</Link>
            <button className="btn btn-sm" onClick={() => saveSettings({ theme: s.theme === "paper" ? "observatory" : "paper" })} aria-label="切换主题">{s.theme === "paper" ? "🌙 观象台" : "📜 纸本"}</button>
            <Link href="/settings" className="btn btn-sm" aria-label="设置">⚙</Link>
          </div>
        </div>
      </header>
      {!supabaseConfigured && <div className="border-b border-amber/20 bg-amber/10 px-4 py-1.5 text-center text-xs text-amber">离线演示模式 · 使用本地演示训练点与占位全景，不连接生产题库</div>}
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-s1/95 backdrop-blur md:hidden">
        {[["/", "训练", "⌂"], LINKS[0], LINKS[3], LINKS[4], LINKS[5]].map(([h, l, i]) => (
          <Link key={h} href={h} className={`py-2 text-center text-[11px] ${(h === "/" ? path === "/" : on(h)) ? "text-brand" : "text-muted"}`}>
            <div className="text-lg leading-6">{i}</div>{l}
          </Link>
        ))}
      </nav>
    </>
  );
}
