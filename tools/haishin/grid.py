"""配信カレンダー用：クールの放送枠の表（地上波／U-NEXT／組み合わせ）のデータを作る
  python3 tools/haishin/grid.py tv RAW      … しょぼいカレンダーからクール全体の地上波の放送予定を取る
  python3 tools/haishin/grid.py unext RAW   … U-NEXTの作品ページをブラウザで開き、更新曜日・次回・最新話の再生リンクを読む
  python3 tools/haishin/grid.py links RAW   … dアニメストアの最新話と、公式サイトに載っている Netflix・Prime Video の作品ページを調べる
  python3 tools/haishin/grid.py build RAW   … data/haishin/grid_年クール.json を作る
  python3 tools/haishin/grid.py all RAW     … 上の4つを、sources.json の grid に並べたクールごとに全部行う（毎日の更新はこれ）
1つのクールだけ動かすときは、環境変数 COUR=202701 のように指定する（年4桁＋01=冬 02=春 03=夏 04=秋）。
毎回探し直さない：作品ページの番号は一度決めたら固定。曜日・時刻は前回の grid_*.json を台帳にし、違う値が別の日にもう一度読めたときだけ改める。
ページを読みに行くのは、前回のあとに新しい話が出たはずの作品だけ。
"""
import json, os, re, sys, time, html, unicodedata, urllib.request, urllib.parse, datetime as dt
from collections import Counter
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from names import season_split, similar
ROOT = os.path.join(HERE, '..', '..')
SRC = json.load(open(os.path.join(HERE, 'sources.json'), encoding='utf-8'))
COUR = os.environ.get('COUR') or SRC['grid'][0]
OUTF, IDS, LINKS, SCHED, UPAGES = (os.path.join(ROOT, 'data', 'haishin', n) for n in (f'grid_{COUR}.json', 'unext_ids.json', 'links.json', 'schedule.json', 'unext_pages.json'))
Y, Q = int(COUR[:4]), int(COUR[4:])
JST = dt.timezone(dt.timedelta(hours=9))
NOW = dt.datetime.now(JST).replace(tzinfo=None)      # 以下、日時はすべて日本時間
D = dt.timedelta
START = dt.datetime(Y, Q * 3 - 2, 1)
END = dt.datetime(Y + Q // 4, Q * 3 % 12 + 1, 1)
CH = ['NHK総合', 'NHK Eテレ', '日本テレビ', 'テレビ朝日', 'TBS', 'テレビ東京', 'フジテレビ', 'TOKYO MX']
UA = 'anime-haishin-calendar/1.0 (https://nzanke.github.io/anime-world/haishin.html)'
WJ = '月火水木金土日'

def load(p, d=None):
    try: return json.load(open(p, encoding='utf-8'))
    except Exception: return d
def dump(o, p, **k):
    os.makedirs(os.path.dirname(p) or '.', exist_ok=True)
    json.dump(o, open(p, 'w', encoding='utf-8'), ensure_ascii=False, **k)
def get(url):
    for i in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60).read().decode('utf-8')
        except Exception as e: err = e; time.sleep(4)
    raise err
def items(x, tag): return [{k: html.unescape(v) for k, v in re.findall(r'<(\w+)>(.*?)</\1>', it, re.S)} for it in re.findall(rf'<{tag}\b.*?</{tag}>', x, re.S)]
def iso(t): return t.strftime('%Y-%m-%dT%H:%M')
def slot(t):
    """（曜日0〜6, 分）。深夜は28時（翌4時前）まで前の日として扱う"""
    u = t - D(hours=4)
    return u.weekday(), (u.hour + 4) * 60 + u.minute

# ------------------------------------------------------------ 地上波
def tv(raw):
    S = 'https://cal.syoboi.jp/db.php?Command='
    ids = {g['ChID']: g['ChName'] for g in items(get(S + 'ChLookup'), 'ChItem') if g.get('ChName') in CH}
    a, b = START - D(days=10), END + D(days=14)
    x = get(f'{S}ProgLookup&ChID={",".join(ids)}&Range={a:%Y%m%d}_000000-{b:%Y%m%d}_000000')
    prog = items(x, 'ProgItem')
    tids = sorted({g['TID'] for g in prog}, key=int)
    ti = {}
    for i in range(0, len(tids), 50):
        for g in items(get(f'{S}TitleLookup&TID={",".join(tids[i:i+50])}'), 'TitleItem'): ti[g['TID']] = g
        time.sleep(1)
    per, length = {}, {}
    for g in prog:
        t = ti.get(g['TID'])
        if not t or t.get('Cat') not in ('1', '10', '7') or g.get('Deleted') == '1' or int(g.get('Flag') or 0) & 8: continue
        st = dt.datetime.strptime(g['StTime'], '%Y-%m-%d %H:%M:%S') + D(seconds=int(g.get('StOffset') or 0))
        n = int(g['Count']) if (g.get('Count') or '').isdigit() else None
        per.setdefault(g['TID'], {}).setdefault(ids[g['ChID']], []).append((st, n))
        mins = (dt.datetime.strptime(g['EdTime'], '%Y-%m-%d %H:%M:%S') - dt.datetime.strptime(g['StTime'], '%Y-%m-%d %H:%M:%S')).total_seconds() / 60
        length.setdefault(g['TID'], Counter())[int(mins)] += 1
    out = []
    for tid, chs in per.items():
        res = []
        for c, evs in chs.items():
            evs.sort()
            live = [e for e in evs if START - D(days=5) <= e[0] < END]
            # このクールに始まって続いている作品だけ（前のクールの最終回や、次のクールの先行放送は入れない）
            if len(live) < 4 or live[-1][0] < START + D(days=14) or live[0][0] > END - D(days=31): continue
            sl = [slot(e[0]) for e in live if e[0] >= START]
            wd = Counter(s[0] for s in sl)
            if len([k for k, v in wd.items() if v >= 2]) > 2: continue    # 平日の帯番組
            s = Counter(sl[-5:]).most_common(1)[0][0]
            if Counter(sl[-5:])[s] < 2: s = Counter(sl).most_common(1)[0][0]
            nx = next((e for e in evs if e[0] >= NOW), None)
            res.append({'ch': c, 'wd': s[0], 'm': s[1], 'next': [iso(nx[0]), nx[1]] if nx else None, 'ev': [[iso(t), n] for t, n in evs]})
        if res: out.append({'tid': tid, 't': ti[tid]['Title'], 'len': length[tid].most_common(1)[0][0], 'tv': res})
    try: kansou(out)
    except Exception as e: print('kansou.me を読めず', str(e)[:100])
    dump(out, os.path.join(raw, 'tv.json'), indent=0)
    print('地上波', len(out), '作品')

KCH = {'NHK総合テレビ': 'NHK総合', 'NHK総合': 'NHK総合', 'NHK Eテレ': 'NHK Eテレ', 'Eテレ': 'NHK Eテレ', '日本テレビ': '日本テレビ', 'テレビ朝日': 'テレビ朝日', 'TBS': 'TBS', 'テレビ東京': 'テレビ東京', 'フジテレビ': 'フジテレビ', 'TOKYO MX': 'TOKYO MX'}
def kansou(out):
    """kansou.me の新番組一覧で、しょぼいカレンダーにまだない作品を補い、時刻の食い違いを知らせる"""
    h = web('https://kansou.me/')[1]
    if f'{Y}年 {"冬春夏秋"[Q - 1]}' not in (re.search(r'<title>(.*?)</title>', h, re.S) or ['', ''])[1]: return     # いまの一覧が別のクール
    add = diff = same = 0
    for tr in re.findall(r'<tr.*?</tr>', h, re.S):
        tr = re.sub(r'<!--.*?-->', '', tr, flags=re.S)
        c = [html.unescape(re.sub(r'<[^>]+>', '', re.sub(r'<br[^>]*>|</(?:p|div|li)>', '\n', x))) for x in re.findall(r'<td.*?</td>', tr, re.S)]
        if len(c) < 3: continue
        t = re.sub(r'\s+', ' ', c[1]).strip()
        if re.search(r'TVスペシャル|ショートアニメ|再放送', t): continue
        base, no = season_split(re.sub(r'\(※[^)]*\)', '', t))
        tvs = {}
        for ch, mo, da_, hh, mm in re.findall(r'□\s*([^：\n]+?)\s*：\s*(\d\d)/(\d\d)\([^)]*\)\s*(\d{1,2}):(\d\d)', c[2]):
            ch = KCH.get(re.sub(r'系$', '', ch))
            if not ch: continue
            f = min((dt.datetime(Y + k, int(mo), int(da_)) for k in (-1, 0, 1)), key=lambda v: abs(v - START)) + D(hours=int(hh), minutes=int(mm))
            if START - D(days=5) <= f <= END - D(days=31): tvs[ch] = f          # 後から書かれた枠（第8話以降など）を優先
        if not tvs: continue
        hit = None
        for w in out:
            b, n = season_split(w['t'])
            if n == no and similar(b, base) >= 0.8: hit = w; break
        # 題名の書き方が違っても、同じ局の同じ枠・同じ週に始まるなら同じ作品
        hit = hit or next((w for w in out for x in w['tv'] if x['ch'] in tvs and (x['wd'], x['m']) == slot(tvs[x['ch']]) and abs(dt.datetime.fromisoformat(x['ev'][0][0]) - tvs[x['ch']]) < D(days=14)), None)
        if hit:
            for x in hit['tv']:
                if x['ch'] in tvs:
                    if slot(tvs[x['ch']]) == (x['wd'], x['m']): same += 1
                    else: diff += 1; print('時刻の食い違い', hit['t'], x['ch'], 'しょぼい', WJ[x['wd']], divmod(x['m'], 60), 'kansou', tvs[x['ch']])
            continue
        import hashlib
        res = []
        for ch, f in tvs.items():
            ev = [f + D(days=7 * k) for k in range(12)]; s = slot(f)
            res.append({'ch': ch, 'wd': s[0], 'm': s[1], 'next': next(([iso(v), k + 1] for k, v in enumerate(ev) if v >= NOW), None), 'ev': [[iso(v), k + 1] for k, v in enumerate(ev)]})
        # 21:54 などの数分の枠は短編
        out.append({'tid': 'k' + hashlib.sha1(f'{base}#{no}'.encode()).hexdigest()[:7], 't': t, 'len': 5 if all(f.minute == 54 for f in tvs.values()) else 30, 'tv': res}); add += 1
        print('kansou.me から追加', t, {k: iso(v) for k, v in tvs.items()})
    print('kansou.me 一致', same, '食い違い', diff, '追加', add)

# ------------------------------------------------------------ U-NEXT
SEASON = {1: 'winter', 2: 'spring', 3: 'summer', 4: 'autumn'}
PAGE_JS = """()=>{
  const eps=[]; const seen={};
  document.querySelectorAll('a[href*="/episode/SID"]').forEach(a=>{
    const m=a.getAttribute('href').match(/SID\\d+\\/(ED\\d+)/), t=a.innerText.replace(/\\s+/g,' ').trim();
    if(!m) return; if(t==='最新話'){eps.latest=m[1];return;} if(t&&!seen[m[1]]){seen[m[1]]=1;eps.push([m[1],t]);}});
  return {latest:eps.latest||null, eps:eps, plays:[...document.querySelectorAll('a[href*="/play/SID"]')].map(a=>a.getAttribute('href')), text:document.body.innerText.replace(/\\s+/g,' ').slice(0,3000), title:document.title};}"""
CARD_JS = """()=>[...document.querySelectorAll('a[href*="/title/SID"]')].map(a=>[a.getAttribute('href').match(/SID(\\d+)/)[1],[...a.querySelectorAll('img')].map(i=>i.alt).filter(Boolean)[0]||'',a.innerText.replace(/\\s+/g,' ')])"""

def season_list(h):
    """今期アニメ一覧：[SID, 案内文, 作品名, 曜日]"""
    out, day = [], None
    for m in re.finditer(r'<h2[^>]*>([^<]*)</h2>|SID(\d{7})\.png\?p=W1024LB21BL[^>]*?aria-hidden.*?__lead">(.*?)</p>\s*<h4[^>]*>(.*?)</h4>', h, re.S):
        if m.group(1) is not None:
            if re.fullmatch(r'[月火水木金土日]曜日', m.group(1).strip()): day = WJ.index(m.group(1).strip()[0])
            continue
        out.append([m.group(2), html.unescape(m.group(3)), html.unescape(m.group(4)).strip(), day])
    return out

def read_page(sid, g):
    x = unicodedata.normalize('NFKC', g['text'])
    r = {'sid': sid, 't': re.sub(r'\((?:アニメ|キッズ)[^()]*\) ?- ?動画配信.*', '', unicodedata.normalize('NFKC', g['title'])).strip()}
    head = x.split('マイリスト')[0]
    m = re.search(r'([月火水木金土日])曜日\s*(?:(\d{1,2}):(\d{2}))?\s*更新', head)
    if m: r['wd'] = WJ.index(m.group(1)); r['hm'] = [int(m.group(2)), int(m.group(3))] if m.group(2) else None
    m = re.search(r'次回\s*(\d{1,2})月(\d{1,2})日\s*(?:\([^)]*\))?\s*(?:(\d{1,2}):(\d{2}))?\s*更新', x)
    if m:
        c = [dt.datetime(NOW.year + k, int(m.group(1)), int(m.group(2))) for k in (0, 1)]
        t = min(c, key=lambda v: abs(v - NOW))
        r['next'] = iso(t + D(hours=int(m.group(3) or 0), minutes=int(m.group(4) or 0))); r['nextTime'] = bool(m.group(3))
    m = re.search(r'(\d{1,2})/(\d{1,2})\([^)]*\)\s*(?:(\d{1,2}):(\d{2}))?\s*本編配信スタート', head)      # 放送前の作品
    if m:
        c = [dt.datetime(NOW.year + k, int(m.group(1)), int(m.group(2))) for k in (0, 1)]
        t = min(c, key=lambda v: abs(v - NOW)) + D(hours=int(m.group(3) or 0), minutes=int(m.group(4) or 0))
        r['start'] = iso(t); r['read'] = iso(NOW)
        if m.group(3): r['wd'] = t.weekday(); r['hm'] = [t.hour, t.minute]
    m = re.search(r'(\d+)[^\d]{0,3}配信中', head)
    if m: r['n'] = int(m.group(1))
    r['svod'] = '見放題' in x[:1500]
    r['ed'] = g['latest']
    if not r['ed']:
        pl = [p for p in g['plays'] if sid in p]
        eps = [e[0] for e in g['eps']]
        if eps: r['ed'] = eps[-1]
        elif pl: r['ed'] = re.search(r'(ED\d+)', pl[-1]).group(1)
    if r.get('start', '') > iso(NOW): r['ed'] = None          # まだPVしかない
    if r.get('ed'): r['label'] = next((t for e, t in g['eps'] if e == r['ed']), '')
    return r

def unext(raw):
    from playwright.sync_api import sync_playwright
    tvw = load(os.path.join(raw, 'tv.json'), [])
    h = urllib.request.urlopen(urllib.request.Request(f'https://www.video.unext.jp/season_anime/{SEASON[Q]}', headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36'}), timeout=60).read().decode('utf-8')
    # 次のクールの一覧ができるまで、前の年の同じ季節が載っている。年が違えば使わない
    ok = f'{Y}年{"冬春夏秋"[Q - 1]}アニメ' in (re.search(r'<title>([^<]*)', h) or ['', ''])[1]
    lst = season_list(h) if ok else []
    if not ok: print('U-NEXTの一覧はまだ', Y, '年のものでないので使わない')
    ids, pages, fail = load(IDS, {}), {}, []
    cache = load(UPAGES, {}) or {}
    limit = int(os.environ.get('LIMIT') or 9999)
    with sync_playwright() as p:
        b = p.chromium.launch()
        c = b.new_context(locale='ja-JP', timezone_id='Asia/Tokyo', viewport={'width': 1366, 'height': 1400})
        c.route('**/*', lambda r: r.abort() if r.request.resource_type in ('image', 'media', 'font') else r.continue_())
        pg = c.new_page()
        def page(sid):
            if sid in pages: return pages[sid]
            c0 = cache.get(sid)
            if c0 and c0.get('ed') and c0.get('next') and c0['next'] > iso(NOW): pages[sid] = c0; return c0
            if c0 and c0.get('start', '') > iso(NOW) and c0['read'] > iso(NOW - D(days=3)): pages[sid] = c0; return c0
            for k in range(2):
                try:
                    pg.goto(f'https://video.unext.jp/title/SID{sid}', timeout=45000, wait_until='domcontentloaded')
                    try: pg.wait_for_selector('a[href*="/episode/SID"]', timeout=12000)
                    except Exception: pass
                    pg.wait_for_timeout(700)
                    g = pg.evaluate(PAGE_JS)
                    if 'SID' + sid in pg.url and (g['eps'] or k): pages[sid] = read_page('SID' + sid, g); return pages[sid]
                except Exception as e: print('開けず', sid, str(e)[:80])
            fail.append(sid)
        for x in lst[:limit]: page(x[0])
        # 一覧にない地上波の作品は、サイト内検索で探す（見つからなかったものは7日ごとに探し直す）
        man, known = SRC.get('unext_manual', {}), [(season_split(x[2]), x[0]) for x in lst]
        n = 0
        for w in tvw:
            tid, (base, no) = w['tid'], season_split(w['t'])
            if tid in man:
                if man[tid]: page(str(man[tid]))
                continue
            if any(k[1] == no and similar(k[0], base) >= 0.86 for k, _ in known): continue
            c0 = ids.get(tid)
            if c0 and c0['sid']: page(c0['sid']); continue
            if c0 and c0['checked'] > iso(NOW - D(days=7 if NOW > START + D(days=14) else 2)): continue      # 放送前はこまめに
            if n >= limit: continue
            n += 1
            word = re.split(r'\s|【|～|〈|\(|（|第\d', unicodedata.normalize('NFKC', w['t']).replace('~', '～').lstrip('『「'))[0]
            if len(word) < 3: word = re.sub(r'\([^)]*\)', '', unicodedata.normalize('NFKC', w['t']))[:20]
            try:
                pg.goto('https://video.unext.jp/freeword?query=' + urllib.parse.quote(word), timeout=45000, wait_until='domcontentloaded')
                try: pg.wait_for_selector('a[href*="/title/SID"]', timeout=10000)
                except Exception: pass
                pg.wait_for_timeout(700)
                cards = pg.evaluate(CARD_JS)
            except Exception as e: print('検索できず', w['t'], str(e)[:80]); continue
            hit = None
            cand = []
            for sid, t, txt in cards:
                b2, n2 = season_split(t)
                s = similar(b2, base)
                if s >= 0.86: cand.append((n2 == no, '更新' in txt, s, sid, t))
            # 同じ期を優先。期が違う名前は、いま更新中のときだけ（1つのページに全期をまとめている作品）
            for same, upd, s, sid, t in sorted(cand, reverse=True)[:3]:
                r = page(sid)
                if r and (r.get('next') or r.get('wd') is not None or r.get('start')): hit = sid; break
            ids[tid] = {'t': w['t'], 'sid': hit, 'checked': iso(NOW)}
            print('検索', w['t'], '→', hit, [c_[4] for c_ in cand][:3])
        b.close()
    dump(ids, IDS, indent=1)
    cache.update(pages); dump(cache, UPAGES, indent=0)
    dump({'list': lst, 'pages': pages, 'fail': fail}, os.path.join(raw, 'unext.json'), indent=0)
    print('U-NEXT 一覧', len(lst), 'ページ', len(pages), '失敗', fail)

# ------------------------------------------------------------ dアニメストア・Netflix・Prime Video
# 配信時刻は schedule.json（dアニメは公式の一覧、ほかはウィキペディアの配信表など）から、リンクはここで調べる
BUA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36'
SVC = {'da': 'danime', 'pv': 'prime', 'nf': 'netflix'}
def web(u):
    r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': BUA, 'Accept-Language': 'ja'}), timeout=25)
    return r.geturl(), r.read().decode('utf-8', 'replace')

def sched_match(tvw, lst):
    """放送枠の表の作品 → schedule.json の作品（しょぼいカレンダーの番号、なければ名前で照合）"""
    sw = (load(SCHED, {}) or {}).get('works', [])
    by = {}
    for w in sw:
        for k, v in w.get('i', {}).items():
            m = re.search(r'tid/(\d+)', v.get('url', '')) if k.startswith('tv:') else None
            if m: by[m.group(1)] = w
    names = [(season_split(w['t']), w) for w in sw]
    def find(t):
        b, n = season_split(t)
        c = [(similar(x[0], b), i) for i, (x, w) in enumerate(names) if x[1] == n]
        c = [v for v in c if v[0] >= 0.86]
        return names[max(c)[1]][1] if c else None
    out = {w['tid']: by.get(w['tid']) or find(w['t']) for w in tvw}
    out.update({'u' + x[0]: find(x[2]) for x in lst})
    return {k: v for k, v in out.items() if v}

def official(tid, comment):
    """公式サイトの放送・配信ページから、Netflix と Prime Video の作品番号を拾う"""
    m = re.findall(r'\[\[([^\[\]]*?)\s+(https?://[^\]\s]+)\]\]', comment)
    o = next((u for n, u in m if '公式' in n or 'サイト' in n), m[0][1] if m else None)
    nf, pv, q, n = [], [], [o] if o else [], 0
    while q and n < 5:
        u = q.pop(0); n += 1
        try: fu, t = web(u)
        except Exception: continue
        t = html.unescape(t).replace('\\/', '/')
        nf += re.findall(r'netflix\.com/(?:jp(?:-\w+)?/)?(?:title|watch)/(\d+)', t)
        pv += re.findall(r'(?:amazon\.co\.jp/(?:[^"\'\s<>]*/)?(?:gp/video/detail|dp)/|primevideo\.com/(?:region/\w+/)?detail/)(\w{10,})', t)
        if n == 1:
            host = urllib.parse.urlparse(fu).netloc
            for a, b in re.findall(r'<a[^>]+href="([^"#]+)"[^>]*>(.*?)</a>', t, re.S):
                try: z = urllib.parse.urljoin(fu, a); h2 = urllib.parse.urlparse(z).netloc
                except ValueError: continue
                if h2 == host and 'news' not in a and z not in q and re.search(r'on-?air|stream|haishin|broadcast|delivery|放送|配信', a + b, re.I): q.append(z)
    top = lambda l: Counter(l).most_common(1)[0][0] if l else None
    return top(nf), [k for k, _ in Counter(pv).most_common(4)]

def links(raw):
    tvw, un = load(os.path.join(raw, 'tv.json'), []), load(os.path.join(raw, 'unext.json'), {})
    sm, L = sched_match(tvw, un.get('list', [])), load(LINKS, {}) or {}
    da, off = L.setdefault('da', {}), L.setdefault('off', {})
    ok = ng = 0
    for w in sm.values():
        m = re.search(r'workId=(\d+)', (w.get('i', {}).get('danime') or {}).get('url', ''))
        if not m: continue
        d0 = da.get(m.group(1))
        if d0 and d0['ed'] and not any(e[0] == 'danime' and d0['checked'] < e[1] <= iso(NOW) for e in w['e']): continue
        try:
            parts = re.findall(rf'partId=({m.group(1)}\d{{3}})\b', web(f'https://animestore.docomo.ne.jp/animestore/ci_pc?workId={m.group(1)}')[1])
            da[m.group(1)] = {'ed': max(parts) if parts else None, 'checked': iso(NOW)}; ok += 1
        except Exception: ng += 1
        time.sleep(0.4)
    need = [t for t, w in sm.items() if t.isdigit() and any(e[0] in ('netflix', 'prime') for e in w['e'])
            and (t not in off or not (off[t]['nf'] and off[t]['pv']) and off[t]['checked'] < iso(NOW - D(days=7)))]
    com = {}
    for i in range(0, len(need), 50):
        for g in items(get(f'https://cal.syoboi.jp/db.php?Command=TitleLookup&TID={",".join(need[i:i+50])}'), 'TitleItem'): com[g['TID']] = g.get('Comment', '')
    for t in need:
        nf, pv = official(t, com.get(t, ''))
        good = None
        for a in pv:        # 広告など別の作品へのリンクを拾わないよう、ページの題名で確かめる
            try: x = unicodedata.normalize('NFKC', html.unescape((re.search(r'<title[^>]*>(.*?)</title>', web(f'https://www.amazon.co.jp/gp/video/detail/{a}/')[1], re.S) or ['', ''])[1]))
            except Exception: continue
            x = re.sub(r'【[^】]*】|^\s*Amazon\.co\.jp:\s*|を観る\s*\|.*$', '', x).strip()
            b = season_split(sm[t]['t'])[0]
            if similar(season_split(x)[0], b) >= 0.8 or b[:6] and b[:6] in season_split(x)[0]: good = a; break
        old = off.get(t, {})
        off[t] = {'t': sm[t]['t'], 'nf': nf or old.get('nf'), 'pv': good or old.get('pv'), 'checked': iso(NOW)}
    dump(L, LINKS, indent=1)
    print('dアニメ', ok, '失敗', ng, '公式サイトを調べた', len(need), 'Netflix', sum(1 for v in off.values() if v['nf']), 'Prime', sum(1 for v in off.values() if v['pv']))

def keep(r, o):
    """前回の値を台帳にして、曜日・時刻が一度の読み違いで動かないようにする"""
    if not o: return
    today = iso(NOW)[:10]
    def same(a, b): return (a['wd'], a['m']) == (b['wd'], b['m']) and ('d' not in b or a.get('d') == b['d'])
    def pick(new, old):
        if not old or old.get('m') is None: return new
        if not new: return old
        old = dict(old); pend = old.pop('pend', None)
        if new.get('m') is None: return {**new, **{k: old[k] for k in ('wd', 'm', 'd') if k in old}}
        if same(new, old): return new
        if pend and pend[:3] == [new['wd'], new['m'], new.get('d')] and pend[3] != today: return new     # 別の日にも同じ値 → 改める
        first = pend[3] if pend and pend[:3] == [new['wd'], new['m'], new.get('d')] else today
        return {**new, **{k: old[k] for k in ('wd', 'm', 'd') if k in old}, 'pend': [new['wd'], new['m'], new.get('d'), first]}
    r['un'] = pick(r['un'], o.get('un'))
    osv = o.get('sv') or {}
    r['sv'] = {k: pick(r['sv'].get(k), osv.get(k)) for k in SVC if r['sv'].get(k) or osv.get(k)}
    a, b = r['tv'], o.get('tv') or []
    if b and not a: r['tv'] = b
    elif b and (a[0]['ch'], a[0]['wd'], a[0]['m']) != (b[0]['ch'], b[0]['wd'], b[0]['m']):
        v = [a[0]['ch'], a[0]['wd'], a[0]['m']]; pend = b[0].get('pend')
        if not (pend and pend[:3] == v and pend[3] != today):
            nx = {c['ch']: c['next'] for c in a}
            r['tv'] = [{**c, 'next': nx.get(c['ch'], c.get('next'))} for c in b]
            r['tv'][0]['pend'] = v + [pend[3] if pend and pend[:3] == v else today]

def services(r, w, L):
    """dアニメ・Prime・Netflix の曜日・時刻・地上波（なければU-NEXT）との差・リンク"""
    out = {}
    if not w: return out
    ev = {}
    for e in w['e']: ev.setdefault(e[0], {})[e[2]] = dt.datetime.fromisoformat(e[1])
    tvn = {}
    for k, v in ev.items():
        if k.startswith('tv:'):
            for n, t in v.items(): tvn[n] = min(t, tvn.get(n, t))
    base = r['tv'][0] if r['tv'] else r['un'] if r['un'] and r['un'].get('m') is not None else None
    ref = tvn if r['tv'] else ev.get('unext', {})
    def mode(v): return Counter(slot(t) for t in v.values()).most_common(1)[0][0]
    un = r['un'] if r['un'] and r['un'].get('m') is not None and not (r['tv'] and r['tv'][0].get('guess')) else None
    uslot = mode(ev['unext']) if un and ev.get('unext') else None        # 一覧の上でのU-NEXTの枠（告知からの推定）
    for k, s in SVC.items():
        v = ev.get(s)
        if not v or len(v) < 2 or (w.get('i', {}).get(s) or {}).get('rental'): continue
        sl = mode(v)
        x = {'wd': sl[0], 'm': sl[1], 'next': min((iso(t) for t in v.values() if t > NOW), default=None)}
        if r['tv'] and r['_ev']:
            f0 = dt.datetime.fromisoformat(r['_ev'][0][0]); g = min(v.values()) - f0; b = r['tv'][0]
            if f0 > NOW and slot(f0) != (b['wd'], b['m']) and D(0) <= g < D(days=1):       # 初回だけ特別な枠
                sl = slot(dt.datetime(2026, 1, 5 + b['wd']) + D(minutes=b['m']) + g)
        m = re.search(r'workId=(\d+)', (w['i'].get('danime') or {}).get('url', '')) if k == 'da' else None
        part = (L.get('da', {}).get(m.group(1)) or {}).get('ed') if m else None
        if un and (sl == (un['wd'], un['m']) or k != 'da' and sl == uslot):
            # U-NEXTと同時配信：実際にページで読めた枠と差を使う（一覧の話数は開始日からの機械的な推定なので、休止があるとずれる）
            x.update(wd=un['wd'], m=un['m'], d=un['d'], next=un.get('next') or x['next'])
        elif k != 'da' and 'da' in out and sl == (out['da']['wd'], out['da']['m']): x['d'] = out['da']['d']
        elif base:
            g = (sl[0] - base['wd']) * 1440 + sl[1] - base['m']
            d = None
            past = [t for t in v.values() if t <= NOW]
            if part and past and tvn and r['tv']:       # dアニメ：公開済みの最後の話と、同じ話の放送日を比べる
                q = int(part[-3:]); first = min(e[1] for e in r['_ev'] if e[1]) if any(e[1] for e in r['_ev']) else 1
                for n in (q, q + first - 1):
                    t = [dt.datetime.fromisoformat(a) for a, b in r['_ev'] if b == n]
                    if t and 0 <= (max(past) - t[0]).total_seconds() < 8.5 * 86400: d = (max(past) - t[0]).total_seconds() / 60; break
            if d is None:
                c = sorted(n for n in v if n in ref)
                d = (v[c[0]] - ref[c[0]]).total_seconds() / 60 if c else None
            if d is None or abs(d) > 8.5 * 1440: d = g % 10080; x['guess'] = 1      # 話数が合わないときは「放送のあと」とみなす
            x['d'] = g + round((d - g) / 10080) * 10080
        else: x['d'] = 0
        o = L.get('off', {}).get(r['id'], {})
        if k == 'da':
            if m: x['id'] = m.group(1); x['ed'] = part
        elif o.get(k): x['id'] = o[k]
        out[k] = x
    return out

# ------------------------------------------------------------ 表のデータ
def build(raw):
    tvw, un, ids, man = load(os.path.join(raw, 'tv.json'), []), load(os.path.join(raw, 'unext.json'), {}), load(IDS, {}), SRC.get('unext_manual', {})
    prev = load(OUTF, {}) or {}
    pages, works, used = un.get('pages', {}), [], {}
    lst = [x for x in un.get('list', [])]
    for w in tvw:
        base, no = season_split(w['t'])
        o = {'id': w['tid'], 't': w['t'], 'tv': w['tv']}
        x = None
        if w['tid'] in man: sid = str(man[w['tid']] or '') or None
        else:
            c = [(similar(season_split(x[2])[0], base), x) for x in lst if season_split(x[2])[1] == no]
            c = [v for v in c if v[0] >= 0.86]
            x = max(c, key=lambda v: v[0])[1] if c else None
            sid = x[0] if x else (ids.get(w['tid']) or {}).get('sid')
        x = x or next((v for v in lst if v[0] == sid), None)
        if sid: used[sid] = 1; o['sid'] = sid; o['lst'] = x
        works.append(o)
    for x in lst:
        if x[0] not in used: works.append({'id': 'u' + x[0], 't': x[2], 'tv': [], 'sid': x[0], 'lst': x})
    # 10分未満の枠の短編は表に出さない。地上波のない短編は sources.json の grid_hide で決める
    hide = {w['tid'] for w in tvw if w.get('len', 30) < 10} | set(SRC.get('grid_hide', {}))
    out, warn = [], []
    SM, L = sched_match(tvw, lst), load(LINKS, {}) or {}
    old = {w['id']: w for w in prev.get('works', [])} if prev.get('cour') == [Y, Q] else {}
    # 前のクールから続く作品は、前のクールの表で決まっている曜日・時刻を引き継ぐ
    before = {}
    for c in sorted(SRC['grid']):
        if c < COUR: before.update({w['id']: w for w in (load(os.path.join(ROOT, 'data', 'haishin', f'grid_{c}.json'), {}) or {}).get('works', [])})
    for i, w in before.items(): old.setdefault(i, {**w, '_prev': 1})
    for w in works:
        if w['id'] in hide: continue
        r = {'id': w['id'], 't': re.sub(r'^(?:TV)?アニメ[「『](.+?)[」』]', r'\1', w['t']).strip(), 'tv': [], 'un': None}
        u, first = None, None
        if w.get('sid'):
            p = pages.get(w['sid'])
            if p is None: u = (old.get(w['id']) or {}).get('un'); p = {} if u is None else None     # 開けなかった作品は前回の結果を使う
            if p is not None:
                lead, day = (w['lst'][1], w['lst'][3]) if w.get('lst') else ('', None)
                lead = unicodedata.normalize('NFKC', lead)
                mt, ms = re.search(r'以降.*?(\d{1,2}):(\d{2})\s*更新', lead), re.search(r'(\d{1,2})/(\d{1,2})', lead)
                hm = p.get('hm') or ([int(mt.group(1)), int(mt.group(2))] if mt else None)
                wd = p.get('wd', day)
                nx = p.get('next')
                if nx and hm and not p.get('nextTime'): nx = nx[:11] + '%02d:%02d' % tuple(hm)
                if nx and wd is None: wd = dt.datetime.fromisoformat(nx).weekday()
                if nx and hm is None and p.get('nextTime'): hm = [int(nx[11:13]), int(nx[14:16])]
                # 更新時刻はページから一時的に消えることがある。前に読めた時刻を、曜日が同じなら引き継ぐ
                ou = (old.get(w['id']) or {}).get('un') or {}
                if hm is None and wd is not None and ou.get('m') is not None and ou.get('sid') == 'SID' + w['sid']:
                    t0 = dt.datetime(2026, 1, 5 + ou['wd']) + D(minutes=ou['m'])
                    if t0.weekday() == wd: hm = [t0.hour, t0.minute]
                if wd is not None and hm:
                    s = slot(dt.datetime(2026, 1, 5 + wd, hm[0] % 24, hm[1]) + D(days=hm[0] // 24))
                    u = {'wd': s[0], 'm': s[1], 'sid': 'SID' + w['sid'], 'ed': p.get('ed'), 'n': p.get('n'), 'label': p.get('label', ''), 'next': nx, 'svod': p.get('svod', True)}
                    if p.get('start') and dt.datetime.fromisoformat(p['start']) > START - D(days=14): first = dt.datetime.fromisoformat(p['start']); u['next'] = u['next'] or (p['start'] if p['start'] > iso(NOW) else None)
                    elif ms:
                        f = min((dt.datetime(Y + k, int(ms.group(1)), int(ms.group(2)), hm[0] % 24, hm[1]) for k in (-1, 0, 1)), key=lambda v: abs(v - START))
                        first = f
                elif p.get('ed') and (wd is not None or nx):
                    u = None; r['un'] = {'wd': wd, 'm': None, 'sid': 'SID' + w['sid'], 'ed': p['ed'], 'n': p.get('n'), 'next': nx}
                else: warn.append(['U-NEXTの更新時刻が読めない', w['t'], w['sid']])
        # 同じ話がどれだけ早い・遅いか（分）。話数が合えば実際の日時で、合わなければ第1話の日で比べる
        if u:
            r['un'] = u
            step = None         # 最新話が出た時刻＝いまより前で、いちばん近い更新枠
            t = NOW.replace(hour=0, minute=0, second=0, microsecond=0)
            for k in range(0, 8):
                v = t - D(days=k) + D(minutes=u['m'] % 1440)
                if v <= NOW and slot(v) == (u['wd'], u['m']): step = v; break
        for c in w['tv']:
            e = {k: c[k] for k in ('ch', 'wd', 'm', 'next')}
            evs = [(dt.datetime.fromisoformat(t), n) for t, n in c['ev']]
            if u:
                d = None
                # 話数は副題の「第23話」「#9」を優先（ページの本数は期の途中からの数え方になることがある）
                ln = re.search(r'(?:第|#|Chapter|Episode|EP\.?)\s*(\d+)', u.get('label') or '', re.I)
                for k in ([int(ln.group(1))] if ln else []) + [u.get('n')]:
                    m = [t for t, n in evs if n == k and k]
                    if step and m and abs(step - m[0]) < D(days=8.5): d = step - m[0]; break
                # 次回が出ていない作品は、最新話がいつ出たか確かでないので、第1話の日を優先する
                if not u.get('next') and first:
                    f = [t for t, n in evs if n == 1]
                    if f and abs(first - f[0]) < D(days=8.5): d = first - f[0]
                if d is None and first:
                    f = [t for t, n in evs if n in (1, None)] or [evs[0][0]]
                    if abs(first - f[0]) < D(days=16): d = first - f[0]
                elif d is not None and first:
                    f = [t for t, n in evs if n in (1, None)]
                    if f and abs((first - f[0]) - d) > D(days=4): print('時差が初回と最新話で違う', w['t'], first - f[0], d)
                if d is None:       # 曜日だけで近いほう
                    g = ((u['wd'] - c['wd']) * 1440 + u['m'] - c['m']) % 10080
                    d = D(minutes=g if g <= 8640 else g - 10080); e['guess'] = 1
                # 曜日・時刻の差に、週の数だけを合わせる（初回だけ時刻が違う場合のずれを消す）
                g = (u['wd'] - c['wd']) * 1440 + u['m'] - c['m']
                e['d'] = g + round((d.total_seconds() / 60 - g) / 10080) * 10080
            r['tv'].append(e)
        # いちばん早い局を先頭に
        if len(r['tv']) > 1:
            def lead_of(c):
                a = {n: t for t, n in c['ev'] if n is not None}; return a
            A = [lead_of(c) for c in w['tv']]
            com = set(A[0]).intersection(*A[1:])
            k = max(com) if com else None
            order = sorted(range(len(A)), key=lambda i: A[i][k] if k is not None else w['tv'][i]['ev'][0][0])
            r['tv'] = [r['tv'][i] for i in order]
        if r['un'] and r['un'].get('m') is not None: r['un']['d'] = r['tv'][0].get('d', 0) if r['tv'] else 0
        # 初回だけ特別な枠（一挙放送など）の作品で、配信も同じ日に始まるものは、毎週の枠も地上波と同じ間隔とみなす
        if r['un'] and r['tv'] and first and w['tv']:
            c = next(c for c in w['tv'] if c['ch'] == r['tv'][0]['ch']); f0 = dt.datetime.fromisoformat(c['ev'][0][0]); g = first - f0
            if first > NOW and slot(f0) != (c['wd'], c['m']) and D(0) <= g < D(days=1):
                t = dt.datetime(2026, 1, 5 + c['wd']) + D(minutes=c['m']) + g; z = slot(t)
                r['un'].update(wd=z[0], m=z[1], d=int(g.total_seconds() / 60)); r['tv'][0]['d'] = int(g.total_seconds() / 60)
        order1 = next((c['ev'] for c in w['tv'] if r['tv'] and c['ch'] == r['tv'][0]['ch']), [])
        r['_ev'] = order1; r['sv'] = services(r, SM.get(r['id']), L); del r['_ev']
        keep(r, old.get(r['id']))
        if SM.get(r['id']): r['s'] = SM[r['id']]['id']      # schedule.json の作品番号（「作品を選ぶ」で使う）
        if r['tv'] or r['un'] or r['sv']: out.append(r)
    # 取得元から消えた作品も、このクールの間は残す（U-NEXTだけだった作品が地上波と結び付いたときは除く）
    have, sids = {w['id'] for w in out}, {w['un']['sid'] for w in out if w['un']}
    out += [w for i, w in old.items() if '_prev' not in w and i not in have and i not in hide and i[0] != 'k' and not (w.get('un') and w['un']['sid'] in sids)]
    out.sort(key=lambda w: season_split(w['t'])[0])
    res = {'generated': iso(NOW), 'cour': [Y, Q], 'works': out, 'warn': warn, 'short': sorted(SM[i]['id'] for i in hide if i in SM)}
    if len(out) < 0.7 * len(prev.get('works', [])) and prev.get('cour') == [Y, Q]: sys.exit(f'作品数が急に減ったので更新しない（{len(prev["works"])}→{len(out)}）')
    dump(res, OUTF, separators=(',', ':'))
    print('作品', len(out), '地上波', sum(1 for w in out if w['tv']), 'U-NEXT', sum(1 for w in out if w['un']), '両方', sum(1 for w in out if w['tv'] and w['un']), {k: sum(1 for w in out if k in w['sv']) for k in SVC}, warn)

if __name__ == '__main__':
    os.makedirs(sys.argv[2], exist_ok=True)
    if sys.argv[1] == 'all':
        import subprocess
        bad = []
        for c in SRC['grid']:
            print('==', c, flush=True)
            for k in ('tv', 'unext', 'links', 'build'):
                if subprocess.run([sys.executable, '-u', __file__, k, os.path.join(sys.argv[2], c)], env={**os.environ, 'COUR': c}).returncode: bad.append((c, k)); break
        sys.exit(f'失敗 {bad}' if bad else 0)
    {'tv': tv, 'unext': unext, 'links': links, 'build': build}[sys.argv[1]](sys.argv[2])
