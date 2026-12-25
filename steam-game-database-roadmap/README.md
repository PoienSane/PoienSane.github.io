# PlayPulse · Steam 游戏数据站

静态站（GitHub Pages）+ Supabase 免费版。全部为真实 Steam 数据，不需要任何密钥。

## 运行
```
npm install
node collector/build-data.mjs   # 可选：重新抓取全库（约 1-3 分钟）
npm run dev
npm run build
```

## 部署
1. 在 Supabase SQL Editor 依次执行 `supabase/sql/01_schema.sql`、`supabase/sql/02_collector.sql`。
2. 建公开仓库，推送到 `main`（文件较多，建议用 git 或 GitHub Desktop）。
3. Settings → Pages → Source 选 GitHub Actions。
4. （可选登录）Supabase → Authentication → URL Configuration 填 Pages 地址；GitHub 登录另需 OAuth App，回调 `https://uvtjqjupolxopneaeftd.supabase.co/auth/v1/callback`。

## 架构
| 部分 | 说明 |
|---|---|
| `collector/build-data.mjs` | 抓全量目录、热门榜、全站在线、约 600 款详情，输出 `public/data/` |
| `.github/workflows/deploy.yml` | 每 6 小时重新采集并发布 |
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
