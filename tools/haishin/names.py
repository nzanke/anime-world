"""配信カレンダー用：作品名を（もとの名前, 期）に分けて照合する（build_schedule.py と grid.py で共用）"""
import re, html, unicodedata
from difflib import SequenceMatcher

ROMAN = {'Ⅰ': '1', 'Ⅱ': '2', 'Ⅲ': '3', 'Ⅳ': '4', 'Ⅴ': '5', 'Ⅵ': '6'}
def season_split(t, want_explicit=False):
    """作品名を（もとの名前, 期）に分ける"""
    s = unicodedata.normalize('NFKC', html.unescape(t)).lower()
    for k, v in ROMAN.items(): s = s.replace(k.lower(), ' ' + v)
    s = re.sub(r'第([一二三四五六七八九])(期|シリーズ|シーズン)', lambda m: '第' + str('一二三四五六七八九'.index(m.group(1)) + 1) + m.group(2), s)
    s = re.sub(r'【[^】]*】|\[[^\]]*\]', ' ', s)
    m = re.match(r'^(?:tv|テレビ)?アニメ\s*[「『](.+?)[」』](.*)$', s)
    if m: s = m.group(1) + m.group(2)
    s = re.sub(r'^(?:tv|テレビ)アニメ\s*', '', s)
    s = re.sub(r'[（(]\s*(第\s*\d+\s*(?:期|シリーズ|シーズン)|season\s*\d+)\s*[)）]', r' \1 ', s)
    no, explicit = 1, False
    pats = [r'第\s*(\d+)\s*(?:期|シリーズ|シーズン)', r'season\s*(\d+)', r'(\d+)(?:st|nd|rd|th)\s*season', r'(\d+)期',
            r'\s(\d)\s*$', r'\s(i{2,3})\s*$']
    for p in pats:
        m = re.search(p, s)
        if m:
            v = m.group(1); no = {'ii': 2, 'iii': 3}.get(v) or int(v)
            s = s[:m.start()] + ' ' + s[m.end():]
            explicit = True
            break
    s = re.sub(r'第\s*\d+\s*クール|\d+(?:st|nd|rd|th)\s*cour|\(?第2部\)?|オンエア版|オンエアver\.?|地上波版', ' ', s)
    base = re.sub(r'[^0-9a-z\u3040-\u30ff\u3400-\u9fff\u30fc]', '', s)
    return (base, no, explicit) if want_explicit else (base, no)

def similar(a, b):
    """期を除いた名前どうしの近さ（0〜1）。build_schedule.py と同じ基準で、0.86以上なら同じ作品とみなす"""
    if not a or not b: return 0
    if a == b: return 1
    x, y = sorted((a, b), key=len)
    if len(x) >= 5 and y.startswith(x) and len(x) / len(y) >= 0.45: return 0.9 + len(x) / len(y) / 100
    return SequenceMatcher(None, a, b).ratio()
