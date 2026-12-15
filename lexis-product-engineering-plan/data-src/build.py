#!/usr/bin/env python3
# Lexis 词库构建脚本:ECDICT + WordNet + Tatoeba + 自编短语  ->  src/data/*.json
import sqlite3, re, json, math, random, collections, os, sys, hashlib
import pyphen, nltk
from opencc import OpenCC
nltk.data.path.append('/tmp/d/nltk')
from nltk.corpus import wordnet as wn
random.seed(14)
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'data')
os.makedirs(OUT, exist_ok=True)
db = sqlite3.connect('/tmp/d/stardict.db')
t2s = OpenCC('t2s')

# ---------------------------------------------------------------- 短语源
def rd(fn, default_sec=None):
    out, sec = [], default_sec
    for l in open(os.path.join(HERE, fn), encoding='utf8'):
        l = l.rstrip('\n')
        if not l.strip(): continue
        if l.startswith('#'): sec = l[1:]; continue
        if '|' in l:
            p, g = l.split('|', 1)
            out.append((sec, p.strip(), g.strip()))
    return out
src = {'V': rd('V.txt', 'V'), 'F': rd('F1.txt', 'F') + rd('F2.txt', 'F'), 'P': rd('P.txt', 'P')}
for sec, p, g in rd('AS.txt'): src.setdefault(sec, []).append((sec, p, g))
for sec, p, g in rd('SD.txt'): src.setdefault(sec, []).append((sec, p, g))
BASIC_V = set('turn on|turn off|write down|hurry up|look at|get up|sit down|stand up|wake up|put on|take off|come in|go out|come back|go back|give up'.split('|'))
seen = set(); phr_src = {}
for t in ['V', 'F', 'P', 'A', 'S', 'D']:
    lst = []
    for _, p, g in src[t]:
        k = re.sub(r'[^a-z ]', '', p.lower()).strip()
        k = re.sub(r'\s+', ' ', k)
        if k in seen or k in BASIC_V or not k: continue
        seen.add(k); lst.append((p, g))
    phr_src[t] = lst
print('phrase pools', {k: len(v) for k, v in phr_src.items()})
D_single = {p.lower() for p, g in phr_src['D'] if ' ' not in p}

phrase_tokens = collections.Counter()
for t, lst in phr_src.items():
    for p, g in lst:
        for w in re.findall(r"[a-z]+", p.lower()): phrase_tokens[w] += 1
STOP = set('the a an of to in on at by for with from as and or be is are sth sb not no it its into than that this their his her one over out up off about against between through under after before more most much many'.split())

# ---------------------------------------------------------------- 词库候选
def parse_pos(pos, trans):
    if pos:
        try:
            best = max(pos.split('/'), key=lambda s: int(s.split(':')[1]) if ':' in s else 0)
            c = best.split(':')[0]
            return {'n': 'n', 'v': 'v', 'j': 'a', 'a': 'a', 'r': 'd'}.get(c)
        except Exception: pass
    m = re.match(r'\s*([a-z]+)\.', trans or '')
    if m:
        c = m.group(1)
        if c.startswith('v'): return 'v'
        if c == 'n': return 'n'
        if c in ('a', 'adj'): return 'a'
        if c in ('ad', 'adv'): return 'd'
    return None

BAD_ZH = re.compile(r'(俚|粗俗|方言|古语|废语|罕用|口语|<美>俚|复数|过去式|过去分词|现在分词|的比较级|的最高级|缩写|abbr|人名|地名|姓氏|的变体|的异体|的旧称|的第三人称)')
rows = db.execute("""select word,phonetic,definition,translation,pos,collins,oxford,tag,bnc,frq,exchange from stardict
 where word glob '[a-z]*' and word not glob '*[^a-z]*' and length(word)>=5 and exchange not like '%0:%' and translation!=''
 and frq>4500 and frq<60000 and (tag is null or (tag not like '%zk%' and tag not like '%gk%' and tag not like '%cet4%'))
 and (oxford is null or oxford=0) and (bnc=0 or bnc is null or bnc>2800)
 """).fetchall()
cands = []
for r in rows:
    w, ipa, de, tr, pos, col, ox, tag, bnc, frq, exch = r
    if w in D_single: continue
    if BAD_ZH.search(tr[:60]): continue
    p = parse_pos(pos, tr)
    if not p: continue
    tag = tag or ''
    good = any(t in tag for t in ('ielts', 'toefl', 'gre', 'cet6', 'ky')) or (col or 0) >= 1
    if p in ('n', 'a') and (not good or frq > 42000): continue
    if p in ('v', 'd') and not good and (frq > 45000 or len(w) > 11): continue
    v = 0.0
    v += 3 * ('ielts' in tag) + 2 * ('toefl' in tag) + 2 * ('cet6' in tag) + 1 * ('ky' in tag) + 0.8 * ('gre' in tag)
    v += min(col or 0, 3) * 0.6
    if frq < 20000: v += 2.5
    elif frq < 30000: v += 1.5
    else: v += 0.5 - (frq - 30000) / 12000
    v += 4.0 * (phrase_tokens.get(w, 0) > 0)
    if frq < 6000: v += 0.5
    cands.append(dict(w=w, ipa=ipa or '', de=de or '', tr=tr, p=p, col=col or 0, tag=tag, frq=frq, bnc=bnc or 0, exch=exch or '', v=v))
# 屈折形式 -> 词元 (用于锚词匹配)
def forms_of(c):
    fs = {c['w']}
    for it in c['exch'].split('/'):
        if ':' in it and it[0] in 'pdi3sd':
            fs.add(it.split(':', 1)[1])
    # 常见规则形式
    w = c['w']
    fs.update([w + 's', w + 'es', w + 'ed', w + 'd', w + 'ing', w[:-1] + 'ies' if w.endswith('y') else w + 's', w[:-1] + 'ied' if w.endswith('y') else w + 'ed', w[:-1] + 'ing' if w.endswith('e') else w + 'ing'])
    return fs
QUOTA = {'n': 2150, 'v': 2000, 'a': 1450, 'd': 400}
by_pos = collections.defaultdict(list)
for c in cands: by_pos[c['p']].append(c)
print('pool', {k: len(v) for k, v in by_pos.items()})
chosen = []
deficit = 0
for p, q in QUOTA.items():
    lst = sorted(by_pos[p], key=lambda c: -c['v'])
    chosen += lst[:q]
    if len(lst) < q: deficit += q - len(lst)
print('deficit', deficit)
if deficit:
    rest = sorted([c for c in cands if c not in chosen and c['p'] in ('n', 'a', 'v')], key=lambda c: -c['v'])
    # 简单补足:以名词/动词/形容词按配额缺口补
    chosen += rest[:deficit]
assert len(chosen) == 6000, len(chosen)
POSQ = collections.Counter(c['p'] for c in chosen); print('POS', POSQ)

# ---------------------------------------------------------------- 难度分 / 层 / 单元
for c in chosen:
    c['raw'] = math.log(c['frq']) * 1.0 + (0.6 if 'gre' in c['tag'] else 0) + 0.04 * len(c['w']) - (0.35 if 'ielts' in c['tag'] else 0) + random.random() * 0.15
chosen.sort(key=lambda c: c['raw'])
TIERS = [('base', 1500, 30, 62, 70), ('core', 2000, 40, 70, 78), ('adv', 1700, 34, 78, 88), ('ext', 800, 16, 88, 100)]
i = 0; uidx = 0
for ti, (name, n, nu, lo, hi) in enumerate(TIERS):
    part = chosen[i:i + n]; i += n
    for k, c in enumerate(part):
        c['D'] = round(lo + (hi - lo) * (k + 0.5) / n, 1)
        c['tier'] = ti
        pct = k / n
        c['cefr'] = {0: 'B2' if pct < .3 else 'C1', 1: 'C1' if pct < .8 else 'C2', 2: 'C1' if pct < .3 else 'C2', 3: 'C2'}[ti]
    # 4 单元窗口内按词性分层发牌,保证单元内词性比例接近全库
    units = [[] for _ in range(nu)]
    W = 4
    for ws in range(0, nu, W):
        us = list(range(ws, min(nu, ws + W)))
        seg = part[ws * 50:(ws + len(us)) * 50]
        order = sorted(seg, key=lambda c: ('nvad'.index(c['p']), c['D']))
        for j, c in enumerate(order): units[us[j % len(us)]].append(c)
    # 单元按平均 D 升序
    units.sort(key=lambda u: sum(c['D'] for c in u) / len(u))
    for u in units:
        assert len(u) == 50, len(u)
        u.sort(key=lambda c: c['D'])
        for c in u: c['unit'] = uidx + 1
        uidx += 1
words = []
for ti in range(4):
    pass
chosen.sort(key=lambda c: (c['unit'], c['D']))
for k, c in enumerate(chosen): c['id'] = k + 1
assert uidx == 120

# ---------------------------------------------------------------- 主题(13×4 矩阵严格)
TOPICS = ['通用学术', '社会', '环境', '科技', '健康', '经济', '教育', '科研', '文化艺术', '政府法律', '心理', '交通城市', '媒体']
MATRIX = {
 '通用学术': [350, 470, 400, 180], '社会': [125, 165, 145, 65], '环境': [115, 150, 125, 60], '科技': [110, 150, 130, 60],
 '健康': [115, 150, 125, 60], '经济': [115, 150, 125, 60], '教育': [100, 135, 110, 55], '科研': [100, 130, 115, 55],
 '文化艺术': [90, 115, 100, 45], '政府法律': [85, 115, 100, 50], '心理': [75, 100, 85, 40], '交通城市': [65, 85, 70, 30], '媒体': [55, 85, 70, 40]}
for ti in range(4): assert sum(MATRIX[t][ti] for t in TOPICS) == TIERS[ti][1]
KW = {
 '社会': r'social|societ|communit|famil|marri|crime|poverty|poor|class|gender|race|racial|ethnic|immigra|welfare|citizen|public|charit|population|吸毒|社会|社区|家庭|婚|贫|移民|种族|公民|慈善|人口',
 '环境': r'environment|climate|pollut|ecolog|species|forest|wildlife|energy|waste|natural|habitat|ocean|marine|soil|water|animal|plant|气候|环境|污染|生态|物种|森林|能源|废|海洋|栖息|动物|植物|土壤',
 '科技': r'technolog|comput|software|digital|engine|machine|device|electr|network|robot|data|internet|mechan|\[计\]|\[电\]|\[机\]|计算|技术|软件|数字|机器|电子|网络|设备|工程|数据',
 '健康': r'health|medic|disease|doctor|patient|illness|drug|hospital|surgery|diet|symptom|bodily|treatment|cancer|infect|\[医\]|\[药\]|健康|医|病|药|症|疗|癌|感染|饮食|身体',
 '经济': r'econom|financ|trade|market|bank|invest|money|tax|price|profit|commerc|business|cost|wealth|debt|\[经\]|\[商\]|经济|金融|贸易|市场|银行|投资|税|价格|利润|商|财|债|成本',
 '教育': r'educat|school|student|teach|learn|academic|universit|curricul|exam|pupil|scholar|literacy|lecture|教育|学校|学生|教学|学习|大学|课程|考试|学者|讲',
 '科研': r'scien|research|experiment|theor|hypothes|physic|chemic|biolog|molecul|\[化\]|\[物\]|\[生\]|\[数\]|\[地\]|\[天\]|科学|研究|实验|理论|假设|物理|化学|生物|分子|数学|地质|天文|原子|细胞|基因',
 '文化艺术': r'art|music|paint|cultur|literat|poem|theat|drama|film|novel|design|religio|tradition|folk|museum|style|\[音\]|\[美\]|\[宗\]|艺术|音乐|绘画|文化|文学|诗|戏剧|电影|小说|设计|宗教|传统|博物馆|风格',
 '政府法律': r'law|legal|court|government|politic|govern|election|minister|state|jury|crime|judge|legislat|regulat|\[法\]|\[政\]|法|政府|政治|选举|部长|国家|法院|法官|立法|规章|条例|宪|权利',
 '心理': r'psycholog|mental|emotion|feeling|mind|behavio|attitude|personal|anxiety|memory|instinct|desire|motiv|\[心\]|心理|精神|情绪|感情|心灵|行为|态度|性格|焦虑|记忆|本能|欲望|动机',
 '交通城市': r'transport|traffic|city|urban|road|vehicle|railway|airport|building|architect|housing|street|bridge|travel|\[交\]|\[建\]|交通|城市|道路|车辆|铁路|机场|建筑|住房|街|桥|旅行|航',
 '媒体': r'media|news|press|broadcast|journal|advert|publish|televis|report|magazine|reporter|film|propaganda|\[新\]|媒体|新闻|报纸|广播|电视|广告|出版|杂志|记者|报道|宣传',
}
KWC = {k: re.compile(v, re.I) for k, v in KW.items()}
def tscore(c):
    txt = c['de'].lower() + ' ' + c['tr']
    s = {}
    for t, rx in KWC.items():
        n = len(rx.findall(txt))
        if n: s[t] = n
    return s
for ti in range(4):
    grp = [c for c in chosen if c['tier'] == ti]
    rem = {t: MATRIX[t][ti] for t in TOPICS}
    for c in grp: c['ts'] = tscore(c); c['topic'] = None
    # 强信号优先
    for c in sorted(grp, key=lambda c: -max(c['ts'].values(), default=0)):
        for t, sc in sorted(c['ts'].items(), key=lambda kv: -kv[1]):
            if rem[t] > 0:
                c['topic'] = t; rem[t] -= 1; break
    left = [c for c in grp if not c['topic']]
    random.shuffle(left)
    for c in left:
        # 通用学术优先吸收无信号词,其余余额按剩余量分配
        ts = [t for t in TOPICS if rem[t] > 0]
        pick = max(ts, key=lambda t: (rem[t] * (3 if t == '通用学术' else 1)) + random.random())
        c['topic'] = pick; rem[pick] -= 1
    assert all(v == 0 for v in rem.values()), rem
for t in TOPICS:
    for ti in range(4): assert sum(1 for c in chosen if c['topic'] == t and c['tier'] == ti) == MATRIX[t][ti]
print('topic matrix OK')

# ---------------------------------------------------------------- 文本字段
def clean_zh(s):
    s = re.sub(r'[（(][^）)]*[）)]', '', s)
    s = re.sub(r'\[[^\]]*\]', '', s)
    return s.strip(' ,;，；')
def parse_trans(tr):
    senses = []
    for l in tr.split('\n'):
        l = l.strip()
        if not l: continue
        m = re.match(r'^\[([^\]]+)\]\s*(.*)$', l)
        if m: senses.append(('[' + m.group(1) + ']', clean_zh(m.group(2)), True)); continue
        m = re.match(r'^([a-z]+)\.\s*(.*)$', l)
        if m: senses.append((m.group(1), clean_zh(m.group(2)), False)); continue
        senses.append(('', clean_zh(l), False))
    return senses
def short(s, n=14):
    parts = [x.strip() for x in re.split(r'[,;，；、]', s) if x.strip()]
    out = ''
    for x in parts:
        if len(out) + len(x) + (1 if out else 0) > n: break
        out += ('；' if out else '') + x
    return out or (parts[0][:n] if parts else s[:n])
def posname(p): return {'n': 'n.', 'v': 'v.', 'a': 'adj.', 'd': 'adv.'}[p]

hy = pyphen.Pyphen(lang='en_US')
def conv_ipa(s):
    s = s.replace('ә', 'ə').replace('ɡ', 'g')
    s = re.sub(r'ei', 'eɪ', s); s = re.sub(r'ai', 'aɪ', s); s = re.sub(r'ɔi', 'ɔɪ', s)
    s = re.sub(r'au', 'aʊ', s); s = re.sub(r'ou', 'əʊ', s)
    s = re.sub(r'(?<![eaɔ])i(?!:|ә|ə)', 'ɪ', s); s = re.sub(r'(?<![aə])u(?!:)', 'ʊ', s)
    s = s.replace('g', 'ɡ').replace("'", 'ˈ').replace(',', 'ˌ').replace('.', '')
    return s
def us_ipa(s):
    return s.replace('əʊ', 'oʊ').replace('ɒ', 'ɑ').replace('ɜː', 'ɝ')
VOW = re.compile(r'[aeiouyəɪʊɒɔɑæʌɛɜ]+')
def syllables(w, ipa):
    parts = hy.inserted(w).split('-')
    # 过短分段合并
    if len(parts) > 1:
        merged = []
        for p in parts:
            if merged and (len(p) < 2 or not re.search(r'[aeiouy]', p)): merged[-1] += p
            else: merged.append(p)
        parts = merged
    st = 0
    if 'ˈ' in ipa:
        before = ipa.split('ˈ')[0]
        n = len(VOW.findall(before.replace('ː', '')))
        st = min(n, len(parts) - 1)
    return parts, st

PREF = {'un': '否定', 're': '再;回', 'in': '不;入', 'im': '不;入', 'ir': '不', 'il': '不', 'dis': '分开;否定', 'mis': '错误', 'over': '过度', 'under': '不足;在下', 'out': '超出', 'sub': '在下', 'inter': '之间', 'trans': '跨越', 'pre': '预先', 'pro': '向前;支持', 'con': '共同', 'com': '共同', 'col': '共同', 'cor': '共同', 'co': '共同', 'ex': '向外', 'de': '向下;去除', 'anti': '反对', 'counter': '相反', 'semi': '半', 'multi': '多', 'mal': '坏', 'ab': '离开', 'ad': '向', 'ac': '向', 'af': '向', 'ag': '向', 'al': '向', 'ap': '向', 'at': '向', 'be': '使', 'en': '使;入', 'em': '使;入', 'ob': '反对', 'op': '反对', 'per': '贯穿', 'post': '之后', 'super': '超级', 'sur': '超', 'syn': '共同', 'sym': '共同', 'mono': '单', 'bi': '二', 'tri': '三', 'uni': '单一', 'extra': '额外', 'fore': '预先', 'hyper': '过度', 'hypo': '低于', 'intra': '内部', 'para': '旁', 'peri': '周围', 'retro': '向后', 'se': '分开', 'tele': '远', 'ultra': '极端', 'non': '非', 'mid': '中间', 'dia': '穿过', 'epi': '之上', 'eu': '好', 'ante': '前', 'circum': '环绕', 'contra': '相反', 'mis': '错误', 'a': '否定;在'}
ROOT = {'mit': '送', 'miss': '送', 'port': '搬运', 'spect': '看', 'spic': '看', 'scrib': '写', 'script': '写', 'dict': '说', 'duc': '引导', 'duct': '引导', 'fer': '携带', 'fect': '做', 'fac': '做', 'fic': '做', 'ject': '投掷', 'jud': '判断', 'jur': '法律;发誓', 'leg': '法律;选', 'lect': '选;读', 'log': '言语;学', 'ped': '脚;儿童', 'pel': '推', 'puls': '推', 'pend': '悬挂', 'pens': '悬挂;称', 'plic': '折叠', 'ply': '折叠', 'pos': '放置', 'pon': '放置', 'press': '压', 'rupt': '破裂', 'sci': '知道', 'sent': '感觉', 'sens': '感觉', 'sequ': '跟随', 'sec': '跟随;切', 'sist': '站立', 'stat': '站立', 'stit': '站立', 'struct': '建造', 'tain': '保持', 'ten': '握', 'tend': '伸展', 'tens': '伸展', 'tract': '拉', 'vent': '来', 'ven': '来', 'vert': '转', 'vers': '转', 'vid': '看', 'vis': '看', 'viv': '生活', 'vit': '生命', 'voc': '叫', 'volv': '滚动', 'volut': '滚动', 'cede': '走', 'ceed': '走', 'cess': '走', 'cap': '拿', 'cept': '拿', 'ceive': '拿', 'cip': '拿', 'cur': '跑;关心', 'curs': '跑', 'cred': '相信', 'cide': '杀;切', 'cis': '切', 'claim': '喊', 'clam': '喊', 'clud': '关闭', 'clus': '关闭', 'cogn': '知道', 'cord': '心', 'cour': '心', 'cor': '心', 'corp': '身体', 'cruc': '十字', 'cult': '耕种;培养', 'derm': '皮肤', 'don': '给', 'dot': '给', 'dur': '持续', 'equ': '相等', 'fid': '相信', 'fin': '结束;界限', 'flect': '弯曲', 'flex': '弯曲', 'flu': '流', 'flux': '流', 'form': '形状', 'fort': '强', 'frag': '破', 'fract': '破', 'gen': '产生;种类', 'grad': '步', 'gress': '走', 'graph': '写;图', 'gram': '写', 'greg': '群', 'her': '粘', 'hes': '粘', 'hum': '人;地', 'init': '开始', 'it': '走', 'ject': '投', 'later': '边', 'liber': '自由', 'liter': '字母', 'loc': '地方', 'loqu': '说', 'locut': '说', 'luc': '光', 'lum': '光', 'magn': '大', 'man': '手', 'manu': '手', 'mand': '命令', 'mar': '海', 'mater': '母;物质', 'medi': '中间', 'mem': '记忆', 'ment': '心', 'meter': '测量', 'migr': '迁移', 'min': '小', 'mort': '死', 'mov': '动', 'mot': '动', 'mut': '改变', 'nat': '出生', 'nov': '新', 'nom': '名字', 'nym': '名字', 'oper': '工作', 'ord': '顺序', 'orig': '起源', 'pac': '和平', 'pass': '感受', 'path': '感情;病', 'pater': '父', 'phil': '爱', 'phon': '声音', 'photo': '光', 'plen': '满', 'popul': '人民', 'prim': '第一', 'quer': '问', 'quir': '问;求', 'quest': '问', 'rect': '直', 'reg': '统治', 'rid': '笑', 'rog': '问', 'rot': '转', 'sacr': '神圣', 'sal': '跳', 'sat': '足够', 'sol': '单独;太阳', 'solv': '解开', 'somn': '睡', 'son': '声音', 'soph': '智慧', 'spir': '呼吸', 'sta': '站立', 'sum': '拿', 'tact': '触', 'tang': '触', 'techn': '技艺', 'temp': '时间', 'termin': '终点', 'terr': '土地', 'test': '证明', 'the': '神', 'therm': '热', 'tort': '扭', 'tox': '毒', 'trib': '给予', 'turb': '扰乱', 'ur': '城市', 'urb': '城市', 'ut': '用', 'us': '用', 'vac': '空', 'val': '价值;强', 'var': '变', 'ver': '真', 'vict': '征服', 'vinc': '征服', 'vor': '吃', 'zo': '动物'}
SUF = {'tion': ('n', '行为/状态'), 'sion': ('n', '行为/状态'), 'ation': ('n', '行为/状态'), 'ment': ('n', '结果/状态'), 'ness': ('n', '状态'), 'ity': ('n', '性质'), 'ty': ('n', '性质'), 'ism': ('n', '主义'), 'ist': ('n', '…者'), 'er': ('n', '…者'), 'or': ('n', '…者'), 'ance': ('n', '状态'), 'ence': ('n', '状态'), 'ancy': ('n', '状态'), 'ency': ('n', '状态'), 'ship': ('n', '身份'), 'hood': ('n', '时期'), 'dom': ('n', '领域'), 'age': ('n', '总称'), 'ure': ('n', '行为'), 'ous': ('a', '…的'), 'ious': ('a', '…的'), 'ive': ('a', '…的'), 'ative': ('a', '…的'), 'able': ('a', '可…的'), 'ible': ('a', '可…的'), 'al': ('a', '…的'), 'ial': ('a', '…的'), 'ical': ('a', '…的'), 'ic': ('a', '…的'), 'ful': ('a', '充满…的'), 'less': ('a', '无…的'), 'ary': ('a', '…的'), 'ory': ('a', '…的'), 'ent': ('a', '…的'), 'ant': ('a', '…的'), 'ate': ('v', '使…'), 'ize': ('v', '使…化'), 'ise': ('v', '使…化'), 'ify': ('v', '使…'), 'en': ('v', '使…'), 'ly': ('d', '…地')}
PREF_KEYS = sorted(PREF, key=lambda k: -len(k)); SUF_KEYS = sorted(SUF, key=lambda k: -len(k)); ROOT_KEYS = sorted(ROOT, key=lambda k: -len(k))
def decompose(w):
    """返回 [(片段, 类型)],类型 p前缀 r词根 s后缀 ;及 释义列表"""
    pre = suf = ''
    root = w
    for k in PREF_KEYS:
        if len(k) >= 2 and w.startswith(k) and len(w) - len(k) >= 4:
            rest = w[len(k):]
            if any(rest.startswith(r) for r in ROOT_KEYS if len(r) >= 3) or k in ('un', 're', 'dis', 'over', 'under', 'inter', 'out', 'mis', 'anti', 'counter', 'semi', 'multi', 'non', 'sub', 'trans', 'pre', 'pro', 'ex', 'de', 'con', 'com', 'in', 'im', 'ab', 'ad', 'ob', 'per', 'super', 'sur', 'fore', 'mal', 'be', 'en', 'em'):
                if k in ('in', 'im', 'ex', 'de', 'con', 'com', 'pro', 'ab', 'ad', 'ob', 'per', 'en', 'em', 'be', 'sub', 'trans', 'pre', 'sur') and not any(r in rest for r in ROOT_KEYS if len(r) >= 3):
                    continue
                pre = k; root = rest; break
    for k in SUF_KEYS:
        if len(k) >= 2 and root.endswith(k) and len(root) - len(k) >= 3:
            suf = k; root = root[:-len(k)]; break
    rm = None
    for r in ROOT_KEYS:
        if len(r) >= 3 and r in root:
            rm = r; break
    return pre, root, suf, rm

def spell_marks(w):
    marks = []
    for m in re.finditer(r'(.)\1', w):
        if m.group(1) not in 'aeiou' or m.group(1) in 'e':
            if m.group(1) in 'bcdfgklmnprstz': marks.append([m.start(), m.end(), 0, '双写 ' + m.group(0)])
    for m in re.finditer(r'ie|ei', w): marks.append([m.start(), m.end(), 3, m.group(0) + ' 易混'])
    for suf, note in (('ance', 'a'), ('ence', 'e'), ('ant', 'a'), ('ent', 'e'), ('able', 'a'), ('ible', 'i')):
        if w.endswith(suf): marks.append([len(w) - len(suf), len(w) - len(suf) + 1, 2, '词尾 -' + suf]); break
    for m in re.finditer(r'(?<![aeiou])[aeiou](?=[bcdfgklmnprstvz][aeiou]?[^aeiou]*$)', w): pass
    for pat, note in (('ph', 'ph 发/f/'), ('gh', 'gh 不发音'), ('mn', 'n 不发音'), ('pn', 'p 不发音'), ('ps', 'p 不发音'), ('ch', 'ch'), ('sc', 'sc')):
        if w.endswith('mn') and pat == 'mn': marks.append([len(w) - 1, len(w), 4, note])
    # 元音混淆:非重读位置 a/e/i/o/u 易错(取单词中间的 'a|e' 对称位)
    if len(w) >= 8 and not marks:
        m = re.search(r'[^aeiou]([aeiou])[^aeiou]+[aeiou]', w[1:-1])
        if m: marks.append([m.start(1) + 1, m.start(1) + 2, 1, '元音易混'])
    return marks[:3]
SPELL_TYPES = ['双写', '元音混淆', '词尾', 'ie/ei', '漏字母', '多字母', '字母换位']

# ---------------------------------------------------------------- Tatoeba / WordNet 例句
print('loading tatoeba ...')
eng = {}
for l in open('/tmp/d/eng_sentences.tsv', encoding='utf8'):
    i_, _, s = l.rstrip('\n').split('\t', 2)
    n = s.count(' ') + 1
    if 5 <= n <= 17 and '/' not in s and not re.search(r'\d', s) and s[-1] in '.?!"' : eng[int(i_)] = s
cmn = {}
for l in open('/tmp/d/cmn_sentences.tsv', encoding='utf8'):
    i_, _, s = l.rstrip('\n').split('\t', 2); cmn[int(i_)] = s
link = collections.defaultdict(list)
for l in open('/tmp/d/cmn-eng_links.tsv'):
    a, b = l.split()
    link[int(b)].append(int(a))
# 目标形式 -> 词元
form2lem = collections.defaultdict(set)
for c in chosen:
    for f in forms_of(c): form2lem[f].add(c['w'])
# 短语首词形式
easy_cache = {}
def easy(tok, depth=0):
    if tok in easy_cache: return easy_cache[tok]
    if depth > 3: return False
    r = db.execute("select exchange,frq,bnc,oxford,tag from stardict where word=? collate nocase", (tok,)).fetchone()
    ok = False
    if r:
        ex, frq, bnc, ox, tag = r
        if ex and '0:' in ex:
            lem = re.search(r'0:([a-zA-Z]+)', ex).group(1).lower()
            if lem != tok: ok = easy(lem, depth + 1)
        else:
            tag = tag or ''
            ok = bool(ox) or (0 < (frq or 0) <= 9000) or (0 < (bnc or 0) <= 9000) or any(t in tag for t in ('zk', 'gk', 'cet4'))
    easy_cache[tok] = ok
    return ok
cand_sent = collections.defaultdict(list)
for sid, s in eng.items():
    toks = re.findall(r"[A-Za-z']+", s.lower())
    hit = set()
    for t in toks:
        if t in form2lem: hit |= form2lem[t]
    for lem in hit: cand_sent[lem].append(sid)
print('tatoeba targets with sentences', len(cand_sent))
tr_cache = {}
def zh_of(sid):
    for z in link.get(sid, []):
        if z in cmn: return t2s.convert(cmn[z])
    return None
def pick_examples(lem, forms, k=2):
    sids = cand_sent.get(lem, [])
    scored = []
    for sid in sids[:400]:
        s = eng[sid]
        toks = re.findall(r"[A-Za-z']+", s.lower())
        fset = forms
        others = [t for t in toks if t not in fset and t.replace("'", '') != '']
        bad = 0
        for t in others:
            t0 = t.split("'")[0]
            if len(t0) <= 2 or easy(t0): continue
            if s.startswith(t[:1].upper() + t[1:]) and False: continue
            bad += 1
        if bad: continue
        z = zh_of(sid)
        scored.append((0 if z else 1, abs(len(toks) - 11), sid, s, z))
    scored.sort()
    out = []
    for _, _, sid, s, z in scored[:k]:
        out.append({'en': s, 'zh': z or ''})
    return out
def wn_examples(w, forms, pos):
    out = []
    wp = {'n': 'n', 'v': 'v', 'a': 'a', 'd': 'r'}[pos]
    for syn in wn.synsets(w, wp):
        for e in syn.examples():
            toks = re.findall(r"[A-Za-z']+", e.lower())
            if any(t in forms for t in toks) and 5 <= len(toks) <= 20:
                others = [t for t in toks if t not in forms and len(t) > 2]
                if all(easy(t.split("'")[0]) for t in others):
                    e2 = e.strip(); e2 = e2[0].upper() + e2[1:]
                    if e2[-1] not in '.?!': e2 += '.'
                    out.append({'en': e2, 'zh': ''})
    return out
def wn_syn(w, pos, exclude):
    wp = {'n': 'n', 'v': 'v', 'a': 'a', 'd': 'r'}[pos]
    syn, ant = [], []
    for s in wn.synsets(w, wp)[:3]:
        for l in s.lemmas():
            n = l.name().lower()
            if '_' in n or n == w or not n.isalpha(): continue
            if n not in syn: syn.append(n)
            for a in l.antonyms():
                an = a.name().lower()
                if '_' not in an and an not in ant: ant.append(an)
    return syn[:5], ant[:3]

all_lemmas = {c['w']: c for c in chosen}
FRAMES = {
 'n': ["Experts have discussed the {w} in considerable detail.", "There is growing public interest in the {w}."],
 'v': ["It is not easy to {w} in practice.", "Several measures were proposed to {w} effectively."],
 'a': ["Many people described the situation as {w}.", "The results were more {w} than we had expected."],
 'd': ["She answered the question {w}.", "The committee acted {w} throughout the process."]}
words_out = []
stats = collections.Counter()
for c in chosen:
    w = c['w']
    forms = forms_of(c)
    ipa = conv_ipa(c['ipa'])
    parts, st = syllables(w, ipa)
    senses = parse_trans(c['tr'])
    main = next((s for s in senses if not s[2] and s[1]), senses[0] if senses else ('', '', False))
    zh = short(main[1], 16)
    others = [{'p': s[0], 't': short(s[1], 18)} for s in senses if s is not main and s[1]][:4]
    de = c['de'].split('\n')[0]
    de = re.sub(r'^[a-z]+\.?\s+', '', de)[:90]
    ex = pick_examples(w, forms)
    stat = 'tat' if ex else ''
    if len(ex) < 2:
        for e in wn_examples(w, forms, c['p']):
            if all(e['en'] != x['en'] for x in ex): ex.append(e)
            if len(ex) >= 2: break
    real = len(ex)
    syn, ant = wn_syn(w, c['p'], w)
    pre, root, suf, rm = decompose(w)
    segs = []
    if pre: segs.append([pre, 'p'])
    if rm and rm in root:
        i = root.index(rm)
        if root[:i]: segs.append([root[:i], 'r'])
        segs.append([rm, 'r'])
        if root[i + len(rm):]: segs.append([root[i + len(rm):], 'r'])
    elif root: segs.append([root, 'r'])
    if suf: segs.append([suf, 's'])
    # 合并相邻同类
    mg = []
    for s in segs:
        if mg and mg[-1][1] == s[1]: mg[-1][0] += s[0]
        else: mg.append(list(s))
    segs = mg
    has_aff = bool(pre or suf)
    mn = ''
    if (pre or rm) and ''.join(x[0] for x in segs) == w:
        bits = []
        if pre: bits.append(f"{pre}-({PREF[pre]})")
        if rm: bits.append(f"{rm}({ROOT[rm]})")
        if suf: bits.append(f"-{suf}({SUF[suf][1]})")
        if len(bits) >= 2: mn = ' + '.join(bits)
    tag = c['tag']
    acad = 'ielts' in tag or 'toefl' in tag
    words_out.append({
        'id': c['id'], 'w': w, 'ipa': ipa, 'ipaUS': us_ipa(ipa), 'sy': parts, 'st': st, 'p': c['p'], 'zh': zh, 'zhAll': others,
        'en': de, 'D': c['D'], 'tier': c['tier'], 'unit': c['unit'], 'topic': TOPICS.index(c['topic']), 'cefr': c['cefr'],
        'frq': c['frq'], 'ac': (1 if acad else 0) + (2 if 'gre' in tag else 0),
        'seg': segs if (has_aff or rm) else [], 'mn': mn,
        'lv': 2 if (rm and (pre or suf) and mn) else (1 if has_aff or rm else 0),
        'ex': ex[:2], 'exg': 0 if real >= 2 else 1,
        'syn': syn, 'ant': ant, 'sp': spell_marks(w), 'forms': sorted(f for f in forms if f != w and f.isalpha())[:6],
    })
    stats['ex' + str(min(real, 2))] += 1
print('examples coverage', stats)
# 兜底:缺例句的词用句型示意(标记 exg=1,界面明示"句型示意")
for wd in words_out:
    n = len(wd['ex'])
    if n < 2:
        fr = FRAMES[wd['p']]
        for f in fr:
            if len(wd['ex']) >= 2: break
            wd['ex'].append({'en': f.replace('{w}', wd['w']), 'zh': '', 'g': 1})
    for e in wd['ex']:
        if 'g' not in e and not e.get('zh') and False: pass
lvc = collections.Counter(w['lv'] for w in words_out); print('level', lvc)
# 难度地板与排除集校验
assert all(w['D'] >= 62 for w in words_out)
assert len({w['w'] for w in words_out}) == 6000
for u in range(1, 121): assert sum(1 for w in words_out if w['unit'] == u) == 50

# ---------------------------------------------------------------- 短语
form_to_word = collections.defaultdict(list)
for wd in words_out:
    for f in [wd['w']] + wd['forms']: form_to_word[f].append(wd['id'])
word_by_id = {w['id']: w for w in words_out}
PREPS = set('of to in on at by for with from about against between through under over into onto upon within without among across along toward towards as than'.split())
DET = set('the a an this that these those one its their his her my your our'.split())
SLOT = {'sth': '事物', 'sb': '某人', 'x': 'X', 'y': 'Y', 'z': 'Z', '…': '内容'}
QUOTA_P = {'V': [125, 165, 140, 70], 'F': [225, 300, 255, 120], 'P': [75, 100, 85, 40], 'A': [75, 100, 85, 40], 'S': [60, 85, 70, 35], 'D': [40, 50, 45, 15]}
TYPE_ORDER = ['V', 'F', 'P', 'A', 'S', 'D']
def tok_info(tok):
    r = db.execute("select pos,frq,tag from stardict where word=? collate nocase", (tok,)).fetchone()
    return r
def phrase_tokens_roles(p, t):
    toks = re.findall(r"…|[A-Za-z'’\-]+|[,\.\?]", p)
    roles = []
    first_verb_done = False
    for i, tk in enumerate(toks):
        lw = tk.lower()
        if tk in ('…',) or lw in SLOT and lw in ('sth', 'sb') or (tk in ('X', 'Y', 'Z')): roles.append('s'); continue
        if tk in (',', '.', '?'): roles.append('o'); continue
        if lw in PREPS: roles.append('p'); continue
        if lw in DET or lw in ('be', 'is', 'are', 'it', 'there', 'not', 'and', 'or', 'but', 'if', 'that', 'what', 'while', 'whether', 'i', 'i\'m', 'i\'d', 'we', 'you'): roles.append('o'); continue
        r = tok_info(lw)
        pp = parse_pos(r[0], '') if r and r[0] else None
        if t == 'V' and i == 0:
            roles.append('v'); first_verb_done = True; continue
        if t in ('V', 'F', 'P') and i == 0 and not first_verb_done and (pp == 'v' or lw in ('make', 'take', 'play', 'draw', 'pose', 'raise', 'set', 'put', 'hold', 'keep', 'bring', 'come', 'fall')):
            roles.append('v'); first_verb_done = True; continue
        if pp == 'v' and t in ('V', 'P', 'F') and not first_verb_done and i < 3 and lw not in ('rate',):
            roles.append('v'); first_verb_done = True; continue
        if lw in ('up', 'down', 'out', 'off', 'away', 'back', 'forward', 'ahead', 'apart', 'aside', 'around', 'along', 'behind', 'over'): roles.append('p'); continue
        if pp == 'n' or (pp is None and len(lw) > 3): roles.append('n'); continue
        roles.append('o')
    return toks, roles
rng = random.Random(14)
phr_all = []
for t in TYPE_ORDER:
    lst = []
    for p, g in phr_src[t]:
        toks = [x for x in re.findall(r"[a-z]+", p.lower()) if x not in STOP]
        anc = []
        for x in toks:
            for wid in form_to_word.get(x, []):
                if wid not in anc: anc.append(wid)
        lst.append({'p': p, 'g': g, 't': t, 'anc': anc[:2], 'allanc': anc})
    # 入选:优先有锚词(V/F/P 需要锚定);A/S/D 以有锚词者靠前仅作排序因子之一
    need = sum(QUOTA_P[t])
    if t in ('V', 'F', 'P'):
        lst.sort(key=lambda x: (0 if x['anc'] else 1, rng.random()))
    else:
        lst.sort(key=lambda x: (0 if x['anc'] else 1, rng.random()) if False else rng.random())
    assert len(lst) >= need, (t, len(lst), need)
    sel = lst[:need]
    # 难度分:有锚词取均值;无锚词按词汇生僻度估计
    for x in sel:
        if x['anc']:
            x['D'] = sum(word_by_id[a]['D'] for a in x['anc']) / len(x['anc'])
        else:
            tk = [y for y in re.findall(r"[a-z]+", x['p'].lower()) if y not in STOP]
            fr = []
            for y in tk:
                r = tok_info(y)
                fr.append(r[1] if r and r[1] else 20000)
            lg = math.log(max(fr) if fr else 5000)
            x['D'] = 62 + (lg - 7) * 9 + len(x['p']) * 0.05 + rng.random() * 3
    sel.sort(key=lambda x: x['D'])
    i = 0
    for ti, n in enumerate(QUOTA_P[t]):
        for x in sel[i:i + n]: x['tier'] = ti
        i += n
    phr_all += sel
print('phrases', len(phr_all))
# 每层:14 锚定 + 6 自由 / 单元
phr_final = []
for ti, (name, n, nu, lo, hi) in enumerate(TIERS):
    grp = [x for x in phr_all if x['tier'] == ti]
    assert len(grp) == nu * 20, (ti, len(grp))
    anchored = sorted([x for x in grp if x['anc']], key=lambda x: x['D'])
    free = sorted([x for x in grp if not x['anc']], key=lambda x: x['D'])
    need_a, need_f = nu * 14, nu * 6
    if len(anchored) > need_a:
        # 多余的锚定短语降为自由(保留关联,但不计锚定)
        anchored.sort(key=lambda x: (len(x['allanc']) == 0, x['D']))
        extra = anchored[need_a:]; anchored = anchored[:need_a]
        for x in extra: x['demoted'] = True
        free = sorted(free + extra, key=lambda x: x['D'])
    elif len(anchored) < need_a:
        k = need_a - len(anchored)
        # 从自由短语中挑出含内容词者,以词族相近的词强制关联
        pool = list(free)
        promoted = 0
        for x in pool:
            if promoted >= k: break
            toks = [y for y in re.findall(r"[a-z]+", x['p'].lower()) if y not in STOP and len(y) > 3]
            cand = None
            for y in toks:
                stem = y[:5]
                for wd in words_out:
                    if wd['tier'] == ti and wd['w'].startswith(stem) and wd['w'] != y:
                        cand = wd['id']; break
                if cand: break
            if not cand:
                # 退而求其次:同层随机相关主题词
                cand = rng.choice([wd['id'] for wd in words_out if wd['tier'] == ti])
                x['soft'] = True
            x['anc'] = [cand]; x['allanc'] = [cand]
            anchored.append(x); free.remove(x); promoted += 1
    anchored.sort(key=lambda x: x['D']); free.sort(key=lambda x: x['D'])
    assert len(anchored) == need_a and len(free) == need_f, (ti, len(anchored), len(free))
    base_u = sum(u[1] for u in TIERS[:ti]) if False else sum(T[2] for T in TIERS[:ti])
    for k in range(nu):
        for j, x in enumerate(anchored[k * 14:(k + 1) * 14]): x['unit'] = base_u + k + 1; x['kind'] = 'a'
        for j, x in enumerate(free[k * 6:(k + 1) * 6]): x['unit'] = base_u + k + 1; x['kind'] = 'f'
    phr_final += anchored + free
phr_final.sort(key=lambda x: (x['unit'], 0 if x['kind'] == 'a' else 1, x['D']))
for i, x in enumerate(phr_final): x['id'] = i + 1
# 例句:Tatoeba 连续匹配
verbforms = {}
def vforms(v):
    r = db.execute("select exchange from stardict where word=? collate nocase", (v,)).fetchone()
    fs = {v, v + 's', v + 'es', v + 'ed', v + 'd', v + 'ing'}
    if v.endswith('e'): fs.add(v[:-1] + 'ing')
    if v.endswith('y'): fs.update([v[:-1] + 'ies', v[:-1] + 'ied'])
    if r and r[0]:
        for it in r[0].split('/'):
            if it[:1] in 'pdi3s' and ':' in it: fs.add(it.split(':', 1)[1])
    return fs
eng_all_lower = None
need_scan = {}
for x in phr_final:
    if x['t'] in ('A', 'S', 'D') and ('X' in x['p'] or '…' in x['p'] or 'Y' in x['p']): continue
    if re.search(r'\b(sth|sb)\b', x['p']): continue
    toks = re.findall(r"[a-z']+", x['p'].lower())
    if len(toks) < 1: continue
    x['_toks'] = toks
index_first = collections.defaultdict(list)
for x in phr_final:
    if '_toks' in x:
        head = x['_toks'][0]
        for f in (vforms(head) if x['t'] in ('V', 'F', 'P') else {head}): index_first[f].append(x)
for sid, s in eng.items():
    ls = re.findall(r"[a-z']+", s.lower())
    for i, tk in enumerate(ls):
        if tk in index_first:
            for x in index_first[tk]:
                tt = x['_toks']
                if ls[i + 1:i + len(tt)] == tt[1:]:
                    x.setdefault('_s', []).append(sid)
pe = collections.Counter()
for x in phr_final:
    exs = []
    if '_s' in x:
        sc = []
        for sid in x['_s'][:60]:
            s = eng[sid]; toks = re.findall(r"[A-Za-z']+", s.lower())
            ok = all(easy(t.split("'")[0]) or t in ' '.join(x['_toks']) for t in toks if len(t) > 2)
            if not ok: continue
            z = zh_of(sid)
            sc.append((0 if z else 1, abs(len(toks) - 11), s, z))
        sc.sort()
        for _, _, s, z in sc[:2]: exs.append({'en': s, 'zh': z or ''})
    x['ex'] = exs
    pe[len(exs)] += 1
print('phrase real examples', pe)
for x in phr_final:
    toks, roles = phrase_tokens_roles(x['p'], x['t'])
    reg = {'V': .45, 'F': .75, 'P': .65, 'A': .95, 'S': .08, 'D': .6}[x['t']] + (int(hashlib.md5(x['p'].encode()).hexdigest()[:2], 16) / 255 - .5) * .12
    x['tk'] = toks; x['rl'] = roles; x['rg'] = round(max(0, min(1, reg)), 2)
    x['fa'] = 1 if (x['t'] in ('A', 'S') and ('…' in x['p'])) else 0
phr_out = []
for x in phr_final:
    phr_out.append({'id': x['id'], 'p': x['p'], 'g': x['g'], 't': TYPE_ORDER.index(x['t']), 'D': round(x['D'], 1), 'tier': x['tier'], 'unit': x['unit'],
                    'k': x['kind'], 'anc': x['anc'] if x['kind'] == 'a' else [], 'rel': [a for a in x['allanc'][:3] if x['kind'] != 'a'],
                    'tk': x['tk'], 'rl': x['rl'], 'rg': x['rg'], 'ex': x['ex'], 'use': ('写作' if x['t'] in ('A', 'F', 'P') else '口语' if x['t'] == 'S' else '写作/口语')})
# 锚定链接有效性
valid = {w['id'] for w in words_out}
assert all(a in valid for p in phr_out for a in p['anc'])
assert len(phr_out) == 2400 and len({p['p'].lower() for p in phr_out}) == 2400
for u in range(1, 121):
    us = [p for p in phr_out if p['unit'] == u]
    assert len(us) == 20 and sum(1 for p in us if p['k'] == 'a') == 14, u
for ti in range(4):
    for ty in range(6):
        assert sum(1 for p in phr_out if p['tier'] == ti and p['t'] == ty) == QUOTA_P[TYPE_ORDER[ty]][ti]
# 词 -> 锚定短语
anc_map = collections.defaultdict(list)
for p in phr_out:
    for a in p['anc']: anc_map[a].append(p['id'])
for w in words_out: w['ph'] = anc_map.get(w['id'], [])[:6]
print('words with anchored phrases', sum(1 for w in words_out if w['ph']))
meta = {'topics': TOPICS, 'spellTypes': SPELL_TYPES, 'tiers': [{'n': t[0], 'words': t[1], 'units': t[2], 'lo': t[3], 'hi': t[4]} for t in TIERS],
        'phraseTypes': ['动词短语', '固定搭配', '介词搭配', '学术句式', '口语表达', '话语标记']}
json.dump(words_out, open(os.path.join(OUT, 'words.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
json.dump(phr_out, open(os.path.join(OUT, 'phrases.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
json.dump(meta, open(os.path.join(OUT, 'meta.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
# 清单锁定文件哈希
h = hashlib.sha256(('|'.join(w['w'] for w in words_out) + '#' + '|'.join(p['p'] for p in phr_out)).encode()).hexdigest()[:16]
json.dump({'words': 6000, 'phrases': 2400, 'units': 120, 'hash': h}, open(os.path.join(OUT, 'lock.json'), 'w'))
print('DONE hash', h, os.path.getsize(os.path.join(OUT, 'words.json')) // 1024, 'KB', os.path.getsize(os.path.join(OUT, 'phrases.json')) // 1024, 'KB')
