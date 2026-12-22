# PoienSane 工具箱 · 部署说明

这是基于 ff3c650490fd5e3b0ba921957320b42a7a517abc 的增量源码包。预览环境已经有构建产物。自行部署请准备 Linux、Python 3.10+、Node.js 22.23+、npm、Git、PostgreSQL 和至少 6 GB 临时空间。原内容和各子应用第三方依赖遵循原仓库与对应授权；重新发布前请确认题目、图片使用权及引擎分发要求。

1. 解压此增量包。在目录外下载原版 https://github.com/PoienSane/PoienSane.github.io/archive/ff3c650490fd5e3b0ba921957320b42a7a517abc.zip ，保存为 `../original.zip`。请使用指定版本而非 main；脚本会验证 SHA-256 `b234c139c74e85c932f7c6ced364931539c6e3dd5de6761081409941f6b05a53`。
2. 在增量包根目录运行 `npm ci`，再运行 `python3 scripts/rebuild.py ../original.zip --publish`。省略 `--publish` 时仅做安全校验与构建，不替换预览产物。`package-lock.json` 已随包提供；脚本校验固定版本 ZIP 的路径与大小限制，在临时工作树先应用 `public/source.patch` 和 `public/source-optimizations.patch`（后者对 OCR 导出摘要做单页缓存，升级已修复安全问题的 PDF.js/KaTeX、将 OCR 的 SheetJS 导出器升级为已修复 npm 审计问题的 0.20.3 兼容分发包，将 Chess 与 Lexis 的 Vite 升至已修复版本，并将仅构建期使用的 Cheerio 移出物理站运行依赖），再构建子站，全部成功后才替换 public 产物。Markdown 按原样挂载。物理题库的 `review.py` 只生成 `public/review.txt`，不会自动写回分类或难度——批量建议属于启发式线索，应由专业人员复核。在线反馈也不会自动修改标签或题目。
3. 设置服务端环境变量 `DATABASE_URL` 指向自己的 PostgreSQL 数据库。确认目标库后运行 `npx drizzle-kit migrate` 应用已审阅的 `drizzle/0000_initial.sql`；Drizzle 配置会拒绝缺少的 URL，不再包含硬编码本地凭据。接口限制请求体大小、验证题号与问题类型，并用复合主键保证同题同类反馈只记一次。表中不保存 IP 或自由文本；管理员通过受控数据库客户端查看 `physics_reports`，按 `submitted` 排序处理。
4. 云盘沿用原项目发布配置，未修改原 Supabase 项目或迁移任何私人文件。如需独立部署，请按原仓库 build-supabase-cloud-drive/README.md 在自己的 Supabase 项目设置表、访问策略和私有桶，修改 public/pan/config.js 中的项目地址及客户端公开 key。切勿放入服务端密钥。验证访客权限、登录、上传与下载时请使用自己的测试文件。云盘配置不要被后续重建覆盖。
5. 在根目录运行 `npm run build`、`npm run start`。用 HTTPS 反向代理到 Node，保留根路径、Host 和转发协议。运行目录需完整保留 public、bank、.next 和依赖。此集成版使用动态图片接口和反馈数据库，不能仅将 public 部署到 GitHub Pages。OCR 首次下载需访问模型站点。
6. 首页收藏、最近使用和棋局笔记保存在本机浏览器。无痕窗口或清除站点数据会导致偏好消失。验收入口为 /、/pan/、/lexis/、/ocr/、/chess/、/physic/、/physic/paper/、/physic/stats/、/physic/wrong/ 与 /markdown/。在题卡展开分类与难度依据可报告问题。棋局战术自测位于启用分析的面板中。
