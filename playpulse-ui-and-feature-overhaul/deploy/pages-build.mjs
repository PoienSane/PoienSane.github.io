// 静态导出到 dist/（沿用主站工作流约定的输出目录）
import { spawnSync } from "node:child_process";
import { existsSync, renameSync, rmSync } from "node:fs";

const r = spawnSync("npx", ["next", "build"], { stdio: "inherit", shell: process.platform === "win32", env: { ...process.env, PAGES: "1", NEXT_TELEMETRY_DISABLED: "1" } });
if (r.status !== 0) process.exit(r.status ?? 1);
rmSync("dist", { recursive: true, force: true });
renameSync("out", "dist");
if (!existsSync("dist/data/core.json")) console.warn("注意：dist/data/core.json 不存在，请确认 public/data 未被删除");
