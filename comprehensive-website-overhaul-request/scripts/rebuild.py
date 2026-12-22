"""Recreate the launcher assets from the pinned original GitHub archive."""
from pathlib import Path
import json,sys,subprocess,hashlib,shutil,tempfile,zipfile
base=Path(__file__).resolve().parent.parent
pub=base/'public';bank=base/'bank';bank.mkdir(exist_ok=True)
def run(d,*args):subprocess.run(args,cwd=d,check=True)
with tempfile.TemporaryDirectory() as tmp:
 with zipfile.ZipFile(sys.argv[1]) as archive:archive.extractall(tmp)
 root=next(Path(tmp).glob('*ff3c650490fd5e3b0ba921957320b42a7a517abc'))
 run(root,'git','apply',str(pub/'source.patch'))
 shutil.copytree(root/'markdown',pub/'markdown',dirs_exist_ok=True)
 for directory,target in [('apps/chess','chess'),('apps/ocr','ocr'),('lexis-product-engineering-plan','lexis'),('build-supabase-cloud-drive','pan')]:
  app=root/directory
  run(app,'npm','ci');run(app,'npm','run','build');shutil.copytree(app/'dist',pub/target,dirs_exist_ok=True)
 app=root/'apps/physic';run(app,'npm','ci');run(app,'npm','run','prepare:crawler')
 run(base,sys.executable,'scripts/review.py',str(root),'--apply')
 data=app/'public/data';f=data/'questions-manifest.json';m=json.loads(f.read_text());v=m['version'];old=data/f'questions-index-{v}.json';new=hashlib.sha256(old.read_bytes()).hexdigest()[:20]
 ids=[q['id'] for q in json.loads(old.read_text())];assert len(set(ids))==30005
 (bank/'ids.txt').write_text('\n'.join(ids));m['version']=new;old.rename(data/f'questions-index-{new}.json');(data/'details'/v).rename(data/'details'/new);f.write_text(json.dumps(m));(data/'questions.json').unlink(missing_ok=True)
 packs={};idx={}
 for img in (app/'public/img').iterdir():
  k=img.name[0]
  if k not in packs:packs[k]=(bank/(k+'.dat')).open('wb')
  b=img.read_bytes();idx[img.name]=[packs[k].tell(),len(b)];packs[k].write(b)
 for file in packs.values():file.close()
 (bank/'offsets.json').write_text(json.dumps(idx));shutil.rmtree(app/'public/img');shutil.move(data,Path(tmp)/'data')
 run(app,'npx','next','build','--webpack');shutil.copytree(app/'out',pub/'physic',dirs_exist_ok=True);shutil.copytree(Path(tmp)/'data',pub/'physic/data',dirs_exist_ok=True)
