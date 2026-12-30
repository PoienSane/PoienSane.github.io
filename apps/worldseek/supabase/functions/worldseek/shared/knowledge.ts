import type { Env } from "./engine.ts";

export type Fact = { code: string; drive: "L" | "R"; script: string; sign: string; climate: string; tips: string[] };

const EU = "维也纳（欧洲）", AS = "维也纳（亚洲）", AF = "维也纳（非洲）", AM = "MUTCD（美洲）", OC = "MUTCD（大洋洲）", CNS = "中国国标", JP = "日本体系";

// code|drive|script|sign|climate|clue;clue;clue
const C = `
US|R|拉丁|${AM}|温带大陆|黄色中心双实线；黄色菱形警告牌；州际公路红蓝盾形标号；木质电线杆密布
CA|R|拉丁|${AM}|温带大陆|路牌常见英法双语（魁北克只用法语）；限速牌写 MAXIMUM；针叶林与宽阔路肩
MX|R|拉丁|${AM}|半干旱|西班牙语店招；限速牌为红圈配 km/h；彩色平顶混凝土房屋
BR|R|拉丁|${AM}|热带草原|葡萄牙语（ã、ç、ão）；红色土壤常见；电线杆多为带孔混凝土方杆
AR|R|拉丁|${AM}|温带大陆|西班牙语；广阔潘帕斯草原；车牌为南共市蓝色顶条样式
CL|R|拉丁|${AM}|地中海|西班牙语；安第斯山脉常在东侧可见；路边有小型纪念神龛
CO|R|拉丁|${AM}|热带雨林|黄色车牌；西班牙语；地形起伏大、植被翠绿
PE|R|拉丁|${AM}|荒漠|沿海极干旱、山区高原；三轮摩托车常见
UY|R|拉丁|${AM}|亚热带湿润|缓坡草场与桉树林；西班牙语
EC|R|拉丁|${AM}|热带雨林|安第斯高地；黄色出租车
BO|R|拉丁|${AM}|高原高山|高海拔荒原与红砖房
GB|L|拉丁|${EU}|温带海洋|靠左行驶；后车牌黄色、前车牌白色；里程用英里；砖砌联排房屋
IE|L|拉丁|${EU}|温带海洋|靠左行驶；路牌爱尔兰语（斜体）与英语双语；限速单位 km/h
FR|R|拉丁|${EU}|温带海洋|法语；车牌两侧蓝条；白色路边界桩带红顶或黄顶
DE|R|拉丁|${EU}|温带海洋|德语（ß、ä、ö、ü）；黄色菱形优先道路牌；道路与标线规整
NL|R|拉丁|${EU}|温带海洋|黄色车牌；红色自行车道；地势极平、运河密布
BE|R|拉丁|${EU}|温带海洋|红字白底车牌；荷兰语与法语分区
CH|R|拉丁|${EU}|高原高山|黄色人行横道线；红底白十字；阿尔卑斯地形
AT|R|拉丁|${EU}|温带大陆|德语；红白红路边标识；山地与木屋
IT|R|拉丁|${EU}|地中海|意大利语；车牌两端都有蓝条；赭黄色墙面与柏树
ES|R|拉丁|${EU}|地中海|西班牙语；橄榄树与干燥丘陵；限速牌白底红圈
PT|R|拉丁|${EU}|地中海|葡萄牙语；彩色瓷砖外墙；红瓦屋顶
PL|R|拉丁|${EU}|温带大陆|波兰语（ł、ż、ś）；黄底三角警告牌
CZ|R|拉丁|${EU}|温带大陆|捷克语（ř、ů）；红白相间的路桩反光
SK|R|拉丁|${EU}|温带大陆|斯洛伐克语（ľ、ĺ、ŕ）；喀尔巴阡丘陵
HU|R|拉丁|${EU}|温带大陆|匈牙利语（ő、ű）；大平原
RO|R|拉丁|${EU}|温带大陆|罗马尼亚语（ș、ț）；电线杆密集、马车偶见
BG|R|西里尔|${EU}|温带大陆|西里尔字母且 ъ 使用频繁
RS|R|西里尔|${EU}|温带大陆|西里尔与拉丁字母并用（ђ、ћ）
HR|R|拉丁|${EU}|地中海|克罗地亚语（đ、č）；亚得里亚海岸石灰岩
SI|R|拉丁|${EU}|温带大陆|阿尔卑斯风格村落与整洁道路
GR|R|希腊|${EU}|地中海|希腊字母；白墙蓝窗；干燥山地
TR|R|拉丁|${EU}|半干旱|土耳其语（ğ、ı、ş）；清真寺宣礼塔；红色限速牌
SE|R|拉丁|${EU}|温带大陆|瑞典语（å、ä、ö）；黄底红圈限速牌；红色木屋
NO|R|拉丁|${EU}|寒带|挪威语（ø、æ）；黄色中心线；峡湾地形
DK|R|拉丁|${EU}|温带海洋|丹麦语（ø、æ）；地势平缓、自行车道
FI|R|拉丁|${EU}|寒带|芬兰语长单词与双元音；黄色中心线；湖泊与松林
IS|R|拉丁|${EU}|寒带|冰岛语（þ、ð）；无树火山地貌
EE|R|拉丁|${EU}|温带大陆|爱沙尼亚语双元音多（õ）
LV|R|拉丁|${EU}|温带大陆|拉脱维亚语长音符（ā、ē）
LT|R|拉丁|${EU}|温带大陆|立陶宛语（ė、ų）
UA|R|西里尔|${EU}|温带大陆|西里尔字母含 і、ї、є
BY|R|西里尔|${EU}|温带大陆|西里尔字母含 ў
RU|R|西里尔|${EU}|温带大陆|西里尔字母含 ы、э、ъ；宽阔道路与板式住宅
GE|R|格鲁吉亚|${EU}|亚热带湿润|圆润的格鲁吉亚字母
AM|R|亚美尼亚|${EU}|半干旱|亚美尼亚字母；火山高原
KZ|R|西里尔|${AS}|半干旱|西里尔含 қ、ә、ң；无垠草原
KG|R|西里尔|${AS}|高原高山|天山雪峰与牧场
UZ|R|拉丁|${AS}|荒漠|拉丁与西里尔混用；白色雪佛兰极多
MN|R|西里尔|${AS}|半干旱|西里尔含 ө、ү；草原与蒙古包
JP|L|日文|${JP}|亚热带湿润|靠左行驶；假名与汉字；蓝色方形路牌；电线杆上黄黑条纹
KR|R|韩文|${AS}|温带季风|谚文；黄色中心线；密集高层公寓
CN|R|简体汉字|${CNS}|亚热带湿润|简体汉字；绿色高速路牌、蓝色城市路牌；蓝牌小客车与绿牌新能源车
TH|L|泰文|${AS}|热带季风|靠左行驶；泰文；成束的架空电线
VN|R|拉丁|${AS}|热带季风|越南语多重声调符号；摩托车海；窄面宽高楼房
MY|L|拉丁|${AS}|热带雨林|靠左行驶；马来语（Jalan 表示路）；黑底白字车牌
SG|L|拉丁|${AS}|热带雨林|靠左行驶；英中马泰四语；组屋与精整绿化
ID|L|拉丁|${AS}|热带雨林|靠左行驶；印尼语；摩托车密集、红瓦屋顶
PH|R|拉丁|${AM}|热带季风|靠右行驶；英语与他加禄语；吉普尼公交
KH|R|高棉文|${AS}|热带草原|高棉文；红土路与高脚屋
LA|R|老挝文|${AS}|热带季风|老挝文圆润，类似泰文但靠右行驶
MM|R|缅文|${AS}|热带季风|圆圈状缅文；右舵车靠右行驶
IN|L|天城文|${AS}|热带季风|靠左行驶；多种印度文字与英语；黄色车牌营运车
BD|L|天城文|${AS}|热带季风|靠左；孟加拉文；人力车密集
LK|L|天城文|${AS}|热带季风|靠左；僧伽罗文圆润；嘟嘟车
NP|L|天城文|${AS}|高原高山|靠左；天城文；喜马拉雅山地
PK|L|阿拉伯|${AS}|半干旱|靠左；乌尔都文；装饰华丽的卡车
BT|L|天城文|${AS}|高原高山|靠左；藏文式装饰建筑
IL|R|希伯来|${EU}|地中海|希伯来文、阿拉伯文、英文三语路牌
JO|R|阿拉伯|${AS}|荒漠|阿拉伯文与英文；米黄色石灰岩建筑
AE|R|阿拉伯|${AS}|荒漠|阿英双语；现代高楼与沙漠
SA|R|阿拉伯|${AS}|荒漠|阿拉伯文；宽阔公路与荒漠
IR|R|阿拉伯|${AS}|半干旱|波斯文（پ、چ、گ）
EG|R|阿拉伯|${AF}|荒漠|东阿拉伯数字车牌；尼罗河绿洲
MA|R|阿拉伯|${AF}|地中海|阿拉伯文与法语并用；红棕色建筑
TN|R|阿拉伯|${AF}|地中海|阿拉伯文与法语；白墙蓝门
SN|R|拉丁|${AF}|热带草原|法语；沙质土壤与黄黑出租车
GH|R|拉丁|${AF}|热带草原|英语；红土与手绘店招
NG|R|拉丁|${AF}|热带草原|英语；黄色出租车与摩的
KE|L|拉丁|${AF}|热带草原|靠左；英语与斯瓦希里语；红土与相思树
TZ|L|拉丁|${AF}|热带草原|靠左；斯瓦希里语招牌
UG|L|拉丁|${AF}|热带草原|靠左；鲜红土壤、香蕉林
RW|R|拉丁|${AF}|热带草原|靠右；梯田丘陵、街道整洁
ZA|L|拉丁|${AF}|半干旱|靠左；英语与南非荷兰语；黄色路肩线
BW|L|拉丁|${AF}|半干旱|靠左；稀树灌丛平原
NA|L|拉丁|${AF}|荒漠|靠左；砂石公路与纳米布荒漠
AU|L|拉丁|${OC}|半干旱|靠左；红色内陆与桉树；黄色菱形袋鼠警示牌
NZ|L|拉丁|${OC}|温带海洋|靠左；毛利语地名；起伏绿色牧场
`;

export const FACTS: Record<string, Fact> = Object.fromEntries(
  C.trim().split("\n").map((l) => {
    const [code, drive, script, sign, climate, tips] = l.split("|");
    return [code, { code, drive: drive as "L" | "R", script, sign, climate, tips: tips.split("；") }];
  }),
);

export type CnFact = { key: string; name: string; plate: string; climate: string; drive: "L" | "R"; script: string; sign: string; tips: string[] };
const P = `
北京|京|温带季风|槐树与灰色屋顶；环路编号体系；京牌
天津|津|温带季风|海河沿线欧式建筑；渤海湾盐田
河北|冀|温带季风|华北平原麦田与杨树行道树
山西|晋|温带大陆|黄土丘陵、窑洞与煤运卡车
内蒙|蒙|半干旱|蒙汉双语招牌（竖写蒙古文）；草原与风机
辽宁|辽|温带季风|老工业城市；玉米田与丘陵
吉林|吉|温带大陆|黑土地；延边地区朝汉双语招牌
黑龙|黑|温带大陆|俄式建筑；白桦林与大田
上海|沪|亚热带湿润|梧桐树街道；里弄与超高层
江苏|苏|亚热带湿润|水网密布、白墙黛瓦
浙江|浙|亚热带湿润|丘陵茶园与整洁村居别墅
安徽|皖|亚热带湿润|徽派马头墙
福建|闽|亚热带湿润|红砖厝与燕尾脊；榕树
江西|赣|亚热带湿润|红壤丘陵与水稻田
山东|鲁|温带季风|红瓦房顶；胶东海岸
河南|豫|温带季风|一望无际的平原农田
湖北|鄂|亚热带湿润|江汉平原湖塘
湖南|湘|亚热带湿润|红壤、水稻与丘陵
广东|粤|亚热带湿润|骑楼、握手楼；棕榈科行道树
广西|桂|亚热带湿润|喀斯特峰林；壮汉双语路牌
海南|琼|热带季风|椰子树、热带海岸；电动车多
重庆|渝|亚热带湿润|山城立交、高架与雾气；黄色出租车
四川|川|亚热带湿润|盆地多云；竹林与川西高原
贵州|贵|亚热带湿润|喀斯特山地、大量桥梁隧道
云南|云|亚热带湿润|高原红土、蓝天强光
西藏|藏|高原高山|藏汉双语；经幡与雪山
陕西|陕|温带大陆|黄土塬与秦岭
甘肃|甘|半干旱|河西走廊戈壁与祁连雪峰
青海|青|高原高山|高原草甸、盐湖；藏汉双语
宁夏|宁|半干旱|黄河灌区与回族风格建筑
新疆|新|荒漠|维汉双语（阿拉伯字母）；戈壁与绿洲白杨
台湾|台|亚热带湿润|繁体字；机车瀑布；槟榔摊与铁皮屋顶
香港|港|亚热带湿润|靠左行驶；繁体中文与英文；双层巴士
澳门|澳|亚热带湿润|靠左行驶；中葡双语路牌
`;
export const CN_FACTS: CnFact[] = P.trim().split("\n").map((l) => {
  const [key, plate, climate, tips] = l.split("|");
  const trad = ["台湾", "香港", "澳门"].includes(key);
  return { key, name: key === "内蒙" ? "内蒙古" : key === "黑龙" ? "黑龙江" : key, plate, climate, drive: ["香港", "澳门", "台湾"].includes(key) ? "L" : "R", script: trad ? "繁体汉字" : "简体汉字", sign: key === "香港" || key === "澳门" ? "维也纳（亚洲）" : "中国国标", tips: tips.split("；") };
});
export const cnFact = (provinceZh: string) => {
  // Natural Earth uses full administrative names, while the compact knowledge
  // catalogue uses two historical short keys. Normalize before matching so
  // Inner Mongolia and Heilongjiang do not silently fall back to generic clues.
  const normalized = provinceZh.startsWith("内蒙古") ? "内蒙" : provinceZh.startsWith("黑龙江") ? "黑龙" : provinceZh;
  return CN_FACTS.find((f) => normalized.startsWith(f.key));
};

export const CONFUSION_GROUPS: string[][] = [
  ["SE", "NO", "FI"], ["DK", "NL", "BE"], ["DE", "AT", "CH"], ["CZ", "SK", "PL", "HU"], ["EE", "LV", "LT"], ["RS", "HR", "SI", "BG"], ["RU", "UA", "BY"], ["ES", "PT", "IT"], ["GB", "IE"],
  ["AR", "UY", "CL"], ["CO", "EC", "PE", "BO"], ["US", "CA"], ["AU", "NZ"], ["ZA", "BW", "NA"], ["KE", "UG", "TZ"], ["TH", "LA", "KH", "MM"], ["MY", "ID", "SG"], ["IN", "BD", "LK", "NP"], ["AE", "SA", "JO"], ["KZ", "KG", "MN", "UZ"],
];
export const CN_CONFUSION: string[][] = [["河北", "河南", "山东", "山西"], ["江苏", "浙江", "上海", "安徽"], ["湖北", "湖南", "江西"], ["广东", "广西", "福建", "海南"], ["四川", "重庆", "贵州"], ["辽宁", "吉林", "黑龙"], ["甘肃", "宁夏", "陕西", "青海"], ["西藏", "青海"]];

const DEFAULT: Fact = { code: "??", drive: "R", script: "拉丁", sign: AF, climate: "热带草原", tips: ["观察文字、车牌、植被和道路标线来缩小范围"] };

export function envOf(cc: string, provinceZh: string, lat: number): Env {
  if (cc === "CN") {
    const f = cnFact(provinceZh);
    return { script: f?.script ?? "简体汉字", sign: f?.sign ?? CNS, climate: f?.climate ?? "亚热带湿润", drive: f?.drive ?? "R", lat };
  }
  const f = FACTS[cc] ?? DEFAULT;
  let climate = f.climate;
  const al = Math.abs(lat);
  // very large countries: refine by latitude
  if (["US", "CA", "RU", "BR", "AU", "CL", "AR"].includes(cc)) {
    if (al < 12) climate = "热带雨林";
    else if (al < 24) climate = "热带草原";
    else if (al < 33) climate = cc === "AU" ? "半干旱" : "亚热带湿润";
    else if (al < 50) climate = f.climate;
    else if (al < 62) climate = "温带大陆";
    else climate = "寒带";
  }
  return { script: f.script, sign: f.sign, climate, drive: f.drive, lat };
}

export function confusable(truthCc: string, truthP: string, guessCc: string, guessP: string): boolean {
  if (truthCc === "CN" && guessCc === "CN") {
    const truthKey = cnFact(truthP)?.key ?? truthP;
    const guessKey = cnFact(guessP)?.key ?? guessP;
    return CN_CONFUSION.some((g) => g.some((k) => truthKey.startsWith(k)) && g.some((k) => guessKey.startsWith(k)));
  }
  return CONFUSION_GROUPS.some((g) => g.includes(truthCc) && g.includes(guessCc));
}
