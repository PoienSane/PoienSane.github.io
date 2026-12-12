#!/usr/bin/env python3
"""Inventory crawler records without modifying or publishing the existing bank.

Example: git show origin/main:physics-exam-question-crawler/physics-crawler/output/all_questions.jsonl > /tmp/questions.jsonl
python3 apps/physic/scripts/audit-main-corpus.py /tmp/questions.jsonl physics-crawler/output/all_questions.jsonl origin/main
The report is a mechanical inventory, not a manual review or a difficulty judgment.
"""
import collections
import hashlib
import html.parser
import json
import re
import subprocess
import sys

NEW_PREFIX = 'physics-exam-question-crawler/physics-crawler/output/'

class Images(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.src = []
    def handle_starttag(self, tag, attrs):
        if tag.lower() == 'img':
            self.src.append(dict(attrs).get('src', ''))

def main(new_file, old_file, revision):
    raw = subprocess.check_output(['git', 'ls-tree', '-rz', '--name-only', revision, '--', NEW_PREFIX])
    tracked = {x.decode('utf-8') for x in raw.split(b'\0') if x}
    existing = {p[len(NEW_PREFIX):] for p in tracked if p.startswith(NEW_PREFIX + 'images/')}
    md = sorted(p for p in tracked if p.lower().endswith('.md'))
    old = {}
    with open(old_file, encoding='utf8') as f:
        for line in f:
            if line.strip():
                q=json.loads(line); old[q['id']]=q
    types=collections.Counter(); topics=collections.Counter(); counts=collections.Counter(); ids=set(); image_refs=0
    missing_examples=[]; no_manifest_examples=[]; altered_examples=[]
    with open(new_file, encoding='utf8') as f:
        for line in f:
            if not line.strip(): continue
            q=json.loads(line); ident=q.get('id'); counts['records']+=1
            if ident in ids: counts['duplicate_ids']+=1
            ids.add(ident); types[q.get('type') or '未填写']+=1; topics[q.get('topic') or '未填写']+=1
            if ident in old:
                counts['old_ids_retained']+=1
                if q != old[ident]:
                    counts['old_records_changed']+=1
                    if len(altered_examples)<5: altered_examples.append(ident)
            imgs=q.get('images') if isinstance(q.get('images'),list) else []
            urls=collections.defaultdict(list)
            for item in imgs:
                if not isinstance(item,dict): counts['bad_manifest_entries']+=1; continue
                url,local=item.get('url'),item.get('local')
                if not isinstance(url,str) or not isinstance(local,str): counts['bad_manifest_entries']+=1; continue
                urls[url].append(local); urls[local].append(local)
                digest=hashlib.sha1(url.encode()).hexdigest()
                if not re.fullmatch(r'images/[0-9a-f]{2}/[0-9a-f]{40}\.(?:png|jpe?g|gif|webp|bmp|svg)',local,re.I) or local.split('/')[1]!=digest[:2] or local.rsplit('/',1)[-1].split('.')[0]!=digest:
                    counts['invalid_manifest_path']+=1; continue
                if local not in existing:
                    counts['missing_manifest_files']+=1
                    if len(missing_examples)<5: missing_examples.append({'id':ident,'url':url,'local':local})
            fields=[q.get('stem') or '',q.get('answer') or '',q.get('analysis') or '']
            for option in q.get('options') or []:
                if isinstance(option,dict): fields.append(option.get('html') or '')
            parser=Images()
            for field in fields:
                if isinstance(field,str): parser.feed(field)
            image_refs+=len(parser.src)
            for src in parser.src:
                if not urls.get(src):
                    counts['html_image_without_manifest']+=1
                    if len(no_manifest_examples)<5:no_manifest_examples.append({'id':ident,'src':src})
            if not q.get('source'): counts['missing_source']+=1
            if q.get('formulaFailed'): counts['formula_fallback_records']+=1
            if q.get('type')=='选择题' and not q.get('options'): counts['choices_without_separate_options']+=1
            if q.get('type')=='填空大题': counts['composite_fill_requires_type_review']+=1
    return {'revision':revision,'source':NEW_PREFIX+'all_questions.jsonl','records':counts['records'],
            'distinct_ids':len(ids),'old_bank_ids':len(old),'old_bank_missing':len(set(old)-ids),
            'counts':dict(counts),'types':dict(types),'topics':dict(topics),
            'tracked_image_files':len(existing),'html_image_references':image_refs,
            'markdown_files_under_output':md,'examples':{'missing_manifest_files':missing_examples,'html_image_without_manifest':no_manifest_examples,'changed_old_records':altered_examples},
            'limitations':'仅核对清单、路径和结构；未解码图片，未人工核对图文、公式、答案、标签、题型和难度。'}

if __name__=='__main__':
    if len(sys.argv)!=4: raise SystemExit('用法: audit-main-corpus.py 新题库JSONL 旧题库JSONL git版本')
    print(json.dumps(main(*sys.argv[1:]),ensure_ascii=False,indent=2))
