/**
 * 浏览器端 API 适配层：页面原本 fetch("/api/...")，静态托管下改为直接调用本地数据层。
 * 保留原来的查询串语义，页面代码只把 fetch(...) 换成 apiGet(...) 即可。
 */
import { facets, listQuestions, parseFilter, readStats } from "./data";
import { buildPaper } from "./paper";
import { unitsOfGrade } from "./units";

export async function apiGet(url: string): Promise<unknown> {
  const u = new URL(url, "http://local.invalid");
  const sp = u.searchParams;
  switch (u.pathname) {
    case "/api/meta":
      return facets();
    case "/api/questions": {
      const limit = Math.min(100, Math.max(1, Number(sp.get("limit") ?? 20)));
      const offset = Math.max(0, Number(sp.get("offset") ?? 0));
      const seed = sp.get("seed") ?? undefined;
      return listQuestions(parseFilter(sp), { limit, offset, seed, stripAnswers: sp.get("noans") === "1" });
    }
    case "/api/paper": {
      const preset = sp.get("preset") ?? "zhongkao";
      const grade = sp.get("grade") ?? "九上";
      const seed = Number(sp.get("seed") ?? Math.floor(Math.random() * 1e9)) >>> 0;
      const unit = sp.get("unit") ?? unitsOfGrade(grade)[0]?.name;
      return buildPaper({ preset, grade, unit, seed, allowExpansion: sp.get("expand") === "1" });
    }
    case "/api/stats":
      return { facets: await facets(), pipeline: await readStats() };
    case "/api/health":
      return { ok: true };
    default:
      throw new Error(`未知接口：${u.pathname}`);
  }
}
