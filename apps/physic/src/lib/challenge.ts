import type { Q } from "./types";

/** 实验题干中的复杂任务信号；是启发式排序，不等于考试难度或正确率。 */
export function experimentSignals(q: Q): string[] {
  const text = q.stem.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  const rules: [string, boolean][] = [
    ["数据或图像分析", /<table\b/i.test(q.stem) || /数据|图像|图象|图线|曲线|描点|表格/.test(text)],
    ["实验方案或推导", /设计|方案|改进|推导|表达式|关系式|实验步骤/.test(text)],
    ["误差或故障分析", /误差|偏大|偏小|故障|断路|短路|原因|分析|不合理/.test(text)],
    ["控制变量与多次实验", /控制变量|多次测量|多次实验|保持.{0,8}不变|改变.{0,8}(电阻|电压|质量|距离|温度)/.test(text)],
    ["定量计算", /计算|求出|求得|计算结果|表达式|关系式/.test(text)],
  ];
  return rules.filter(([, match]) => match).map(([name]) => name);
}

/** 最后两处可见填空的局部线索，只读题干，不从答案或解析倒推难度。 */
export function endingBlankSignals(q: Q): { blank: number; signals: string[] }[] {
  const text = q.stem.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  const blanks = [...text.matchAll(/_{2,}|＿{2,}/g)];
  return blanks.slice(-2).map((match, i) => {
    const start = match.index!;
    // 限制到同一句或同一小问，避免前面无关题干给简单尾空加分。
    const before = text.slice(0, start);
    const previousBlank = [...before.matchAll(/_{2,}|＿{2,}/g)].at(-1);
    const boundary = Math.max(previousBlank ? previousBlank.index! + previousBlank[0].length - 1 : -1, before.lastIndexOf("。"), before.lastIndexOf("；"), before.lastIndexOf(";"), before.lastIndexOf("！"), before.lastIndexOf("？"));
    let local = before.slice(boundary + 1).replace(/.*[（(][1-9][）)]/, "").replace(/.*[①②③④⑤⑴⑵⑶⑷⑸]/, "");
    local = local.slice(-160);
    const after = text.slice(start + match[0].length).split(/[。；;！？\n_＿]/, 1)[0].slice(0, 50);
    const context = local + " 空 " + after;
    const signals: string[] = [];
    if (/表达式|关系式|推导|用.{0,30}(表示|表达)|[用由].{0,20}(字母|符号).{0,20}(表示|表达)/.test(context)) signals.push("表达式或推导");
    if (/设计.{0,30}(方案|实验|步骤|电路)|(?:实验|测量|操作).{0,12}步骤|补全.{0,12}(方案|步骤|电路)|改进.{0,15}(方案|装置|实验)/.test(context)) signals.push("方案或步骤设计");
    if (/(误差|偏大|偏小).{0,20}(原因|分析|影响|判断)|(?:分析|判断).{0,15}(误差|偏大|偏小)/.test(context)) signals.push("误差分析");
    if (/(?:根据|利用|分析).{0,30}(?:数据|图像|图象|图线|曲线).{0,35}(?:计算|求出|求得|关系|规律|表达式)|(?:计算|求出|求得).{0,30}(?:数据|图像|图象|图线)/.test(context)) signals.push("数据或图像定量分析");
    return { blank: blanks.length - Math.min(2, blanks.length) + i + 1, signals };
  });
}
