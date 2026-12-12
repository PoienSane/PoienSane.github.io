// Optional offline OCR assistance: output is always pending, never an answer key.
import fs from 'node:fs';
import path from 'node:path';
const [stage, ocrPath, output] = process.argv.slice(2);
if (!stage || !ocrPath || !output) throw Error('用法: node scripts/build-choice-ocr-review.mjs <暂存目录> <OCR jsonl> <新输出文件>');
const rows = JSON.parse(fs.readFileSync(path.join(stage,'questions.json'),'utf8'));
const ocr = new Map();
for (const line of fs.readFileSync(ocrPath,'utf8').split('\n').filter(Boolean)) {
  const entry=JSON.parse(line); if (ocr.has(entry.id)) throw Error(`OCR ID 重复: ${entry.id}`); ocr.set(entry.id,entry);
}
const result = [];
for (const q of rows.filter(q=>q.quality_flags?.includes('needs_review_choice_answer'))) {
  const images = [...q.answer.matchAll(/\/api\/img\/([0-9a-f]{64}\.(?:gif|png|jpg|webp))/g)].map(m=>m[1]);
  const raw = ocr.get(q.id);
  const valid = raw && images.length===1 && raw.name===images[0] && typeof raw.text==='string';
  const text = valid ? raw.text : '';
  const first = /^\s*([A-D])\s*$/i.exec(text.split('\n')[0])?.[1]?.toUpperCase() || null;
  const endings = [...text.matchAll(/故\s*选\s*[:：]?\s*([A-D]+)(?![A-Za-z])/gi)].map(m=>m[1].toUpperCase());
  const distinct = [...new Set(endings)];
  result.push({id:q.id, image:images.length===1?images[0]:null, status:'pending', ocr_status:valid?'recognized':'unavailable_or_changed', ocr_first_line:first, ocr_conclusions:distinct, conflict:!!(first && distinct.some(v=>v!==first)), ocr_text:valid?text:null});
}
fs.writeFileSync(output,result.map(x=>JSON.stringify(x)).join('\n')+'\n',{flag:'wx'});
console.log(JSON.stringify({questions:result.length, ocr:result.filter(x=>x.ocr_status==='recognized').length, conflicts:result.filter(x=>x.conflict).length, pending:result.length},null,2));
