export const prefsRef = { units: "cn" as "cn" | "en" };

export function num(v: number | null | undefined): string {
  if (v == null || !isFinite(v)) return "—";
  const a = Math.abs(v);
  if (prefsRef.units === "cn") {
    if (a >= 1e8) return (v / 1e8).toFixed(2) + "亿";
    if (a >= 1e4) return (v / 1e4).toFixed(a >= 1e6 ? 0 : 1) + "万";
  } else {
    if (a >= 1e6) return (v / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return (v / 1e3).toFixed(1) + "K";
  }
  return Math.round(v).toLocaleString("en-US");
}
export const full = (v: number | null | undefined) => (v == null ? "—" : Math.round(v).toLocaleString("en-US"));
export const yuan = (cents: number | null | undefined) =>
  cents == null ? "—" : cents === 0 ? "免费" : "¥" + (cents / 100).toFixed(cents % 100 ? 2 : 0);
export const pct = (v: number | null | undefined, sign = true) =>
  v == null || !isFinite(v) ? "—" : (sign && v > 0 ? "+" : "") + (v * 100).toFixed(Math.abs(v) < 0.1 ? 1 : 0) + "%";

const tz = "Asia/Shanghai";
export const date = (s?: number) =>
  s ? new Date(s * 1000).toLocaleDateString("zh-CN", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }) : "—";
export const shortDate = (s: number) => new Date(s * 1000).toLocaleDateString("zh-CN", { timeZone: tz, month: "numeric", day: "numeric" });
export const monthLabel = (s: number) => new Date(s * 1000).toLocaleDateString("zh-CN", { timeZone: tz, year: "2-digit", month: "numeric" });
export const dateTime = (s: number) =>
  new Date(s * 1000).toLocaleString("zh-CN", { timeZone: tz, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
export function ago(s: number) {
  const d = Math.max(0, Date.now() / 1000 - s);
  if (d < 90) return "刚刚";
  if (d < 3600) return Math.round(d / 60) + " 分钟前";
  if (d < 86400) return Math.round(d / 3600) + " 小时前";
  return Math.round(d / 86400) + " 天前";
}
export function download(name: string, content: BlobPart, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function csv(name: string, rows: (string | number | null | undefined)[][]) {
  const body = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`).join(",")).join("\n");
  download(name, "\ufeff" + body, "text/csv;charset=utf-8");
}
