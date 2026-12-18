# 全站向 Lexis 学习 · 详细规划

> 目标：所有网站学习 Lexis 的设计语言，优化审美（不越改越差）、优化各种算法。
> 原则：**功能不变、信息架构不动、只做加法与对齐**；先审计后改动；每站改动必须有测试/构建兜底；最终合并到 `main`。

## 1. Lexis 设计语言（学习对象）

来源：`lexis-product-engineering-plan/src/index.css` + `src/ui/kit.tsx` + `src/lib/engine.ts`

### 1.1 令牌（Tokens）
- **主题**：四主题 `ink / paper / black / contrast`，每主题定义 `--canvas/--surface/--card/--pop/--line/--popline/--ink/--sub/--ok/--bad/--warn/--mas/--hov` + 三档阴影 `--shadow/--shadow2/--shadow3` + `color-scheme`。
- **强调色**：六色 `blue/cyan/green/amber/rose/purple`，深浅主题各一套 `--accent/--acc-ink`，派生 `--accsoft/--accdark`（`color-mix`）。
- **字体栈**：
  - `--f-head: Fraunces, Newsreader, Georgia, serif`（展示标题）
  - `--f-body: Literata, Georgia, serif`（正文阅读）
  - `--f-ui: Inter, system-ui, … Noto Sans SC, PingFang SC, Microsoft YaHei`（控件/UI）
  - `--f-zh: Noto Serif SC, Songti SC, SimSun, serif`（中文展示）
  - `--f-mono: Geist Mono, ui-monospace, …`（代码/数字）
  - `--f-ipa: Charis SIL, Gentium Plus, …`
- **动效**：`--t-fast: 120ms`，`--ease: cubic-bezier(.2,0,0,1)`，按压 `scale(.97)`（90ms），悬停 120ms。
- **尺寸**：`--row-h: 36px`（compact 32 / loose 44），按钮高 36px 圆角 10px，卡片圆角 12px，行圆角 10px，图标按钮 32px 圆角 8px。
- **语义色（复习状态）**：`--pos-n/v/a/d/p` 五态。

### 1.2 组件（kit.tsx）
- `.btn`：主/次/幽灵/危险四变体 + `lg 48px` + 禁用态 + `wait` 进度条 + `shake`；主按钮带内阴影与按压下移。
- `.chip`：26px 胶囊（sm 22px），`on` 为强调底色。
- `.seg`：32px 分段控件，选中态为卡片底 + 阴影。
- `.card`：卡片底 + 1px 边 + 12px 圆角（paper 主题带阴影）。
- `.row`：`min-height: var(--row-h)`，悬停/按压底色，`hair` 分隔线。
- `Icon`：24 网格、线宽 1.5、圆角端点。
- `Ring`：7 状态环；`Prog/BigRing`：进度；`ReceiptLine`：6 秒可撤销回执；`Switch/Slider/Empty`。
- 全局：`text-wrap: balance/pretty`，`tabular-nums`，细滚动条，`focus-visible` 2px 强调色描边，`::selection` 为强调软色，`prefers-reduced-motion` 降级。

### 1.3 算法（engine.ts，已在 PR #79 优化）
FSRS-like 调度、每日配额做满、短语互补、Fisher-Yates 洗牌、作答前零中文泄露、自评去重、返回栈上限 50、PWA 图标与 SW 版本化。本轮不改 Lexis 算法，只把它作为**审美与工程规范**的参照。

## 2. 各站审计结论（改动前）

| 站点 | 现状 | 与 Lexis 差距 | 风险 |
|---|---|---|---|
| 根 `/` `index.html` | GitHub 风格浅/深，`--canvas/--inset/--border/--fg/--accent`，圆角 16/10，按钮 32px，无按压 scale，无衬线展示字体，搜索即时过滤 | 缺 `--t-fast/--ease/--shadow` 令牌、缺展示字体层级、按钮/焦点/滚动条未统一 | 低：单文件静态页 |
| `/markdown` 墨序 | 14MB 单文件构建产物（21296 行），无源码在仓库内 | 无法安全手改构建产物 | **高：本轮不改代码**，只记录规范待源码重建时对齐 |
| `/chess` | 深色 `#0d1117` + Inter/Noto Sans SC + `.btn` 35px/8px，已有按压 scale .97 与焦点描边；算法 `humanlike.ts/analysis.ts/sessionAnalysis.ts` 已较成熟 | 缺 Lexis 令牌化主题、卡片/芯片/分段尺寸未统一、展示标题无衬线；`hasPairedDepth/classifyRootPair` 每次新建 Chess 枚举合法着法 | 中：引擎与复盘逻辑敏感，只做等价缓存 |
| `/ocr` | GitHub 风格深/浅 + `.glass/.btn/.seg/.sw`，按钮 28px/6px 偏紧凑；算法 `ranking.ts/post.ts/structure.ts/virtualWindow.ts` | 按钮/卡片圆角与 Lexis 不一致（紧凑是刻意设计，不宜放大到 36px）；`post.ts advanceOf` 每次调用全行过滤，`dedupeLine` 为 O(n²) | 中：后处理链敏感，只做等价加速 |
| `/physic` | Next.js 静态导出，浅/深/护眼三主题 `--page/--bg/--bd/--fg/--ac`，按钮 32px，卡片 14px；算法 `paper.ts` 组卷（加权抽样+难度配额+simhash 去重） | 按钮按压为 `translateY+scale(.995)` 与 Lexis `.97` 不一致；`paper.ts blocked()` 对 30k 池逐候选做字符串 hamming 解析，O(池×已选×16) | 中：组卷正确性敏感，只做等价加速 |

## 3. 本轮改动清单（只做加法与对齐）

### 3.1 根首页 `index.html`
- 新增 Lexis 令牌：`--t-fast:120ms`、`--ease:cubic-bezier(.2,0,0,1)`、`--row-h:36px`、`--shadow/--shadow2/--shadow3`、`--f-head/--f-zh/--f-mono`（含 Noto Serif SC 回退）。
- 展示字体：`h1` 改用衬线展示栈（Fraunces → Georgia → Noto Serif SC），字重/字号/行高不变；其余 UI 保持无衬线，避免正文退化。
- 按钮：`.btn:active` 加 `transform: scale(.97)`（90ms），过渡统一为 `--t-fast`；`.btn` 高度保持 32px（顶栏紧凑），不放大到 36px。
- 焦点/选择/滚动条：行与按钮加 `focus-visible` 2px 强调描边；`::selection` 用 `--accent-wash`；细滚动条；`text-wrap: balance` 已有则保留。
- 卡片：`.panel` 加 `--shadow`（浅色极轻，深色无阴影靠边框），与 Lexis `card` 一致。
- 搜索：保留即时过滤，不加防抖（避免搜索反馈延迟）；动效节拍仅用于视觉过渡。
- 不动：配色、布局、信息架构、站点文案、`data-key/--i` 机制。

### 3.2 `/markdown` 墨序
- **本轮不改** `markdown/index.html`（构建产物，无源码）。规范记录于此文档 §1，待源码仓库重建时按令牌/组件/动效对齐。根首页到墨序的入口样式已随 §3.1 统一。

### 3.3 `/chess`
- **审美（CSS 加法）**：在 `apps/chess/src/index.css` 增加 Lexis 令牌（快动效/缓动/阴影/展示字体），不改现有色板；`.btn` 圆角 8→10px，保持既有密度（移动端最小高覆写不变）；品牌标题 `h1` 加衬线展示栈；数字启用 `tabular-nums`；补充文字选择与 `prefers-reduced-motion` 支持，原有焦点与滚动条保留。
- **算法（等价缓存）**：
  - `src/lib/chessutil.ts` 新增 `legalUciSet(fen)` 有界缓存（Map + LRU 上限 256），内部用 `fenKey` 归一化；无效 FEN 返回空集合。
  - `src/lib/humanlike.ts hasPairedDepth` 与 `src/lib/analysis.ts classifyRootPair` 改用缓存的合法着法集合，避免每次 `new Chess + moves({verbose})` 重复枚举；已用初始局面合法着法全集断言等价，并覆盖不同局面隔离与无效 FEN 回退。

  - `planThink` 本身已接收 `chess` 实例，不额外缓存；`winPct` 等纯函数不动。
- **测试**：`apps/chess/tests/core.ts` 追加缓存一致性断言（同 FEN 多次调用结果一致、不同 FEN 不串扰、非法 FEN 回退）。

### 3.4 `/ocr`
- **审美（CSS 加法）**：在 `apps/ocr/src/index.css` 新增 Lexis 快动效/缓动/轻阴影令牌，不改 GitHub 色板与紧凑尺寸；`.btn:active` 加 `scale(.97)`；`.btn-primary` 加轻内阴影；`.group` 圆角 6→8px；`seg` 选中态加浅层次；现有焦点与细滚动条保留，补充选择色。
- **算法（等价加速）**：
  - `src/core/post.ts`：`advanceOf` 原实现每次调用 `line.chars.filter` 全行扫描，`dedupeLine` 对每对重复字符调用一次 → O(n²)。改为每条 Line 用 `WeakMap` 缓存按字符类别预计算的中位步进，`chars` 数组引用变化时重建；窄/半/宽系数及 2px 下限不变。
  - `src/core/ranking.ts`、`virtualWindow.ts`、`structure.ts` 不动（已是 O(n)/O(1)，改动收益低、风险高）。
- **测试**：`apps/ocr` 的既有 `typecheck + npm test + build` 覆盖集成回归；本次未单独暴露 `advanceOf` 内部实现，算法保持原中位数/回退语义。

### 3.5 `/physic`
- **审美（CSS 加法）**：在 `apps/physic/src/app/globals.css` 新增 Lexis 快动效/缓动/行高/展示字体令牌，不改三主题色板；`.btn:active` 对齐为 `scale(.97)`；工作区标题加展示字体，`h1/h2` 加 `text-wrap: balance`，关键数字启用 `tabular-nums`，过渡采用 120ms 节奏。
- **算法（等价加速）**：
  - `src/lib/paper.ts`：将 16 位 hex SimHash 的汉明距离计算改为逐字节 XOR + 256 项 popcount 查表，避免逐位循环；阈值 `<=3`、非法 hash 返回 99 的语义不变。组卷抽样结构不变。
  - `weightedPick/distribute/scoreRow` 不动（已是 O(n log n) 且语义敏感）。
- **测试**：`apps/physic/tests/crawler-paper.ts` 已覆盖组卷；本地追加 hamming 等价性快速检查（脚本内断言），CI 原有测试必须全过。

## 4. 不做事项（防退化）
- 不改任何站点的信息架构、导航顺序、站点文案、题库/词库数据。
- 不改 Lexis 源码（已在 PR #79 上线）。
- 不手改 `markdown/index.html`、`chess/`、`physic/`、`ocr/`、`lexis/` 构建产物；只改源码，产物由 CI/构建脚本生成。
- 不引入新依赖、不改构建配置、不改 CI 工作流（除非测试需要）。
- 不放大 OCR 紧凑按钮到 36px、不把 Chess/Physic 正文改衬线（只展示标题用衬线）。

## 5. 验证矩阵
| 检查 | 命令 | 通过标准 |
|---|---|---|
| 根页 | 打开 `index.html`（本地预览） | 浅/深色、搜索、主题切换、入场动画正常；h1 衬线无溢出 |
| Chess | `cd apps/chess && npm run typecheck && npm test && npm run build` | 类型/核心测试/构建全过 |
| OCR | `cd apps/ocr && npm run typecheck && npm test && npm run build` | 类型/算法测试/构建全过 |
| Physic | `cd apps/physic && npm run typecheck` + CI 全量测试 | 类型通过；CI 组卷/题库测试全过 |
| Lexis | `cd lexis-product-engineering-plan && npm test && npm run build` | 不动但回归确认 |
| CI | PR 的 `Deploy static site` 工作流 | build 成功，Pages artifact 正常 |

## 6. 发布流程
1. 本分支 `arena/f6272033-poiensane-github-io` 上提交（§3 清单）。
2. `git push origin arena/f6272033-poiensane-github-io`，开 PR 到 `main`。
3. 等 CI 通过后 `gh pr merge --merge` 合并到 `main`。
4. 合并后确认 `main` 部署成功。

## 7. 回滚
- 审美改动均为 CSS 加法，回滚即 revert 本 PR。
- 算法改动均为等价加速（缓存/预计算），有等价性测试；回滚即 revert，不影响数据格式与存储键。
