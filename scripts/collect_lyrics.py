#!/usr/bin/env python3
"""가사 수집기: LRCLIB에서 곡별 가사(동기/일반)를 적극적으로 수집한다.

- 카탈로그(data/catalog.json.gz)의 곡 중 가사가 없는 곡을 우선순위로 조회한다.
- 정확 조회(/api/get) 실패 시 검색(/api/search)으로 제목·아티스트 유사도를 검증해 채택한다.
- 결과는 data/lyrics.json.gz, 조회 이력은 data/lyrics-state.json 에 누적한다.
- 네트워크 오류로 수집 빌드를 실패시키지 않는다(항상 0으로 종료).
"""
import gzip, json, os, re, sys, time, unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from difflib import SequenceMatcher
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / 'data' / 'playable_catalog.json.gz'
OUT = ROOT / 'data' / 'lyrics.json.gz'
STATE = ROOT / 'data' / 'lyrics-state.json'
LIMIT = int(os.environ.get('LYRICS_LIMIT', '1500'))
WORKERS = int(os.environ.get('LYRICS_WORKERS', '8'))
RETRY_DAYS = int(os.environ.get('LYRICS_RETRY_DAYS', '21'))
UA = 'letsmusic-lyrics/1.0 (+https://pyw31337.github.io/music/)'
VOCAL = ('pop','rock','가요','트로트','재즈','jazz','블루스','blues','포크','folk','찬송','hymn','오페라','opera','뮤지컬','musical','소울','soul','알앤비','r&b','힙합','hip','발라드','ballad','샹송','chanson','칸초네','아리아','aria','합창','choral','성악','vocal','노래','song')
INSTRUMENTAL = ('연주','instrumental','피아노 독주','교향곡','symphony','협주곡','concerto','소나타','sonata','전주곡','prelude','녹턴','nocturne','왈츠','waltz')

def load_json_gz(path, default):
    try:
        with gzip.open(path, 'rt', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return default

def save_json_gz(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + '.tmp')
    with gzip.open(tmp, 'wt', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    tmp.replace(path)

def norm(s):
    s = unicodedata.normalize('NFKC', str(s or '')).lower()
    s = re.sub(r'\([^)]*\)|\[[^]]*\]', ' ', s)
    s = re.sub(r'feat\.?|featuring|remaster(ed)?|live|official|audio|video|lyrics?|가사', ' ', s)
    return re.sub(r'[^0-9a-z가-힣]+', ' ', s).strip()

def clean_title(s):
    s = re.sub(r'\s*[\(\[][^)\]]*[\)\]]\s*', ' ', str(s or ''))
    s = re.split(r'\s[-–—]\s', s)[0]
    return re.sub(r'\s+', ' ', s).strip()

def clean_artist(s):
    s = re.split(r'[,/&]|\bfeat\.?\b|\bfeaturing\b|\bwith\b', str(s or ''), flags=re.I)[0]
    return re.sub(r'\s+', ' ', s).strip()

def api(path, params):
    url = 'https://lrclib.net/api/' + path + '?' + urlencode(params)
    req = Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
    for attempt in range(3):
        try:
            with urlopen(req, timeout=20) as r:
                return json.loads(r.read().decode('utf-8', 'replace'))
        except HTTPError as e:
            if e.code == 404:
                return None
            if e.code in (429, 500, 502, 503) and attempt < 2:
                time.sleep(2 * (attempt + 1)); continue
            return None
        except (URLError, TimeoutError, ValueError):
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1)); continue
            return None
    return None

def entry_from(hit):
    if not hit or hit.get('instrumental'):
        return None
    plain = (hit.get('plainLyrics') or '').strip()
    synced = (hit.get('syncedLyrics') or '').strip()
    if not plain and not synced:
        return None
    if len(plain) > 20000:
        plain = plain[:20000]
    return {'plain': plain, 'synced': synced, 'artist': hit.get('artistName') or '',
            'title': hit.get('trackName') or '', 'album': hit.get('albumName') or '',
            'source': 'LRCLIB', 'sourceId': hit.get('id')}

def fetch(track):
    title, artist = clean_title(track.get('title')), clean_artist(track.get('artist'))
    if not title or not artist:
        return track['id'], None
    dur = track.get('duration') or track.get('dur') or track.get('length')
    params = {'track_name': title, 'artist_name': artist}
    album = track.get('album')
    if album:
        params['album_name'] = clean_title(album)
    if dur:
        try:
            params['duration'] = int(float(dur))
        except (TypeError, ValueError):
            pass
    got = entry_from(api('get', params))
    if got:
        return track['id'], got
    hits = api('search', {'track_name': title, 'artist_name': artist}) or []
    if not hits:
        hits = api('search', {'q': artist + ' ' + title}) or []
    best, best_score = None, 0.0
    nt, na = norm(title), norm(artist)
    for hit in hits[:20]:
        e = entry_from(hit)
        if not e:
            continue
        score = (SequenceMatcher(None, nt, norm(hit.get('trackName'))).ratio() * 0.65
                 + SequenceMatcher(None, na, norm(hit.get('artistName'))).ratio() * 0.35)
        if dur and hit.get('duration'):
            try:
                if abs(float(hit['duration']) - float(dur)) <= 8:
                    score += 0.08
            except (TypeError, ValueError):
                pass
        if score > best_score:
            best, best_score = e, score
    return track['id'], (best if best_score >= 0.72 else None)

def priority(track):
    text = ' '.join(str(track.get(k) or '') for k in ('genre', 'category', 'title', 'tags')).lower()
    score = 0
    if track.get('featured') or track.get('editorPick'):
        score += 50
    if any(v in text for v in VOCAL):
        score += 30
    if any(v in text for v in INSTRUMENTAL):
        score -= 25
    try:
        score += min(20, max(0, (int(track.get('year') or 0) - 1900) // 6))
    except (TypeError, ValueError):
        pass
    score += min(15, int(track.get('plays') or track.get('playCount') or 0) // 100)
    return -score

def main():
    catalog = load_json_gz(CATALOG, {})
    tracks = catalog.get('tracks') if isinstance(catalog, dict) else catalog
    if not tracks:
        print('lyrics: catalog empty, skip'); return 0
    data = load_json_gz(OUT, {'tracks': {}})
    have = data.get('tracks') or {}
    state = {}
    if STATE.exists():
        try:
            state = json.loads(STATE.read_text(encoding='utf-8'))
        except Exception:
            state = {}
    checked = state.get('checked') or {}
    now = int(time.time())
    todo = []
    for t in tracks:
        tid = t.get('id')
        if not tid or tid in have or t.get('lyrics'):
            continue
        last = checked.get(tid, 0)
        if last and now - last < RETRY_DAYS * 86400:
            continue
        todo.append(t)
    todo.sort(key=priority)
    todo = todo[:LIMIT]
    print(f'lyrics: catalog={len(tracks)} have={len(have)} todo={len(todo)}')
    found = 0
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        futures = [pool.submit(fetch, t) for t in todo]
        for fut in as_completed(futures):
            try:
                tid, entry = fut.result()
            except Exception as e:
                print('lyrics: fetch error', e); continue
            checked[tid] = now
            if entry:
                have[tid] = entry; found += 1
    # 카탈로그에서 사라진 곡 정리
    ids = {t.get('id') for t in tracks}
    have = {k: v for k, v in have.items() if k in ids}
    checked = {k: v for k, v in checked.items() if k in ids}
    save_json_gz(OUT, {'generated': now, 'source': 'LRCLIB', 'count': len(have), 'tracks': have})
    STATE.parent.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps({'checked': checked}, ensure_ascii=False), encoding='utf-8')
    print(f'lyrics: found={found} total={len(have)} coverage={len(have)}/{len(tracks)}')
    return 0

if __name__ == '__main__':
    sys.exit(main())
