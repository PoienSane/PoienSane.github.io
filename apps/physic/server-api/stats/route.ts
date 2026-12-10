import { NextResponse } from "next/server";
import { facets, readStats } from "@/lib/data";

export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json({ facets: await facets(), pipeline: readStats() });
}
