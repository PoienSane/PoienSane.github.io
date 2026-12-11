'use strict';
/**
 * 页面解析：列表页 / 详情页 → 结构化题目；HTML 清洗；公式转换；题型 / 板块 / 名校分类
 */
const cheerio = require('cheerio');
const { wrapFormulas, katexOk, mathmlToLatex } = require('./math');

const SITE = 'https://www.1010jiajiao.com';

// ───────────────────────── 通用工具 ─────────────────────────
function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, '&');
}
function encodeText(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function decodeBuffer(buf, contentType = '') {
  const m = /charset=([\w-]+)/i.exec(contentType);
  const declared = m ? m[1].toLowerCase() : '';
  if (declared && !/utf-?8/.test(declared)) {
    try { return new TextDecoder(declared === 'gb2312' ? 'gbk' : declared).decode(buf); } catch { /* fallthrough */ }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('gbk').decode(buf);
  }
}

function absUrl(src, base = SITE + '/') {
  if (!src) return '';
  src = src.trim();
  if (src.startsWith('//')) return 'https:' + src;
  try { return new URL(src, base).toString(); } catch { return ''; }
}

const ALLOWED = new Set(['p', 'br', 'img', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'strong', 'b', 'em', 'i', 'u', 'ol', 'ul', 'li']);
const BLOCKISH = new Set(['div', 'h1', 'h2', 'h3', 'h4', 'section']);
const JUNK_IMG = /loading\.gif|blank\.|spacer|\/images\/(kl|logo)|\.ico(\?|$)|qrcode/i;

/**
 * 清洗一个节点：去脚本/属性，保留 p/br/img/table 等；
 * 上下标/MathML/公式图片alt → LaTeX；文本中的公式 → $...$ （已用 KaTeX 校验）
 */
function sanitize($, node, base) {
  const box = $('<div></div>');
  box.append($(node).clone().contents());
  box.find('script,style,iframe,noscript,object,embed,form,input,button,select,.answer_tab,.tabbtn,.klbox,.tabcon').remove();
  box.find('*').contents().filter((i, n) => n.type === 'comment').remove();

  // KaTeX / MathJax 已渲染的公式
  box.find('.katex,.MathJax,.mathjax').each((i, el) => {
    const ann = $(el).find('annotation[encoding="application/x-tex"]').first().text();
    if (ann && katexOk(ann)) $(el).replaceWith($('<span></span>').text('$' + ann + '$'));
  });
  // MathML
  box.find('math').each((i, el) => {
    let latex = '';
    try { latex = mathmlToLatex($, el); } catch { /* ignore */ }
    if (latex && katexOk(latex)) $(el).replaceWith($('<span></span>').text('$' + latex + '$'));
    else $(el).replaceWith($('<span></span>').text($(el).text()));
  });

  const images = [];
  box.find('img').each((i, el) => {
    const $el = $(el);
    const hint = $el.attr('data-latex') || $el.attr('latex') || $el.attr('alt') || $el.attr('title') || '';
    if (hint && /(\\[a-zA-Z]+|[\^_]\{)/.test(hint) && katexOk(hint.replace(/^\$+|\$+$/g, ''))) {
      $el.replaceWith($('<span></span>').text('$' + hint.replace(/^\$+|\$+$/g, '') + '$'));
      return;
    }
    const src = absUrl($el.attr('src') || $el.attr('data-src') || $el.attr('data-original'), base);
    if (!src || JUNK_IMG.test(src) || /^data:/.test(src)) { $el.remove(); return; }
    images.push(src);
    const w = parseInt($el.attr('width') || '0', 10);
    const h = parseInt($el.attr('height') || '0', 10);
    for (const a of Object.keys(el.attribs)) $el.removeAttr(a);
    $el.attr('src', src);
    if (w) $el.attr('width', String(w));
    if (h) $el.attr('height', String(h));
    if (h && h <= 40 && w <= 160) $el.attr('class', 'math-img');
  });

  // 上下标 → ^{ } _{ }
  box.find('sup').each((i, el) => $(el).replaceWith($('<span></span>').text('^{' + $(el).text().trim() + '}')));
  box.find('sub').each((i, el) => $(el).replaceWith($('<span></span>').text('_{' + $(el).text().trim() + '}')));

  // 属性清理 / 解包
  const els = box.find('*').get().reverse();
  for (const el of els) {
    const name = (el.name || '').toLowerCase();
    const $el = $(el);
    if (BLOCKISH.has(name)) {
      $el.replaceWith($('<p></p>').append($el.contents()));
      continue;
    }
    if (!ALLOWED.has(name)) { $el.replaceWith($el.contents()); continue; }
    if (name !== 'img') {
      const keep = {};
      if (name === 'td' || name === 'th') {
        if (el.attribs.colspan) keep.colspan = el.attribs.colspan;
        if (el.attribs.rowspan) keep.rowspan = el.attribs.rowspan;
      }
      for (const a of Object.keys(el.attribs)) $el.removeAttr(a);
      for (const [k, v] of Object.entries(keep)) $el.attr(k, v);
    }
  }
  // p 嵌套 p 的情况拍平
  box.find('p p').each((i, el) => { $(el).replaceWith($(el).contents()); });

  let html = box.html() || '';
  // 文本段做公式包裹
  const stats = { formulas: [], failed: 0 };
  html = html
    .split(/(<[^>]+>)/)
    .map((seg) => {
      if (!seg || seg.startsWith('<')) return seg;
      let t = decodeEntities(seg).replace(/[\u00a0\u3000\t\r\n]+/g, ' ').replace(/ {2,}/g, ' ').replace(/(kg|g)\?(?=℃)/g, '$1·');
      const r = wrapFormulas(t);
      stats.formulas.push(...r.formulas);
      stats.failed += r.failed;
      return encodeText(r.text);
    })
    .join('');
  html = html
    .replace(/<p>\s*<\/p>/g, '')
    .replace(/(<br\s*\/?>\s*){3,}/g, '<br><br>')
    .replace(/^(\s|<br\s*\/?>)+|(\s|<br\s*\/?>)+$/g, '')
    .replace(/^【题目】\s*/, '')
    .replace(/<p>\s*【题目】\s*/, '<p>');
  const text = htmlToText(html);
  return { html, text, images: [...new Set(images)], formulas: stats.formulas, failedFormulas: stats.failed };
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<img[^>]*>/g, '[图]')
      .replace(/<\/(p|tr|li)>/g, '\n')
      .replace(/<br\s*\/?>/g, '\n')
      .replace(/<\/t[dh]>/g, ' | ')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

// ───────────────────────── 列表页 ─────────────────────────
function parseList(html) {
  const $ = cheerio.load(html);
  const items = [];
  $('div.xiti').each((i, el) => {
    const $el = $(el);
    const href = $el.find('a.daan').attr('href') || $el.find('a[href*="shiti_id_"]').attr('href') || '';
    const m = /shiti_id_([a-f0-9]{16,})/.exec(href);
    if (!m) return;
    const spans = $el.find('p.title span.source');
    const listType = $(spans[spans.length - 1]).text().trim();
    const source = ($(spans[spans.length - 2]).text() || '').trim();
    const stem = $el.find('.xtq').text().replace(/\s+/g, ' ').trim();
    items.push({ id: m[1], url: absUrl(href), listType: spans.length >= 2 ? listType : '', source: source === '不详' ? '' : source, stemPreview: stem });
  });
  const pages = [...html.matchAll(/shiti_page_(\d+)/g)].map((x) => parseInt(x[1], 10));
  return { items, maxPage: pages.length ? Math.max(...pages) : 0 };
}

// ───────────────────────── 详情页 ─────────────────────────
function parseDetail(html, url) {
  const $ = cheerio.load(html);
  const blocks = $('div.timutext');
  if (!blocks.length) return null;
  const qBlock = blocks.first();
  if (qBlock.find('#noanswer').length) return null; // 结构异常

  // 选项
  const optsEls = qBlock.find('ol.q-xz > li');
  const options = [];
  optsEls.each((i, li) => {
    const label = $(li).find('span.sn').first().text().replace(/[.．、\s]/g, '') || String.fromCharCode(65 + i);
    const content = $(li).find('div.xx').first();
    const r = sanitize($, content.length ? content : li, url);
    options.push({ label, html: r.html, text: r.text, images: r.images });
  });
  const qClone = qBlock.clone();
  qClone.find('ol.q-xz').remove();
  const stem = sanitize($, qClone, url);

  // 答案 + 解析
  const ansEl = $('#noanswer').first().length ? $('#noanswer').first() : $('div.answer_inner').first();
  let sol = { html: '', text: '', images: [], formulas: [], failedFormulas: 0 };
  if (ansEl.length) sol = sanitize($, ansEl, url);

  const split = splitAnswer(sol.html);
  const title = $('title').text();
  return { stem, options, answerHtml: split.answer, analysisHtml: split.analysis, solution: sol, rawTitle: title };
}

function splitAnswer(html) {
  if (!html) return { answer: '', analysis: '' };
  let h = html;
  const idxAn = h.search(/【(解析|分析|解答|详解)】/);
  let answer = '';
  let analysis = '';
  const ansTag = h.search(/【答案】/);
  if (idxAn >= 0) {
    answer = h.slice(0, idxAn);
    analysis = h.slice(idxAn);
  } else {
    // 老格式：第一行是答案，其余是解析
    const br = h.search(/<br\s*\/?>|<\/p>/);
    const first = br > 0 ? htmlToText(h.slice(0, br)) : '';
    if (br > 0 && br < 200 && first.length <= 40 && !/^[解答分]/.test(first)) {
      answer = h.slice(0, br);
      analysis = h.slice(br).replace(/^(<br\s*\/?>|<\/p>)+/, '');
    } else {
      answer = h;
    }
  }
  const clean = (x) => x.replace(/【答案】\s*/g, '').replace(/^(<\/p>|<br\s*\/?>|\s)+|(<p>|<br\s*\/?>|\s)+$/g, '').replace(/<p>\s*<\/p>/g, '');
  void ansTag;
  answer = clean(answer).replace(/^<p>\s*/, '').replace(/\s*<\/p>$/, '');
  analysis = clean(analysis);
  return { answer, analysis };
}

// ───────────────────────── 分类 ─────────────────────────
const TYPES = ['选择题', '填空题', '填空大题', '作图题', '实验探究题', '综合实验题', '计算题', '综合应用题', '简答题'];

const RE = {
  options: /(^|\s|\n)A[.．、:：]\s*\S[\s\S]*?(\s|\n)B[.．、:：]\s*\S[\s\S]*?(\s|\n)C[.．、:：]/,
  draw: /(画出|作出|请?在图[中上]?.{0,10}(画|标|作)|完成.{0,8}(光路|电路|作图)|用笔画线|连接.{0,6}(实物|电路)|(力的示意图|光路图|反射光线|折射光线|法线).{0,12}(画|作)|画[一-龥]{0,6}图|作图|标出.{0,12}(极|方向)|如图.{0,20}(请|按要求).{0,8}(画|作|连))/,
  calc: /(求[：:]|求出|计算|多少|解[：:]|已知|g取|g=10|取g|ρ=|P=|W=|Q=|I=|U=|R=|则.{0,10}(为|是)多大)/,
  calcStrong: /(求[：:]|求出?[:：]?\s*\(|计算|g取|取g|g=10|g=9\.8|\(\d\)\s*求|求.{1,25}[？?。])/,
  exp: /(实验|探究|器材|设计|测量|小明.{0,10}(组装|连接|选用)|同学们?.{0,10}(探究|研究)|猜想|控制变量|图象|图像)/,
  expCalc: /(计算|求出|算出|表达式|Rx|阻值为|电功率|平均值|机械效率|比热容|密度|数据处理|写出.{0,10}(表达式|式子))/,
  blank: /(_{2,}|＿{2,}|（\s*）|\(\s*\)|▲|空格)/,
  read: /(阅读.{0,4}(短文|材料|下文)|阅读下面|材料[：:]|短文|回答问题)/,
  ask: /(为什么|简述|说明.{0,6}(原因|理由)|解释|请你|写出.{0,8}(理由|原因|做法))/,
};

const DRAW_STRONG = /(画出|作出|画线|画图|作图|完成.{0,10}(光路|电路|作图|连接)|连接.{0,8}(实物|电路)|标出|在图.{0,6}(中|上).{0,8}(画|标|作)|请.{0,6}(画|作)|示意图)/;

function classifyType({ listType = '', stemText = '', answerText = '', optionsCount = 0, answerShort = '' }) {
  const lt = listType.replace(/\s/g, '');
  const subCount = (stemText.match(/[(（]\s*[1-9①②③]\s*[)）]|[①②③④]/g) || []).length;
  const answerIsLetter = /^[A-D]{1,4}[\s.．、。]*$/.test((answerShort || '').trim());
  const hasOpts = optionsCount >= 3 || RE.options.test(stemText) || (answerIsLetter && stemText.length < 400);
  const blanks = (stemText.match(/(_{2,}|＿{2,})/g) || []).length;
  const long = stemText.length > 120;
  const drawish = DRAW_STRONG.test(stemText) && stemText.length < 260 && !/(求[：:]|计算|多少|为什么)/.test(stemText);

  if (/选择|单选|多选/.test(lt)) return '选择题';
  if (/作图|画图|图示/.test(lt)) return '作图题';
  // 解答/计算类标签：先看是不是作图
  if (!/填空|实验|探究|综合|阅读|简答|问答/.test(lt) && drawish && !hasOpts) return '作图题';
  if (!lt && hasOpts) return '选择题';
  if (/计算/.test(lt)) {
    return (stemText.length > 260 && subCount >= 3) || RE.read.test(stemText) ? '综合应用题' : '计算题';
  }
  if (/综合实验/.test(lt)) return '综合实验题';
  if (/实验|探究/.test(lt)) {
    return RE.expCalc.test(stemText + answerText) && subCount >= 2 && (RE.calcStrong.test(stemText) || /(表达式|Rx|算出|求出)/.test(stemText)) ? '综合实验题' : '实验探究题';
  }
  if (/综合|阅读|材料|应用|能力/.test(lt)) return '综合应用题';
  if (/简答|问答|说明|论述/.test(lt)) return drawish ? '作图题' : '简答题';
  if (/填空/.test(lt)) return subCount >= 3 || blanks >= 5 || (long && blanks >= 3) ? '填空大题' : '填空题';

  // 解答题 / 未标注：按内容推断
  if (drawish) return '作图题';
  const isExp = RE.exp.test(stemText) && (subCount >= 2 || long);
  if (isExp) {
    if (RE.expCalc.test(stemText) && /实验/.test(stemText) && (RE.calcStrong.test(stemText) || /(表达式|Rx|算出|求出)/.test(stemText))) return '综合实验题';
    return '实验探究题';
  }
  if (RE.read.test(stemText) && long) return '综合应用题';
  if (RE.calcStrong.test(stemText) || (RE.calc.test(stemText) && /\d/.test(stemText) && !RE.blank.test(stemText))) {
    return stemText.length > 260 && subCount >= 3 ? '综合应用题' : '计算题';
  }
  if (RE.blank.test(stemText)) return subCount >= 3 || blanks >= 5 ? '填空大题' : '填空题';
  if (RE.ask.test(stemText)) return '简答题';
  if (long && subCount >= 2) return '综合应用题';
  return '简答题';
}

const TOPICS = [
  ['声现象', /(声音|声波|声源|超声|次声|音调|响度|音色|噪声|回声|分贝|振动发声|频率.{0,6}(Hz|赫兹)|传声)/g],
  ['光现象', /(光的反射|光的折射|光的直线传播|反射|折射|平面镜|入射|影子|镜面|漫反射|光路|色散|红外线|紫外线|三原色|光速|小孔成像|虚像)/g],
  ['透镜及其应用', /(凸透镜|凹透镜|透镜|焦距|成像|照相机|投影仪|放大镜|近视|远视|眼镜|焦点|实像)/g],
  ['物态变化', /(熔化|凝固|汽化|液化|升华|凝华|沸腾|蒸发|熔点|沸点|温度计|晶体|非晶体|露|霜|雾|冰|水蒸气)/g],
  ['内能与热机', /(内能|比热容|热量|热值|热机|汽油机|柴油机|冲程|热传递|扩散|分子|做功改变|燃料|燃烧|热效率|吸热|放热)/g],
  ['机械运动', /(速度|路程|匀速|参照物|平均速度|km\/h|m\/s|运动和静止|刻度尺|长度|时间的测量|s-t|v-t)/g],
  ['质量与密度', /(质量|密度|天平|量筒|体积|砝码|游码|ρ|kg\/m|g\/cm)/g],
  ['力与运动', /(重力|弹力|摩擦|牛顿|惯性|二力平衡|平衡力|弹簧测力计|力的示意图|合力|受力|牛顿第一定律|惯性定律)/g],
  ['压强', /(压强|压力|大气压|托里拆利|液体压强|连通器|帕|Pa|气体压强|流速|p=)/g],
  ['浮力', /(浮力|阿基米德|浮沉|漂浮|悬浮|沉底|排开|F浮|F_\{浮\}|潜水艇|密度计|轮船)/g],
  ['功和机械能', /(功率|做功|动能|势能|机械能|重力势能|弹性势能|机械效率|有用功|总功|额外功|功的|焦耳)/g],
  ['简单机械', /(杠杆|滑轮|滑轮组|支点|动力臂|阻力臂|斜面|轮轴|省力|费力|定滑轮|动滑轮)/g],
  ['电路基础', /(电路|串联|并联|电流表|电压表|电流|电压|开关|导体|绝缘体|电荷|摩擦起电|电源|电路图|短路|断路|实物图)/g],
  ['欧姆定律', /(欧姆定律|电阻|滑动变阻器|变阻器|阻值|Rx|伏安法|I=U|U=IR|定值电阻)/g],
  ['电功率', /(电功率|电功|电能|额定功率|额定电压|实际功率|电热|焦耳定律|电能表|kW·h|度|灯泡亮度|W=UIt|P=UI)/g],
  ['生活用电', /(家庭电路|保险丝|空气开关|漏电|触电|试电笔|测电笔|火线|零线|地线|三孔|插座|安全用电)/g],
  ['电与磁', /(磁场|磁铁|磁极|磁感线|电磁铁|电磁感应|发电机|电动机|通电导线|奥斯特|电磁继电器|螺线管|指南针|地磁)/g],
  ['信息能源与材料', /(电磁波|信息|光纤|能源|核能|核裂变|核聚变|太阳能|可再生|不可再生|半导体|超导|卫星|无线电|能量守恒|新材料)/g],
];

function classifyTopic(text) {
  let best = '综合';
  let bestScore = 0;
  for (const [name, re] of TOPICS) {
    const n = (text.match(re) || []).length;
    if (n > bestScore) { best = name; bestScore = n; }
  }
  return bestScore >= 1 ? best : '综合';
}
const TOPIC_NAMES = TOPICS.map((t) => t[0]).concat('综合');

const PROVINCES = '北京|天津|上海|重庆|河北|山西|辽宁|吉林|黑龙江|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|海南|四川|贵州|云南|陕西|甘肃|青海|内蒙古|广西|宁夏|新疆|西藏|深圳|广州|武汉|成都|杭州|南京|长沙|郑州|济南|青岛|苏州|无锡';
const FAMOUS_SCHOOL = /(附中|附属|外国语|一中|二中|三中|四中|五中|八中|十一学校|实验中学|实验学校|师大|师范|北大|清华|人大|南外|育才|雅礼|七宝|上海中学|华师|华东师|西城|海淀|朝阳|东城|丰台|黄浦|徐汇|长宁|静安|杨浦|虹口|普陀|闵行|宝山|浦东|重点|名校|省重点|示范|中学联盟|联盟校|学区)/;
const ZHONGKAO = /(中考|真题|学业水平|升学|会考|初中毕业|毕业考试|物理竞赛|竞赛|联赛)/;
const SCHOOLPAPER = /(学年|期中|期末|月考|一模|二模|三模|模拟|联考|调研|质检|检测|学校|中学|统考|摸底)/;

function analyzeSource(source) {
  const s = source || '';
  const year = (/(19|20)\d{2}/.exec(s) || [])[0] || '';
  const province = (new RegExp(PROVINCES).exec(s) || [])[0] || '';
  const isZhongkao = ZHONGKAO.test(s);
  const isFamous = FAMOUS_SCHOOL.test(s);
  const isPaper = SCHOOLPAPER.test(s);
  // tier: A=中考真题/名校  B=其它学校试卷  C=无来源
  const tier = isZhongkao || isFamous ? 'A' : isPaper ? 'B' : 'C';
  return { year, province, isZhongkao, isFamous, isPaper, tier };
}

module.exports = {
  SITE, TYPES, TOPIC_NAMES, decodeBuffer, parseList, parseDetail, sanitize, htmlToText,
  classifyType, classifyTopic, analyzeSource, absUrl, decodeEntities,
};
