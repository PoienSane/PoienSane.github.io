import hashlib
import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

path=pathlib.Path(__file__).resolve().parents[1]/'scripts'/'audit-main-corpus.py'
spec=importlib.util.spec_from_file_location('audit_main_corpus',path)
audit=importlib.util.module_from_spec(spec);spec.loader.exec_module(audit)

class InventoryTests(unittest.TestCase):
    def test_inventory_counts_and_never_matches_by_basename(self):
        url='https://example.test/same.png'; digest=hashlib.sha1(url.encode()).hexdigest()
        local=f'images/{digest[:2]}/{digest}.png'
        base={'id':'a','type':'选择题','topic':'力','stem':f'<img src="{url}">','answer':'','analysis':'','images':[{'url':url,'local':local}],'options':[],'source':'试卷'}
        other={'id':'b','type':'填空大题','topic':'电','stem':'<img src="https://another.test/same.png">','answer':'','analysis':'','images':[],'options':[],'source':''}
        with tempfile.TemporaryDirectory() as d:
            old=pathlib.Path(d)/'old'; new=pathlib.Path(d)/'new'
            old.write_text(json.dumps(base)+'\n',encoding='utf8')
            new.write_text(json.dumps(base)+'\n'+json.dumps(other)+'\n',encoding='utf8')
            tree=(audit.NEW_PREFIX+local).encode()+b'\0'
            with patch.object(audit.subprocess,'check_output',return_value=tree): result=audit.main(str(new),str(old),'fixture')
        self.assertEqual(result['old_bank_missing'],0)
        self.assertEqual(result['counts']['old_ids_retained'],1)
        self.assertEqual(result['counts']['html_image_without_manifest'],1)
        self.assertEqual(result['counts']['choices_without_separate_options'],1)
        self.assertEqual(result['counts']['composite_fill_requires_type_review'],1)
        self.assertEqual(result['counts']['missing_source'],1)
        self.assertEqual(result['tracked_image_files'],1)

if __name__=='__main__': unittest.main()
