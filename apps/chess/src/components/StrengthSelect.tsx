import { LEVELS } from '../lib/config';
/** Stable legacy values are retained until the user selects one of the unified presets. */
export default function StrengthSelect({value, onChange, label}: {value:number; onChange:(n:number)=>void; label:string}) {
  return <select className="setting-select" aria-label={label} value={value} onChange={e => onChange(Number(e.target.value))}>
    {value >= 9 && <option value={value}>原有参数 · {LEVELS[value].name} ({LEVELS[value].elo})</option>}
    {LEVELS.slice(0, 9).map((l,i) => <option key={i} value={i}>{i + 1} · {l.name}</option>)}
  </select>;
}
