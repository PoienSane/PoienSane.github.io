# 初中物理题库爬虫（双击即用）

## 怎么用
1. 把整个 `physics-crawler` 文件夹拷到 Windows 电脑上。
2. **双击 `START_CRAWLER.bat`**。
   - 电脑没有 Node.js → 自动下载便携版 Node（约 30MB，放在 `runtime\node`，不需要管理员权限）。
   - 自动 `npm install` 安装依赖（cheerio、katex），先走国内镜像，失败自动切官方源。
   - 自动打开浏览器监视页 `http://localhost:8765/`：实时日志、各题型/板块进度条、最新题目（图文 + KaTeX 公式渲染）、刚下载的图片。
3. 随时关窗口都行，**再次双击会自动续爬**（不会重复）。
4. 爬完后双击 `BROWSE_QUESTIONS.bat` 可离线浏览题库（题型/板块/来源/关键词筛选）。

## 数据源
精英家教网 初中物理题库（www.1010jiajiao.com/czwl），静态 HTML，包含：题干、选项、答案、解析、配图、来源试卷名。
程序先扫描"列表页"（含题型、来源试卷），按配额挑选，再抓"详情页"（答案+解析）。

## 输出结构（`output\`）
```
output\
  all_questions.jsonl            全部题目，一行一题
  by_type\<题型>.jsonl           按题型汇总
  questions\<题型>\<板块>\<id>.json   单题文件
  images\xx\<hash>.png           题目/答案/解析里的图片（JSON 里是相对路径）
  summary.json                   统计汇总
  logs\crawl.log                 日志
```
题型：选择题、填空题、填空大题、作图题、实验探究题、综合实验题、计算题、综合应用题、简答题
板块：声现象、光现象、透镜及其应用、物态变化、内能与热机、机械运动、质量与密度、力与运动、压强、浮力、功和机械能、简单机械、电路基础、欧姆定律、电功率、生活用电、电与磁、信息能源与材料、综合

每题 JSON 主要字段：`type topic tier(A中考真题/名校 B学校试卷 C其它) source year province stem options answer analysis images[]`。
`stem/options/answer/analysis` 是 HTML，**公式用 `$...$` 的 LaTeX 表示，并且每条都用 KaTeX 校验过**（不能渲染的自动回退成普通文本）；图片 `src` 为 `images/..` 相对路径。
网页里渲染：引入 katex 的 css/js + auto-render，分隔符只用 `$`。

## 配置 `config.json`（第一次运行自动生成，可改）
| 项 | 默认 | 说明 |
|---|---|---|
| targetTotal | 6000 | 目标总题数 |
| minPerType | 500 | 每种题型至少多少题（达到总量后只补缺的题型） |
| maxPerType | 1800 | 每种题型上限 |
| famousFirstPages | 1500 | 前 N 个列表页只收中考真题/名校/学校试卷来源 |
| maxScanPages | 30000 | 最多扫描列表页数（每页10题）；稀有题型没凑够就调大 |
| concurrency / delayMs | 5 / 150 | 并发与间隔，遇到限流程序会自动降速 |
| port | 8765 | 监视端口 |

想要每个题型都 5000+：把 `minPerType` 改成 5000、`maxPerType` 改成 8000、`targetTotal` 改成 45000、`maxScanPages` 改成 120000，重新运行（会续爬）。
