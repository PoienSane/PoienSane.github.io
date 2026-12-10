import type { NextConfig } from "next";

/**
 * 部署目标：GitHub Pages（https://poiensane.github.io/physic/）
 * - basePath 固定为 /physic，静态资源与路由都会带上该前缀
 * - output: "export" 生成纯静态站点到 out/，再由 scripts/publish.mjs 同步到仓库根目录的 physic/
 * - 静态导出无法运行 API Routes，原 server-api/ 仅作参考，数据改为构建期产出的 JSON
 */
const basePath = process.env.PHYSIC_BASE_PATH ?? "/physic";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  images: { unoptimized: true },
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

export default nextConfig;
