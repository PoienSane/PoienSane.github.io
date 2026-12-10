import { NextRequest, NextResponse } from "next/server";
import { listQuestions, parseFilter } from "@/lib/data";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const limit = Math.min(100, Math.max(1, Number(sp.get("limit") ?? 20)));
  const offset = Math.max(0, Number(sp.get("offset") ?? 0));
  const seed = sp.get("seed") ?? undefined;
  const res = await listQuestions(parseFilter(sp), { limit, offset, seed, stripAnswers: sp.get("noans") === "1" });
  return NextResponse.json(res);
}
