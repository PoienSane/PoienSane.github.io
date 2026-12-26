# PlayPulse · Steam 游戏数据站

静态站（GitHub Pages）+ 可选 Supabase 免费版。全部为真实 Steam 数据，不需要任何密钥。
构建产物是**单个 index.html**（JS/CSS 内联），数据放在 `public/data/` 里一起发布，所以离线也能浏览目录。

## 运行

```
npm install
npm run dev                    # 本地开发（0.0.0.0，可在预览环境里打开）
npm run typecheck              # tsc --noEmit
npm run smoke                  # 无浏览器冒烟测试：jsdom 渲染全部路由
npm run build                  # 类型检查 + 单文件产物 dist/
npm run preview                # 预览 dist/

node collector/build-data.mjs  # 可选：重新抓取全库（输出 public/data/；LIMIT=3000 快速试跑）
# 覆盖量可用环境变量调大：DETAILS=6000 RICH_DETAILS=1200 PLAYERS=12000（默认值）
npm run diff -- <旧data目录> <新data目录>   # 生成增量 changes.json
```

## 页面

| 路由 | 内容 |
|---|---|
| `/` 总览 | 今日推荐大图轮播（实时在线 / 折扣截止）、站内搜索、全站在线曲线、热门榜、折扣倒计时、按收藏口味推荐、最近浏览、标签入口、增量摘要 |
| `/pulse` 动态 | 爬取增量（新增、降价、开售、发售、在线异动、评测增长）+ 云端实时异动（6/24/72/168 小时） |
| `/rank` 榜单 | 总榜 / 本周 / 新游 / 折扣精选 / 即将发售；顶部实时在线曲线（每分钟拉 Steam 官方在线数）、实时变化榜、前 12 名对比，表格与卡片双视图 |
| `/deals` 折扣 | 折扣深度、价格区间、是否史低、中文与 Deck 筛选；口碑 × 折扣散点（可框选）、折扣到期时间分布 |
| `/library` 游戏库 | 19.5 万款全量检索（进页面自动补齐长尾分片）、多条件筛选、结果概览、类型构成、支持情况、年份分布、保存视图、CSV 导出 |
| `/discover` 选游台 | 条件收窄 + 散点框选 + 随机抽 3 款 |
| `/compare` 对比 | 最多 4 款，12 项指标雷达 + 历史曲线，可保存对比组、分享链接 |
| `/insights` 洞察 | 价格带口碑、好评档位、发售节奏、中文支持率、原价中位数、折扣文化、发售月份、评测量分布、平台与外设支持、口碑 × 评测量散点 |
| `/tags` 标签 | 标签市场：款数、中位好评、在线、均价；点进 `/tag/<id>` 看该标签的市场报告（口碑构成、价格分布、年份、最热 / 口碑最好 / 最新 / 折扣中） |
| `/shelf` 收藏夹 | 预算装箱规划、目标价提醒、状态分组、快照差异、导出与浏览器提醒 |
| `/status` 数据状态 | 目录/详情覆盖、数据库连通性、采集任务、SQL 上线步骤 |
| `/settings` 设置 | 主题、强调色、密度、动效、封面图、单位；账号同步；备份导入导出 |
| `/help` 帮助 | 常见问题、快捷键、部署步骤、意见反馈 |
| `/game/<appid>` 详情 | 巨幅主视觉、实时在线面板（在线 / 曲线 / 口碑与热度仪表 / 入手建议）、6 项指标、7 个标签页（概览 / 在线 / 价格 / 评测 / 语言 / 动态 / 成就）、截图灯箱、收藏与到价提醒编辑、价格档位、相似游戏大卡、语言支持、更新公告、成就达成分布 |
| `/search?q=` 搜索 | 全库即时搜索（`/me`、`/setup` 为旧链接别名） |

所有筛选都写进 URL（`#/library?tag=19&pct=90`），可以直接分享或从外部链接进入；
`#/compare?ids=730,570` 这类深链会先补齐数据再渲染，不会出现空白页。

## 部署（已集成到主站）

源码在 PoienSane.github.io 仓库，随主站 `Deploy static site` 工作流构建并发布到 `/playpulse/`，
`public/data/` 里的数据文件一起打包。不要单独把子目录部署到 Pages。

1. （可选，云端历史/登录）Supabase → SQL Editor 依次执行：
   - `supabase/sql/01_schema.sql`：表结构与权限
   - `supabase/sql/02_collector.sql`：库内采集函数、pg_cron、`pp_status` / `pp_live` / `pp_weekhour`
   - `supabase/sql/03_plus.sql`：反馈限流、长期在线日汇总（`pp_site_daily` + cron）、收藏自动进入高优先级追踪名单；站内「数据状态」页也可一键复制这四份脚本
   - `supabase/sql/04_feedback_and_indexes.sql`：意见反馈表、查询索引、偏好表触发器（结尾会打印自检结果）
2. Settings → Pages → Source 选 GitHub Actions（主站已选）。
3. 数据刷新：Actions 运行 `PlayPulse data refresh`，或等每周一自动运行；采集 → 生成 `changes.json` → 提交回 main → 触发部署。
4. 登录：Supabase → Authentication → URL Configuration 填 `https://poiensane.github.io/playpulse/`；
   GitHub 登录另需 OAuth App，回调 `https://uvtjqjupolxopneaeftd.supabase.co/auth/v1/callback`。

## 架构

| 部分 | 说明 |
|---|---|
| `collector/build-data.mjs` | 抓全量目录（国区 + 美区/日本区补齐）、热门榜、全站在线、当前在线数千款、约 4000 款详情（精细档含评价历史/公告/成就），输出 `public/data/` |
| `collector/diff.mjs` | 对比上一次采集结果，生成 `public/data/changes.json`（新增/降价/开售/发售/在线与评测异动 + 52 次运行历史），供「动态」页使用 |
| `.github/workflows/playpulse-crawl.yml` | 每周一（或手动）备份旧数据 → 重新采集 → 生成增量 → 提交回 main 并触发部署 |
| `src/lib/data.ts` | 数据加载（core → 分片 → 全量）、详情、搜索、相似推荐、图片 CDN 链 |
| `src/lib/cloud.ts` | Supabase：实时在线、历史曲线、全站统计、增量、收藏同步、意见反馈 |
| `src/lib/user.ts` | 收藏夹、对比、保存视图、对比组、最近浏览（localStorage，登录后可同步） |
| 前端实时详情兜底 | 静态详情未覆盖的游戏，打开详情时直接向 Steam 商店接口取简介、截图、语言与评价历史 |
| 游戏图片 | 目录里的 `header` 字段保存 Steam 资源路径；前端按游戏专属图 → 标准胶囊图顺序尝试 Akamai / Fastly / Cloudflare 镜像。图片不写进 Supabase，也不需要迁移 |

## 数据口径

- 全库约 19.5 万款（过滤纯成人内容）；价格为国区人民币，国区未发售的游戏不显示价格。
- Wilson 95% 下界修正好评率；入手分 = 口碑 60% + 折扣 25% + 价格门槛 15%。
- 价格位置需至少 30 天记录且价格有变化。历史只从开始采集起累积，不做插值或模拟。

## 容量（免费版 500MB）

在线原始样本保留 30 天（约 150 款 × 48 次/天），日汇总永久；价格仅变化时写入；评测日快照保留 400 天；追踪上限约 5000 款。
预计一年内在 100–300MB，可在「数据状态」页关注实际占用。调整采集量改 `02_collector.sql` 里的 `limit`。

## 保活与排错

- 公开仓库 60 天无活动会停用定时工作流，到 Actions 页重新启用。
- Supabase 免费项目长期无请求可能被暂停，控制台点 Restore。
- 页面显示「离线样本」：`data/` 目录没有一起发布，站点会退回 `src/data/seed.json` 的样本数据。
- 云端页面提示「暂时连不上」：先确认 01 / 02 / 04 号 SQL 都已执行，再看 `pp_runs` 表有无失败记录。
- 交互回归：`npm run smoke` 会用 jsdom 渲染全部路由（含非法 appid、未知路径、旧别名），
  断言没有错误边界、没有控制台错误。主站的 Deploy 工作流在构建前也会跑一次。
