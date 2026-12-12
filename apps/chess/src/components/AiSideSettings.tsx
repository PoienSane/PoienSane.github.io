import type { Settings } from '../lib/types';
import { ENGINE_STYLES } from '../lib/engineStyle';
import { PACES, FIXED_TIMES } from '../lib/config';

/** Per-side configuration shared by preferences and the editor. */
export default function AiSideSettings({s, set, editor = false}: {s:Settings; set:(p:Partial<Settings>)=>void; editor?:boolean}) {
  return <div className="ai-side-settings">{(['White','Black'] as const).map(side => {
    const zh = side === 'White' ? '白方' : '黑方', prefix = editor ? '编辑器' : '';
    const styleKey = `ai${side}Style` as const, humanKey = `ai${side}HumanLike` as const, paceKey = `ai${side}Pace` as const, fixedKey = `ai${side}FixedMs` as const;
    return <fieldset key={side} className="ai-side-card"><legend>{zh}</legend>
      <label>棋风<select className="setting-select" aria-label={`${prefix}${zh} AI 棋风`} value={s[styleKey]} onChange={e => set({[styleKey]:e.target.value})}>{ENGINE_STYLES.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}</select></label>
      <small>{ENGINE_STYLES.find(x => x.value === s[styleKey])?.hint}</small>
      <label>思考<select className="setting-select" aria-label={`${prefix}${zh} AI 思考方式`} value={s[humanKey] ? 'human' : 'fixed'} onChange={e => set({[humanKey]:e.target.value === 'human'})}><option value="human">拟人节奏</option><option value="fixed">固定时间</option></select></label>
      {s[humanKey] ? <label>节奏<select className="setting-select" aria-label={`${prefix}${zh} AI 节奏`} value={s[paceKey]} onChange={e => set({[paceKey]:Number(e.target.value)})}>{PACES.map((p,i)=><option key={i} value={i}>{p}</option>)}</select></label> : <label>每步<select className="setting-select" aria-label={`${prefix}${zh} AI 每步时间`} value={s[fixedKey]} onChange={e => set({[fixedKey]:Number(e.target.value)})}>{FIXED_TIMES.map(t=><option key={t.ms} value={t.ms}>{t.label}</option>)}</select></label>}
    </fieldset>;
  })}<p>棋风仅在同深度且分数接近时偏好某类着法，不保证更强；思考参数可分别设置。</p></div>;
}
