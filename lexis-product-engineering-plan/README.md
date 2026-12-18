# Lexis · 雅思高阶词汇

**6000 词 + 2400 短语 · 一点一词，一线一语。** 浏览器本地运行的间隔重复学习应用（PWA，离线可用），发布到 `/lexis/`。

## 快速开始

```bash
cd lexis-product-engineering-plan
npm ci
npm run dev        # 本地开发（http://localhost:5173）
npm test           # 数据校验 + 回归断言 + 类型检查
npm run build      # 单文件构建到 dist/index.html（约 5.6 MB，gzip 约 1.9 MB）
npm run preview    # 预览构建产物
```

构建产物为单文件 HTML（含词库），可直接部署到 GitHub Pages（见仓库根 `.github/workflows/deploy-pages.yml`，由 `apps/physic/scripts/package-site-preview.mjs` 打包到 `/lexis/`），也可双击 `dist/index.html` 在本地打开（`file://` 可用，Service Worker 仅在 http(s) 下注册）。

## 学习算法（科学性）

- **类 FSRS 调度**：每项维护稳定性 `S` 与难度 `dif`，间隔由目标保持率（默认 90%）经 `S·log(R)/log(0.9)` 换算，并加 ±5% 抖动避免集中到期；答对速度/提示决定等级（快且无提示=4，慢或用提示=2，近错=2，错=1）。同项同日只更新一次 `S`，学习阶段不动 `S`，组完成次日清晨安排首轮复习。
- **五维度记忆**：识别/回忆/听力/拼写/运用（短语：识别/补全/产出），答对按转移矩阵给相关维度加分、答错衰减；复习题型按最弱维度自适应（50% 最弱 + 50% 随机交错）。
- **每日复习配额**：默认 220 项/轮（设置「每日复习配额」，60–500 可调），约为每日新词（20）的 7–10 倍；到期多于配额时优先逾期/顽固/易错项，剩余积压在小结页「继续复习」续练，不强迫一次刷完。
- **新词引入**：识记卡 → 英选中 →（难词）默写 → 间隔重现（听/填空/默写穿插），遵循提取练习与间隔效应；短语按锚词解锁（锚词 `S≥7` 才解锁搭配）。
- **题型防泄露**：同义替换/易混辨析/例句填空作答前不出现中文（纯英文→英文），中文对照只在答后反馈展示；近义词优先选词库内词，词库外不再借用目标词中文冒充。

## 便携性

- **PWA**：`manifest.webmanifest`（192/512 PNG + SVG maskable）、`sw.js` 应用壳缓存，首次联网后离线可用；响应式布局 + 底部导航 + 安全区适配，手机/桌面均可。
- **数据便携**：学习记录保存在当前浏览器 `localStorage`（`lexis.v14.state`），设置页支持 JSON 导出/导入（导入前自动快照）与本机快照（保留最近 5 份），换设备可迁移。
- **单文件**：`vite-plugin-singlefile` 内联全部资源，无服务端依赖；语音（`speechSynthesis`）与音效（WebAudio）均有降级，隐私模式/无语音环境不崩溃。

## 数据与校验

- 词库 `src/data/words.json`（6000 词）、短语 `src/data/phrases.json`（2400 短语）、120 单元（每单元 50 词 + 20 短语），`lock.json` 锁定词头哈希；`npm run validate:data` 校验数量/单元/哈希/例句翻译。
- `npm run test:fixes` 为回归断言（复习配额、同义防泄露、调度边界、打散算法、PWA 图标），`npm test` = 校验 + 断言 + `tsc --noEmit`。

## 隐私

全部学习数据仅存于当前浏览器，不上传；在线仅加载 Google Fonts（离线回退系统字体）。清理浏览器数据会丢失进度，请定期导出备份。
