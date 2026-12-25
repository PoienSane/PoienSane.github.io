# PlayPulse：Steam 数据站

静态网页（React + Vite，可部署到 GitHub Pages）+ Supabase 免费版 + 定时采集真实 Steam 数据。

## 本地运行
```bash
npm install
npm run dev
npm run build      # 产物是单文件 dist/index.html
```

## 上线步骤
1. **建表**：把 `supabase/sql/01_playpulse.sql` 整段粘贴到 Supabase → SQL Editor → Run（网站「数据状态」页也有复制按钮）。
2. **建 GitHub 公开仓库**并推送全部代码（分支名 `main`）。
3. 仓库 Settings → Secrets and variables → Actions 新建 `SUPABASE_SECRET_KEY`
   （从 https://supabase.com/dashboard/project/uvtjqjupolxopneaeftd/settings/api-keys 复制，只填在这里）。
4. 仓库 Settings → Pages → Source 选 **GitHub Actions**。
5. 仓库 Actions → Collect Steam data → Run workflow（选 full，约 12 分钟）。
6. Supabase → Authentication → URL Configuration：Site URL 与 Redirect URLs 填你的 Pages 地址
   （如 `https://用户名.github.io/仓库名/`），本地调试再加 `http://localhost:5173/`。

可选：在 Supabase → Authentication → Providers 启用 GitHub 后，「我的」页面会自动出现 GitHub 登录按钮。

## 数据更新
| 任务 | 频率 | 内容 |
|---|---|---|
| live | 每 30 分钟 | 在线人数、榜单、国区价格、全站在线 |
| full | 每天 | 追踪名单、资料、地区价格、评价、公告、成就、SteamSpy、数据汇总清理 |

追踪数量用环境变量 `MAX_GAMES` 调整（默认 420，实际数量取决于榜单与列表中的游戏数）。
`src/data/seed.json` 是内置的真实数据快照，数据库不可用时页面用它显示。

## 数据来源与口径
- Steam：`ISteamChartsService`、`IStoreBrowseService/GetItems`、`ISteamUserStats`、`ISteamNews`、评价直方图、商店搜索。均无需 Steam API Key。
- SteamSpy：拥有者与游玩时长（估算）。exchangerate-api.com：汇率。
- 在线与价格历史从开始采集时积累；「本站低价」不等于历史史低。
- 特卖日期取自 Steamworks 官方活动文档，写在 `src/lib/data.ts` 的 `SALES`，需每年更新。
- 指标：Wilson 下界（95%）；飙升 = 近 7 天日均评价 / 此前约三周日均 − 1；
  值得入手分 = 好评 40% + 价格 35% + 热度趋势 25%。

## 免费版注意
- 原始在线数据保留 30 天，之后汇总为日数据。占用见「数据状态」页。
- 每位访客首次打开会下载约 0.3–0.5 MB（压缩后）云端数据，请留意 Supabase 流量额度。
- GitHub 定时任务可能延迟；公开仓库 60 天无提交会暂停定时任务，需到 Actions 页面重新启用。

## 故障排查
- 页面显示「内置快照」：SQL 未执行，或采集还没成功运行过。
- Actions 报 `Supabase ... 404`：SQL 未执行。报 `401`：密钥填错。
- 登录邮件链接打不开网站：检查第 6 步；内置邮件服务有发送频率限制。
