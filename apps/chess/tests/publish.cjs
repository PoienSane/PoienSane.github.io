const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-publish-'));
try {
  const app = path.join(tmp, 'apps/chess'), old = path.join(tmp, 'chess');
  fs.mkdirSync(path.join(app, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(app, 'dist/assets'), { recursive: true });
  fs.mkdirSync(path.join(old, 'assets'), { recursive: true });
  fs.copyFileSync('scripts/publish.mjs', path.join(app, 'scripts/publish.mjs'));
  fs.writeFileSync(path.join(old, 'index.html'), '<script src="/chess/assets/old.js"></script><link href="/chess/assets/old.css">');
  fs.writeFileSync(path.join(old, 'assets/old.js'), '"/chess/assets/old.wasm"');
  fs.writeFileSync(path.join(old, 'assets/old.css'), 'url(/chess/assets/old.woff2)');
  for (const f of ['old.wasm', 'old.woff2', 'stale.js']) fs.writeFileSync(path.join(old, 'assets', f), f);
  fs.writeFileSync(path.join(app, 'dist/index.html'), '<script src="/chess/assets/new.js"></script>');
  fs.writeFileSync(path.join(app, 'dist/assets/new.js'), 'new');
  execFileSync(process.execPath, [path.join(app, 'scripts/publish.mjs')]);
  for (const f of ['new.js', 'old.js', 'old.css', 'old.wasm', 'old.woff2']) assert(fs.existsSync(path.join(old, 'assets', f)), f);
  assert(!fs.existsSync(path.join(old, 'assets/stale.js')));
  console.log('静态发布：旧入口及依赖保留，新版本文件正常');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
