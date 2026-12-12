'use strict';
/**
 * 公式处理：把文本中的物理公式 / 单位 / 上下标 转为 LaTeX（$...$），
 * 并用 KaTeX 逐条校验，渲染失败的自动回退为普通文本，保证"渲染正确"。
 */
const katex = require('katex');

const GREEK = {
  'ρ': '\\rho ', 'η': '\\eta ', 'Ω': '\\Omega ', 'Δ': '\\Delta ', 'λ': '\\lambda ', 'π': '\\pi ',
  'μ': '\\mu ', 'θ': '\\theta ', 'α': '\\alpha ', 'β': '\\beta ', 'γ': '\\gamma ', 'φ': '\\varphi ',
  'ω': '\\omega ', 'τ': '\\tau ', 'σ': '\\sigma ', 'ε': '\\varepsilon ', 'δ': '\\delta ', 'Φ': '\\Phi ',
  'Σ': '\\Sigma ', 'ν': '\\nu ',
};
const SYMBOLS = {
  '×': '\\times ', '÷': '\\div ', '·': '\\cdot ', '⋅': '\\cdot ', '±': '\\pm ', '≈': '\\approx ',
  '≤': '\\leq ', '≥': '\\geq ', '≠': '\\neq ', '−': '-', '–': '-', '∝': '\\propto ', '∶': ':',
  '→': '\\rightarrow ', '∥': '\\parallel ', '⊥': '\\perp ', '∞': '\\infty ',
};
const SUPERS = { '⁰': 0, '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5, '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9, '⁻': '-' };

// 常见物理单位（出现在数字之后才当作单位）
const UNIT_ONE = '(?:[kmcdμn]?(?:Pa|Hz|Ω|m|g|s|N|J|W|V|A|L|t|C|F|H|T)|min|h|℃|K|cal|kcal|rad|eV|lx|cd)';
const UNIT_TOKEN = new RegExp(
  '(?<=[\\d}])\\s?(' + UNIT_ONE + '(?:\\^\\{[^}]*\\})?(?:/' + UNIT_ONE + '(?:\\^\\{[^}]*\\})?){0,2})(?![A-Za-z])',
  'g'
);

const TRIGGER = /[=×÷Ω℃ρΔ△°≈≤≥±·ηλπμθ]|\^\{|_\{|\d(?:kg|mg|cm|dm|mm|km|min|kW|kPa|mA|Pa|Hz|N|J|W|V|A|m|g|s|h|L)(?![A-Za-z])|[A-Za-z]\/[A-Za-z]/;
const RUN_RE = /(?:[A-Za-z0-9△ρηΩΔλπμθαβγφωτσεδ°℃×÷·⋅±=<>≈≤≥≠+\-−*\/().,%:∶]|\^\{[^{}]*\}|_\{[^{}]*\})+/g;

const FUNC_WORDS = new Set(['sin', 'cos', 'tan', 'log', 'ln', 'min', 'kg', 'mg', 'cm', 'dm', 'mm', 'km', 'Pa', 'kPa', 'Hz', 'kHz', 'MHz', 'kW', 'mA', 'mV', 'kV', 'kΩ', 'MΩ', 'cal', 'kcal', 'rad', 'eV', 'lx', 'cd', 'mL', 'ml', 'kWh', 'ms', 'ns', 'μs', 'mol', 'MPa', 'GPa', 'kJ', 'MJ', 'mW', 'MW', 'GW', 'Ah', 'mAh', 'dB', 'cot']);

const LABELS = '浮排液水物总有额吸放动阻拉重压气空油铁铜铝冰盐石木球杯入出初末实用大小甲乙丙丁机电热滑绳';
const LABEL_RE = new RegExp('(?<![A-Za-z])([A-Za-zρηΔ])([' + LABELS + ']{1,2})(?=[=×÷+\\-/·≈<>A-Za-zρ])', 'g');

function normalizeScripts(s) {
  s = s.replace(LABEL_RE, (m, v, lab) => v + '_{' + lab + '}');
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => '^{' + [...m].map((c) => SUPERS[c]).join('') + '}');
  s = s.replace(/(?<=[\dA-Za-z)}])\^(-?−?\d+)(?![\d}])/g, (m, n) => '^{' + n.replace('−', '-') + '}');
  s = s.replace(/(?<=[A-Za-z])_(\d+)(?![\d}])/g, '_{$1}');
  return s;
}

/** 一段 ASCII 风格的公式文本 → LaTeX */
function runToLatex(run) {
  let s = normalizeScripts(run);
  s = s.replace(UNIT_TOKEN, (m, u) => {
    if (u === '℃') return '^\\circ\\mathrm{C}';
    return '\\,\\mathrm{' + u + '}';
  });
  s = s.replace(/℃/g, '^\\circ\\mathrm{C}').replace(/°/g, '^\\circ ');
  s = s.replace(/%/g, '\\%');
  s = s.replace(/([_^])\{([^{}]*[\u4e00-\u9fff][^{}]*)\}/g, (m, op, t) => op + '{\\text{' + t + '}}');
  s = s.replace(/△/g, '\\Delta ');
  s = s.replace(/[ρηΩΔλπμθαβγφωτσεδΦΣν]/g, (c) => GREEK[c] || c);
  s = s.replace(/[×÷·⋅±≈≤≥≠−–∝∶→∥⊥∞]/g, (c) => SYMBOLS[c] || c);
  return s.trim();
}

function katexOk(latex) {
  try {
    katex.renderToString(latex, { throwOnError: true, strict: 'ignore', trust: false, output: 'html' });
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * 对"纯文本片段"（不含HTML标签，上下标已转为 ^{ } _{ }）做公式包裹。
 * 返回 { text, formulas, failed }：text 中公式以 $...$ 表示。
 */
function wrapFormulas(text) {
  const formulas = [];
  let failed = 0;
  // 站点自带的 $...$ LaTeX：先保护起来，用 KaTeX 校验后原样保留（失败则降级为纯文本）
  if (text.includes('$')) {
    const parts = text.split(/(\$[^$\n]+\$)/);
    const outParts = parts.map((p, i) => {
      if (i % 2 === 0) {
        const r = wrapPlain(p);
        formulas.push(...r.formulas);
        failed += r.failed;
        return r.text;
      }
      const latex = cjkText(p.slice(1, -1).trim());
      if (latex && katexOk(latex)) { formulas.push(latex); return '$' + latex + '$'; }
      failed++;
      return p.slice(1, -1);
    });
    return { text: outParts.join('').replace(/\$\$/g, ''), formulas, failed };
  }
  return wrapPlain(text);
}

function cjkText(latex) {
  return latex.replace(/([_^])\{([^{}]*[\u4e00-\u9fff][^{}]*)\}/g, (m, op, t) => op + '{\\text{' + t + '}}');
}

function wrapPlain(text) {
  const formulas = [];
  let failed = 0;
  text = normalizeScripts(text);
  const lead = /^\s*\(\d+\)(\[\d+\])?/.exec(text);
  let head = '';
  let rest = text;
  if (lead) {
    head = lead[0];
    rest = text.slice(head.length);
  }
  const out = rest.replace(RUN_RE, (run) => {
    const m = /^([(\-+.,:∶]*)([\s\S]*?)([.,:∶)]*)$/.exec(run);
    const pre = m[1];
    let core = m[2];
    let post = m[3];
    const open = (core.match(/\(/g) || []).length;
    const close = (core.match(/\)/g) || []).length;
    if (close < open) {
      core += post.slice(0, open - close);
      post = post.slice(open - close);
    }
    if (!core || core.length > 160) return run;
    if (!TRIGGER.test(core)) return run;
    if (/^[A-D]$/.test(core)) return run;
    // 化学式：CH_{4}、CO_{2}、H_{2}O
    if (/^(?:[A-Z][a-z]?(?:_\{\d+\})?)+$/.test(core) && /_\{\d+\}/.test(core)) {
      const chem = '\\mathrm{' + core + '}';
      if (katexOk(chem)) { formulas.push(chem); return pre + '$' + chem + '$' + post; }
    }
    const strong = /[=×÷≈≤≥]|\^\{|_\{/.test(core);
    const words = core.replace(/\^\{[^{}]*\}|_\{[^{}]*\}/g, '').match(/[A-Za-z]{2,}/g) || [];
    for (const w of words) {
      if (FUNC_WORDS.has(w)) continue;
      const parts = w.match(/(kg|mg|cm|dm|mm|km|min|kW|kPa|mA|Pa|Hz|ms|[mgsNJWVAhLt])/g);
      if (parts && parts.join('') === w) continue;
      // 物理公式里常见的多字母变量积：mq、cm、UI、Fs、Gh、ρgh …（有等号/乘号/上下标时放行）
      if (strong && w.length <= 4) continue;
      return run;
    }
    if (/^[A-Za-z]=?$/.test(core)) return run;
    const latex = runToLatex(core);
    if (!latex || !katexOk(latex)) {
      failed++;
      return run;
    }
    formulas.push(latex);
    return pre + '$' + latex + '$' + post;
  });
  return { text: head + out, formulas, failed };
}

/** 校验整段文本里所有 $..$ 都能被 KaTeX 渲染 */
function validateDollarText(text) {
  const bad = [];
  const re = /\$([^$]+)\$/g;
  let m;
  let n = 0;
  while ((m = re.exec(text))) {
    n++;
    if (!katexOk(m[1])) bad.push(m[1]);
  }
  return { count: n, bad };
}

/** MathML → LaTeX（简化版，覆盖物理题常见结构） */
function mathmlToLatex($, el) {
  const kids = (n) => $(n).contents().toArray().map(walk).join('');
  function walk(n) {
    if (!n) return '';
    if (n.type === 'text') return n.data.replace(/\s+/g, '');
    if (n.type !== 'tag') return '';
    const t = n.name.toLowerCase();
    const c = $(n).children().toArray();
    switch (t) {
      case 'mi': case 'mn': case 'mtext': case 'ms': return runToLatex($(n).text().trim());
      case 'mo': { const o = $(n).text().trim(); return SYMBOLS[o] || o; }
      case 'mfrac': return '\\frac{' + walk(c[0]) + '}{' + walk(c[1]) + '}';
      case 'msup': return '{' + walk(c[0]) + '}^{' + walk(c[1]) + '}';
      case 'msub': return '{' + walk(c[0]) + '}_{' + walk(c[1]) + '}';
      case 'msubsup': return '{' + walk(c[0]) + '}_{' + walk(c[1]) + '}^{' + walk(c[2]) + '}';
      case 'msqrt': return '\\sqrt{' + kids(n) + '}';
      case 'mroot': return '\\sqrt[' + walk(c[1]) + ']{' + walk(c[0]) + '}';
      case 'mfenced': return '\\left(' + kids(n) + '\\right)';
      default: return kids(n);
    }
  }
  return walk(el);
}

module.exports = { wrapFormulas, validateDollarText, katexOk, mathmlToLatex, runToLatex, escapeHtml, normalizeScripts };
