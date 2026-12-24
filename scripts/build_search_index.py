#!/usr/bin/env python3
"""렛츠뮤직 공용 검색 색인(search-index.json) 생성.

상단 헤더의 공용 검색 창(lets-auth.js)이 읽는 search-index.json 을 재생 카탈로그에서
매번 새로 만든다. 외부 lets 저장소 경로에 의존하지 않고 iMac 의 auto_collect.sh 가
수집 직후 매일 실행한다.

형식(t/d/u/k)은 lets/scripts/build-search-index.py 의 music() 과 같다.
"""
import gzip
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = ROOT / "search-index.json"
KST = timezone(timedelta(hours=9))
CAP = 150000  # 서비스당 상한 (2026-12-24 AI 음악 포함 약 8만 곡 전량 수록)

KO = {'Chopin': '쇼팽', 'Beethoven': '베토벤', 'Rachmaninoff': '라흐마니노프', 'Verdi': '베르디',
      'Puccini': '푸치니', 'Mozart': '모차르트', 'Bach': '바흐', 'Debussy': '드뷔시', 'Schubert': '슈베르트',
      'Tchaikovsky': '차이콥스키', 'Brahms': '브람스', 'Liszt': '리스트', 'Handel': '헨델', 'Gounod': '구노',
      'Stokowski': '스토코프스키', 'Irving Berlin': '어빙 벌린', 'W.C. Handy': '핸디'}


def load(path):
    if str(path).endswith('.gz'):
        with gzip.open(path, 'rt', encoding='utf-8') as f:
            return json.load(f)
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def ko_of(name):
    return next((v for k, v in KO.items() if k.lower() in (name or '').lower()), '')


def main():
    d = load(DATA / "playable_catalog.json.gz")
    tracks = d.get("tracks", [])
    ko = {}
    try:
        ko = load(DATA / "curation.json").get("tracks") or {}
    except Exception:
        pass
    seen = set()
    items = []
    for t in tracks:
        c = ko.get(t.get("id")) or {}
        who = c.get("composerKo") or t.get("composer") or t.get("artist") or ""
        meta = ' · '.join(x for x in [who, str(t.get("year") or ""), t.get("genreKo") or ""] if x)
        kk = ' '.join(x for x in [t.get("composer") or "", c.get("composerKo") or ko_of(t.get("composer")),
                                  c.get("titleKo") or "", c.get("instr") or ""] if x)
        title = c.get("titleKo") or t.get("title")
        uid = "player.html?id=" + str(t.get("id"))
        key = (title, uid)
        if not title or not t.get("id") or key in seen:
            continue
        seen.add(key)
        row = {'t': str(title)[:120], 'u': uid}
        if meta:
            row['d'] = str(meta)[:160]
        if kk:
            row['k'] = str(kk)[:160]
        items.append(row)
        if len(items) >= CAP:
            break
    today = datetime.now(KST).strftime('%Y-%m-%d')
    doc = {'app': 'music', 'label': '곡', 'updated': today,
           'count': (d.get('meta') or {}).get('total') or len(tracks), 'items': items}
    tmp = OUT.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(doc, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    tmp.replace(OUT)
    print(f"search-index.json: {len(items)} items (count {doc['count']}) -> {OUT}")


if __name__ == '__main__':
    main()
