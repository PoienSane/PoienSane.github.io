#!/usr/bin/env bash
# 用法：bash apply.sh /你的/PoienSane.github.io 仓库路径
# 替换 steam-game-database-roadmap 的源码，保留 public/data（爬取的数据）
set -euo pipefail
REPO="${1:?请传入仓库路径}"
HERE="$(cd "$(dirname "$0")" && pwd)"
T="$REPO/steam-game-database-roadmap"
[ -d "$T/public/data" ] || { echo "找不到 $T/public/data，请确认路径"; exit 1; }
find "$T" -mindepth 1 -maxdepth 1 ! -name public ! -name node_modules -exec rm -rf {} +
find "$T/public" -mindepth 1 -maxdepth 1 ! -name data -exec rm -rf {} +
keep=""
[ -f "$T/public/data/changes.json" ] && keep=1 && cp "$T/public/data/changes.json" "$T/.changes.keep"
cp -r "$HERE/app/." "$T/"
[ -n "$keep" ] && mv "$T/.changes.keep" "$T/public/data/changes.json"
echo "完成。接下来在仓库里：git add -A && git commit -m 'PlayPulse 3.0' && git push"
