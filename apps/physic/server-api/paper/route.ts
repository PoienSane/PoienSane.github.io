import { NextRequest, NextResponse } from "next/server";
import { buildPaper, GRADES, PRESETS, unitsOfGrade } from "@/lib/paper";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const preset = sp.get("preset") ?? "zhongkao";
  if (!(preset in PRESETS)) return NextResponse.json({ error: "bad preset" }, { status: 400 });
  const grade = GRADES.includes(sp.get("grade") ?? "") ? (sp.get("grade") as string) : "九上";
  const seed = Number(sp.get("seed") ?? Math.floor(Math.random() * 1e9)) >>> 0;
  const unit = sp.get("unit") ?? unitsOfGrade(grade)[0]?.name;
  return NextResponse.json(await buildPaper({ preset, grade, unit, seed }));
}
