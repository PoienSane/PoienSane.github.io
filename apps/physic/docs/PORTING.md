# 移植说明：把「初中物理真题库」搬到 GitHub Pages 的 `/physic`

目标地址：<https://poiensane.github.io/physic/>

原项目是 **Next.js (App Router) + PostgreSQL (Drizzle)** 的服务端形态，而 GitHub Pages 只能托管静态文件。
因此移植的总体思路是：**页面照搬，数据与接口静态化**。

## 一、第一批文件已就位

| 上传时的文件名 | 仓库中的路径 |
| --- | --- |
| `page.tsx` | `src/app/page.tsx`（题库首页） |
| `page-2.tsx` | `src/app/paper/page.tsx`（组卷） |
| `page-3.tsx` | `src/app/stats/page.tsx`（数据后台） |
| `page-4.tsx` | `src/app/wrong/page.tsx`（错题本） |
| `layout.tsx` / `globals.css` | `src/app/` |
| `route.ts` | `server-api/meta/route.ts` → `/api/meta` |
| `route-2.ts` | `server-api/paper/route.ts` → `/api/paper` |
| `route-3.ts` | `server-api/questions/route.ts` → `/api/questions` |
| `route-4.ts` | `server-api/stats/route.ts` → `/api/stats` |
| `route-5.ts` | `server-api/health/route.ts` → `/api/health` |
| `route-6.ts` | `server-api/img/[name]/route.ts` → `/api/img/:name` |
| `package.json` / `tsconfig.json` / `next.config.ts` / `postcss.config.mjs` / `eslint.config.mjs` / `drizzle.config.json` | 项目根 |

`server-api/` 不参与构建（静态导出不支持 Route Handlers），只作为接口语义的参考实现保留。
`next.config.ts` 已改为 `output: "export"` + `basePath: "/physic"` + `trailingSlash: true`。

## 二、第二批已就位

- 组件：`src/components/{Shell,QuestionCard}.tsx`
- 领域库：`src/lib/{types,store,units,grade}.ts`、`src/lib/unit_mapping.json`
- 数据：`data/questions.json`（5,239 题）、`data/pending.json`、`data/unit_mapping.json`
- 数据库代码保留在 `src/db/`，静态版不再引用（仅作参考）

静态化改造已完成：

| 原服务端 | 现在 |
| --- | --- |
| `lib/data.ts`（PostgreSQL 查询） | 浏览器加载 `data/questions.json` 后内存筛选/排序/分页，`facets()` 实时聚合（约 50 ms） |
| `lib/paper.ts`（SQL 取候选 + 回查） | 同一套蓝图/去重/缺口算法在内存题目池上运行，`mulberry32` seed 仍可复现 |
| `fetch("/api/*")` | `lib/api.ts` 的 `apiGet(url)`，保留原查询串语义 |
| `/api/img/<hash>.png` | 构建期改写为 `/physic/img/<hash>.png` |
| `reports/stats.json` | 若有则复制；当前缺失，数据后台的流水线漏斗留空 |

## 三、仍缺：图片资源（已确认先不做）

> 决定：图片暂缓导入，站点先按纯文字形态运行。
> 本地 `data/img/` 约 **100–500 MB**，届时需要压缩成 WebP 并考虑分片/独立托管（GitHub 单仓库建议 < 1 GB）。

已做的降级处理：`Shell.tsx` 监听图片加载失败，把 404 的 `<img>` 换成「题图暂未导入」虚线占位，
避免 4,354 道含图题整页破图标；图片资源到位后无需改代码，重新构建即可恢复。

**清单：** 题库里有 **17,089 处图片引用、15,466 个独立文件**（`data/img/<14位hash>.png`）。
构建时会在 `data/img/` 缺失的情况下给出警告，页面图片由占位替代。图床/体积方案见下方「体积控制」。

## 四、待补的流水线文件（可选）

`crawler/`、`pipeline/`、`scripts/`、`data/reports/`、`data/cache/` —— 用于「一条命令重建题库」。

## 五、原方案留档（静态化思路）

组件：

- `src/components/Shell.tsx`（全局外壳/导航）
- `src/components/QuestionCard.tsx`（含具名导出 `Html`）

领域库：

- `src/lib/types.ts`（`Q`、`PaperResult`、`PaperItem` 等）
- `src/lib/store.ts`（`useStore`、`toggleFav`、`toggleMastered`、`record`、`exportJSON`、`importJSON`、`clearAll`）
- `src/lib/units.ts`（`GRADES`、`unitsOfGrade`）
- `src/lib/grade.ts`（`choiceEqual`）
- `src/lib/data.ts`（`facets`、`listQuestions`、`parseFilter`、`readStats`）
- `src/lib/paper.ts`（`buildPaper`、`PRESETS`、`GRADES`、`unitsOfGrade`）

数据库（静态化之后只在构建期用到）：

- `src/db/index.ts`、`src/db/schema.ts`

数据：

- `data/questions.json`（题库）
- `data/img/*`（题干图片）
- `data/unit_mapping.json`
- `pipeline/`、`crawler/`、`scripts/`（若希望我来跑「一条命令重建」，也需要）

## 三、静态化改造方案（等文件齐了执行）

1. **数据产物**：构建期把 `data/questions.json` 转成 `public/data/questions.json`（去掉服务端专用字段），
   图片复制到 `public/img/`，并把正文 HTML 里的 `/api/img/<hash>.png` 重写为 `/physic/img/<hash>.png`。
2. **接口替换**：`/api/questions`、`/api/meta`、`/api/stats` 改为 `lib/static-data.ts` —— 首次进入时读取 JSON，
   在浏览器内完成筛选、排序（`seed` 可复现乱序）、分页；`facets` 在构建期算好，避免首屏聚合。
3. **组卷**：`buildPaper` 从「查询数据库」改为「在内存题目数组上求解」，保持 mulberry32 种子可复现；
   若题库太大，则改为 `public/data/paper-<preset>-<grade>-<unit>.json` 的枚举预生成 + 运行时按 seed 挑选。
4. **图片**：改走静态路径，不再经过 `route.ts`。
5. **搜索结果/去重**：simhash 等近似去重在构建期完成。
6. **体积控制**：单个 JSON 建议 ≤ 10 MB；超过则按 `grade`（八上/八下/九上/九下/中考综合）分片，
   列表页先加载「索引」（题干摘要 + 标签），点开详情再取分片。GitHub 单文件上限 100 MB，仓库建议 < 1 GB。
7. **构建产物**：`apps/physic` 构建出的 `out/` 同步到仓库根 `physic/`，由 Pages 直接托管（无需改 Pages 配置）。

## 四、命令

```bash
cd apps/physic
npm ci
npm run build:site   # next build + 同步到 ../../physic
```

本地预览静态结果：`cd apps/physic && npx serve out`（注意 `basePath`，访问 `/physic/`）。

## 五、待确认

- 题库题量、图片张数与总大小（决定单包还是分片）。
- 是否需要保留 `/stats` 数据后台（构建期的口径数据可以预渲染进去）。
- 数据来源标注与版权声明放置位置（原 README 已注明来源为精英家教网）。
