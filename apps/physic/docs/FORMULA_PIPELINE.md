# 公式排版归一化

站点把题目正文、选项、答案与解析里的公式统一写成 `$...$` 行内公式，由 KaTeX 渲染。归一化只改排版、不改题意：每条被改写的公式都要能重新被 KaTeX 解析，否则整条回退原样；歧义写法挂复核标记而不是猜。

## 范围

- 输入：`physics-exam-question-crawler/physics-crawler/output/all_questions.jsonl`（30,005 题快照）。
- 归一化点：`pipeline/math-normalize.mjs`，在 `pipeline/crawler-import.mjs` 的 `convertQuestion` 里通过 `normalizeMathFields` 作用于 `stem` / `options[].html` / `answer` / `analysis`，位置在题型、选项、答案识别之后，`auditMath` 之前。
- 只处理 HTML 文本节点；`<img>`、`<u>` 占位、表格结构、图片顺序都不动。

## 规则

| 类别 | 例子 | 说明 |
| --- | --- | --- |
| 裸变量 | `小球A` → `小球$A$`；`灯L1` → `灯$L_{1}$` | 前后是汉字（或 `、，,（(空格`）的单个大写字母；排除 `A股/O型/X光/U盘` 等词 |
| 数字+单位 | `60m` → `$60\,\mathrm{m}$` | 直立体单位，含复合单位 `m/s`、`km/h`、`N/kg` |
| 幂次 | `103` → `10^{3}`；`m3` → `m^{3}`；`cm2` → `cm^{2}` | `\times`、`×`、`*`、`x` 都当作乘号 |
| 负指数 | `$10$﹣$3$`、`$2.5\times 10$﹣$3\,\mathrm{N}$`、`$2.34\times 10$﹣3` | 跨段拆开的指数合并回一段公式 |
| 单位上标 | `m/s2` → `m/s^{2}`；`kg/cm3` → `\mathrm{kg/cm}^{3}` | 加速度、密度等复合单位 |
| 单位大小写 | `5Kg` → `$5\,\mathrm{kg}$`；`3KW` → `$3\,\mathrm{kW}$`；`360Km/h` → `$360\,\mathrm{km/h}$` | 单位符号大小写敏感（K 是开尔文） |
| OCR | `l₀⁶` → `10^{6}` | 只在 `\times` 之后识别，避免误伤变量 |
| 单位并回公式 | `$40\,\mathrm{km}$/h` → `$40\,\mathrm{km}/h$` | 公式后拆出去的 `/kg`、`/h`、`/s` |
| 温度 | `℃` → `^{\circ}\mathrm{C}`；`25°` → `25^{\circ}` | 只统一写法，不换算 |
| 空结构 | `$R_{}$` → `$R$`；`$$` → 删除 | 缺字符不猜内容 |

不可改动项：`10-3=7` 这类真减法、`\times 100`（布儒斯特角/百分比真值）、`U=IR` 之类的等式整体、单位 `m2/m3` 在变量上下文中的歧义（如 `$S=2S1$`）都不自动改写。

## 复核标记

| 标记 | 含义 | 当前数量（30,005 题） |
| --- | --- | --- |
| `needs_review_power_notation` | 归一化后仍残留幂次/单位缺陷 | 1 |
| `needs_review_formula_unbalanced` | `$` 数量不平衡（来源丢字符） | 15 |
| `needs_review_formula_fallback` | 来源带 `formulaFailed` | 65 |

自动组卷（`src/lib/paper.ts`）会把这些题从自动选题里排除，界面显示“待核”提示。

## 改动规模（快照构建 `stats.mathEdits`）

`lone-var` 41,257、`sub-var` 9,773、`quantity-var` 8,061、`power-ten` 2,924、`unit-power` 1,811、`empty-script` 1,211、`empty-math` 354、`bare-unit` 255、`unit-case` 159、`unit-merge` 141、`celsius` 41、`greek` 28、`var-eq` 10。

## 校验

```bash
cd apps/physic
node tests/math-normalize.mjs                       # 规则回归（幂次/负指数/单位/大小写/OCR/不可改动项/幂等）
node scripts/stage-crawler.mjs ../../physics-exam-question-crawler/physics-crawler/output /tmp/stage
node scripts/validate-crawler-roundtrip.mjs ../../physics-exam-question-crawler/physics-crawler/output /tmp/stage /tmp/roundtrip.json
```

- `validate-crawler-roundtrip.mjs` 把 LaTeX 排版壳（`\mathrm`、`\times`、`^{}`、`\,`、单位大小写、`l0→10`）剥掉后逐字比较源与产物的内容和图片顺序。最近一次：30,005 题、93,034 个字段、0 处不一致。
- KaTeX 审计：把每个 `$...$` 交给 `katex.renderToString(..., {throwOnError:true})`。最近一次：210,728 段公式全部可解析。
- 改动前后对比：`stats.mathEdits` 记录每类改动条数，`quality_flags` 记录残留复核项；两者都写进构建日志，便于逐条回溯。

## 已知不修

- 来源 OCR 把分式写成 `$6vkg/m3v$`（`v` 当分数线）：含义不确定，保留并挂 `needs_review_power_notation`。
- 来源截断（`$4\,\mathrm{cm}4,1厘米解析： 0.`）、`$=$` 孤立等号、`$R_{}$` 空下标一类，只能删空结构或保留原文，缺的字符不补。
- 源站本身用图片表示的公式仍保留图片，未做 OCR。
