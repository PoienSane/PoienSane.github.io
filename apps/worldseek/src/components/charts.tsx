export function Radar({ axes }: { axes: { label: string; v: number; band: number; n: number }[] }) {
  const R = 100, N = axes.length;
  const pt = (i: number, v: number) => {
    const a = (i / N) * Math.PI * 2 - Math.PI / 2;
    return `${(Math.cos(a) * R * v).toFixed(1)},${(Math.sin(a) * R * v).toFixed(1)}`;
  };
  const poly = (f: (a: (typeof axes)[0]) => number) => axes.map((a, i) => pt(i, Math.max(0.02, Math.min(1, f(a))))).join(" ");
  return (
    <svg viewBox="-185 -132 370 264" className="w-full" role="img" aria-label={"八维能力：" + axes.map((a) => `${a.label} ${Math.round(a.v * 100)}`).join("，")}>
      {[0.25, 0.5, 0.75, 1].map((g) => <polygon key={g} points={poly(() => g)} fill="none" stroke="var(--line)" />)}
      {axes.map((_, i) => <line key={i} x1="0" y1="0" x2={pt(i, 1).split(",")[0]} y2={pt(i, 1).split(",")[1]} stroke="var(--line)" />)}
      <polygon points={poly((a) => a.v + a.band)} fill="var(--brand)" opacity="0.1" />
      <polygon points={poly((a) => a.v)} fill="var(--brand)" fillOpacity="0.25" stroke="var(--brand)" strokeWidth="2" />
      {axes.map((a, i) => {
        const [x, y] = pt(i, 1.17).split(",").map(Number);
        return <text key={a.label} x={x} y={y} textAnchor={Math.abs(x) < 10 ? "middle" : x > 0 ? "start" : "end"} dominantBaseline="middle" fontSize="11" fill="var(--muted)">{a.label} <tspan fill="var(--ink)">{a.n ? Math.round(a.v * 100) : "–"}</tspan></text>;
      })}
    </svg>
  );
}

export function LineChart({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return <Empty />;
  const min = Math.min(...values) - 20, max = Math.max(...values) + 20;
  const pts = values.map((v, i) => `${30 + (i / (values.length - 1)) * 280},${140 - ((v - min) / (max - min)) * 125}`).join(" ");
  return (
    <svg viewBox="0 0 320 160" className="w-full" role="img" aria-label={label}>
      {[0, 0.5, 1].map((f) => <g key={f}><line x1="30" x2="310" y1={140 - f * 125} y2={140 - f * 125} stroke="var(--line)" /><text x="0" y={144 - f * 125} fontSize="11" fill="var(--faint)">{Math.round(min + f * (max - min))}</text></g>)}
      <polyline points={pts} fill="none" stroke="var(--teal)" strokeWidth="2" />
    </svg>
  );
}

export function Polar({ points }: { points: { bearing: number; m: number }[] }) {
  if (!points.length) return <Empty />;
  const scale = (m: number) => (Math.max(0, Math.log10(Math.max(1000, m)) - 3) / 4.3) * 100;
  return (
    <svg viewBox="-125 -115 250 230" className="mx-auto w-full max-w-xs" role="img" aria-label="误差方向分布">
      {[10, 100, 1000, 10000].map((k) => <g key={k}><circle r={scale(k * 1000)} fill="none" stroke="var(--line)" /><text x="2" y={-scale(k * 1000) - 2} fontSize="8" fill="var(--faint)">{k}km</text></g>)}
      {["北", "东", "南", "西"].map((d, i) => <text key={d} x={Math.sin((i * Math.PI) / 2) * 112} y={-Math.cos((i * Math.PI) / 2) * 108 + 4} textAnchor="middle" fontSize="11" fill="var(--muted)">{d}</text>)}
      {points.slice(-200).map((p, i) => <circle key={i} cx={Math.sin((p.bearing * Math.PI) / 180) * scale(p.m)} cy={-Math.cos((p.bearing * Math.PI) / 180) * scale(p.m)} r="2.6" fill="var(--brand)" opacity="0.7" />)}
    </svg>
  );
}

export function Calibration({ points }: { points: { rho: number; d: number }[] }) {
  if (!points.length) return <Empty />;
  const f = (m: number) => Math.max(0, Math.min(1, (Math.log10(Math.max(100, m)) - 2) / 5.3));
  return (
    <svg viewBox="0 0 320 200" className="w-full" role="img" aria-label="置信半径与实际误差">
      <rect x="40" y="10" width="270" height="165" fill="none" stroke="var(--line)" />
      <line x1="40" y1="175" x2="310" y2="10" stroke="var(--teal)" strokeDasharray="4 4" />
      {points.slice(-200).map((p, i) => <circle key={i} cx={40 + f(p.rho) * 270} cy={175 - f(p.d) * 165} r="3" fill="var(--amber)" opacity="0.75" />)}
      <text x="175" y="195" textAnchor="middle" fontSize="11" fill="var(--muted)">你表现出的置信半径 →</text>
      <text x="12" y="95" textAnchor="middle" fontSize="11" fill="var(--muted)" transform="rotate(-90 12 95)">实际误差 →</text>
      <text x="48" y="24" fontSize="10" fill="var(--faint)">线上方＝过度自信</text>
    </svg>
  );
}

export const Empty = () => <p className="py-10 text-center text-sm text-muted">数据不足，多玩几局后这里会出现分析。</p>;
