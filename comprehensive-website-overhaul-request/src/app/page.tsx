'use client';
import Link from 'next/link';
import {useState,useRef,useEffect} from 'react';
import {Search,Star,Grid2X2,List,Moon,Sun,Clock3,ArrowUpRight,X,LayoutGrid,Atom,Feather,Scan,BookOpen,Cloud,Check,Download} from 'lucide-react';
const tools=[
 ['pan','私人云盘','安全存储、管理与分享你的文件','文件 传输 存储 保险箱 备份 私密 云端 drive cloud','#60bdff','#1965f6'],
 ['physic','物理题库','初中物理真题练习与智能组卷','物理 刷题 试卷 考试 错题 physics','#ba93ff','#7144ed'],
 ['chess','棋弈大师','国际象棋人机对弈与棋局分析','象棋 对战 双人 棋谱 复盘 Stockfish','#ffbb59','#f1741a'],
 ['ocr','墨识 OCR','本地图片识别、校对与文档导出','文字 图片转文字 扫描 提取 识别 pdf 图片','#48dccc','#039e93'],
 ['lexis','Lexis 词汇','雅思词汇与短语间隔复习','英语 背单词 词典 学习 IELTS 记忆','#ff95b0','#ed4273'],
 ['markdown','墨序 Markdown','书写笔记、题解与代码片段','写作 编辑器 创作 moxu md 记录 博客','#6e86aa','#253856'],
];
const tabs=['全部工具','我的收藏','最近使用'];
const toolIds=new Set(tools.map(t=>t[0]));
function openTool(id:string){
 // These are independent static applications hosted beside the Next.js launcher.
 // A full document navigation is required so their own JS and service worker scopes initialize cleanly.
 // eslint-disable-next-line @next/next/no-location-assign-relative-destination
 window.location.assign('/'+id+'/');
}
function Tile({tool:[path,,,,from,to]}:{tool:string[]}){
 const Glyph=({physic:Atom,ocr:Scan,lexis:BookOpen,markdown:Feather,pan:Cloud} as Record<string,typeof Atom>)[path];
 return <span className={'tile '+path} style={{background:`linear-gradient(145deg,${from},${to} 87%)`,boxShadow:`0 4px 10px ${to}30, inset 0 1px 2px #ffffff70,inset 0 -2px 4px #132d6314`}} aria-hidden>
 {path==='chess'?<svg width="38" height="38" viewBox="0 0 40 40" fill="white"><path d="M13 6V2l7 4C31 6 34 17 33 31H12c1-6 9-7 10-15l-6 3-5 5-6-3 1-5zm0 6a1.65 1.65 0 1 0 3.3 0 1.65 1.65 0 1 0-3.3 0" fillRule="evenodd"/><rect x="9" y="33" width="27" height="4" rx="2"/></svg>:path==='ocr'?<><Scan size={36} strokeWidth={1.9}/><b>T</b></>:<Glyph size={path==='pan'?38:34} fill={path==='pan'?'white':'none'} strokeWidth={path==='physic'?1.8:2.1}/>}
 </span>
}
const initial={stars:[] as string[],history:[] as string[],dark:false,list:false};
export default function Home(){
 const [prefs,set]=useState(initial),[query,search]=useState(''),[tab,pick]=useState(0),[toast,tell]=useState('');
 const ref=useRef<HTMLInputElement>(null),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>{
 function load(){try{const p=JSON.parse(localStorage.getItem('poien-home')||'null');if(!p||typeof p!=='object')return;const validTool=(x:unknown):x is string=>typeof x==='string'&&toolIds.has(x);const stars:string[]=Array.isArray(p.stars)?Array.from(new Set<string>(p.stars.filter(validTool))):[];const history:string[]=Array.isArray(p.history)?Array.from(new Set<string>(p.history.filter(validTool))).slice(0,tools.length):[];set({stars,history,dark:p.dark===true,list:p.list===true})}catch{}}
 load();function key(e:KeyboardEvent){if(((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')||(e.key==='/'&&document.activeElement!==ref.current)){e.preventDefault();ref.current?.focus();ref.current?.select()}if(e.key==='Escape'){search('');ref.current?.blur()}}
 window.addEventListener('keydown',key);window.addEventListener('pageshow',load);window.addEventListener('storage',load);return()=>{window.removeEventListener('keydown',key);window.removeEventListener('pageshow',load);window.removeEventListener('storage',load)}
 },[]);
 function notify(text:string){tell(text);clearTimeout(timer.current);timer.current=setTimeout(()=>tell(''),1800)}
 function update(change:Partial<typeof initial>){const next={...prefs,...change};set(next);try{localStorage.setItem('poien-home',JSON.stringify(next))}catch{notify('存储不可用，偏好仅本次生效')}}
 const {stars,history,dark,list}=prefs;
 const items=tools.filter(t=>(!tab||(tab===1?stars:history).includes(t[0]))&&query.trim().toLowerCase().split(/\s+/).every(q=>t.slice(0,4).join(' ').toLowerCase().includes(q)));
 if(tab===2)items.sort((a,b)=>history.indexOf(a[0])-history.indexOf(b[0]));
 function recent(id:string){update({history:[id,...history.filter(h=>h!==id)]})}
 return <div className={dark?'site dark':'site'}>
  <header><div className="wrap top"><Link className="brand" href="/"><svg width="40" height="38" viewBox="0 0 42 38" aria-hidden><path d="M1 30 17 4q2-3 4 0l5 9-10 17z" fill="#2767ec"/><path d="M13 30 25 10l3 5-9 15z" fill="#163eaa"/><path d="M18 30 29 12q1-2 3 0l10 18Z" fill="#579dff"/><path d="M18 30 29 12l-3 18Z" fill="#377afa"/></svg>PoienSane</Link>
  <a className="github" href="https://github.com/PoienSane/PoienSane.github.io" target="_blank" rel="noreferrer" aria-label="GitHub 源仓库"><svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor"><path d="M12 .7a11.6 11.6 0 0 0-3.7 22.6c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.5-1.4-1.3-1.7-1.3-1.7-1-.8.1-.8.1-.8 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.4 1 .1-.8.4-1.3.8-1.6-2.6-.3-5.4-1.3-5.4-5.8 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.2-3.2 0 0 1-.3 3.3 1.2a11.9 11.9 0 0 1 6 0C17.5 4.7 18.5 5 18.5 5c.7 1.7.3 2.9.2 3.2.8.8 1.2 1.9 1.2 3.2 0 4.5-2.8 5.5-5.4 5.8.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A11.6 11.6 0 0 0 12 .7"/></svg><span>GitHub</span></a><i/><button className="theme" title={dark?'切换浅色':'切换深色'} onClick={()=>update({dark:!dark})}>{dark?<Sun/>:<Moon/>}</button></div></header>
  <main className="wrap"><section className="hero"><h1>我的工具箱</h1><p>学习、创作与文件管理，一站直达。</p><div className="search"><Search size={21}/><input aria-label="搜索工具" ref={ref} value={query} onChange={e=>search(e.target.value)} placeholder="搜索工具名称或功能…" onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&items.length){recent(items[0][0]);openTool(items[0][0])}}}/>{query?<button aria-label="清空搜索" onClick={()=>{search('');ref.current?.focus()}}><X size={18}/></button>:<kbd>/</kbd>}</div></section>
 <nav aria-label="工具筛选">{[LayoutGrid,Star,Clock3].map((Icon,i)=><button key={i} aria-pressed={tab===i} onClick={()=>pick(i)}><Icon size={18}/>{tabs[i]}</button>)}<div className="switch">{[Grid2X2,List].map((Icon,i)=><button key={i} title={i?'列表视图':'网格视图'} aria-pressed={list===!!i} onClick={()=>update({list:!!i})}><Icon size={18}/></button>)}</div></nav>
 {items.length?<section className={list?'cards list':'cards'}>{items.map(t=>{const [id,name,desc]=t,on=stars.includes(id);return <article key={id}><a href={'/'+id+'/'} onClick={()=>recent(id)} onAuxClick={()=>recent(id)}><Tile tool={t}/><div><h2>{name}</h2><p>{desc}</p></div><ArrowUpRight className="go" size={21}/></a><button className="star" title={on?'取消收藏':'收藏工具'} aria-label={(on?'取消收藏':'收藏')+name} aria-pressed={on} onClick={()=>{update({stars:on?stars.filter(s=>s!==id):[...stars,id]});notify(on?'已取消收藏':`已收藏 ${name}`)}}><Star size={20} fill={on?'currentColor':'none'}/></button></article>})}</section>:<section className="none"><h2>{query?'没有匹配的工具':tab===1?'还没有收藏的工具':'还没有使用记录'}</h2><p>{query?'换个关键词试试':tab===1?'点击工具右上角的星标即可收藏':'打开工具后，最近使用的工具会显示在这里'}</p><button onClick={()=>{pick(0);search('')}}>查看全部工具</button></section>}
 <footer>© PoienSane{tab===2&&history.length>0&&<button onClick={()=>{update({history:[]});notify('已清空最近使用')}}>清空记录</button>}<a href="/review.txt" download="PoienSane-改进建议与复核清单.txt"><Download size={14}/>改进建议书</a></footer></main>
 <div role="status" className={toast?'toast show':'toast'}><Check size={17}/>{toast}</div></div>
}
