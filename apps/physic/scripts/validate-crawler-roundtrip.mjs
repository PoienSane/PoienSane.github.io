// Independent source-to-stage content/image order check. No network or changes to data.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import * as cheerio from 'cheerio';
import { makeImageResolver, separateLeakedTail } from '../pipeline/crawler-import.mjs';
import { reviewedFormula } from '../pipeline/crawler-formula-review.mjs';
const [srcArg, stageArg, reportArg] = process.argv.slice(2);
if (!srcArg || !stageArg) throw Error('用法: node scripts/validate-crawler-roundtrip.mjs <crawler/output> <stage> [report.json]');
const input = path.resolve(srcArg), stage = path.resolve(stageArg);
const rows = JSON.parse(fs.readFileSync(path.join(stage,'questions.json'),'utf8'));
const byId = new Map(rows.map(q=>[q.id,q]));
const resolve = makeImageResolver(input, null);
const problems = [];
function canonical(html, q, source) {
  const $ = cheerio.load(html || '', null, false);
  $('script,style,iframe,object,embed,link,meta,form,input,button,svg,math').remove();
  $('u').each((_,node)=>{if (!$(node).find('img').length && !$(node).text().trim()) $(node).replaceWith('____');});
  $('img').each((_,node)=>{
    let src = $(node).attr('src') || '', name;
    if (source) {
      const matches=(q.images||[]).filter(x=>x.url===src||x.local===src);
      const resolved=[...new Set(matches.map(resolve).filter(Boolean))];
      name=matches.length && matches.every(x=>resolve(x)) && resolved.length===1 ? resolved[0] : 'MISSING';
    } else name = /^\/api\/img\/([0-9a-f]{64}\.(?:png|jpg|gif|webp|bmp))$/.exec(src)?.[1] || 'INVALID';
    $(node).replaceWith(`〘图片:${name}〙`);
  });
  if (!source) $('span.img-ph').replaceWith('〘图片:MISSING〙');
  // 只比较“内容与顺序”：数学定界符、\mathrm/\text 包装、上下标写法属于排版，
  // 归一化会改写它们；数字和单位字符本身仍逐字比较。
  const text = flattenMath($.root().text()).normalize('NFKC');
  // a、b两点 → $a,b$两点 is a notation-only change, not lost source content.
  return text
    .replace(/([a-z](?:[、，,][a-z]){1,5})(?=(?:两点|三点|四点|五点|各点|点))/g, m => m.replace(/[、，]/g, ','))
    .replace(/([A-D])[.、:]/g, '$1').replace(/\s/g,'');
}

// 把 LaTeX 排版壳去掉，保留可读内容：\times 10^{3} 与 103 视为同一内容。
function flattenMath(text) {
  return text
    .replace(/\$\$?/g, '')
    .replace(/\\(?:mathrm|text|mathbf|mathit|operatorname)\{([^{}]*)\}/g, '$1')
    .replace(/\\[,;:!]/g, '').replace(/\\ /g, '')
    .replace(/\\times/g, '×').replace(/\\div/g, '÷').replace(/\\cdot/g, '·').replace(/[xX*]/g, '×').replace(/×/g, '×')
    .replace(/\\Omega/g, 'Ω').replace(/\\rho/g, 'ρ').replace(/\\eta/g, 'η')
    .replace(/\\Delta/g, 'Δ').replace(/\\circ/g, '°').replace(/\\pm/g, '±')
    .replace(/\\(?:leq|le)/g, '≤').replace(/\\(?:geq|ge)/g, '≥').replace(/\\approx/g, '≈')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/[{}^_\\]/g, '')
    // 归一化会修正 OCR（l0 → 10）和单位大小写（Km → km），比较时同样折叠。
    .replace(/l0(?=\d)/g, '10')
    .replace(/(?<![A-Za-z])([Kk][Gg]|[Kk][Mm]|[Kk][Ww]|[Cc][Mm]|[Mm][Mm]|[Mm][Ll])/g, (unit) => {
      const lower = unit.toLowerCase();
      return lower === 'kw' ? 'kW' : lower;
    });
}
let count=0, fields=0;
const lines=readline.createInterface({input:fs.createReadStream(path.join(input,'all_questions.jsonl')), crlfDelay:Infinity});
for await (const line of lines) {
  if (!line.trim()) continue;
  const raw=JSON.parse(line), original=reviewedFormula(raw).question, staged=byId.get(`crawler_${raw.id}`); count++;
  if (!staged) { problems.push({id:original.id,field:'record',reason:'missing'}); continue; }
  const oldOptions = original.options || [];
  const split = oldOptions.length < 2 && staged.options.length >= 2;
  const sourceStem=separateLeakedTail(original.stem).stem;
  const targetStem=staged.stem + (split ? staged.options.map(o=>`${o.key}．${o.html}`).join('') : '');
  const pairs=[['stem',sourceStem,targetStem],['answer',original.answer,staged.answer],['analysis',original.analysis,staged.analysis]];
  if (!split) for (let i=0;i<oldOptions.length;i++) pairs.push([`option${i}`,oldOptions[i].html,staged.options[i]?.html]);
  for (const [field,before,after] of pairs) {
    fields++;
    const a=canonical(before,original,true), b=canonical(after,original,false);
    if (a!==b) {
      problems.push({id:staged.id,field,reason:'content_or_image_order_mismatch',sourceChars:a.length,stageChars:b.length});
      if (process.env.DEBUG_RT) {
        let i=0; while (i<a.length && a[i]===b[i]) i++;
        console.error('DIFF', staged.id, field, JSON.stringify(a.slice(Math.max(0,i-30),i+40)), '->', JSON.stringify(b.slice(Math.max(0,i-30),i+40)));
      }
    }
  }
}
if (count!==rows.length) problems.push({field:'bank',reason:'record_count_mismatch',source:count,staged:rows.length});
const result={questions:count,fieldsChecked:fields,problems:problems.length,examples:problems.slice(0,20),allProblems:problems};
if (reportArg) fs.writeFileSync(reportArg,JSON.stringify(result,null,2));
console.log(JSON.stringify({questions:count,fieldsChecked:fields,problems:problems.length,examples:problems.slice(0,8)},null,2));
if (problems.length) process.exitCode=1;
