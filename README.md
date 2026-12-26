# 墨序 Moxu

**把题解、代码和思路放在同一个工作台。**

## 站点结构

本仓库以子路径承载多个站点，根路径是一个导航首页：

| 路径 | 内容 | 文件 |
| --- | --- | --- |
| `/` | 工具箱首页（搜索、收藏、最近使用、深色与列表视图） | `index.html`、`lake.jpg`、`review.txt` |
| `/markdown` | 墨序 Moxu | `markdown/index.html` |
| `/physic` | 初中物理真题库 · 组卷 · 刷题 | `physic/`（源码在 `apps/physic`，构建产物发布到此） |
| `/chess` | 棋弈大师：国际象棋人机对弈与复盘 | `apps/chess/`（源码）和 `chess/`（静态构建产物） |
| `/ocr` | 墨识：浏览器本地 OCR、校对与文档导出 | `apps/ocr/`（源码与构建配置；Pages 工作流发布到 `ocr/`） |
| `/lexis` | Lexis：雅思高阶 6000 词 + 2400 短语间隔重复学习 | `lexis-product-engineering-plan/`（源码；Pages 工作流发布到 `lexis/`） |
| `/pan` | 私人云盘：Supabase 私有文件空间、访客只读与加密保险箱 | `build-supabase-cloud-drive/`（源码；Pages 工作流发布到 `pan/`） |
| `/playpulse` | PlayPulse：Steam 全库游戏数据（在线、折扣、好评、对比与洞察） | `steam-game-database-roadmap/`（源码与静态数据；Pages 工作流发布到 `playpulse/`） |

需要构建的站点（如 `/physic`）源码放在 `apps/<名字>`，构建产物同步到根目录同名文件夹；纯静态站点直接新建同名文件夹并放入 `index.html`。上线后，在根 `index.html` 里复制一个 `<article>`：`data-id` 与目录同名，`data-key` 是额外搜索词。首页的收藏、最近使用和外观偏好只保存在当前浏览器。

`comprehensive-website-overhaul-request/` 是改造方案的原始资料（可选的 Node.js + PostgreSQL 集成版及补丁）。GitHub Pages 不能运行其服务端，因此线上站点使用静态实现：首页为根 `index.html`，物理题反馈改为打开预填的 GitHub Issue。`review.txt` 中的题目校准建议为启发式线索，未自动写回题库。

### /chess

国际象棋工作台：本地运行 Stockfish 19 Lite 单线程引擎，支持人机或双人对局、候选变例、局面编辑、FEN、PGN 导入导出及复盘。评估、胜势和棋评为引擎或规则估算；独立局面分析不包含完整的重复局面历史，不等同于实际胜率或人类等级分。

```bash
cd apps/chess
npm ci
npm run typecheck && npm test
npm run build:site  # 生成 dist 并发布到仓库根 chess/
```

修改 `apps/chess` 后需一并提交重新生成的 `chess/`，否则 Pages 工作流会报错并停止部署。

当前着法自动按需评价，历史着法选择后计算并缓存；结果不稳定或为将杀分数时暂不评级，问题着法导航与教学要点仅基于已完成的结果；候选变例支持悬停或点选着法，在小棋盘逐步预览；分数按钮可聚焦箭头，搜索详情可展开。箭头与评估按同一快照限频显示，胜和负为引擎模型估计而非实际胜率；复杂局面可使用全盘复盘。棋站使用分离资源和后台引擎加载，部署时需保留 `chess/` 完整目录。棋力设置增加更细的 UCI 参数与微调滑条，并可查看合法强制着法清单，拟人模式结合合法应对、同深度候选差距与搜索首选变化调整节奏；这些不是实测段位。棋子采用原创矢量样式、拟人计时在搜索更新时平滑调整。局面点评结合合法着法、将军、吃子和一步将杀等棋规事实与引擎示例，上一步比较走前首选；这些不是对战术原因的完整证明。

详细使用、测试方式和第三方许可证说明见 [`apps/chess/README.md`](apps/chess/README.md) 和 [`chess/licenses.html`](chess/licenses.html)。

### /ocr

墨识是浏览器端 OCR 工作台，支持图像/PDF 导入、中文与中英混排识别、版面结构查看、逐字校对、全文查找替换和多格式导出。新增万页虚拟列表、风险优先/仅复核过滤、失败页面批量重试与移动端页面抽屉；工具、模型词典和 PDF/导出依赖按需加载。主要识别与文档状态保存在当前浏览器；模型首次下载需要联网，模型可缓存后离线使用。OCR 结果仅供校对参考，建议重点复核低置信字符和字段校验提示。

```bash
cd apps/ocr
npm ci
npm run typecheck
npm test
npm run build
```

GitHub Pages 构建会把含按需加载资源的 OCR 应用发布到 `/ocr/`，并保留 `apps/ocr/public/sw.js` 离线外壳；部署时需完整保留 `dist/assets/`。算法与回归测试说明、浏览器兼容限制、模型资源与第三方许可证见 [`apps/ocr/README.md`](apps/ocr/README.md)。

### /physic

初中物理真题库，生产构建从固定、校验过的爬虫快照生成 **30,005 道题**；源码在 `apps/physic`，旧的仓库根静态文件只是历史构建产物，不是线上题库来源。站点纯静态托管（原 Next.js + PostgreSQL 服务端形态已改造为构建期 JSON + 浏览器端筛选），包含题库、组卷、错题本和数据后台；A4 试卷可在浏览器「打印 → 另存为 PDF」。

```bash
cd apps/physic
npm ci
npm run build:site     # 生成静态数据 + next build + 同步到仓库根 physic/
```

题库数据在 `apps/physic/data/`，流水线脚本在 `pipeline/`、`crawler/`、`scripts/`。移植细节见 [`apps/physic/docs/PORTING.md`](apps/physic/docs/PORTING.md)。

**题目图片**：把题图丢进 `apps/physic/data/cache/`（文件名保持题库里的 hash 名最稳），重新 `npm run build:site` 即可自动认图、逐张替换 `<img>` 并复制到 `physic/img/`。匹配规则、缺图/冲突处理与自检见 [`apps/physic/docs/IMAGES.md`](apps/physic/docs/IMAGES.md)。未匹配到的图片只会把它自己换成「题图暂未导入」占位，不会错位或顶替成别的题图。

### /lexis

Lexis 是浏览器本地运行的雅思高阶词汇应用（PWA，离线可用）：6000 词 + 2400 短语、120 单元，类 FSRS 间隔重复调度 + 五维度自适应题型；每日复习默认做满 220 项配额（设置可调），同义/易混/填空题作答前不泄露中文。学习记录仅存当前浏览器，支持 JSON 导出/导入与本机快照。

```bash
cd lexis-product-engineering-plan
npm ci
npm test           # 数据校验 + 回归断言 + 类型检查
npm run build      # 单文件构建到 dist/index.html
```

算法、便携性与数据说明见 [`lexis-product-engineering-plan/README.md`](lexis-product-engineering-plan/README.md)；Pages 工作流会把构建产物发布到 `/lexis/`。

### /pan

私人云盘发布在 `/pan/`，使用 Supabase 私有存储；正式构建中的 `config.js` 强制 `CLOUD_ONLY: true`，连接失败时不会退回本机存储。侧栏状态应显示“云端空间”。访客仅能浏览公开给访客的内容，并且看不到“使用帮助”及含配置密钥的“云端自检”界面；管理员验证后可打开帮助与自检。浏览器端只配置 Supabase **publishable** 公钥，绝不能放 service-role/secret key。部署说明与安全边界见 [`build-supabase-cloud-drive/README.md`](build-supabase-cloud-drive/README.md) 和 [`build-supabase-cloud-drive/SECURITY.md`](build-supabase-cloud-drive/SECURITY.md)。

```bash
cd build-supabase-cloud-drive
npm ci
npm run typecheck
npm run build
```

Pages 工作流将构建产物自动发布到 `/pan/`，并在打包阶段校验生产配置启用了云端专用模式。

### /playpulse

PlayPulse 是 Steam 游戏数据站：收录全库游戏的在线人数、国区价格与折扣、全球及中文区好评、Steam Deck 状态与语言支持，并提供实时在线/周榜/飙升/新游等榜单、筛选与对比、发售日历和市场洞察。对比页可按发售后月份对齐评测走势（或按自然月）、只看差异行、一句话结论与价格/在线走势；游戏详情页有各地区售价折合人民币对比、同类对位与快捷目标价；收藏夹支持导入备份 JSON、批量改状态/对比/移除与按收藏标签推荐；标签页有在线版图与最多 4 个标签对比；市场洞察含全库逐年发售量与功能支持普及趋势。数据由 `steam-game-database-roadmap/collector/build-data.mjs` 从 Steam 公开接口采集（无需密钥）：目录约 18.5 万款，在线人数覆盖热门与评测靠前的约 8000 款，详情（简介、截图、开发商、语言、评价历史、公告、成就）覆盖约 8000 款（精细档约 1500 款）；其余游戏打开详情时会实时向 Steam 商店接口取简介与截图，失败则降级显示目录信息。游戏图片走 Steam CDN 多级回退链（本地化头图、616 头图、头图、双 CDN），加载失败显示占位，不影响列表。

```bash
cd steam-game-database-roadmap
npm ci
npm run typecheck
npm run collect   # 重新采集全库数据（输出到 public/data/，约数分钟）
npm run build
```

数据刷新：Actions 页可手动运行 **PlayPulse data refresh**，也会每周一自动运行并把新数据提交回 `main`、重新部署。实时历史曲线与登录同步等可选功能见站内“部署与设置”页（需在 Supabase SQL Editor 按顺序执行 `supabase/sql/01_schema.sql`、`02_collector.sql`、`03_plus.sql`、`04_feedback_and_indexes.sql`，全部可重复运行；也可到站内「数据状态」页复制脚本；不执行也能正常浏览全部目录数据）。

墨序是一款运行在浏览器中的算法学习与写作工具。你可以用 Markdown 整理题解，在 C++ 工作台编写代码、管理样例和进行对拍，也可以通过函数画板、几何工具和文件比较辅助分析。

## 功能一览

### 题解写作

- 使用 Markdown 编辑文档，预览排版、代码和数学公式。
- 管理多个文档，并通过版本快照回看具体文件的修改。
- 使用命令面板、工具箱、主题和字号设置，调整工作方式。

### C++ 工作台

新建或打开 `.cpp` 文件，即可在墨序中切换到代码工作台。

- 编写 C++ 代码，使用语法高亮、补全、快捷键和诊断信息。按 `Ctrl+F`（macOS 为 `⌘F`）打开中文查找与替换面板，支持匹配计数、正则表达式、大小写和全词匹配；点击「展开替换」或在编辑器内按 `Ctrl+H` 可打开替换操作。
- 管理测试点，运行代码，查看输出、错误和与期望结果的比较。
- 导入题面和样例，使用 OI 模板与常用工具。
- 通过统一对拍工作台比较程序，记录种子和反例，并将数据回填到测试点。
- 使用 SPJ 检查非唯一答案。内置官方 testlib 头文件，提供整数、浮点序列、Yes/No、Case 格式和部分分等示例；支持常用的 `inf`、`ouf`、`ans` 读取接口以及 `quitf`、`quitp`、`quitpi` 和 `_pc` 结果。SPJ 工作台支持展开编辑、常用代码片段、判题器导入与下载，并可分别输入 `inf`、`ouf` 和 `ans` 独立测试 checker。使用洛谷文档所列的 testlib 0.9.45；墨序的编译设置与运行环境可能与洛谷不同。

C++ 运行、评测和对拍依赖在线编译服务；运行环境与实际 OJ 不完全相同，样例通过不代表提交一定通过。testlib 的常用 checker 场景已支持，但不保证覆盖全部功能或所有平台差异，交互题暂不支持。

### FC 文件比较

FC 支持直接输入文本或选择 `.in`、`.out`、`.ans`、`.txt` 等文件，在浏览器本地分块比较，不上传文件内容。

- **逐字节比较**：检查空格、换行等精确差异，定位第一个不同的字节。
- **忽略空白比较**：按 UTF-8 token 比较，定位第一个不同的 token。
- 支持拖入文件、交换两侧、停止比较和下载比较报告。大文件内容不会被渲染到文本框中。

FC 已实测比较 100 MiB 文件。token 模式要求文件为有效 UTF-8，单个 token 上限为 4 MiB。

### 绘图与辅助工具

- **2D 函数与几何**：绘制函数、进行几何构造并选择重合点。
- **3D 曲面**：调整网格、颜色、投影和旋转中心，观察曲面形态。
- **辅助工具**：通过工具箱使用代码查重、复杂度分析等工具。工作台也提供可配置的写作与代码助手。

## 快速开始

### 直接打开

直接访问 [poiensane.github.io/markdown](https://poiensane.github.io/markdown/)，或在本地用浏览器打开 `markdown/index.html`。文档编辑和部分本地工具可离线使用；在线编译、评测、对拍及其他联网功能需要网络。

1. 新建 Markdown 文档，开始编写题解。
2. 新建 C++ 文件，进入代码工作台，在「测试」中添加输入和期望输出。
3. 点击运行或评测，查看结果；需要比较文件时，打开侧栏的「FC 文件比较」。

`markdown/index.html` 是构建时的单文件快照，修改源码后需要重新构建并替换该文件。直接打开的本地文件地址不能用于跨设备分享；如需分享，请部署网站或导出数据。

### 从源码运行

建议使用 **Node.js 22 LTS**。在项目根目录执行：

```bash
npm ci
npm run dev
```

在浏览器中打开终端显示的地址。其他常用命令：

```bash
npm run typecheck  # 类型检查
npm test           # 自动化测试；部分测试需要 g++
npm run build      # 构建到 dist/index.html
```

C++ 工作台源码位于 `cpp-source/`。修改后，先重新生成嵌入资源，再构建主应用：

```bash
npm ci --prefix cpp-source
npm run build:cpp
npm run build
cp dist/index.html moxu-standalone.html
```

Windows 用户可使用文件管理器复制构建结果，或运行 `copy dist\index.html moxu-standalone.html`。若提交 C++ 工作台改动，也应提交更新后的 `src/cpp-workbench/embedded.html`。

## 本地大文件评测（Linux 命令行）

源码包提供 `scripts/local-judge.py`，使用本机 Python 3 和 g++，通过文件输入输出运行 C++，不将大数据嵌入源码或发送到 Wandbox。输入、参考答案和输出各支持最多 100 MiB；输出直接写入新文件，不会覆盖已有文件。

```bash
python3 scripts/local-judge.py --source main.cpp --input data.in --answer data.ans --output result.out --time 30 --memory 512
```

可选 `--spj checker.cpp` 使用随项目附带的 testlib 0.9.45；不提供参考答案时仅运行、不判定 AC。默认比较为逐字节比较；运行结果以 JSON 显示。可用 `python3 test/local-judge.test.py` 验证本机路径（测试会临时读写 100 MiB 文件）。

**安全提示：本地评测器不是安全沙箱，只能运行可信的程序和判题器。** 程序可能访问或修改本机文件及网络；资源限制不等于安全隔离。当前工具仅支持 Linux，未接入网页、在线服务或对拍功能；网页的 Wandbox 大数据和输出限制仍然存在。

## 部署到 GitHub Pages

1. 将项目内容上传到 GitHub 仓库根目录，保留 `.github/` 等隐藏文件；无需上传 `node_modules/` 和 `dist/`。
2. 在仓库的 **Settings → Pages** 中，将部署来源设为 **GitHub Actions**。
3. 推送到 `main` 分支，或在 Actions 中手动运行 **Deploy to GitHub Pages**。
4. 构建与部署成功后，访问 Pages 提供的地址。

工作流会安装依赖、检查类型、运行测试并构建主应用。它使用仓库中已有的 C++ 嵌入资源，不会自动重新构建 `cpp-source/`；修改子工作台后请先在本地执行 `npm run build:cpp` 并提交生成的资源。

## 数据、隐私与使用限制

- **本地保存**：文档和工作区数据主要保存在当前浏览器中，并非自动云同步。清理浏览器数据、使用无痕模式或更换设备可能导致数据丢失，请定期导出备份。
- **联网内容**：在线 C++ 运行、评测和对拍会向 Wandbox 发送代码与测试数据；其他联网服务也可能接收你提交的内容。请勿提交敏感信息，并注意第三方服务的可用性。
- **大文件**：C++ 测试面板可选择单个不超过 100 MiB 的文件；超过 2 MiB 的文件不会渲染，也不能用于当前在线运行或评测。刷新后需重新选择。在线评测单个输入或答案上限为 2 MiB，所有测试数据合计上限为 4 MiB；服务自身可能有更低限制。
- **输出**：在线结果最多接收 1 MiB。超出时会标记为截断，下载的也只是已接收部分，不能当作完整输出。
- **备份**：C++ 工作台支持 JSON 导入与导出；代码快照不等于完整工作区备份。分享备份前，请检查其中是否包含敏感内容。

## 项目结构

```text
src/                     主应用源码与 C++ 内嵌资源
cpp-source/              C++ 工作台源码
scripts/build-cpp.mjs    C++ 工作台构建脚本
test/                    自动化测试
docs/                    工作台说明与资料
moxu-standalone.html     可直接打开的单文件页面
```

更多 C++ 工作台信息见 [集成说明](docs/cpp-workbench.md)。项目未附许可证声明；第三方依赖及 testlib 的许可信息以其各自文件为准。

### FC 自定义比较语言

在 FC 文件比较中启用「自定义比较函数」，即可编辑 `compare.mx`。这是受限的声明式规则，不执行 JavaScript，也不能访问文件或网络：

```text
compare(left, right) {
  tokens;                // 必填：按 UTF-8 空白分隔的 token 逐项比较
  ignore_case;           // 可选：文本忽略大小写
  numeric(0.01, 0.000001); // 可选：绝对误差、相对误差，满足任一即可
}
```

规则可以删去可选项，以分号结尾；`//` 开始单行注释。非数值 token 按文本比较，token 数量必须相同。数值采用双精度浮点；绝对值超过安全整数上限、非有限或下溢为零的数值回退到文本比较。单个 token 最大 4 MiB。大文件比较在本机分块进行，不等同于在线评测支持大文件。

棋站首次联网等待「离线资源已备好」后可离线使用；清理站点数据后需重新缓存。局面扫描提供 18 项规则事实，不能代替战术计算。

棋站支持自由摆棋、FEN 六字段编辑与校验，以及分别设置双方棋力的 AI 对战；支持暂停、单步和从自定义局面开赛。FEN 不包含完整对局历史，棋力参数不等于实测等级分。
