// 题库公式排版归一化：只修复“排版事实”，不改题意、不补缺失数值。
//
// 上游把上下标压平后留下可判定的排版错误（10³ → 103、cm³ → cm3、R₁ → R1、
// kg/m³ → kg/m3）。这里逐处改写、逐条记录 before/after，并对改完的公式做
// KaTeX 校验；校验失败就保持原文，交给 needs_review_* 标记人工核对。
//
// 约定：
// - 只处理 HTML 文本节点，不动标签、属性、图片地址；
// - 已有 `$...$` 只做公式内部修复；`$...$` 之外只改高置信度的公式片段；
// - 不猜测缺失的变量下标内容（`R_{}` 只去掉空花括号，不补字母）；
// - 选项标签（A．B．C．D．）、英文单词、U盘/T恤 等词语不当作公式。
import katex from "katex";

const CJK = "\\u4e00-\\u9fa5";
const MINUS = "﹣−—–－-";
const MATH_TOKEN = /\u0001(\d+)\u0001/g;

export function katexOk(latex) {
  try {
    katex.renderToString(latex, { throwOnError: true, strict: "ignore", trust: false, output: "html" });
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ math */

const UNIT = "(?:kg/m|g/cm|N/kg|J/kg|W/m|m/s|km/h|kg|mg|g|cm|dm|mm|km|m|N|kJ|J|kW|W|mV|V|mA|A|kPa|Pa|kHz|Hz|min|s|L|mL|t|Ω|℃)";

/** 单位在 LaTeX 里的写法：Ω 用 \Omega，℃ 用 ^\circ\mathrm{C}，其余直立体。 */
function unitTex(unit) {
  if (unit === "Ω") return "\\Omega";
  if (unit === "℃") return "^\\circ\\mathrm{C}";
  return `\\mathrm{${unit}}`;
}

/** 10 的幂被压平：\times 103 → \times 10^{3}（只接受 2..9、10..19）。 */
function repairPowerTen(latex, edits) {
  let out = latex.replace(/(\\times\s*)10\s*([2-9]|1[0-9])(?![\d}])/g, (m, head, exp) => {
    const after = `${head}10^{${exp}}`;
    edits.push({ kind: "power-ten", before: m, after });
    return after;
  });
  // 上游偶尔把乘号写成 * 或 x：0.6*103 → 0.6\times 10^{3}
  out = out.replace(/([0-9.)}])\s*[*×xX]\s*10\s*([2-9]|1[0-9])(?![\d}])/g, (m, coef, exp) => {
    const after = `${coef}\\times 10^{${exp}}`;
    edits.push({ kind: "power-ten", before: m, after });
    return after;
  });
  return out;
}

/** 数学模式里被压平的负指数：$10-3\,\mathrm{m}$ → $10^{-3}\,\mathrm{m}$。 */
function repairTenMinus(latex, edits) {
  return latex
    .replace(
      new RegExp(`(?<![0-9A-Za-z\\\\^])10\\s*([${MINUS}])\\s*([1-9])(?![0-9}])(?=\\s*(?:\\\\,)?\\s*(?:\\\\mathrm|\\\\times|\\\\Omega|\\\\circ|$))`, "g"),
      (m, sign, exp) => {
        const after = `10^{-${exp}}`;
        edits.push({ kind: "power-ten", before: m, after });
        return after;
      }
    )
    .replace(
      new RegExp(`(?<![0-9A-Za-z\\\\^])10\\s+([2-9]|1[0-9])(?![0-9}])(?=\\s*(?:\\\\,)?\\s*\\\\mathrm)`, "g"),
      (m, exp) => {
        const after = `10^{${exp}}`;
        edits.push({ kind: "power-ten", before: m, after });
        return after;
      }
    );
}

/** 单位上标 \mathrm{cm}2 / \mathrm{kg/m}3 / \mathrm{m3} → ^{2} / ^{3}。 */
function repairUnitPower(latex, edits) {
  let out = latex.replace(/\\mathrm\{([^{}]*)\}\s*([23])(?![\d}])/g, (m, unit, exp) => {
    // 长度单位后面跟 2/3 是面积、体积；m/s2 是加速度。
    if (!/(?:^|\/)(?:m|cm|dm|mm|km)$/.test(unit) && !(unit === "m/s" && exp === "2")) return m;
    const after = `\\mathrm{${unit}}^{${exp}}`;
    edits.push({ kind: "unit-power", before: m, after });
    return after;
  });
  out = out.replace(/\\mathrm\{((?:kg\/m|g\/cm|kg|g|cm|dm|mm|km|m))\s*([23])\}/g, (m, unit, exp) => {
    const after = `\\mathrm{${unit}^{${exp}}}`;
    edits.push({ kind: "unit-power", before: m, after });
    return after;
  });
  // 单位整体写成裸文本：$kg/m3$、$g/cm3$、$N/kg$。只认带斜杠的复合单位，
  // 避免把 c·m（比热容×质量）、m（质量）等变量积误当单位。
  out = out.replace(/(?<![\\\w{])(kg\/m|g\/cm|N\/kg|J\/kg|W\/m)\s*([23])?(?![\w}])/g, (m, unit, exp) => {
    if (!exp) return m;
    const after = `\\mathrm{${unit}^{${exp}}}`;
    edits.push({ kind: "bare-unit", before: m, after });
    return after;
  });
  return out;
}

/** 规范化一条 `$...$` 里的 LaTeX（不含两侧 $）。 */
export function normalizeTex(tex, edits = []) {
  const start = edits.length;
  let out = tex;
  out = repairPowerTen(out, edits);
  // OCR 把 10 写成 l₀：\times l_{0}^{6} → \times 10^{6}
  out = out.replace(/(\\times\s*)l\s*_?\{?0\}?\s*\^\{?([0-9]{1,2})\}?/g, (m, head, exp) => {
    const after = `${head}10^{${exp}}`;
    edits.push({ kind: "power-ten", before: m, after });
    return after;
  });
  // 单位大小写：\mathrm{Kg} → \mathrm{kg}
  out = out.replace(/\\mathrm\{(KG|Kg|KM|Km|KW|Cm|Mm|ML|ML|Kj|KJ)\}/g, (m, unit) => {
    const map = { KG: "kg", Kg: "kg", KM: "km", Km: "km", KW: "kW", Cm: "cm", Mm: "mm", ML: "mL", Kj: "kJ", KJ: "kJ" };
    const after = `\\mathrm{${map[unit]}}`;
    edits.push({ kind: "unit-case", before: m, after });
    return after;
  });
  out = repairTenMinus(out, edits);
  out = repairUnitPower(out, edits);
  // 公式里被压平的复合单位：kg/cm3 → \mathrm{kg/cm}^{3}
  out = out.replace(/(?<![A-Za-z\\}])(kg|g|mg|cm|mm|dm|m|L)\s*\/\s*(cm|mm|dm|m|kg|g|mL|L)\s*([23])(?![0-9])/g, (m, a, b, exp) => {
    const after = `\\mathrm{${a}/${b}}^{${exp}}`;
    edits.push({ kind: "unit-power", before: m, after });
    return after;
  });

  // 希腊字母后跟数字：\eta 2 → \eta_{2}
  out = out.replace(/\\(rho|eta|mu|Omega|Delta)\s*(\d)(?![\d}])/g, (m, cmd, sub) => {
    const after = `\\${cmd}_{${sub}}`;
    edits.push({ kind: "sub-var", before: m, after });
    return after;
  });
  // \mathrm{h}2 这种把变量写成直立体又压平下标的情况：h2 → h_{2}
  out = out.replace(/\\mathrm\{h\}\s*(\d)(?![\d}])/g, (m, sub) => {
    const after = `h_{${sub}}`;
    edits.push({ kind: "sub-var", before: m, after });
    return after;
  });
  // 数学模式里被压平的数字下标：G2、h2、t3（排除单位、函数名和已带下标的情形）
  out = out.replace(/(?<![A-Za-z0-9\\^_{}])([A-Za-z])(\d)(?![\dA-Za-z])/g, (m, letter, sub) => {
    const after = `${letter}_{${sub}}`;
    edits.push({ kind: "sub-var", before: m, after });
    return after;
  });

  // 空上下标：来源缺字符，不猜内容，只去掉空花括号。
  out = out.replace(/([_^])\{\s*\}/g, (m) => {
    edits.push({ kind: "empty-script", before: m, after: "" });
    return "";
  });
  // 温度与角度
  out = out.replace(/℃/g, (m) => {
    edits.push({ kind: "celsius", before: m, after: "^\\circ\\mathrm{C}" });
    return "^\\circ\\mathrm{C}";
  });
  out = out.replace(/(?<![\\^])°/g, (m) => {
    edits.push({ kind: "degree", before: m, after: "^\\circ " });
    return "^\\circ ";
  });
  out = out.replace(/ {2,}/g, " ");

  // 改动后的公式必须仍能被 KaTeX 解析，否则整条公式回退。
  if (edits.length > start && !katexOk(out)) {
    edits.splice(start);
    return tex;
  }
  return out;
}

/* ----------------------------------------------------------------- plain */

function maskMath(text, store) {
  return text.replace(/\$[^$]*\$/g, (m) => `\u0001${store.push(m) - 1}\u0001`);
}
function unmaskMath(text, store) {
  return text.replace(MATH_TOKEN, (m, i) => store[+i] ?? m);
}
/** 只在数学模式之外执行一条替换。 */
function outside(text, replacer) {
  const store = [];
  return unmaskMath(replacer(maskMath(text, store)), store);
}

// 物理量与惯用符号：只有符号和量名匹配时才包进数学模式，
// 避免把“体积为5m3”里的体积单位误判成质量 m₃。
const SYMBOLS = {
  电阻值: "Rr", 电阻: "Rr", 电压: "Uu", 电流: "Ii", 电功率: "Pp", 额定功率: "P",
  额定电压: "U", 额定电流: "I", 功率: "Pp", 质量: "mM", 体积: "Vv", 密度: "ρρ液ρ水",
  底面积: "S", 表面积: "S", 面积: "S", 高度: "hH", 深度: "hH", 长度: "lLs", 距离: "sxL",
  路程: "s", 时间: "tT", 速度: "vV", 重力: "G", 压力: "F", 拉力: "F", 推力: "F",
  浮力: "F", 阻力: "fF", 摩擦力: "f", 力: "Ff", 压强: "pP", 热量: "Q", 温度: "tT",
  比热容: "cC", 热值: "q", 效率: "η", 焦距: "f", 物距: "u", 像距: "v", 功: "W", 示数: "IUFRV",
};
const QUANTITY_RE = new RegExp(
  `(${Object.keys(SYMBOLS).sort((a, b) => b.length - a.length).join("|")})(\\s?(?:为|是|等于|=|＝)?\\s?)([A-Za-z])(\\d{1,2})?(?![A-Za-z\\d])`,
  "g"
);

// 带数字下标的变量：R1、L2、F1、l1、t0
const SUB_VAR_RE = /(?<![A-Za-z\d.．\\$§_])([A-Za-z])(\d{1,2})(?![\dA-Za-z])/g;

// 孤立的大写物理符号：小球A、开关S、点O
const LONE_UPPER_RE = new RegExp(`([${CJK}、，,（(【\\s])([A-Z])(?=[${CJK}，。、；：？！）)】]|$)`, "g");

// 只有长度/面积/体积类单位才用 2、3 表示平方、立方（A² 这种不存在）。
const UNIT_EXP = "(?:kg/m|g/cm|N/kg|kg|g|cm|dm|mm|km|m)";
const UNIT_AFTER_NUMBER_RE = new RegExp(
  `([0-9]+(?:[.．][0-9]+)?)\\s?(${UNIT_EXP})\\s?([23])(?![0-9A-Za-z])`,
  "g"
);
const UNIT_TAIL = new RegExp(`(?:${UNIT})`, "y");

/** 文本里被漏掉的公式片段 → `$...$`。只处理高置信度形态。 */
export function normalizePlain(text, edits = []) {
  if (!text) return text;
  let out = text
    // 兼容区单位字形（㎏、㎡、㎥、㎝…）先归一，后面的规则才能识别
    .replace(/[㎏㎎㎝㎜㎞㎡㎥㎐]/g, (c) => ({
      "㎏": "kg", "㎎": "mg", "㎝": "cm", "㎜": "mm", "㎞": "km", "㎡": "m2", "㎥": "m3", "㎐": "Hz",
    }[c] || c))
    // 全角斜杠 / 乘号在公式里按半角处理
    .replace(/／/g, "/");

  // 选项标签 A．B．C．D．先保护起来
  const labels = [];
  out = out.replace(/(^|[\s（(【])([A-DＡ-Ｄ])([.．、:：])/g, (m, pre, key, dot) => {
    labels.push(`${key}${dot}`);
    return `${pre}\u0002${labels.length - 1}\u0002`;
  });

  // 1) 系数 × 10 的幂（单位可跟随）：8.7×103 kg/m3、4x107、6×10﹣3
  out = outside(out, (s) => s.replace(
    new RegExp(`([0-9]+(?:[.．][0-9]+)?)\\s*[×xX*]\\s*10\\s*([${MINUS}]?)\\s*([2-9]|1[0-9])(?![0-9])\\s*(${UNIT})?\\s*([23])?(?![0-9A-Za-z])`, "g"),
    (m, coef, sign, exp, unit, uexp) => {
      const e = sign ? `-${exp}` : exp;
      const body = `${coef.replace("．", ".")}\\times 10^{${e}}` + (unit ? `\\,${unitTex(unit)}${uexp ? `^{${uexp}}` : ""}` : "");
      const after = `$${body}$`;
      edits.push({ kind: "power-ten", before: m, after });
      return after;
    }
  ));

  // 2) 裸的 10 的负幂（后面跟单位）：10-3 m、10﹣4kg
  out = outside(out, (s) => s.replace(
    new RegExp(`(?<![0-9A-Za-z\\\\^])10\\s*([${MINUS}])\\s*([1-9])(?![0-9}])\\s*(${UNIT})`, "g"),
    (m, sign, exp, unit) => {
      const after = `$10^{-${exp}}\\,${unitTex(unit)}$`;
      edits.push({ kind: "power-ten", before: m, after });
      return after;
    }
  ));

  // 2a) 没有数字的复合单位（表格/填空里的 Kg/m3）：按规范符号包成公式
  out = outside(out, (s) => s.replace(
    /(?<![A-Za-z\\{])([Kk][Gg])\s*\/\s*(cm|m|dm)\s*([23])(?![0-9])/g,
    (m, kg, length, exp) => {
      const after = `$\\mathrm{kg/${length}}^{${exp}}$`;
      edits.push({ kind: "unit-power", before: m, after });
      return after;
    }
  ));

  // 2b) 单位大小写（5Kg、3KW）：按规范符号包成公式
  out = outside(out, (s) => s.replace(
    /([0-9]+(?:[.．][0-9]+)?)\s*(KG|Kg|KM|Km|KW|Cm|Mm|ML)(\s*\/\s*(?:h|s|min))?\b/g,
    (m, num, unit, suffix) => {
      const map = { KG: "kg", Kg: "kg", KM: "km", Km: "km", KW: "kW", Cm: "cm", Mm: "mm", ML: "mL" };
      const u = map[unit] + (suffix ? "/" + suffix.replace(/[\s\/]/g, "") : "");
      const after = `$${num.replace("．", ".")}\\,\\mathrm{${u}}$`;
      edits.push({ kind: "unit-case", before: m, after });
      return after;
    }
  ));

  // 3) 数字 + 单位 + 被压平的指数：5cm2、0.5m3、100 cm 3
  out = outside(out, (s) => s.replace(UNIT_AFTER_NUMBER_RE, (m, num, unit, exp) => {
    const after = `$${num.replace("．", ".")}\\,${unitTex(unit)}^{${exp}}$`;
    edits.push({ kind: "unit-power", before: m, after });
    return after;
  }));

  // 5) 中文量名 + 对应符号：高度h、电阻R、底面积S、电压U1
  out = outside(out, (s) => s.replace(QUANTITY_RE, (m, word, sep, letter, sub) => {
    const allowed = SYMBOLS[word] || "";
    if (!allowed.includes(letter)) return m;
    const after = `${word}${sep}$${letter}${sub ? `_{${sub}}` : ""}$`;
    edits.push({ kind: "quantity-var", before: m, after });
    return after;
  }));

  // 5) 变量(+下标) = 数值(+单位)：R1=5Ω、U=3.5V、h=0.2m
  out = outside(out, (s) => s.replace(
    new RegExp(`(?<![A-Za-z\\d\\\\$])([A-Za-z])(\\d{1,2})?\\s*=\\s*([0-9]+(?:[.．][0-9]+)?)\\s*(${UNIT})?(?![0-9A-Za-z])`, "g"),
    (m, letter, sub, value, unit) => {
      const after = `$${letter}${sub ? `_{${sub}}` : ""}=${value.replace("．", ".")}${unit ? `\\,${unitTex(unit)}` : ""}$`;
      edits.push({ kind: "var-eq", before: m, after });
      return after;
    }
  ));

  // 3b) 裸的复合单位（通常紧跟在一段公式后面）：kg/m3、g/cm3
  out = outside(out, (s) => s.replace(
    /(?<![A-Za-z\d\\])(kg\/m|g\/cm|N\/kg|J\/kg|W\/m)\s?([23])(?![\w])/g,
    (m, unit, exp) => {
      const after = `$\\mathrm{${unit}}^{${exp}}$`;
      edits.push({ kind: "bare-unit", before: m, after });
      return after;
    }
  ));

  // 4) 常见“数字 + 特殊单位”：20℃、5Ω（直立体，避免单独包符号）
  out = outside(out, (s) => s
    .replace(/([0-9]+(?:[.．][0-9]+)?)\s*℃/g, (m, num) => {
      const after = `$${num.replace("．", ".")}^\\circ\\mathrm{C}$`;
      edits.push({ kind: "celsius", before: m, after });
      return after;
    })
    .replace(/([0-9]+(?:[.．][0-9]+)?)\s*Ω/g, (m, num) => {
      const after = `$${num.replace("．", ".")}\\,\\Omega$`;
      edits.push({ kind: "greek", before: m, after });
      return after;
    }));

  // 7) 剩余的 ρ / Ω / ℃ / °
  out = outside(out, (s) => s
    .replace(/ρ\s?([\u4e00-\u9fa5]{1,2})?/g, (m, sub) => {
      const after = sub ? `$\\rho_{\\text{${sub}}}$` : "$\\rho$";
      edits.push({ kind: "greek", before: m, after });
      return after;
    })
    .replace(/Ω/g, (m) => {
      edits.push({ kind: "greek", before: m, after: "$\\Omega$" });
      return "$\\Omega$";
    })
    .replace(/℃/g, (m) => {
      edits.push({ kind: "celsius", before: m, after: "$^\\circ\\mathrm{C}$" });
      return "$^\\circ\\mathrm{C}$";
    })
    .replace(/(?<![0-9A-Za-z\\^])°/g, (m) => {
      edits.push({ kind: "degree", before: m, after: "$^\\circ$" });
      return "$^\\circ$";
    }));

  // 6) 图中标注的点/端点小写字母：a、b两点、盐水中的c点 → $a,b$两点、$c$点。
  // 只在“点”这一明确语境处理，避免把普通英文词（如 a/an）误标成公式。
  out = outside(out, (s) => s.replace(
    /(?<![A-Za-z0-9$])([a-z](?:\s*[、，,]\s*[a-z]){1,5})(?=(?:两点|三点|四点|五点|各点|点))/g,
    (m) => {
      const letters = m.replace(/\s/g, "").split(/[、，,]/).join(",");
      const after = `$${letters}$`;
      edits.push({ kind: "lower-point-list", before: m, after });
      return after;
    }
  ));
  out = outside(out, (s) => s.replace(/(?<![A-Za-z0-9$])([a-z])(?=点)/g, (m, letter) => {
    const after = `$${letter}$`;
    edits.push({ kind: "lower-point-var", before: m, after });
    return after;
  }));

  // 7) 带数字下标的变量：R2、L1、t0（m2/m3 是面积、体积单位，不当下标）
  out = outside(out, (s) => s.replace(SUB_VAR_RE, (m, letter, sub, offset) => {
    if (/[0-9.．]/.test(s[offset - 1] || "")) return m;
    if (letter === "m" && (sub === "2" || sub === "3")) return m;
    const after = `$${letter}_{${sub}}$`;
    edits.push({ kind: "sub-var", before: m, after });
    return after;
  }));

  // 8) 孤立大写符号：小球A、开关S、点O
  out = outside(out, (s) => s.replace(LONE_UPPER_RE, (m, pre, letter, offset) => {
    const next = s.slice(offset + pre.length + letter.length, offset + pre.length + letter.length + 1);
    // “U盘 / T恤 / A股 / O型血 / X光” 等是词语的一部分，不是物理量
    if (/[形型号盘恤股位弹歌光超线牌]/.test(next)) return m;
    const after = `${pre}$${letter}$`;
    edits.push({ kind: "lone-var", before: m, after });
    return after;
  }));

  // 还原选项标签
  out = out.replace(/\u0002(\d+)\u0002/g, (m, i) => labels[+i] ?? m);
  return out;
}

/** 规范化一段含有 `$...$` / `$$...$$` 的文本（HTML 文本节点内部）。 */
export function normalizeText(text, edits = []) {
  if (!text) return text;
  // 规则之间有前后依赖（例如先补上 `$` 才能识别拆开的负指数），跑到稳定为止。
  let once = normalizeTextOnce(text, edits);
  for (let k = 0; k < 3; k++) {
    const next = normalizeTextOnce(once, edits);
    if (next === once) break;
    once = next;
  }
  return once;
}

function normalizeTextOnce(text, edits = []) {
  const chunks = [];
  let i = 0, plain = "";
  const flush = () => { if (plain) { chunks.push({ plain }); plain = ""; } };

  while (i < text.length) {
    const start = findDelim(text, i);
    if (start < 0) { plain += text.slice(i); break; }
    plain += text.slice(i, start);
    const display = text.startsWith("$$", start);
    const open = display ? "$$" : "$";
    const end = findDelim(text, start + open.length, open);
    if (end < 0) { plain += text.slice(start); break; } // 未闭合交给 auditMath
    flush();
    const inner = text.slice(start + open.length, end);
    const r = normalizeTex(inner, edits);
    // 只剩空上下标之类的公式会退化成空白：整段删除，避免出现 $$ 被当成行间公式。
    if (r.trim() === "") {
      edits.push({ kind: "empty-math", before: open + inner + open, after: "" });
    } else {
      chunks.push({ math: open + r + open });
    }
    i = end + open.length;
  }
  flush();

  let out = chunks.map((c) => (c.math ? c.math : normalizePlain(c.plain, edits))).join("");
  // 指数被拆进两段公式：$10$﹣$3$ → $10^{-3}$
  out = out.replace(new RegExp(`\\$(\\d+)\\$\\s*([${MINUS}])\\s*\\$(\\d+)([^$]*)\\$`, "g"), (m, base, sign, exp, rest) => {
    const after = `$${base}^{-${exp}}${rest}$`;
    edits.push({ kind: "power-ten", before: m, after });
    return after;
  });
  // 公式后面被拆出去的复合单位：$…\mathrm{J}$ /kg → $…\mathrm{J/kg}$
  out = out.replace(/\$((?:[^$\\]|\\.)+)\$\s*\/\s*(kg|g|h|s|min|mol|L|cm|mm|t)\b/g, (m, body, unit) => {
    const after = `$${body}/${unit}$`;
    edits.push({ kind: "unit-merge", before: m, after });
    return after;
  });
  // 指数后面没包公式：$2.34\times 10$﹣3 → $2.34\times 10^{-3}$
  out = out.replace(new RegExp(`\\$([^$]*?10)\\$\\s*([${MINUS}])\\s*([0-9]{1,2})(?![0-9$])`, "g"), (m, head, sign, exp) => {
    const after = `$${head}^{-${exp}}$`;
    edits.push({ kind: "power-ten", before: m, after });
    return after;
  });
  // 系数留在前一段公式里：$2.5\times 10$﹣$3\,\mathrm{N}$ → $2.5\times 10^{-3}\,\mathrm{N}$
  out = out.replace(new RegExp(`\\$([^$]*?10)\\$\\s*([${MINUS}])\\s*\\$(\\d+)([^$]*)\\$`, "g"), (m, head, sign, exp, rest) => {
    const after = `$${head}^{-${exp}}${rest}$`;
    edits.push({ kind: "power-ten", before: m, after });
    return after;
  });
  return out;
}

function findDelim(s, from, delim = "$") {
  for (let i = from; i < s.length; i++) {
    if (s[i] !== "$") continue;
    let slashes = 0;
    for (let k = i - 1; k >= 0 && s[k] === "\\"; k--) slashes++;
    if (slashes % 2) continue;
    if (delim === "$$") { if (s.startsWith("$$", i)) return i; continue; }
    if (s.startsWith("$$", i)) { i++; continue; } // 单 $ 不能是 $$ 的一部分
    return i;
  }
  return -1;
}

/* --------------------------------------------------------------- issues */

// 归一化后仍然存在的幂次/单位排版缺陷。用于 needs_review_power_notation，
// 与 normalize 的规则保持一致，避免把合法的 \times 100 误报成缺陷。
const ISSUES = [
  ["power-ten", /\\times\s*10(?:[2-9]|1[0-9])(?!\d)/],
  ["power-ten", /10\$\s*[﹣−—–－-]\s*\$\s*\d/],
  ["unit-power", /\\mathrm\{(?:m|cm|kg)(?:\/(?:m|cm))?\}\s*[23](?![\d}])/],
  ["unit-power", /\\mathrm\{(?:m|cm|kg)[23]\}/],
  ["bare-unit", /(?:kg|g|cm|m)\/(?:m|cm)3/],
];

/** 返回文本里仍存在的公式排版缺陷（供复核标记与 QA 报告使用）。 */
export function mathIssues(text) {
  const found = [];
  for (const [kind, re] of ISSUES) {
    const m = re.exec(text || "");
    if (m) found.push({ kind, match: m[0] });
  }
  return found;
}

/* ------------------------------------------------------------ statistics */

const editStats = Object.create(null);
let editTotal = 0;

/** 记录本轮转换的排版改写，供流水线统计与 QA 报告使用。 */
export function recordMathEdits(edits) {
  for (const e of edits) {
    editStats[e.kind] = (editStats[e.kind] || 0) + 1;
    editTotal++;
  }
}

export function mathEditStats() {
  return { total: editTotal, byKind: { ...editStats } };
}

export function resetMathEditStats() {
  for (const k of Object.keys(editStats)) delete editStats[k];
  editTotal = 0;
}

/** HTML 实体只是转义写法；校验公式前按 DOM 语义还原。 */
function decodeEntities(s) {
  return s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** 规范化一段题目 HTML：只改文本节点。返回 {html, edits, changed}。 */
export function normalizeHtml(html) {
  const edits = [];
  if (typeof html !== "string" || !html) return { html: html || "", edits, changed: false };
  const parts = html.split(/(<[^>]+>)/);
  const out = parts.map((part, i) => {
    if (i % 2 === 1) return part; // 标签原样保留
    if (!part) return part;
    return normalizeText(part, edits);
  }).join("");
  if (out === html) return { html, edits, changed: false };
  // 新增的公式必须能被 KaTeX 解析；任何一条失败就整段回退，保持原文。
  const text = decodeEntities(out.replace(/<[^>]+>/g, "\n"));
  for (const m of text.match(/\$\$[^$]*\$\$|\$[^$]*\$/g) || []) {
    const tex = m.replace(/^\${1,2}|\${1,2}$/g, "");
    if (!katexOk(tex)) {
      edits.push({ kind: "rejected", before: html, after: m });
      return { html, edits, changed: false };
    }
  }
  return { html: out, edits, changed: true };
}

/** 一次处理题目所有正文字段，返回新题目与逐条改写记录。 */
export function normalizeQuestionFields(q, fields = ["stem", "answer", "analysis"]) {
  const edits = [];
  const next = { ...q };
  for (const field of fields) {
    const r = normalizeHtml(next[field] || "");
    if (r.changed) next[field] = r.html;
    for (const e of r.edits) edits.push({ field, ...e });
  }
  if (Array.isArray(q.options)) {
    next.options = q.options.map((o, i) => {
      const r = normalizeHtml(o.html || "");
      if (r.changed) for (const e of r.edits) edits.push({ field: `option${i}`, ...e });
      return r.changed ? { ...o, html: r.html } : o;
    });
  }
  return { question: next, edits };
}

export default normalizeHtml;
