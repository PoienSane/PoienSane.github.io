# PoienSane 工具箱 · 部署说明

这是基于 ff3c650490fd5e3b0ba921957320b42a7a517abc 的增量源码包。预览环境已经有构建产物。自行部署请准备 Linux、Python 3.10+、Node.js 22.23+、npm、Git、PostgreSQL 和至少 6 GB 临时空间。原内容和各子应用第三方依赖遵循原仓库与对应授权；重新发布前请确认题目、图片使用权及引擎分发要求。

1. 解压此增量包。在目录外下载原版 https://github.com/PoienSane/PoienSane.github.io/archive/ff3c650490fd5e3b0ba921957320b42a7a517abc.zip ，保存为 ../original.zip。请使用指定版本而非 main。
2. 在增量包根目录运行 `npm ci`，再运行 `python3 scripts/rebuild.py ../original.zip`。脚本在临时目录解压原版，应用 public/source.patch，构建五个子站，复制未经更改的 Markdown，处理物理索引与原题图。不要对已改过的索引再次执行 review.py。若只需查看修改建议，直接读 public/review.txt。校准规则与抽样规则在 scripts/review.py，批量建议属于启发式推断，在线反馈不会自动修改标签或题目。
3. 设置服务端环境变量 DATABASE_URL 指向自己的 PostgreSQL 空库。运行 `npx drizzle-kit push --dialect=postgresql --schema=./src/db/schema.ts --url="$DATABASE_URL"` 创建反馈表。只有题号和问题类型入库，每对组合只记一次。管理员通过受控数据库客户端查看 physics_reports，按 submitted 排序处理。
4. 云盘沿用原项目发布配置，未修改原 Supabase 项目或迁移任何私人文件。如需独立部署，请按原仓库 build-supabase-cloud-drive/README.md 在自己的 Supabase 项目设置表、访问策略和私有桶，修改 public/pan/config.js 中的项目地址及客户端公开 key。切勿放入服务端密钥。验证访客权限、登录、上传与下载时请使用自己的测试文件。云盘配置不要被后续重建覆盖。
5. 在根目录运行 `npm run build`、`npm run start`。用 HTTPS 反向代理到 Node，保留根路径、Host 和转发协议。运行目录需完整保留 public、bank、.next 和依赖。此集成版使用动态图片接口和反馈数据库，不能仅将 public 部署到 GitHub Pages。OCR 首次下载需访问模型站点。
6. 首页收藏、最近使用和棋局笔记保存在本机浏览器。无痕窗口或清除站点数据会导致偏好消失。验收入口为 /、/pan/、/lexis/、/ocr/、/chess/、/physic/、/physic/paper/、/physic/stats/、/physic/wrong/ 与 /markdown/。在题卡展开分类与难度依据可报告问题。棋局战术自测位于启用分析的面板中。
