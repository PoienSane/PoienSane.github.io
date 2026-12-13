import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { BASE_PATH } from "@/lib/base";
import "katex/dist/katex.min.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-sc";
import "./globals.css";
import Shell from "@/components/Shell";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f8fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f14" },
  ],
};

export const metadata: Metadata = {
  title: "初中物理真题库 · 组卷 · 刷题",
  description: "来源可追溯的初中物理真题库：标签筛选、随机刷题、智能组卷、A4 试卷打印。",
};

// 首屏前恢复主题与正文字号，避免亮/暗切换时闪一下
const bootScript = `try{var d=document.documentElement;var t=localStorage.getItem('pb.theme');if(t!=='light'&&t!=='dark'&&t!=='sepia'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}d.dataset.theme=t;var f=parseFloat(localStorage.getItem('pb.fs')||'');if(f>=13&&f<=20){d.style.setProperty('--fs',f+'px')}}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
        {/* 题库清单很小（几十字节），提前预取可以在 JS 解析前就开始下载 */}
        <link rel="prefetch" href={`${BASE_PATH}/data/questions-manifest.json`} as="fetch" crossOrigin="anonymous" />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
