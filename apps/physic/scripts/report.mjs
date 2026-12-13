// 由 data/reports/*.json 生成 docs/QA_REPORT.md 与 docs/BLUEPRINT_REPORT.md（全部数字来自实测，不手写）
import fs from 'node:fs';
const R = (f) => JSON.parse(fs.readFileSync('data/reports/' + f, 'utf8'));
const st = R('stats.json'), qa = R('qa.json');
let pq = []; try { pq = R('paper_qa.json'); } catch {}
const tbl = (o) => '| 项 | 数量 |\n|---|---|\n' + Object.entries(o).map(([k, v]) => `| ${k} | ${v} |`).join('\n');
const goal = st.total_in_bank >= 4000 ? '✅ 已达 4000' : `❌ 未达 4000（差 ${4000 - st.total_in_bank}）`;
const okAll = pq.reduce((a, r) => a + r.蓝图达标, 0), nAll = pq.reduce((a, r) => a + r.份数, 0);
const md = `# QA_REPORT.md（自动生成，所有数字为实测）

生成时间：${qa.generated_at}

## 1. 题量
- 入库真题：**${st.total_in_bank}** ${goal}
- 抓取页数 ${st.pages_cached} → 解析成功 ${st.parsed} → 缺答案移入“待补充池” ${st.answer_missing_pending} → 剔除 ${JSON.stringify(st.dropped)} → 近似重复合并 ${st.duplicates_merged}
- 含图题 ${st.with_images}；题干自带年份/来源标注的题 **${st.with_source_tag}**（来源页不提供试卷名/学校，见 SOURCES.md）

## 2. 分布
**年级（沪粤口径）**\n\n${tbl(st.by_grade)}\n\n**题型**\n\n${tbl(st.by_type)}\n\n**难度（全库规则重评 L1~L5；题干结构与任务信号估计，非来源正确率或人工实测）**\n\n${tbl(st.by_level)}\n\n**板块**\n\n${tbl(st.by_domain)}\n\n**单元标签**\n\n${tbl(st.by_unit)}\n\n**专题标签**\n\n${tbl(st.by_topic)}\n\n样本不足 15 题的专题标签：${st.topics_under_15.join('、') || '无'}

## 3. 数据校验（scripts/qa.mjs）
${tbl({ '检查失败项(题数)': JSON.stringify(qa.checks), '引用图片总数': qa.images_referenced, '图片断链': qa.images_broken, 'KaTeX 解析错误': qa.katex.parse_errors + '（源站公式为图片，无 LaTeX；' + qa.katex.note.split('；')[1] + '）', '标签覆盖率(%)': qa.tag_coverage, '填空题总数': qa.blank_structured.fill_in_total, '可自动判分的填空题(空数=答案数)': qa.blank_structured.auto_gradable, '残留精确重复': qa.exact_dup_remaining, '使用上下标结构规则还原的页面数': qa.heuristic_script_pages })}

**答案一致性（独立规则：选择题解析中的“故选X”对比答案字母）**：可比较 ${qa.answer_consistency.comparable_choice_questions} 题，不一致 **${qa.answer_consistency.mismatches}** 题，已列入 \`data/reports/qa.json → answer_consistency.mismatch_list\` 待人工复核。5% 抽样清单（${qa.spot_check_5pct.size} 题）在同一文件，**人工抽检尚未执行**。

## 4. 组卷验收（scripts/paper-qa.mjs，每类 20 份，seed 可复现）
${pq.length ? `共 ${nAll} 份，蓝图达标（题型题量齐全且总分对）${okAll} 份。\n\n| 试卷 | 份数 | 达标 | 重复题 | 平均难度 | 难度分值比(易:中:难) | 缺口 |\n|---|---|---|---|---|---|---|\n` + pq.map((r) => `| ${r.试卷} | ${r.份数} | ${r.蓝图达标} | ${r.重复题} | ${r.平均难度} | ${r.难度分值比_易中难} | ${Object.entries(r.缺口).map(([k, v]) => `${k}×${v}`).join('；') || '—'} |`).join('\n') : '尚未运行。'}

## 5. 未完成 / 未验证项（如实）
- ❌ **Playwright 渲染回归（200 题截图对比）未做**：沙箱无 Chromium 运行所需系统库（libnss3 等）。已用脚本检查图片可解码、HTML 中无残留标记，但**未做视觉比对**。
- ❌ **未生成 10 份预置 PDF 样例**：PDF 走浏览器打印（CSS @page，含“第 X 页，共 Y 页”），未在沙箱内渲染验收。
- ❌ **未用 KaTeX**：源站公式是 PNG 图片，保留原图而不做 OCR 猜测；上下标由结构规则还原为 <sub>/<sup>。
- ❌ **蓝图未经深圳中考/名校真题统计校准**：缺少带分值的真卷（见 SOURCES.md），当前为通用默认蓝图，已在每份试卷报告里标注。
- ❌ 难度无来源系数，未做 LLM 交叉验证；标签为规则打标，复核清单见 needs_review.json。
- ❌ 搜索未用 Web Worker/MiniSearch（服务端 SQL ILIKE），无 PWA，无虚拟滚动（改为分页追加）。
`;
fs.writeFileSync('docs/QA_REPORT.md', md);
const bp = `# BLUEPRINT_REPORT.md

## 结论先行
**没有按“近 5 年深圳中考 + 名校卷真题统计”校准蓝图**：数据源（精英家教网单题页）不含试卷名、分值和题号，无法还原整卷结构。因此：
1. 当前蓝图是**通用默认值**（单选10×3、填空6×3、作图2×3、实验3×22、计算2×16、综合1×8 = 100 分；期中/期末/单元测为缩略版），代码见 \`src/lib/paper.ts → PRESETS\`；
2. 每份试卷在页面左侧输出“蓝图符合度报告”：题型题量、板块（力/电/热/光/声/磁）、难度档、均分、重复题数、缺口；
3. 难度配比按分值 **易(L1-2):中(L3):难(L4-5) = 6:3:1** 做缺口最大者优先的贪心选择；难度来自全库规则估计，不代表来源正确率或人工实测；
4. 中考蓝图含板块目标比例（力38%/电32%/热12%/光8%/声3%/磁7%）为**默认假设值**，非统计结果。

## 约束求解（src/lib/paper.ts）
槽位(题型,分值) → 候选池(范围: 册/单元) → mulberry32(seed) 随机贪心：已选题去重、simhash 汉明距离≤3 视为近似重复并排除、难度档/板块按缺口最大者优先、同专题尽量不重复；某槽位无候选时**留空并输出缺口提示，不凑数**。URL hash 保存 preset/grade/unit/seed，可分享、可复现。

## 题库实际分布（用于后续校准）
- 题型：${JSON.stringify(st.by_type)}
- 难度：${JSON.stringify(st.by_level)}
- 板块：${JSON.stringify(st.by_domain)}
- 年级：${JSON.stringify(st.by_grade)}

注：题型分布明显偏向“实验探究/综合分析”，作图与多选题偏少，会在对应槽位造成缺口，详见 QA_REPORT 的组卷验收表。

## 如何校准
拿到带分值的真卷（深圳中考/名校 docx/pdf）后，统计各题型题量、分值、板块占比，写入 \`data/blueprints/*.json\` 并替换 PRESETS。
`;
fs.writeFileSync('docs/BLUEPRINT_REPORT.md', bp);
console.log('reports written');
