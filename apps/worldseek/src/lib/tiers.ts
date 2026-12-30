const NAMES = ["青铜", "白银", "黄金", "铂金", "钻石", "大师", "宗师", "传奇"];
export const tier = (sr: number) => NAMES[Math.max(0, Math.min(7, Math.floor((sr - 900) / 200)))];
