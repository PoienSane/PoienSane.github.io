// 填空判分：忽略空白/全半角/大小写，支持科学计数法、数值等价(0.5=0.50)、带单位输入(4N=4)
const sup = "⁰¹²³⁴⁵⁶⁷⁸⁹";
export function normAns(s: string): string {
  return s
    .toLowerCase()
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => "^" + sup.indexOf(c))
    .replace(/[\s\u3000，,。；;、]/g, "")
    .replace(/[×x*·]/g, "*")
    .replace(/[−－—–]/g, "-")
    .replace(/[（(]/g, "(").replace(/[）)]/g, ")")
    .replace(/[＝]/g, "=");
}
function toNum(s: string): number | null {
  const m = /^(-?\d+(?:\.\d+)?)(?:\*10\^?\{?(-?\d+)\}?)?/.exec(s);
  if (!m) return null;
  return m[2] !== undefined ? parseFloat(m[1]) * Math.pow(10, parseInt(m[2])) : parseFloat(m[1]);
}
export function blankEqual(user: string, ans: string): boolean {
  const u = normAns(user), a = normAns(ans);
  if (!u) return false;
  if (u === a) return true;
  const nu = toNum(u), na = toNum(a);
  if (nu !== null && na !== null) {
    const tol = Math.abs(na) * 1e-9;
    if (Math.abs(nu - na) <= tol) return true;
  }
  return false;
}
export function choiceEqual(picked: string[], key: string | null): boolean {
  return !!key && [...picked].sort().join("") === [...key].sort().join("");
}
