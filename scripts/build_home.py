#!/usr/bin/env python3
"""첫 화면·장르 화면이 바로 읽는 가벼운 데이터(data/home.json)와 신곡 소식(data/new.json)을 만든다.

- 앨범은 재생 횟수(pop)가 높은 순으로 고르되 한 아티스트는 한 장만 쓰고, 사람이 고른 앨범(data/home_picks.json)을 앞에 둔다.
- 표지는 원본에 정사각 표지가 확인된 앨범만 쓴다. WebP로 줄여 assets/covers/pool/<sha256 앞 20자>.webp 로 저장하고
  data/home_covers.json 에 결과(없음 포함)를 남겨 다음 실행에서 다시 받지 않는다.
- 신곡 소식은 직전 커밋의 카탈로그와 비교해 실제로 새로 들어온 곡만 센다. 카탈로그의 added 는 재확인 때도 바뀌므로 쓰지 않는다.

사용: python3 scripts/build_home.py [--no-fetch] [--budget 초] [--base 커밋]
"""
import argparse, collections as C, concurrent.futures as cf, gzip, hashlib, io, itertools as it, json, re, subprocess, sys, time
import urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA, POOL = ROOT / 'data', ROOT / 'assets/covers/pool'
CATALOG = 'data/playable_catalog.json.gz'
UA = {'User-Agent': 'letsmusic-collector/1.0'}
KEEP = ('id title titleKo artist creators composer composerKo year dur genreKo moods lic licKo licUrl stream streamAlt page img '
        'source album track source_type era region nc nd cors note').split()
# assets/ui6.js 의 U.GN 과 같아야 한다(tests/test_open_music.py)
GENRES = {
    '팝': ['팝'], '록': ['록', '포스트록', '슈게이즈', '드림팝', '한국 록'], '인디': ['인디', '한국 인디'], '힙합': ['힙합', '트립합', '한국 힙합'],
    'R&B·소울': ['소울', 'R&B', '펑크(Funk)', '가스펠'], '재즈': ['재즈', '래그타임'], '클래식': ['클래식', '피아노', '네오클래시컬', '기악'],
    '앰비언트': ['앰비언트', '드론', '뉴에이지'], '일렉트로닉': ['일렉트로닉', '전자', 'IDM', '칩튠'], '하우스·테크노': ['하우스', '테크노', '트랜스', '드럼앤베이스', '덥스텝'],
    '신스팝': ['신스팝', '베이퍼웨이브'], '디스코': ['디스코'], '메탈·펑크': ['메탈', '펑크 록'], '레게': ['레게', '덥', '스카'],
    '라틴': ['라틴', '보사노바', '탱고', '플라멩코', '살사'], '월드': ['월드', '켈틱', '아프리카', '인도·중동', '발칸·집시'],
    '포크': ['포크', '어쿠스틱', '컨트리', '싱어송라이터'], '블루스': ['블루스'], '로파이': ['로파이', '칠아웃', '다운템포', '라운지'], '시네마틱': ['시네마틱', '사운드트랙'],
    '실험': ['실험', '글리치'], '오페라': ['오페라', '성악'], '국악': ['국악', '민요', '판소리', '산조', '정악', '정가', '사물놀이', '무악', '잡가'],
}
PER_GENRE, PER_YEAR = 10, 8
# 옛 음반 제목에 남아 있는 인종 비하 표현 — 기록은 카탈로그에 두되 첫 화면에는 올리지 않는다
SLUR = re.compile(r"\b(coons?|dark(y|ey|ies|eys)|nigg\w*|pick\w?aninn\w*|sambo|chinks?|chinee|japs?|mammy|mammy's|squaw|redskins?|injuns?|plantation|massa|dago|sheeny|yid)\b", re.I)


def ident(t):
    m = re.match(r'https://archive\.org/services/img/(.+)$', t.get('img') or '')
    return m.group(1) if m else ''


def slim(t):
    return {k: t[k] for k in KEEP if t.get(k) not in (None, '', [])}


SPARE = '*'      # 표지가 있는 것은 확인했지만 지금 쓰지 않아 파일은 두지 않은 앨범


def load(raw):
    return json.loads(gzip.decompress(raw))['tracks']


def get(url, timeout=15):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read()


def fetch_cover(key, big):
    """원본 표지 → 정사각 WebP. (경로, 없음 여부)를 돌려준다. 네트워크 오류는 예외로 올려 다음에 다시 시도한다."""
    from PIL import Image, ImageOps
    meta = json.loads(get('https://archive.org/metadata/' + urllib.parse.quote(key)))
    files = [f for f in meta.get('files', []) if f['name'].lower().endswith(('.jpg', '.jpeg', '.png'))
             and f.get('source') == 'original' and 12000 < int(f.get('size') or 0) < 6_000_000
             and not re.search(r'thumb|spectro|back|booklet|inlay|tray|_cd\b|disc', f['name'], re.I)]
    files.sort(key=lambda f: (not re.search('cover|front|itemimage', f['name'], re.I), -int(f['size'])))
    for f in files[:3]:
        im = Image.open(io.BytesIO(get('https://archive.org/download/' + urllib.parse.quote(f"{key}/{f['name']}"), 25)))
        im = ImageOps.exif_transpose(im).convert('RGB')
        w = min(im.size)
        if max(im.size) / w > 1.1 or w < 300:
            continue
        x, y = (im.width - w) // 2, (im.height - w) // 2
        im = im.crop((x, y, x + w, y + w))
        if im.resize((32, 32)).convert('L').getextrema()[0] > 235:   # 거의 흰 화면
            continue
        im.thumbnail((900, 900) if big else (480, 480), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=84, method=6)
        name = hashlib.sha256(buf.getvalue()).hexdigest()[:20] + '.webp'
        POOL.mkdir(parents=True, exist_ok=True)
        (POOL / name).write_bytes(buf.getvalue())
        return 'assets/covers/pool/' + name
    return ''


def vivid(path):
    """레이블 가운데가 밝고 진할수록 큰 값(첫 화면 큰 레코드에 쓸 음반을 고른다)."""
    try:
        from PIL import Image
        im = Image.open(path).convert('HSV')
        w = im.width
        px = list(im.crop((w // 4, w // 4, w * 3 // 4, w * 3 // 4)).resize((16, 16)).getdata())
        return sum(s * v / 255 + v * .6 for _, s, v in px) / len(px)
    except (ImportError, OSError):
        return 0


def tone(path):
    """표지의 대표 색 [색상 0-359, 채도 0-100, 색으로 듣기 칸 0-7 또는 -1(무채색)]."""
    try:
        from PIL import Image
        im = Image.open(path).convert('HSV').resize((40, 40))
    except (ImportError, OSError):
        return None
    bins, wt, tot = C.Counter(), C.Counter(), 0
    for h, s, v in im.getdata():
        w = (s / 255) * (v / 255)
        tot += w
        if s > 60 and v > 50:
            b = int(h / 256 * 24)
            bins[b] += w
            wt[b] += w * h / 256 * 360
    if not bins or tot / 1600 < .08:
        return [220, 6, -1]
    b, w = bins.most_common(1)[0]
    hue = round(wt[b] / w)
    cut = [(14, 0), (38, 1), (62, 2), (160, 3), (195, 4), (245, 5), (290, 6), (346, 7), (361, 0)]
    slot = next(i for lim, i in cut if hue < lim)
    return [hue, min(70, round(tot / 1600 * 130)), slot if w / tot > .18 and tot / 1600 > .1 else -1]


def base_catalog(ref):
    try:
        raw = subprocess.run(['git', 'show', f'{ref}:{CATALOG}'], cwd=ROOT, capture_output=True, check=True).stdout
        return raw
    except subprocess.CalledProcessError:
        return b''


LEWD = re.compile(r"\b(masturbat\w*|fuck\w*|porn\w*|cunts?|cocks?|puss(y|ies)|blow ?jobs?|orgasm\w*|rape[ds]?|sluts?|whores?)\b", re.I)


def build_new(tracks, base, day):
    """직전 카탈로그에 없던 곡. 늘어난 게 없으면 None(지난 소식을 그대로 둔다)."""
    old = {t['id'] for t in base}
    if not old:
        return None
    seen, fresh = set(), []
    for t in tracks:
        if t['id'] in old:
            continue
        fresh.append(t)
    if not fresh:
        return None
    fresh.sort(key=lambda t: -(t.get('pop') or 0))
    show = []
    for t in fresh:                       # 한 앨범·한 제목은 한 번만 보여 준다
        k = (ident(t) if t.get('album') else '') or re.sub(r'\W', '', t['title'].lower())
        if k in seen or not t.get('img') or SLUR.search(t['title']) or LEWD.search(t['title'] + ' ' + (t.get('album') or '')):
            continue
        seen.add(k)
        show.append(slim(t))
        if len(show) >= 48:
            break
    return {'date': day, 'count': len(fresh), 'genres': dict(C.Counter(t['genreKo'] for t in fresh).most_common()), 'tracks': show}


def merge_new(old, new):
    """하루에 두 번(아침 아이맥·저녁 GitHub) 모으므로 같은 날 묶음은 이어 붙인다."""
    if not old or old.get('date') != new['date']:
        return new
    ids, show = set(), []
    for t in new['tracks'] + old['tracks']:
        if t['id'] not in ids:
            ids.add(t['id'])
            show.append(t)
    return {'date': new['date'], 'count': old['count'] + new['count'],
            'genres': dict((C.Counter(old['genres']) + C.Counter(new['genres'])).most_common()), 'tracks': show[:48]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-fetch', action='store_true')
    ap.add_argument('--budget', type=int, default=600)
    ap.add_argument('--base', default='HEAD')
    a = ap.parse_args()
    raw = (ROOT / CATALOG).read_bytes()
    tracks = load(raw)
    down = set(json.loads((DATA / 'takedowns.json').read_text())) if (DATA / 'takedowns.json').exists() else set()
    tracks = [t for t in tracks if t['id'] not in down and t.get('stream')]
    byid = {t['id']: t for t in tracks}

    # 신곡 묶음이 먼저다 — 표지 받기가 실패하거나 Pillow 가 없는 기기(아이맥)에서도 갱신된다
    base = base_catalog(a.base)
    if base and base != raw:
        day = time.strftime('%Y-%m-%d', time.gmtime(time.time() + 9 * 3600))
        new = build_new(tracks, load(base), day)
        if new:
            new_p = DATA / 'new.json'
            new = merge_new(json.loads(new_p.read_text()) if new_p.exists() else None, new)
            new_p.write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')))
            print('신곡', new['count'], new['date'])
    try:
        import PIL  # noqa: F401
    except ImportError:
        print('Pillow 가 없어 홈 앨범·표지는 직전 결과를 그대로 둔다')
        return 0

    picks = json.loads((DATA / 'home_picks.json').read_text())
    cache_p = DATA / 'home_covers.json'
    covers = json.loads(cache_p.read_text()) if cache_p.exists() else {}
    skip = set(picks['skip'])

    groups = C.defaultdict(list)
    for t in tracks:
        k = ident(t)
        if k and k not in skip:
            groups[k].append(t)
    albums = {k: v for k, v in groups.items() if 4 <= len(v) <= 40 and not k.startswith('78_') and (v[0].get('year') or 9999) > 1930}
    top = lambda v: C.Counter(t['genreKo'] for t in v).most_common(1)[0][0]
    is_ai = lambda v: v[0].get('source_type') == 'ai'
    pop = lambda k: -max((t.get('pop') or 0) for t in albums[k])
    order = sorted(albums, key=pop)

    # ---- 후보: 갈래마다 (이름, 앨범 id 목록, 몇 장) — 표지가 확인된 순서대로 채운다
    want = []
    first = picks['albums']
    def cand(name, ok, n):
        mine = [k for k in first.get(name, []) if k in albums]
        want.append((name, mine + [k for k in order if k not in mine and ok(k)], n))
    cand('indie', lambda k: not is_ai(albums[k]) and top(albums[k]) not in GENRES['클래식'], 36)
    old_ai = [k for k in first.get('ai', []) if k in albums]
    old_ai += [k for k in order if is_ai(albums[k]) and k not in old_ai and albums[k][0].get('collector') != 'ai']
    new_ai, turn = [], C.Counter()               # 새로 받은 AI 앨범은 장르·음악가가 번갈아 나오게
    for k in order:
        if albums[k][0].get('collector') == 'ai':
            g, w = top(albums[k]), albums[k][0].get('artist')
            new_ai.append((turn[g] + turn[w], len(new_ai), k))
            turn[g] += 1
            turn[w] += 1
    new_ai = [k for _, _, k in sorted(new_ai)]
    want.append(('ai', [k for pair in it.zip_longest(old_ai, new_ai) for k in pair if k], 36))
    cand('classic', lambda k: top(albums[k]) in GENRES['클래식'], 24)
    for g, names in GENRES.items():
        cand('g:' + g, lambda k, names=names: top(albums[k]) in names, PER_GENRE)

    years = {}
    for y in range(1900, 1929):
        pin = [i for i in picks['years'].get(str(y), []) if i in byid]
        seen, out = set(), []
        pool = [byid[i] for i in pin] + sorted((t for t in tracks if t.get('year') == y and 60 <= (t.get('dur') or 0) <= 420 and 'gbia' in t['id']
                and ident(t) and not re.search(r'part|side|[?\[]|\d\d', t['title'], re.I) and len(t['title']) <= 34 and ident(t) not in skip
                and not SLUR.search(t['title'] + ' ' + t['id'].replace('-', ' '))), key=lambda t: -(t.get('pop') or 0))
        for t in pool:
            k = re.sub(r'\W', '', t['title'].lower())
            who = (t.get('artist') or '').split(' · ')[0]
            if k in seen or who in seen:
                continue
            seen |= {k, who}
            out.append(t)
            if len(out) >= PER_YEAR * 2:
                break
        years[y] = out

    big = set(picks['big'])
    t0 = time.time()
    fails = C.Counter()
    def path(k):
        return covers.get(k) if covers.get(k) not in (None, '', SPARE) else None

    def need(keys, n):
        """keys 앞에서부터 표지가 있는 것 n개를 고른다. 모르는 표지는 시간 안에서만 새로 받는다."""
        got, i = [], 0
        while len(got) < n and i < len(keys):
            batch = keys[i:i + 24]
            i += 24
            todo = [k for k in batch if k not in covers]
            if todo and not a.no_fetch and time.time() - t0 < a.budget:
                with cf.ThreadPoolExecutor(16) as ex:
                    fut = {ex.submit(fetch_cover, k, k in big): k for k in todo}
                    for f in cf.as_completed(fut):
                        try:
                            covers[fut[f]] = f.result()
                        except ImportError:
                            raise
                        except Exception as e:
                            fails[type(e).__name__] += 1
            got += [k for k in batch if covers.get(k)]
        return got[:n]

    def spread(keys):
        """같은 음악가 앨범은 셋까지만 앞에 두고 나머지는 뒤로 — 앨범 수백 장인 사람이 후보를 다 차지하지 않게."""
        n, front, back = C.Counter(), [], []
        for k in keys:
            w = albums[k][0].get('artist') or ''
            n[w] += 1
            (front if n[w] <= 3 else back).append(k)
        return front + back

    cats, used = {}, set()
    title_of = lambda k: (albums[k][0].get('album') or '').lower()
    for name, keys, n in want:
        got, who = [], C.Counter()
        for k in need(spread(keys), n * 2):
            w = C.Counter(t.get('artist') or '' for t in albums[k]).most_common(1)[0][0].lower()
            if who[w] >= (2 if name == 'ai' else 1) and k not in first.get(name, []):      # 한 사람 앨범이 줄을 뒤덮지 않게
                continue
            who[w] += 1
            got.append(k)
        cats[name] = got[:n]
        used |= set(cats[name])
    ylist = {}
    for y, ts in years.items():
        ok = need([ident(t) for t in ts], 6)          # 첫 곡은 레이블 색이 가장 또렷한 음반으로
        ok = {k: vivid(ROOT / path(k)) if path(k) else 0 for k in ok}
        ts.sort(key=lambda t: (t['id'] not in picks['years'].get(str(y), []), -ok.get(ident(t), -1)))
        ylist[str(y)] = [t['id'] for t in ts[:PER_YEAR]]

    out_tracks = {}
    for k in sorted(used):
        for t in sorted(albums[k], key=lambda t: (t.get('track') or 0, t['title'])):
            out_tracks[t['id']] = slim(t)
    for ids in ylist.values():
        for i in ids:
            out_tracks[i] = slim(byid[i])
    for g, names in GENRES.items():              # 앨범이 없는 장르(국악)는 대표 곡 하나로 둘러보기 타일을 채운다
        if not cats['g:' + g] and (t := next((t for t in tracks if t.get('genreKo') in names and (t.get('dur') or 0) >= 90), None)):
            out_tracks[t['id']] = slim(t)
    keep = used | {ident(byid[i]) for ids in ylist.values() for i in ids}
    for k in sorted(keep):                        # 예비로만 적어 둔 표지가 뽑혔으면 이제 받는다
        if covers.get(k) == SPARE:
            try:
                covers[k] = fetch_cover(k, k in big) if not a.no_fetch else SPARE
            except Exception as e:
                fails[type(e).__name__] += 1
    prev = json.loads((DATA / 'featured.json').read_text()).get('meta', {}) if (DATA / 'featured.json').exists() else {}
    home = {'meta': {k: prev.get(k) for k in ('updated', 'total')}, 'names': {k: v for k, v in picks['names'].items() if k in keep},
            'cats': cats, 'years': ylist, 'covers': {k: path(k) for k in sorted(keep) if path(k)}, 'tones': {k: v for k in sorted(used) if path(k) and (v := tone(ROOT / path(k)))},
            'heroes': picks['heroes'], 'tracks': list(out_tracks.values())}
    (DATA / 'home.json').write_text(json.dumps(home, ensure_ascii=False, separators=(',', ':')))
    cache_p.write_text(json.dumps(covers, ensure_ascii=False, indent=0, sort_keys=True))

    # 쓰이지 않는 표지 파일은 지우고 '표지 있음'만 적어 둔다 — 날마다 같은 표지를 다시 받지 않게 한다
    live = set(home['covers'].values())
    for f in POOL.glob('*.webp'):
        if f'assets/covers/pool/{f.name}' not in live:
            f.unlink()
    covers = {k: v if not v or v in live else SPARE for k, v in covers.items()}
    cache_p.write_text(json.dumps(covers, ensure_ascii=False, indent=0, sort_keys=True))

    print({k: len(v) for k, v in cats.items()}, '연도', len(ylist), '표지', len(home['covers']), '곡', len(out_tracks), '받기 실패', dict(fails))
    return 0


if __name__ == '__main__':
    sys.exit(main())
