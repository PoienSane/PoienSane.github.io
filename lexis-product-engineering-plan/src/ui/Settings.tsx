import { ReactNode, useEffect, useRef, useState } from 'react';
import { useS, mutate, receipt, DEFAULTS, Settings as SettingsT, exportData, importData, resetAll, flushNow, applyPatch, Plan, PLAN_DRILLS } from '../lib/store';
import { planCalc, sfx, speak } from '../lib/engine';
import { Btn, Chip, Seg, Switch, Slider, FontCard, Icon, ReceiptLine, setUI, Label } from './kit';

type Def = { id: string; group: string; common?: boolean; label: string; kw: string; node: (s: SettingsT, set: <K extends keyof SettingsT>(k: K, v: SettingsT[K]) => void) => ReactNode };
const SR = ({ label, desc, children }: { label: string; desc?: string; children: ReactNode }) => <div className="row" style={{ minHeight: 48 }}><div className="flex-1 min-w-0"><div className="font-medium">{label}</div>{desc && <div className="text-xs text-sub">{desc}</div>}</div><div className="flex-none flex items-center gap-2 flex-wrap justify-end">{children}</div></div>;
const ACCENTS: [string, string][] = [['blue', '#4C8DFF'], ['cyan', '#2BC4D9'], ['green', '#3FB950'], ['amber', '#E3A82B'], ['rose', '#F0609A'], ['purple', '#A98BFF']];
const D = (id: string, group: string, label: string, kw: string, node: Def['node'], common = false): Def => ({ id, group, label, kw, node, common });
const SETTING_LABELS: Partial<Record<keyof SettingsT, string>> = { theme: '主题', accent: '强调色', fontPack: '字体', density: '界面密度', lineAdj: '行距', cover: '卡片封面', dailyNew: '每日新词', dailyPhrase: '每日短语', retention: '目标保持率', inlineSpell: '学习内默写', tempo: '答题节奏', focus: '考试侧重', feedback: '反馈强度', hand: '单手模式', keymap: '答题快捷键', accent2: '默认口音', predict: '新词预测', groupSize: '每组词量', phraseGroup: '每组短语量', scheduler: '复习调度器', leechAt: '顽固词阈值', masterCheck: '掌握抽检', dailyReview: '每日复习上限', boxMode: '默写输入形式', swipeR: '滑动动作', sound: '声音', haptic: '触觉', night: '夜间柔化', reduceMotion: '动态效果', showKeys: '键帽提示', intel: '智能程度', showAll: '高级选项' };
const DEFS: Def[] = [
  D('theme', '界面', '主题', 'theme dark light 墨夜 纸本 黑 对比', (s, set) => <Seg v={s.theme} opts={[['ink', '墨夜'], ['paper', '纸本'], ['black', '纯黑'], ['contrast', '高对比']]} onChange={(v) => set('theme', v)} />, true),
  D('accent', '界面', '强调色', 'accent 颜色 蓝 青 绿', (s, set) => <div className="flex gap-2">{ACCENTS.map(([k, c]) => <button key={k} aria-label={`${({ blue: '蓝色', cyan: '青色', green: '绿色', amber: '琥珀色', rose: '玫瑰色', purple: '紫色' } as Record<string, string>)[k]}强调色`} title={`${({ blue: '蓝色', cyan: '青色', green: '绿色', amber: '琥珀色', rose: '玫瑰色', purple: '紫色' } as Record<string, string>)[k]}强调色`} aria-pressed={s.accent === k} onClick={() => set('accent', k)} className="rounded-full tap" style={{ width: 28, height: 28, background: c, outline: s.accent === k ? '2px solid var(--ink)' : 'none', outlineOffset: 2 }} />)}</div>, true),
  D('font', '界面', '字体包', 'font 典藏 现代 易读', (s, set) => <Seg v={s.fontPack} opts={[['classic', '典藏'], ['modern', '现代'], ['easy', '易读']]} onChange={(v) => set('fontPack', v)} />, true),
  D('density', '界面', '密度与行距', 'density 紧凑 舒展 行距', (s, set) => <><Seg v={s.density} opts={[['compact', '紧凑'], ['std', '标准'], ['loose', '舒展']]} onChange={(v) => set('density', v)} /><Slider label="行距" v={s.lineAdj} min={-0.06} max={0.1} step={0.02} onChange={(v) => set('lineAdj', v)} /></>, true),
  D('cover', '界面', '封面偏好', 'cover 配图 字体', (s, set) => <Seg v={s.cover} opts={[['font', '字体优先'], ['image', '配图优先']]} onChange={(v) => set('cover', v)} />, true),
  D('collapse', '界面', '词条详情默认折叠', 'collapse 折叠 展开 词条 内容', (s, set) => <Switch label="默认折叠" on={s.collapse} onChange={(v) => set('collapse', v)} />, true),
  D('daily', '学习与计划', '每日新词 / 新短语', 'daily 每日 新词 短语', (s, set) => <><Stepper v={s.dailyNew} min={5} max={80} step={5} onChange={(v) => set('dailyNew', v)} unit="词" /><Stepper v={s.dailyPhrase} min={2} max={32} step={2} onChange={(v) => set('dailyPhrase', v)} unit="短语" /></>, true),
  D('review', '学习与计划', '每日复习配额', 'review 复习 配额 上限 每日', (s, set) => <><Stepper v={s.dailyReview} min={60} max={500} step={20} onChange={(v) => set('dailyReview', v)} unit="项" /><span className="text-[11px] text-sub">一轮做满此量·多余积压次日续练</span></>, true),
  D('plan-drills', '学习与计划', '加入每日学习计划的训练', '训练计划 训练 每日 安排 加入', (s, set) => <div className="flex gap-1.5 flex-wrap max-w-[360px]">{PLAN_DRILLS.map((drill) => { const on = s.planDrills.includes(drill.id); return <Chip key={drill.id} sm on={on} onClick={() => set('planDrills', on ? s.planDrills.filter((id) => id !== drill.id) : [...s.planDrills, drill.id])}>{drill.label}</Chip>; })}</div>, true),
  D('retention', '学习与计划', '目标保持率', 'retention 保持率 记忆', (s, set) => <><Slider label="保持率" v={s.retention} min={70} max={97} onChange={(v) => set('retention', v)} /><span className="w-10 text-right f-mono text-sm">{s.retention}%</span></>, true),
  D('spell', '学习与计划', '学习内默写', 'spell 默写 拼写', (s, set) => <Seg v={s.inlineSpell} opts={[['on', '开'], ['hard', '仅难词'], ['off', '关']]} onChange={(v) => set('inlineSpell', v)} />, true),
  D('tempo', '反馈', '答对后节奏', 'tempo 节奏 智能 手动 快速 自动前进', (s, set) => <Seg v={s.tempo} opts={[['smart', '智能'], ['manual', '手动'], ['quick', '快速']]} onChange={(v) => set('tempo', v)} />, true),
  D('focus', '学习与计划', '考试侧重', 'focus 写作 口语 均衡 侧重', (s, set) => <Seg v={s.focus} opts={[['balanced', '均衡'], ['writing', '写作'], ['speaking', '口语']]} onChange={(v) => set('focus', v)} />, true),
  D('feedback', '反馈', '反馈强度', 'feedback 反馈 精简 丰富', (s, set) => <Seg v={s.feedback} opts={[['low', '精简'], ['std', '标准'], ['high', '丰富']]} onChange={(v) => set('feedback', v)} />, true),
  D('hand', '界面', '单手模式', 'hand 左手 右手 单手', (s, set) => <Seg v={s.hand} opts={[['right', '右手'], ['left', '左手']]} onChange={(v) => set('hand', v)} />, true),
  D('keymap', '高级', '答题快捷键', 'keyboard 键盘按键 数字 单手 vim', (s, set) => <div className="space-y-1"><Seg v={s.keymap} opts={[['default', '数字键'], ['single', '单手键'], ['vim', 'Vim']]} onChange={(v) => set('keymap', v)} /><div className="text-[11px] text-sub text-right">{s.keymap === 'vim' ? 'H J K L' : s.keymap === 'single' ? (s.hand === 'left' ? 'A S D F' : 'J K L ;') : '1 2 3 4'}</div></div>),
  D('wordsize', '高级', '词头字号', 'size 字号 S M L XL', (s, set) => <Seg v={s.wordSize} opts={[['S', 'S'], ['M', 'M'], ['L', 'L'], ['XL', 'XL']]} onChange={(v) => set('wordSize', v)} />),
  D('accent2', '高级', '默认口音', 'accent 口音 英音 美音', (s, set) => <Seg v={s.accent2} opts={[['en-GB', '英'], ['en-US', '美']]} onChange={(v) => set('accent2', v)} />),
  D('predict', '高级', '新词先预测', 'predict 预测 猜', (s, set) => <Switch label="预测" on={s.predict} onChange={(v) => set('predict', v)} />),
  D('group', '高级', '每组词 / 短语数', 'group 每组 数量', (s, set) => <><Stepper v={s.groupSize} min={4} max={10} step={1} onChange={(v) => set('groupSize', v)} unit="词" /><Stepper v={s.phraseGroup} min={2} max={8} step={1} onChange={(v) => set('phraseGroup', v)} unit="短语" /></>),
  D('sched', '高级', '调度器', 'scheduler 调度 fsrs sm2 阶梯', (s, set) => <Seg v={s.scheduler} opts={[['fsrs', '类 FSRS'], ['classic', '经典阶梯'], ['sm2', 'SM-2']]} onChange={(v) => set('scheduler', v)} />),
  D('leech', '高级', '顽固词阈值', 'leech 顽固 阈值', (s, set) => <Stepper v={s.leechAt} min={3} max={8} step={1} onChange={(v) => set('leechAt', v)} unit="次" />),
  D('mcheck', '高级', '已掌握 30 天抽检', 'check 抽检 掌握', (s, set) => <Switch label="抽检" on={s.masterCheck} onChange={(v) => set('masterCheck', v)} />),
  D('box', '高级', '默写输入形式', 'box 字母格 整词', (s, set) => <Seg v={s.boxMode} opts={[['boxes', '字母格'], ['line', '整词输入']]} onChange={(v) => set('boxMode', v)} />),
  D('swipe', '高级', '行内右滑', 'swipe 滑动 手势', (s, set) => <Seg v={s.swipeR} opts={[['fav', '右滑收藏'], ['later', '右滑稍后']]} onChange={(v) => set('swipeR', v)} />),
  D('sound', '反馈', '声音', 'sound 音效 声音 发音', (s, set) => <><Switch label="声音" on={s.sound} onChange={(v) => set('sound', v)} /><Btn v="s" disabled={!s.sound} why="请先开启声音" onClick={() => { sfx('chord'); speak('Sound check. Let us begin.'); }}>试听</Btn></>),
  D('haptic', '反馈', '触觉', 'haptic 触觉 振动', (s, set) => <><Switch label="触觉" on={s.haptic} onChange={(v) => set('haptic', v)} /><Btn v="s" disabled={!s.haptic} why="请先开启触觉" onClick={() => { if ('vibrate' in navigator) navigator.vibrate([30, 40, 30]); }}>测试</Btn></>),
  D('night', '高级', '夜间柔化(22 点后)', 'night 夜间 柔化', (s, set) => <Switch label="夜间" on={s.night} onChange={(v) => set('night', v)} />),
  D('motion', '高级', '减少动态效果', 'motion 动态 动画', (s, set) => <Switch label="减少动态" on={s.reduceMotion} onChange={(v) => set('reduceMotion', v)} />),
  D('keys', '高级', '显示键帽提示', 'keys 快捷键 键帽', (s, set) => <Switch label="键帽" on={s.showKeys} onChange={(v) => set('showKeys', v)} />),
  D('intel', '高级', '智能程度', 'intel 智能 建议 自动', (s, set) => <Seg v={s.intel} opts={[['suggest', '建议'], ['auto', '自动']]} onChange={(v) => set('intel', v)} />),
  D('all', '高级', '显示全部功能', 'all 全部 渐进', (s, set) => <Switch label="全部功能" on={s.showAll} onChange={(v) => set('showAll', v)} />),
];
function Stepper({ v, min, max, step, onChange, unit }: { v: number; min: number; max: number; step: number; onChange: (n: number) => void; unit: string }) {
  return <span className="inline-flex items-center gap-1"><button className="ibtn" aria-label={`减少${unit}`} title={`最小 ${min} ${unit}`} disabled={v <= min} onClick={() => onChange(Math.max(min, v - step))}>−</button><span className="f-mono w-14 text-center text-sm" aria-live="polite">{v}<span className="text-sub text-xs"> {unit}</span></span><button className="ibtn" aria-label={`增加${unit}`} title={`最大 ${max} ${unit}`} disabled={v >= max} onClick={() => onChange(Math.min(max, v + step))}>+</button></span>;
}
const PRESETS: Record<string, Partial<SettingsT>> = { relax: { dailyNew: 10, dailyPhrase: 4, retention: 85, preset: 'relax' }, std: { dailyNew: 20, dailyPhrase: 8, retention: 90, preset: 'std' }, sprint: { dailyNew: 40, dailyPhrase: 16, retention: 92, preset: 'sprint' }, custom: { preset: 'custom' } };

export function Settings({ params }: { params: URLSearchParams }) {
  const s = useS(); const [q, setQ] = useState(params.get('q') || ''); const [adv, setAdv] = useState(false); const [diff, setDiff] = useState(false); const fileRef = useRef<HTMLInputElement>(null); const [msg, setMsg] = useState(''); const [schemeName, setSchemeName] = useState<string | null>(null);
  const snapshotKeys = () => Object.keys(localStorage).filter((key) => key.startsWith('lexis.snapshot.')).sort((a, b) => Number(b.slice('lexis.snapshot.'.length)) - Number(a.slice('lexis.snapshot.'.length))).slice(0, 5);
  const [snapshots, setSnapshots] = useState<string[]>(snapshotKeys);
  useEffect(() => { if (!msg) return; const timer = window.setTimeout(() => setMsg(''), 3200); return () => window.clearTimeout(timer); }, [msg]);
  const set = <K extends keyof SettingsT>(k: K, v: SettingsT[K]) => { mutate((st) => { st.settings = { ...st.settings, [k]: v }; if (k === 'focus') st.plan.focus = v as Plan['focus']; if (k === 'dailyNew' || k === 'dailyPhrase' || k === 'retention') st.settings.preset = 'custom'; }); setMsg(`已更新：${SETTING_LABELS[k] || String(k)}`); };
  const st = s.settings; const ql = q.trim().toLowerCase();
  const match = (d: Def) => !ql || (d.label + d.kw).toLowerCase().includes(ql);
  const groups = ['学习与计划', '界面', '反馈', '数据', '高级'];
  const showGoal = !ql || '目标考试日期目标分备考goal exam'.includes(ql);
  const pc = planCalc(s); const queryParam = params.get('q') || ''; const focusParam = params.get('focus');
  useEffect(() => { setQ(queryParam); }, [queryParam]);
  useEffect(() => { if (focusParam === 'goal') document.getElementById('goal')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [focusParam]);
  const applyPreset = (k: string) => { const old: Partial<SettingsT> = { dailyNew: st.dailyNew, dailyPhrase: st.dailyPhrase, retention: st.retention, preset: st.preset }; const oldPlan = { ...s.plan }; mutate((x) => { x.settings = { ...x.settings, ...PRESETS[k] }; if (k !== 'custom') x.plan.dailyMin = k === 'sprint' ? 125 : k === 'relax' ? 40 : 65; }); receipt(`已切到${({ relax: '轻松', std: '标准', sprint: '冲刺', custom: '自定义' } as Record<string, string>)[k]}预设`, { patch: { settings: old, plan: oldPlan }, scope: 'set' }); };
  const saveScheme = () => { const name = schemeName?.trim().slice(0, 10); if (!name) { setMsg('请输入方案名称'); return; } if (s.schemes.some((x) => x.name === name)) { setMsg('已有同名方案，请换一个名称'); return; } if (s.schemes.length >= 8) { setMsg('最多保存 8 个方案'); return; } mutate((y) => { y.schemes = [...y.schemes, { name, s: { ...y.settings } }]; }); setSchemeName(null); setMsg(`方案「${name}」已保存`); };
  const changed = (Object.keys(DEFAULTS) as (keyof SettingsT)[]).filter((k) => JSON.stringify(DEFAULTS[k]) !== JSON.stringify(st[k]));
  const saveSnapshot = (announce = true) => {
    try {
      const key = `lexis.snapshot.${Date.now()}`;
      localStorage.setItem(key, exportData());
      const all = Object.keys(localStorage).filter((name) => name.startsWith('lexis.snapshot.')).sort((a, b) => Number(b.slice(15)) - Number(a.slice(15)));
      all.slice(5).forEach((name) => localStorage.removeItem(name));
      setSnapshots(snapshotKeys());
      if (announce) setMsg('已创建本机快照（最多保留 5 份）');
      return true;
    } catch { setMsg('浏览器空间不足，快照未保存'); return false; }
  };
  const restoreSnapshot = (key: string) => setUI({ dialog: { title: '恢复此快照？', body: '当前学习数据会先自动备份，再由所选快照覆盖。', confirm: '恢复', word: '恢复', run: () => {
    const snapshot = localStorage.getItem(key);
    if (!snapshot) { setMsg('快照已不存在'); return; }
    try { if (!saveSnapshot(false)) { setMsg('快照未保存，已取消恢复'); return; } importData(snapshot); setMsg('已恢复快照'); }
    catch (error) { setMsg(error instanceof Error ? error.message : '快照无法识别'); }
  } } });
  const doReset = () => { if (!saveSnapshot(false)) { setMsg('快照未成功保存，已取消重置'); return; } resetAll(); location.hash = '#/'; location.reload(); };
  const swipeDemo = useSwipeDemo();
  return (
    <div className="max-w-[720px] mx-auto space-y-3">
      <ReceiptLine scope="set" />
      <div className="flex gap-2 items-center"><div className="flex-1 flex items-center gap-2 h-10 rounded-[10px] px-3" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}><span style={{ color: 'var(--accent)' }} className="f-mono">›</span><input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setUI({ input: true })} onBlur={() => setUI({ input: false })} placeholder="搜索设置（如：主题、复习上限、快照）" className="flex-1 bg-transparent min-w-0" aria-label="搜索设置" />{q && <button className="ibtn" aria-label="清除搜索" onClick={() => setQ('')}><Icon n="x" s={15} /></button>}</div></div>
      {!ql && <div className="flex items-center gap-2"><span className="text-sm text-sub">预设</span><Seg v={st.preset} opts={[['relax', '轻松'], ['std', '标准'], ['sprint', '冲刺'], ['custom', '自定义']]} onChange={applyPreset} /></div>}
      <div className="card p-3 space-y-2"><div className="flex items-center"><Label>效果预览</Label></div><FontCard k={s.session?.tasks[s.session.i]?.key || 'w1'} size="card" dblFav={false} /></div>
      {showGoal && <div id="goal" className="card p-3 space-y-2"><div className="font-semibold">目标与考试</div>
        <SR label="目标分"><div className="flex gap-1">{['6.0', '6.5', '7.0', '7.5', '8.0'].map((t) => <Chip key={t} sm on={s.plan.target === t} onClick={() => mutate((x) => { x.plan.target = t; })}>{t}</Chip>)}</div></SR>
        <SR label="考试日期"><input type="date" value={s.plan.exam} onChange={(e) => mutate((x) => { x.plan.exam = e.target.value; })} className="h-9 rounded-[10px] px-2" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} /></SR>
        <div className="text-xs text-sub">每日 {st.dailyNew} 词 + {st.dailyPhrase} 短语 → 预计 {pc.finish.getMonth() + 1} 月 {pc.finish.getDate()} 日完成 · 每日约 {pc.minutes} 分钟{pc.ed < 9999 ? ` · 距考试 ${pc.ed} 天` : ''}</div></div>}
      {groups.map((g) => {
        if (g === '数据') return (!ql || '数据导入导出备份快照恢复方案重置json'.includes(ql)) ? <div key={g} className="card px-3"><div className="text-xs font-semibold text-sub pt-2">数据</div>
          <SR label="导出数据" desc="JSON · 含学习记录与设置"><Btn v="s" onClick={() => { const b = new Blob([exportData()], { type: 'application/json' }); const url = URL.createObjectURL(b); const a = document.createElement('a'); a.href = url; a.download = `lexis-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); setMsg('已导出 JSON 备份'); }}>下载备份</Btn></SR>
          <SR label="导入数据" desc="先保存当前快照，确认后再覆盖"><Btn v="s" onClick={() => fileRef.current?.click()}>选择 JSON</Btn><input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={async (e) => { const input = e.currentTarget; const f = input.files?.[0]; if (!f) return; input.value = ''; if (f.size > 20 * 1024 * 1024) { setMsg('文件超过 20 MB，无法导入'); return; } try { const text = await f.text(); JSON.parse(text); setUI({ dialog: { title: '导入此备份？', body: '当前学习数据会先创建本机快照，然后由备份内容覆盖。', confirm: '导入', word: '导入', run: () => { try { if (!saveSnapshot(false)) { setMsg('快照未保存，已取消导入'); return; } importData(text); setMsg('导入成功'); } catch (error) { setMsg(error instanceof Error ? error.message : '文件无法识别'); } } } }); } catch (error) { setMsg(error instanceof Error ? error.message : 'JSON 文件无法读取'); } }} /></SR>
          <SR label="本机快照" desc={`自动保留最近 ${snapshots.length}/5 份 · 不会上传`}><Btn v="s" onClick={() => saveSnapshot()}>创建快照</Btn></SR>
          {snapshots.length > 0 && <div className="pb-2 space-y-1">{snapshots.map((key) => { const stamp = Number(key.slice('lexis.snapshot.'.length)); return <div key={key} className="row card px-2" style={{ minHeight: 40 }}><span className="flex-1 text-xs">{Number.isFinite(stamp) ? new Date(stamp).toLocaleString() : '本机快照'}</span><Btn v="s" onClick={() => restoreSnapshot(key)}>恢复</Btn><button className="ibtn" aria-label="删除快照" onClick={() => { localStorage.removeItem(key); setSnapshots(snapshotKeys()); setMsg('快照已删除'); }}>×</button></div>; })}</div>}
          <SR label="方案" desc={`保存并切换自定义配置 · ${s.schemes.length}/8`}><div className="flex gap-1 flex-wrap justify-end">{s.schemes.map((x, i) => <span key={`${x.name}-${i}`} className="inline-flex items-center"><Chip sm onClick={() => { const old = { ...st }; const oldPlan = { ...s.plan }; mutate((y) => { y.settings = { ...y.settings, ...x.s }; if (x.s.focus) y.plan.focus = x.s.focus; }); receipt(`已切到「${x.name}」`, { patch: { settings: old, plan: oldPlan }, scope: 'set' }); setMsg(`已应用「${x.name}」`); }}>{x.name}</Chip><button className="ibtn" style={{ width: 22, height: 22 }} aria-label={`删除方案 ${x.name}`} title={`删除 ${x.name}`} onClick={() => { mutate((y) => { y.schemes = y.schemes.filter((_, j) => j !== i); }); setMsg(`已删除方案「${x.name}」`); }}>×</button></span>)}{schemeName === null ? <Btn v="s" disabled={s.schemes.length >= 8} why="最多保存 8 个方案" onClick={() => setSchemeName(s.schemes.length ? '日常' : '备考')}>＋ 保存方案</Btn> : <span className="inline-flex items-center gap-1"><input autoFocus value={schemeName} onChange={(e) => setSchemeName(e.target.value.slice(0, 10))} onKeyDown={(e) => { if (e.key === 'Enter') saveScheme(); if (e.key === 'Escape') setSchemeName(null); }} aria-label="方案名称" placeholder="方案名称" maxLength={10} className="w-28 h-8 rounded-lg px-2 text-sm" style={{ background: 'var(--card)', border: '1px solid var(--line)' }} /><Btn v="s" onClick={saveScheme}>保存</Btn><Btn v="t" onClick={() => setSchemeName(null)}>取消</Btn></span>}</div></SR>
          <SR label="重置全部进度" desc="需输入确认词 · 保留快照"><button className="btn btn-d" onClick={() => setUI({ dialog: { title: '重置全部进度?', body: '将清空学习记录、清单与设置。已自动保存一份快照。', confirm: '重置', word: '重置', run: doReset } })}>重置</button></SR>
          {msg && <div className="text-xs text-sub pb-2" role="status" aria-live="polite">{msg}</div>}</div> : null;
        const items = DEFS.filter((d) => d.group === g && match(d));
        const common = items.filter((d) => d.common); const rest = items.filter((d) => !d.common);
        if (!items.length) return null;
        if (g === '高级') return <div key={g} className="card px-3"><button className="row hv w-full" onClick={() => setAdv(!adv)} aria-expanded={adv}><span className="font-semibold flex-1">高级</span><span className="text-xs text-sub">{rest.length} 项</span><Icon n={adv ? 'down' : 'chev'} s={16} c="var(--sub)" /></button>
          {(adv || ql || st.showAll) && <div className="pb-2">{rest.map((d) => <SR key={d.id} label={d.label}>{d.node(st, set)}</SR>)}
            <SR label="手势练习" desc="向左/右滑动这一行"><div ref={swipeDemo.ref} {...swipeDemo.bind} className="select-none text-sm px-3 py-1.5 rounded-lg tap" style={{ background: 'var(--accsoft)', color: 'var(--accent)', transform: `translateX(${swipeDemo.dx}px)`, touchAction: 'pan-y' }}>{swipeDemo.msg}</div></SR>
            <SR label="恢复隐藏的折叠行" desc={`已隐藏 ${st.hidden.length} · 置顶 ${st.pinned.length}`}><Btn v="s" onClick={() => mutate((x) => { x.settings.hidden = []; x.settings.pinned = []; })}>恢复</Btn></SR>
            <SR label="字体诊断" desc="检查词头字体是否加载"><FontDiag /></SR>
            <SR label="差异视图" desc={`与默认值不同 ${changed.length} 项`}><Btn v="s" onClick={() => setDiff(!diff)}>{diff ? '收起' : '查看'}</Btn></SR>
            {diff && <div className="text-xs text-sub pb-2 space-y-0.5">{changed.length ? changed.map((k) => <div key={k}>{k}: {String(DEFAULTS[k])} → <b className="text-ink">{String(st[k])}</b></div>) : '与默认值一致'}</div>}
            <SR label="恢复默认设置"><Btn v="s" onClick={() => { const old = { ...st }; mutate((x) => { x.settings = { ...DEFAULTS }; }); receipt('已恢复默认设置', { patch: { settings: old }, scope: 'set' }); }}>恢复</Btn></SR></div>}</div>;
        return <div key={g} className="card px-3"><div className="text-xs font-semibold text-sub pt-2">{g}</div>{[...common, ...rest].map((d) => <SR key={d.id} label={d.label}>{d.node(st, set)}</SR>)}</div>;
      })}
      {ql && !DEFS.some(match) && !'数据导入导出备份快照恢复方案重置json'.includes(ql) && !'目标考试日期目标分备考goal exam'.includes(ql) && <div className="card p-5 text-center text-sm text-sub">没有找到“{q}”相关设置。试试“主题”“每日新词”“反馈”或“快照”。</div>}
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
