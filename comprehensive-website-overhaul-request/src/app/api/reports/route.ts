import { db } from '@/db';
import { reports } from '@/db/schema';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
let valid: Set<string> | undefined;

const MAX_BODY_BYTES = 512;
async function readBoundedJson(request: Request): Promise<unknown | null> {
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY_BYTES)) return null;
  if (!request.body) return null;

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); }
  catch { return null; }
}

export async function POST(request: Request) {
  const invalid = () => Response.json({ ok: false }, { status: 400 });
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return invalid();
  const body = await readBoundedJson(request).catch(() => null);
  if (!body || typeof body !== 'object' || !('question' in body) || !('issue' in body)) return invalid();
  const report = body as { question?: unknown; issue?: unknown };
  if (typeof report.question !== 'string' || !/^crawler_[a-f0-9]{32}$/.test(report.question) ||
      typeof report.issue !== 'string' || !['难度偏高', '难度偏低', '单元或标签有误', '题干或配图异常', '答案有误'].includes(report.issue)) return invalid();

  try {
    valid ??= new Set((await readFile(path.join(process.cwd(), 'bank/ids.txt'), 'utf8')).split('\n'));
    if (!valid.has(report.question)) return invalid();
    const rows = await db.insert(reports).values({ question: report.question, issue: report.issue }).onConflictDoNothing().returning();
    return Response.json({ ok: true, created: !!rows.length });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
