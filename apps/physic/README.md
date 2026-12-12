> **状态：移植中（GitHub Pages `/physic`）**
>
> 本项目原为 Next.js + PostgreSQL 服务端应用，现移植为静态站点，源码位于 `apps/physic`，
> 构建产物发布到仓库根目录的 `physic/`。移植方案、已完成与待补文件见 [`docs/PORTING.md`](docs/PORTING.md)。

# 初中物理真题库 · 组卷 · 刷题

Next.js (App Router) + PostgreSQL (Drizzle) + 本地图片。数据全部来自公开题库网页（精英家教网初中物理），**不含任何 AI 生成的题目/答案/解析**。

## 功能
- **题库**：年级(沪粤口径+人教口径)/题型/难度 L2~L5/板块/单元/专题/方法/情境/年份/考试类型/有图 多维筛选，关键词搜索，三档密度，一键展开全部答案。
- **刷题**：`R` 随机（按当前筛选、不重复）、`J/K` 上下题、`Space` 答案、`F` 收藏、`M` 已掌握、`1-4/A-D` 选项、`?` 面板。
- **在线判分**：单选/多选自动判；填空（空数=答案数的题）按空判分（忽略空白/全半角、数值等价、科学计数法、带单位）；实验/计算先作答再对照答案自评。记录保存在 localStorage，可导出/导入 JSON。
- **错题本 / 学习报告**：错题自动收录、可标记掌握、薄弱专题、各单元得分率、同专题再练、导出错题 PDF。
- **组卷**：单元测 / 期中(前半册) / 期末 / 中考模拟；mulberry32 种子可复现，链接（URL hash）可分享；约束求解（去重、simhash 近似去重、难度/板块缺口优先），缺口如实提示；蓝图符合度报告。
- **A4 试卷输出**：卷头（姓名/班级/学号、考生须知、总分表）、题型分区标题、可选密封线、答案解析页、`@page` 页脚“第 X 页，共 Y 页”；浏览器“打印→另存为 PDF”。
- **考试模式**：倒计时、答题卡导航、交卷确认、交卷前不显示答案。
- **数据后台**：各标签题数（<15 题标 ⚠）、难度/来源/年份分布、流水线漏斗。
- 主题：浅色/深色/护眼，字号调节。

## 数据流程（一条命令重建）
```bash
node crawler/crawl.mjs 5500 5      # 抓取：目标页数、每秒请求数；断点续抓，原始 HTML 缓存于 data/cache
node pipeline/build.mjs            # 解析→规范化→规则打标→难度→图片下载校验→去重→导出 data/questions.json + data/reports/*
node scripts/qa.mjs                # 数据校验
node scripts/paper-qa.mjs          # 组卷验收（需服务运行）
node scripts/report.mjs            # 生成 docs/QA_REPORT.md、docs/BLUEPRINT_REPORT.md
```
应用首次访问 API 时会把 `data/questions.json` 自动导入 PostgreSQL（`generated_at` 变化会自动重导）。
> 注：package.json 由平台管理，未添加 `npm run build:data`，请直接用上面的 node 命令。

## 目录
`crawler/` 抓取 adapter　`pipeline/` 清洗+标签体系(taxonomy.mjs)　`data/` 缓存、图片、题库、报告、unit_mapping.json　`scripts/` QA　`src/` 站点　`docs/` SOURCES / TAG_TAXONOMY / BLUEPRINT_REPORT / QA_REPORT

## 重要限制（详见 docs）
- 来源页无试卷名/学校/分值，**不能做名校原卷复刻或按深圳中学/深圳实验学校真实蓝图仿真**；
- 难度为规则打分分位切档，非来源正确率；
- 公式是源站图片，保留原图（未 OCR、未转 LaTeX）；
- 数据文件（data/）体积较大，部署到 GitHub Pages 需拆分/改静态化（本项目当前为 Next + Postgres 服务端形态）。

学习建议只依据本浏览器每题最近一次记录：标记掌握的题不再触发待巩固推荐，但仍保留在历史统计中；专题标签重复不会重复计题。样本少时仅供参考，不代表真实掌握程度。
