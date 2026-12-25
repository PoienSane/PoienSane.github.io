#!/usr/bin/env bash
# 打包成可直接放进 PoienSane.github.io 仓库 steam-game-database-roadmap/ 的部署包
# 用法：bash scripts/make-deploy.sh   →  public/playpulse-deploy.zip
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
TMP="$(mktemp -d)"
OUT="$TMP/playpulse-deploy"
APP="$OUT/app"
mkdir -p "$APP/src/app" "$APP/public/data" "$APP/scripts"
cp -r src/pp "$APP/src/pp"
cp src/app/{layout.tsx,page.tsx,globals.css} "$APP/src/app/"
cp -r collector "$APP/collector"
cp -r supabase "$APP/supabase"; rm -rf "$APP/supabase/.temp" "$APP/supabase/.branches"
cp -r public/sql "$APP/public/sql"
cp public/data/changes.json "$APP/public/data/"
cp next.config.ts postcss.config.mjs "$APP/"
cp deploy/pages-build.mjs "$APP/scripts/"
cp deploy/README.md "$APP/"
cp deploy/apply.sh "$OUT/"
node deploy/write-config.mjs "$APP"
(cd "$APP" && npm install --package-lock-only --ignore-scripts --no-audit --no-fund >/dev/null)
rm -f public/playpulse-deploy.zip
(cd "$TMP" && python3 -c "import shutil; shutil.make_archive('$ROOT/public/playpulse-deploy','zip','.', 'playpulse-deploy')")
rm -rf "$TMP"
ls -lh public/playpulse-deploy.zip
