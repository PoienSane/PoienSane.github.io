from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
with ZipFile('public/upgrade.zip','w',ZIP_DEFLATED) as z:
 for pattern in ('src/**/*','scripts/*.py','public/review.txt','public/lake.jpg','public/source.patch','package*.json','tsconfig.json','next.config.ts','postcss.config.mjs','eslint.config.mjs','DEPLOY.md'):
  for f in Path('.').glob(pattern):
   if f.is_file():z.write(f)
