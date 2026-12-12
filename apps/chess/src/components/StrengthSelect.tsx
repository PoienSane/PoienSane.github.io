import { LEVELS } from '../lib/config';
export const PRESET_LEVELS = [0, 1, 9, 2, 10, 3, 11, 4, 12, 5, 13, 6, 14, 7, 8];
/** Stable legacy values are retained until the user selects one of the unified presets. */
export default function StrengthSelect({value, onChange, label}: {value:number; onChange:(n:number)=>void; label:string}) {
  return <select className="setting-select" aria-label={label} value={value} onChange={e => onChange(Number(e.target.value))}>
    {!PRESET_LEVELS.includes(value) && <option value={value}>原有参数 · {LEVELS[value].name} ({LEVELS[value].elo})</option>}
    {PRESET_LEVELS.map((index,i) => <option key={index} value={index}>{i + 1} · {LEVELS[index].name}</option>)}
  </select>;
}
