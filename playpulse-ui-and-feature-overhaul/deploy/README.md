# PlayPulse 3.0 · Steam 游戏数据站

Next.js 静态导出（GitHub Pages `/playpulse/`）+ Supabase。

## 本地运行
```
npm install
npm run dev
npm run build     # 产物在 dist/
```

## 数据库（Supabase → SQL Editor）
`01_schema.sql` 和 `02_collector.sql` 你已经执行过。本次只需执行一次
`supabase/migrations/20261225114256_pp_plus.sql`（也就是网站“数据状态”页里的 03_plus.sql）。
不执行也能用，只是意见反馈、长期在线汇总、收藏优先采集不生效。

## 登录
Authentication → URL Configuration：Site URL 与 Redirect URLs 填 `https://poiensane.github.io/playpulse/`。

## 增量数据
`collector/build-data.mjs` 每次采集后与上一版比对，生成 `public/data/changes.json`。
现有的 “PlayPulse data refresh” 工作流无需修改。想更频繁更新，改
`.github/workflows/playpulse-crawl.yml` 里的 cron（例如每天：`17 3 * * *`，仓库体积会增长得更快）。

## 目录
| 路径 | 内容 |
|---|---|
| `src/pp/lib` | 数据加载、Supabase、本机状态 |
| `src/pp/components` | 图表、列表、外壳 |
| `src/pp/pages` | 各页面 |
| `collector/` | 采集与增量脚本 |
| `supabase/` | SQL 迁移与配置 |
