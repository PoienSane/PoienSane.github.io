// Compatibility entry point; the dependency-free Python builder is canonical.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = spawnSync("python3", [path.join(root, "scripts/build-admin.py")], { cwd: root, stdio: "inherit" });
process.exit(result.status ?? 1);
