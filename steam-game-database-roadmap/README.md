# PlayPulse · Steam 游戏数据站

静态站（GitHub Pages）+ Supabase 免费版。全部为真实 Steam 数据，不需要任何密钥。

## 运行
```
npm install
node collector/build-data.mjs   # 可选：重新抓取全库（输出 public/data/，约数分钟；LIMIT=3000 可快速试跑）
npm run dev
npm run build
```

## 部署（已集成到主站）
本站源码位于 PoienSane.github.io 仓库，随主站的 Deploy static site 工作流构建并发布到 `/playpulse/`，数据文件在 `public/data/` 打包进站点。不要单独把某个子目录部署到 Pages。
1. （可选）登录/实时历史：到用户自己的 Supabase SQL Editor 依次执行 `supabase/sql/01_schema.sql`、`02_collector.sql`。
2. 仓库 Settings → Pages → Source 选 GitHub Actions（主站已选择）。
3. 数据刷新：Actions 页运行 `PlayPulse data refresh`，或等每周一自动运行；它采集后把数据提交回 main 并重新部署。
4. （可选登录）Supabase → Authentication → URL Configuration 填 `https://poiensane.github.io/playpulse/`；GitHub 登录另需 OAuth App，回调 `https://uvtjqjupolxopneaeftd.supabase.co/auth/v1/callback`。

## 架构
| 部分 | 说明 |
|---|---|
| `collector/build-data.mjs` | 抓全量目录（国区 + 美区/日本区补齐）、热门榜、全站在线、约 8000 款当前在线、约 4000 款详情（精细档约 900 款含评价历史/公告/成就），输出 `public/data/`（`DETAILS`/`RICH_DETAILS`/`PLAYERS`/`LIMIT` 环境变量可调） |
| 仓库根 `.github/workflows/playpulse-crawl.yml` | 每周一（或手动）重新采集、提交数据回 main 并触发部署 |
| 前端实时详情兜底 | 静态详情未覆盖的游戏，打开详情时直接向 Steam 商店接口取简介、截图、语言与评价历史 |
| 游戏图片 | 目录 `core.json` 的 `header` 字段保存 Steam 资源路径；前端按游戏专属图、标准胶囊图的顺序，逐个尝试 Akamai、Fastly、Cloudflare 镜像。截图同样支持 CDN 回退。图片不存 Supabase 数据表，也不需要图片字段迁移。 |
| `supabase/sql/02_collector.sql` | pg_cron 在数据库内采集历史（在线、价格、评测），`pp_live` 提供任意游戏实时查询 |

## 数据口径
- 全库约 18.5 万款（过滤纯成人内容）；价格为国区人民币，国区未发售的游戏不显示价格。
- Wilson 95% 下界修正好评率；入手分 = 口碑 60% + 折扣 25% + 价格门槛 15%。
- 价格位置需至少 30 天记录且价格有变化。历史只从开始采集起累积，不做插值或模拟。

## 容量（免费版 500MB）
在线原始样本保留 30 天（约 150 款 × 48 次/天），日汇总永久；价格仅变化时写入；评测日快照保留 400 天；追踪上限约 5000 款。
预计一年内在 100–300MB，请在“数据状态”页关注实际占用。调整采集量改 `02_collector.sql` 里的 `limit`。

## 保活与排错
- 公开仓库 60 天无活动时，GitHub 会停用定时工作流，到 Actions 页重新启用即可。
- Supabase 免费项目长期无请求可能被暂停，控制台点 Restore。
- 页面显示“离线样本”：`data/` 目录没有一起发布。
- 任务失败：查看 Supabase 表 `pp_runs`。
