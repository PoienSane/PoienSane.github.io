> **状态：移植中（GitHub Pages `/physic`）**
>
> 本项目原为 Next.js + PostgreSQL 服务端应用，现移植为静态站点，源码位于 `apps/physic`，
> 构建产物发布到仓库根目录的 `physic/`。移植方案、已完成与待补文件见 [`docs/PORTING.md`](docs/PORTING.md)。

# 初中物理真题库 · 组卷 · 刷题

Next.js (App Router) + PostgreSQL (Drizzle) + 本地图片。数据全部来自公开题库网页（精英家教网初中物理），**不含任何 AI 生成的题目/答案/解析**。

## 功能
- **题库**：年级(沪粤口径+人教口径)/题型/难度 L1~L5/板块/单元/专题/方法/情境/年份/考试类型/有图 多维筛选，关键词搜索，三档密度，一键展开全部答案。难度和标签由规则估计，含题图题及歧义答案会保留待复核标记。
- **刷题**：`R` 随机（按当前筛选、不重复）、`J/K` 上下题、`Space` 答案、`F` 收藏、`M` 已掌握、`1-4/A-D` 选项、`?` 面板。
- **在线判分**：单选/多选自动判；填空（空数=答案数的题）按空判分（忽略空白/全半角、数值等价、科学计数法、带单位）；实验/计算先作答再对照答案自评。记录保存在 localStorage，可导出/导入 JSON。
- **错题本 / 学习报告**：错题自动收录、可标记掌握、薄弱专题、各单元得分率、同专题再练、导出错题 PDF。
- **组卷**：单元测 / 期中(前半册) / 期末 / 中考模拟；mulberry32 种子可复现，链接（URL hash）可分享；约束求解（去重、simhash 近似去重、难度/板块缺口优先），缺口如实提示；蓝图符合度报告。
- **A4 试卷输出**：卷头（姓名/班级/学号、考生须知、总分表）、题型分区标题、可选密封线、答案解析页、`@page` 页脚“第 X 页，共 Y 页”；浏览器“打印→另存为 PDF”。
- **考试模式**：倒计时、答题卡导航、交卷确认、交卷前不显示答案。
- **数据后台**：各标签题数（<15 题标 ⚠）、难度/来源/年份分布、流水线漏斗。
- 主题：浅色/深色/护眼，字号调节。

## 当前静态题库构建

在仓库根目录包含 `physics-exam-question-crawler/physics-crawler/output` 时，于 `apps/physic` 执行 `npm ci && npm run build:site`。构建固定使用 main 爬虫的 30,005 题快照，按源 URL 摘要、清单和图片内容摘要映射图片；源文件或题目快照缺失、改变时直接报错，不自动退回旧题库。站点先读取版本绑定的轻量题目索引，答案与解析按所选题目分片加载；`public/data/questions.json` 保留兼容与导出用途。旧 `data/questions.json` 和旧爬虫素材保留，不是新版站点的来源。

题目正文里的公式统一按 `$...$` 行内公式输出，幂次、下标、单位和常见 OCR 压平都经规则归一化并逐条校验（见 `docs/FORMULA_PIPELINE.md`）。标签、题型、空数和难度多数为规则估计，不代表逐题人工确认；手工审核按完整源记录摘要绑定。专题细分覆盖声、光、热、力、电等知识，但仍有 6,291 题少于两个专题标签，不能为凑数添加未经题意支持的标签。涉及缺图、物理疑点等题目保留标记并从自动组卷排除，不能匹配的图片显示占位，不能凭相似度或文件顺序猜配。当前源快照仍有 98 题涉及缺图，详见 `data/reports/exam-main-image-review-2026-12.jsonl`。生成流程会验证源与结果的文字、公式及图片顺序、图像完整性与内容摘要，并测试组卷。

以下为历史服务端/旧源流程，**不是当前静态站点的生产构建**。

## 历史数据流程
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
`crawler/` 抓取 adapter　`pipeline/` 清洗+标签体系(taxonomy.mjs)　`data/` 缓存、图片、题库、报告、unit_mapping.json　`scripts/` QA　`src/` 站点　`docs/` SOURCES / TAG_TAXONOMY / BLUEPRINT_REPORT / QA_REPORT / FORMULA_PIPELINE

## 公式排版

正文、选项、答案和解析里的物理量、公式、幂次与单位统一包成 `$...$`，由 KaTeX 渲染；`pipeline/math-normalize.mjs` 负责归一化，只改排版不改题意：

- 裸变量/符号 → `$A$`、`$S_{1}$`、`$\rho_{\text{水}}$`；数字+单位 → `$60\,\mathrm{m}$`；
- 被压平的幂次与负指数 → `$10^{3}$`、`$2.5\times 10^{-3}$`、`$\mathrm{kg/m}^{3}$`（含 `103`、`m/s2`、跨段 `$10$﹣$3$` 这类来源缺陷）；
- 常见 OCR 与大小写 → `l0⁶` → `$10^{6}$`、`5Kg` → `$5\,\mathrm{kg}$`、`℃` → `$^{\circ}\mathrm{C}$`；
- 空上下标 `_{}`、空公式 `$$` 直接删除，不猜缺失字符。

修复后的整条公式必须能被 KaTeX 解析，否则整条回退原样。仍有歧义的写法（例如 OCR 成 `$6vkg/m3v$` 的分式）不猜，保留并在题目上挂 `needs_review_power_notation` / `needs_review_formula_unbalanced` 等标记，自动组卷会跳过这些题。所有改动数量和残留复核项记录在构建日志的 `stats.mathEdits` 与 `quality_flags` 中。

## 重要限制（详见 docs）
- 来源页无试卷名/学校/分值，**不能做名校原卷复刻或按深圳中学/深圳实验学校真实蓝图仿真**；
- 难度主要是基于题型、任务和结构的规则估计，并非逐题核实或来源正确率；
- 公式是来源页的文字（源站用图片的题仍保留原图，未 OCR）；能确定含义的排版缺陷按规则修复，含义不明的一律挂 `needs_review_*` 复核标记，不猜内容；
- 题库较大，GitHub Pages 构建会生成完整静态数据和图片；旧服务器导入说明仅适用于历史流程。

学习建议只依据本浏览器每题最近一次记录：标记掌握的题不再触发待巩固推荐，但仍保留在历史统计中；专题标签重复不会重复计题。样本少时仅供参考，不代表真实掌握程度。
