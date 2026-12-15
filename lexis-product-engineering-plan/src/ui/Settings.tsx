import { ReactNode, useEffect, useRef, useState } from 'react';
import { useS, mutate, receipt, DEFAULTS, Settings as SettingsT, exportData, importData, resetAll, flushNow, applyPatch, Plan } from '../lib/store';
import { planCalc } from '../lib/engine';
import { Btn, Chip, Seg, Switch, Slider, FontCard, Icon, ReceiptLine, setUI, Label } from './kit';

type Def = { id: string; group: string; common?: boolean; label: string; kw: string; node: (s: SettingsT, set: <K extends keyof SettingsT>(k: K, v: SettingsT[K]) => void) => ReactNode };
const SR = ({ label, desc, children }: { label: string; desc?: string; children: ReactNode }) => <div className="row" style={{ minHeight: 48 }}><div className="flex-1 min-w-0"><div className="font-medium">{label}</div>{desc && <div className="text-xs text-sub">{desc}</div>}</div><div className="flex-none flex items-center gap-2 flex-wrap justify-end">{children}</div></div>;
const ACCENTS: [string, string][] = [['blue', '#4C8DFF'], ['cyan', '#2BC4D9'], ['green', '#3FB950'], ['amber', '#E3A82B'], ['rose', '#F0609A'], ['purple', '#A98BFF']];
const D = (id: string, group: string, label: string, kw: string, node: Def['node'], common = false): Def => ({ id, group, label, kw, node, common });
const DEFS: Def[] = [
  D('theme', '界面', '主题', 'theme dark light 墨夜 纸本 黑 对比', (s, set) => <Seg v={s.theme} opts={[['ink', '墨夜'], ['paper', '纸本'], ['black', '纯黑'], ['contrast', '高对比']]} onChange={(v) => set('theme', v)} />, true),
  D('accent', '界面', '强调色', 'accent 颜色 蓝 青 绿', (s, set) => <div className="flex gap-2">{ACCENTS.map(([k, c]) => <button key={k} aria-label={k} aria-pressed={s.accent === k} onClick={() => set('accent', k)} className="rounded-full tap" style={{ width: 24, height: 24, background: c, outline: s.accent === k ? '2px solid var(--ink)' : 'none', outlineOffset: 2 }} />)}</div>, true),
  D('font', '界面', '字体包', 'font 典藏 现代 易读', (s, set) => <Seg v={s.fontPack} opts={[['classic', '典藏'], ['modern', '现代'], ['easy', '易读']]} onChange={(v) => set('fontPack', v)} />, true),
  D('density', '界面', '密度与行距', 'density 紧凑 舒展 行距', (s, set) => <><Seg v={s.density} opts={[['compact', '紧凑'], ['std', '标准'], ['loose', '舒展']]} onChange={(v) => set('density', v)} /><Slider label="行距" v={s.lineAdj} min={-0.06} max={0.1} step={0.02} onChange={(v) => set('lineAdj', v)} /></>, true),
  D('cover', '界面', '封面偏好', 'cover 配图 字体', (s, set) => <Seg v={s.cover} opts={[['font', '字体优先'], ['image', '配图优先']]} onChange={(v) => set('cover', v)} />, true),
  D('daily', '学习与计划', '每日新词 / 新短语', 'daily 每日 新词 短语', (s, set) => <><Stepper v={s.dailyNew} min={5} max={80} step={5} onChange={(v) => set('dailyNew', v)} unit="词" /><Stepper v={s.dailyPhrase} min={2} max={32} step={2} onChange={(v) => set('dailyPhrase', v)} unit="短语" /></>, true),
  D('retention', '学习与计划', '目标保持率', 'retention 保持率 记忆', (s, set) => <><Slider label="保持率" v={s.retention} min={70} max={97} onChange={(v) => set('retention', v)} /><span className="w-10 text-right f-mono text-sm">{s.retention}%</span></>, true),
  D('spell', '学习与计划', '学习内默写', 'spell 默写 拼写', (s, set) => <Seg v={s.inlineSpell} opts={[['on', '开'], ['hard', '仅难词'], ['off', '关']]} onChange={(v) => set('inlineSpell', v)} />, true),
  D('auto', '反馈', '答对自动前进', 'auto 自动 前进 延迟', (s, set) => <><Switch label="自动前进" on={s.autoAdv > 0} onChange={(v) => set('autoAdv', v ? 400 : 0)} />{s.autoAdv > 0 && <><Slider label="延迟" v={s.autoAdv} min={0} max={1500} step={100} onChange={(v) => set('autoAdv', v)} /><span className="w-14 text-right f-mono text-xs">{s.autoAdv}ms</span></>}</>, true),
  D('focus', '学习与计划', '考试侧重', 'focus 写作 口语 均衡 侧重', (s, set) => <Seg v={s.focus} opts={[['balanced', '均衡'], ['writing', '写作'], ['speaking', '口语']]} onChange={(v) => { set('focus', v); mutate((st) => { st.plan.focus = v; }); }} />, true),
  D('feedback', '反馈', '反馈强度', 'feedback 反馈 精简 丰富', (s, set) => <Seg v={s.feedback} opts={[['low', '精简'], ['std', '标准'], ['high', '丰富']]} onChange={(v) => set('feedback', v)} />, true),
  D('hand', '界面', '单手模式', 'hand 左手 右手 单手', (s, set) => <Seg v={s.hand} opts={[['right', '右手'], ['left', '左手']]} onChange={(v) => set('hand', v)} />, true),
  D('wordsize', '高级', '词头字号', 'size 字号 S M L XL', (s, set) => <Seg v={s.wordSize} opts={[['S', 'S'], ['M', 'M'], ['L', 'L'], ['XL', 'XL']]} onChange={(v) => set('wordSize', v)} />),
  D('accent2', '高级', '默认口音', 'accent 口音 英音 美音', (s, set) => <Seg v={s.accent2} opts={[['en-GB', '英'], ['en-US', '美']]} onChange={(v) => set('accent2', v)} />),
  D('predict', '高级', '新词先预测', 'predict 预测 猜', (s, set) => <Switch label="预测" on={s.predict} onChange={(v) => set('predict', v)} />),
  D('group', '高级', '每组词 / 短语数', 'group 每组 数量', (s, set) => <><Stepper v={s.groupSize} min={4} max={10} step={1} onChange={(v) => set('groupSize', v)} unit="词" /><Stepper v={s.phraseGroup} min={2} max={8} step={1} onChange={(v) => set('phraseGroup', v)} unit="短语" /></>),
  D('sched', '高级', '调度器', 'scheduler 调度 fsrs sm2 阶梯', (s, set) => <Seg v={s.scheduler} opts={[['fsrs', '类 FSRS'], ['classic', '经典阶梯'], ['sm2', 'SM-2']]} onChange={(v) => set('scheduler', v)} />),
  D('leech', '高级', '顽固词阈值', 'leech 顽固 阈值', (s, set) => <Stepper v={s.leechAt} min={3} max={8} step={1} onChange={(v) => set('leechAt', v)} unit="次" />),
  D('mcheck', '高级', '已掌握 30 天抽检', 'check 抽检 掌握', (s, set) => <Switch label="抽检" on={s.masterCheck} onChange={(v) => set('masterCheck', v)} />),
  D('review', '高级', '每日复习上限', 'review 复习 上限', (s, set) => <Stepper v={s.dailyReview} min={60} max={500} step={20} onChange={(v) => set('dailyReview', v)} unit="项" />),
  D('box', '高级', '默写输入形式', 'box 字母格 整词', (s, set) => <Seg v={s.boxMode} opts={[['boxes', '字母格'], ['line', '整词输入']]} onChange={(v) => set('boxMode', v)} />),
  D('swipe', '高级', '行内右滑', 'swipe 滑动 手势', (s, set) => <Seg v={s.swipeR} opts={[['fav', '右滑收藏'], ['later', '右滑稍后']]} onChange={(v) => set('swipeR', v)} />),
  D('sound', '反馈', '声音', 'sound 音效 声音 发音', (s, set) => <Switch label="声音" on={s.sound} onChange={(v) => set('sound', v)} />),
  D('haptic', '反馈', '触觉', 'haptic 触觉 振动', (s, set) => <Switch label="触觉" on={s.haptic} onChange={(v) => set('haptic', v)} />),
  D('night', '高级', '夜间柔化(22 点后)', 'night 夜间 柔化', (s, set) => <Switch label="夜间" on={s.night} onChange={(v) => set('night', v)} />),
  D('motion', '高级', '减少动态效果', 'motion 动态 动画', (s, set) => <Switch label="减少动态" on={s.reduceMotion} onChange={(v) => set('reduceMotion', v)} />),
  D('keys', '高级', '显示键帽提示', 'keys 快捷键 键帽', (s, set) => <Switch label="键帽" on={s.showKeys} onChange={(v) => set('showKeys', v)} />),
  D('intel', '高级', '智能程度', 'intel 智能 建议 自动', (s, set) => <Seg v={s.intel} opts={[['suggest', '建议'], ['auto', '自动']]} onChange={(v) => set('intel', v)} />),
  D('all', '高级', '显示全部功能', 'all 全部 渐进', (s, set) => <Switch label="全部功能" on={s.showAll} onChange={(v) => set('showAll', v)} />),
];
function Stepper({ v, min, max, step, onChange, unit }: { v: number; min: number; max: number; step: number; onChange: (n: number) => void; unit: string }) {
  return <span className="inline-flex items-center gap-1"><button className="ibtn" aria-label="减少" onClick={() => onChange(Math.max(min, v - step))}>−</button><span className="f-mono w-14 text-center text-sm">{v}<span className="text-sub text-xs"> {unit}</span></span><button className="ibtn" aria-label="增加" onClick={() => onChange(Math.min(max, v + step))}>+</button></span>;
}
const PRESETS: Record<string, Partial<SettingsT>> = { relax: { dailyNew: 10, dailyPhrase: 4, retention: 85, preset: 'relax' }, std: { dailyNew: 20, dailyPhrase: 8, retention: 90, preset: 'std' }, sprint: { dailyNew: 40, dailyPhrase: 16, retention: 92, preset: 'sprint' } };

export function Settings({ params }: { params: URLSearchParams }) {
  const s = useS(); const [q, setQ] = useState(params.get('q') || ''); const [adv, setAdv] = useState(false); const [diff, setDiff] = useState(false); const fileRef = useRef<HTMLInputElement>(null); const [msg, setMsg] = useState('');
  const set = <K extends keyof SettingsT>(k: K, v: SettingsT[K]) => mutate((st) => { st.settings = { ...st.settings, [k]: v }; });
  const st = s.settings; const ql = q.trim().toLowerCase();
  const match = (d: Def) => !ql || (d.label + d.kw).toLowerCase().includes(ql);
  const groups = ['学习与计划', '界面', '反馈', '数据', '高级'];
  const pc = planCalc(s);
  useEffect(() => { if (params.get('focus') === 'goal') document.getElementById('goal')?.scrollIntoView(); }, []);
  const applyPreset = (k: string) => { const old: Partial<SettingsT> = { dailyNew: st.dailyNew, dailyPhrase: st.dailyPhrase, retention: st.retention, preset: st.preset }; mutate((x) => { x.settings = { ...x.settings, ...PRESETS[k] }; if (k === 'sprint') x.plan.dailyMin = 125; else if (k === 'relax') x.plan.dailyMin = 40; else x.plan.dailyMin = 65; }); receipt(`已切到${k === 'relax' ? '轻松' : k === 'std' ? '标准' : '冲刺'}预设`, { patch: { settings: old }, scope: 'set' }); };
  const changed = (Object.keys(DEFAULTS) as (keyof SettingsT)[]).filter((k) => JSON.stringify(DEFAULTS[k]) !== JSON.stringify(st[k]));
  const doReset = () => { localStorage.setItem('lexis.snapshot.' + Date.now(), exportData()); resetAll(); location.hash = '#/'; location.reload(); };
  const swipeDemo = useSwipeDemo();
  return (
    <div className="max-w-[720px] mx-auto space-y-3">
      <ReceiptLine scope="set" />
      <div className="flex gap-2 items-center"><div className="flex-1 flex items-center gap-2 h-10 rounded-[10px] px-3" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}><span style={{ color: 'var(--accent)' }} className="f-mono">›</span><input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setUI({ input: true })} onBlur={() => setUI({ input: false })} placeholder="搜索设置" className="flex-1 bg-transparent min-w-0" aria-label="搜索设置" /></div></div>
      {!ql && <div className="flex items-center gap-2"><span className="text-sm text-sub">预设</span><Seg v={st.preset} opts={[['relax', '轻松'], ['std', '标准'], ['sprint', '冲刺']]} onChange={applyPreset} /></div>}
      <div className="card p-3 space-y-2"><div className="flex items-center"><Label>效果预览</Label></div><FontCard k={s.session?.tasks[s.session.i]?.key || 'w1'} size="card" dblFav={false} /></div>
      {!ql && <div id="goal" className="card p-3 space-y-2"><div className="font-semibold">目标与考试</div>
        <SR label="目标分"><div className="flex gap-1">{['6.0', '6.5', '7.0', '7.5', '8.0'].map((t) => <Chip key={t} sm on={s.plan.target === t} onClick={() => mutate((x) => { x.plan.target = t; })}>{t}</Chip>)}</div></SR>
        <SR label="考试日期"><input type="date" value={s.plan.exam} onChange={(e) => mutate((x) => { x.plan.exam = e.target.value; })} className="h-9 rounded-[10px] px-2" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} /></SR>
        <div className="text-xs text-sub">每日 {st.dailyNew} 词 + {st.dailyPhrase} 短语 → 预计 {pc.finish.getMonth() + 1} 月 {pc.finish.getDate()} 日完成 · 每日约 {pc.minutes} 分钟{pc.ed < 9999 ? ` · 距考试 ${pc.ed} 天` : ''}</div></div>}
      {groups.map((g) => {
        if (g === '数据') return (!ql || '数据导入导出备份重置'.includes(ql)) ? <div key={g} className="card px-3"><div className="text-xs font-semibold text-sub pt-2">数据</div>
          <SR label="导出数据" desc="JSON · 含学习记录与设置"><Btn v="s" onClick={() => { const b = new Blob([exportData()], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `lexis-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setMsg('已导出'); }}>导出</Btn></SR>
          <SR label="导入数据" desc="覆盖当前记录"><Btn v="s" onClick={() => fileRef.current?.click()}>导入</Btn><input ref={fileRef} type="file" accept="application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { importData(await f.text()); setMsg('已导入'); } catch { setMsg('文件无法识别'); } }} /></SR>
          <SR label="备份到本机" desc="快照保留,可导出恢复"><Btn v="s" onClick={() => { localStorage.setItem('lexis.snapshot.' + Date.now(), exportData()); setMsg('已存快照'); }}>快照</Btn></SR>
          <SR label="方案" desc="只保存配置,一键切换"><div className="flex gap-1 flex-wrap justify-end">{s.schemes.map((x, i) => <Chip key={i} sm onClick={() => { const old = { ...st }; mutate((y) => { y.settings = { ...y.settings, ...x.s }; }); receipt(`已切到「${x.name}」`, { patch: { settings: old }, scope: 'set' }); }}>{x.name}</Chip>)}<Chip sm onClick={() => { const nm = prompt('方案名称', s.schemes.length ? '日常' : '备考'); if (nm) mutate((y) => { y.schemes = [...y.schemes.slice(-2), { name: nm.slice(0, 6), s: { ...y.settings } }]; }); }}>+ 存为方案</Chip></div></SR>
          <SR label="重置全部进度" desc="需输入确认词 · 保留快照"><button className="btn btn-d" onClick={() => setUI({ dialog: { title: '重置全部进度?', body: '将清空学习记录、清单与设置。已自动保存一份快照。', confirm: '重置', word: '重置', run: doReset } })}>重置</button></SR>
          {msg && <div className="text-xs text-sub pb-2">{msg}</div>}</div> : null;
        const items = DEFS.filter((d) => d.group === g && match(d) && (g !== '高级' || adv || ql || st.showAll || true));
        const common = items.filter((d) => d.common); const rest = items.filter((d) => !d.common);
        if (!items.length) return null;
        if (g === '高级') return <div key={g} className="card px-3"><button className="row hv w-full" onClick={() => setAdv(!adv)} aria-expanded={adv}><span className="font-semibold flex-1">高级</span><span className="text-xs text-sub">{rest.length} 项</span><Icon n={adv ? 'down' : 'chev'} s={16} c="var(--sub)" /></button>
          {(adv || ql) && <div className="pb-2">{rest.map((d) => <SR key={d.id} label={d.label}>{d.node(st, set)}</SR>)}
            <SR label="按键(默认预设)" desc="S 收藏 · B 稍后 · L 清单 · N 笔记 · Q 小练 · Z 撤销 · 1–4 选项 · Space 发音"><Chip sm on>默认</Chip><Chip sm>单手</Chip><Chip sm>Vim</Chip></SR>
            <SR label="手势练习" desc="向左/右滑动这一行"><div ref={swipeDemo.ref} {...swipeDemo.bind} className="select-none text-sm px-3 py-1.5 rounded-lg tap" style={{ background: 'var(--accsoft)', color: 'var(--accent)', transform: `translateX(${swipeDemo.dx}px)`, touchAction: 'pan-y' }}>{swipeDemo.msg}</div></SR>
            <SR label="恢复隐藏的折叠行" desc={`已隐藏 ${st.hidden.length} · 置顶 ${st.pinned.length}`}><Btn v="s" onClick={() => mutate((x) => { x.settings.hidden = []; x.settings.pinned = []; })}>恢复</Btn></SR>
            <SR label="字体诊断" desc="检查词头字体是否加载"><FontDiag /></SR>
            <SR label="差异视图" desc={`与默认值不同 ${changed.length} 项`}><Btn v="s" onClick={() => setDiff(!diff)}>{diff ? '收起' : '查看'}</Btn></SR>
            {diff && <div className="text-xs text-sub pb-2 space-y-0.5">{changed.length ? changed.map((k) => <div key={k}>{k}: {String(DEFAULTS[k])} → <b className="text-ink">{String(st[k])}</b></div>) : '与默认值一致'}</div>}
            <SR label="恢复默认设置"><Btn v="s" onClick={() => { const old = { ...st }; mutate((x) => { x.settings = { ...DEFAULTS }; }); receipt('已恢复默认设置', { patch: { settings: old }, scope: 'set' }); }}>恢复</Btn></SR></div>}</div>;
        return <div key={g} className="card px-3"><div className="text-xs font-semibold text-sub pt-2">{g}</div>{[...common, ...rest].map((d) => <SR key={d.id} label={d.label}>{d.node(st, set)}</SR>)}</div>;
      })}
    </div>
  );
}
function FontDiag() {
  const [t, setT] = useState('');
  return <><Btn v="s" onClick={async () => { await (document as any).fonts?.ready; const ok = (document as any).fonts?.check('48px Fraunces'); const c = document.createElement('canvas').getContext('2d')!; c.font = '48px Fraunces, serif'; const w1 = c.measureText('Hamburgefonstiv').width; c.font = '48px serif'; const w2 = c.measureText('Hamburgefonstiv').width; setT(ok ? `Fraunces 已加载 · 宽度 ${w1.toFixed(0)} (回退 ${w2.toFixed(0)}, 差 ${Math.abs(((w1 - w2) / w2) * 100).toFixed(1)}%)` : '使用回退字体'); }}>检测</Btn>{t && <span className="text-xs text-sub max-w-[200px]">{t}</span>}</>;
}
function useSwipeDemo() {
  const [dx, setDx] = useState(0); const [msg, setMsg] = useState('← 左滑稍后 · 右滑收藏 →'); const x0 = useRef<number | null>(null); const ref = useRef<HTMLDivElement>(null);
  return { dx, msg, ref, bind: { onPointerDown: (e: React.PointerEvent) => { x0.current = e.clientX; }, onPointerMove: (e: React.PointerEvent) => { if (x0.current != null) setDx(Math.max(-60, Math.min(60, e.clientX - x0.current))); }, onPointerUp: () => { if (Math.abs(dx) > 40) setMsg(dx > 0 ? '✓ 右滑成功 · 收藏' : '✓ 左滑成功 · 稍后'); setDx(0); x0.current = null; } } };
}
export { applyPatch, flushNow };
export type { Plan };
