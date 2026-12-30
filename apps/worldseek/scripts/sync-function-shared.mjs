// Keep the Edge Function self-contained: Supabase deployments should not need
// imports from the Vite src directory outside the function folder.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "supabase/functions/worldseek/shared");
fs.mkdirSync(target, { recursive: true });
for (const name of ["engine.ts", "knowledge.ts", "modes.ts", "stats.ts"]) {
  let source = fs.readFileSync(path.join(root, "src/lib", name), "utf8");
  // Deno requires explicit extensions; Vite accepts them too.
  source = source.replaceAll('from "./engine"', 'from "./engine.ts"');
  fs.writeFileSync(path.join(target, name), source);
}
console.log("Synced engine, knowledge, modes and stats into the Edge Function");
