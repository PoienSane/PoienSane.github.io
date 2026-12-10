import fs from "node:fs";
import path from "node:path";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };
export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  if (!/^[a-f0-9]{14}\.(png|jpe?g|gif|webp|svg)$/.test(name)) return new Response("bad", { status: 400 });
  const fp = path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "img", name);
  if (!fs.existsSync(fp)) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(fs.readFileSync(fp)), { headers: { "Content-Type": TYPES[name.split(".")[1]] ?? "application/octet-stream", "Cache-Control": "public, max-age=31536000, immutable" } });
}
