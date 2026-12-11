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
