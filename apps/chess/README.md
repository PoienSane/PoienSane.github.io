# 棋弈大师 · Chess Studio

位于 GitHub Pages `/chess/` 的国际象棋工作台。Vite + React + chess.js，Stockfish 19 Lite 单线程 WASM 在浏览器 Web Worker 本地运行，不需要后端或跨域隔离响应头。工作区采用适合桌面与手机的深色紧凑界面。

## 功能

- 人机和本地双人对局，拖动、点击或键盘落子（聚焦棋盘后方向键选择棋格，回车落子），合法落点提示，升变、认输、求和、悔棋/重做和翻转棋盘。
- 引擎候选变例、评估条、开局信息、逐步复盘和历史曲线；仅在前后局面达到至少 8 层且深度差不超过 4 层（终局除外）后显示棋评。未分析的曲线位置保留空缺。
- 局面编辑和 FEN 输入/复制；PGN 主变例粘贴或文件导入、复制和下载。导入会替换当前棋局并切到双方手动操作；不导入分支变例和注释。
- 设置保存在浏览器本地；不同浏览器和设备不会自动同步。新开局、应用局面和导入棋谱前，对有着法的棋局会要求确认。

## 使用和构建

```sh
cd apps/chess
npm ci
npm run dev -- --host 0.0.0.0  # 访问 /chess/
npm run typecheck
npm test                      # 棋规、FEN、UCI、棋评和 PGN 回归
npm run build:site            # 生成 dist 并同步到 ../../chess/
```

`vite.config.ts` 的 base 为 `/chess/`。`dist/` 和 `node_modules/` 不提交，仓库根 `chess/` 是静态发布产物。引擎和字体内联在构建的页面中，首次下载体积较大。根首页 `index.html` 含站点导航。

可选浏览器回归：先启动开发服务器，安装本机 Chromium，然后运行 `CHROMIUM_PATH=/path/to/chromium npm run test:browser`；如使用其他地址，可设置 `CHESS_URL`。测试涵盖引擎就绪、走棋、悔棋重做、PGN 导入和手机宽度。

## 分析与限制

- 使用**单线程 Lite** 神经网络，不是 Stockfish 完整网络或多线程版；难度设置是引擎参数，不是校准过的真实棋手等级分，实际强度依赖设备、深度和思考时间。
- 白方视角的厘兵和 WDL 来自引擎；“胜势估计”和准确度是从厘兵换算的启发式，**不是真实胜率或官方准确率**。走法评级受搜索深度影响，强着并非严格证明唯一。
- 对局走法用完整历史判定三次重复；当前局面和每步独立分析以 FEN 为输入，不具备完整历史，无法完整识别所有重复局面。缓存区分半回合计数，但不能保证历史相关评价一致。曲线的缺测点不连线。
- 棋图和 Stockfish 引擎文件由用户提供；上传的引擎 JS/WASM 已校验与 npm `stockfish@19.0.1` 的 `stockfish-19-lite-single` 一致。棋子 SVG 的原始来源和许可尚需提供者确认。

## 许可与源码

Stockfish.js 使用 GPL-3.0，站点包含许可证及 [v19.0.1 对应源代码、构建脚本与 Lite 网络链接](../../chess/licenses.html)。chess.js、React、Inter 和 Noto Sans SC 的许可证见同一页面。其他依赖参见 `package-lock.json` 和各自许可证。本站引擎封装、UI 及构建方式在本目录；引擎文件本身未修改，运行时以 Blob Worker 和 data URL 提供 WASM。

界面支持深色和浅色模式，首次跟随系统，手动选择保存在本地浏览器；内置 Inter 与 Noto Sans SC 字体。
