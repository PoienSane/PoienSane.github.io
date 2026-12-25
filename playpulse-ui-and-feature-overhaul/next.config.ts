import type { NextConfig } from "next";

// PAGES=1 时导出纯静态站点，用于 GitHub Pages 的 /playpulse/ 子路径。
// 静态导出不支持服务端接口，因此只把 .tsx 识别为页面（忽略 api/health/route.ts）。
const nextConfig: NextConfig = process.env.PAGES
  ? {
      output: "export",
      basePath: process.env.PAGES_BASE_PATH ?? "/playpulse",
      trailingSlash: true,
      pageExtensions: ["tsx"],
      images: { unoptimized: true },
    }
  : {};

export default nextConfig;
