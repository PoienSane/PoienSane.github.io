// 为部署包生成 package.json / tsconfig.json / .gitignore
import { readFileSync, writeFileSync } from "node:fs";

const dir = process.argv[2];
const src = JSON.parse(readFileSync("package.json", "utf8"));
const all = { ...src.dependencies, ...src.devDependencies };
const pick = (names) => Object.fromEntries(names.map((n) => [n, all[n]]));
const write = (name, data) => writeFileSync(`${dir}/${name}`, typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n");

write("package.json", {
  name: "playpulse",
  private: true,
  scripts: { dev: "next dev", collect: "node collector/build-data.mjs", typecheck: "next typegen && tsc --noEmit", build: "node scripts/pages-build.mjs" },
  dependencies: pick(["@supabase/supabase-js", "lucide-react", "next", "react", "react-dom"]),
  devDependencies: pick(["@tailwindcss/postcss", "@types/node", "@types/react", "@types/react-dom", "postcss", "tailwindcss", "typescript"]),
});
write("tsconfig.json", readFileSync("tsconfig.json", "utf8"));
write(".gitignore", "node_modules/\n.next/\nout/\ndist/\nnext-env.d.ts\n*.tsbuildinfo\npublic/data.tmp/\n.env*\n");
