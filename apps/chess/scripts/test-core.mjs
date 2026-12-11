import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const dir = mkdtempSync(path.join(tmpdir(), 'chess-test-'));
try {
  const outfile = path.join(dir, 'test.cjs');
  await build({ entryPoints: ['tests/core.ts'], outfile, bundle: true, platform: 'node', format: 'cjs', loader: { '.wasm': 'empty' } });
  const run = spawnSync(process.execPath, [outfile], { stdio: 'inherit' });
  if (run.status !== 0) process.exitCode = run.status || 1;
} finally { rmSync(dir, { recursive: true, force: true }); }
