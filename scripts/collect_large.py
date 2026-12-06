#!/usr/bin/env python3
"""
렛츠뮤직 대규모 수집기 v2
- Internet Archive PD/CC 오디오 대량 수집 (클래식, 재즈, 포크, 78rpm, etree 등)
- Open Opus 인기 작품
- 작곡가 자동 추출
- 수천 항목 수집

실행: python3 scripts/collect_large.py
"""

import json
import urllib.request
import urllib.parse
from pathlib import Path
from datetime import datetime
import time
from collections import Counter

DATA_DIR = Path(__file__).parent.parent / "data"
CATALOG = DATA_DIR / "catalog.json"

def fetch_json(url: str, timeout=40):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "LetsMusicCollector/2.0"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:
        print(f"Fetch error: {e}")
        return None

def search_ia(query: str, rows: int = 100, page: int = 1):
    params = {
        "q": query,
        "fl[]": ["identifier", "title", "creator", "date", "licenseurl", "mediatype", "subject"],
        "rows": rows,
        "page": page,
        "output": "json"
    }
    url = "https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(params, doseq=True)
    data = fetch_json(url)
    if data and "response" in data:
        return data["response"].get("docs", []), data["response"].get("numFound", 0)
    return [], 0

def collect_ia():
    queries = [
        'mediatype:audio AND licenseurl:*publicdomain*',
        'collection:78rpm AND mediatype:audio',
        'mediatype:audio AND (subject:classical OR subject:jazz OR subject:folk OR subject:blues) AND licenseurl:*publicdomain*',
        'mediatype:audio AND subject:"public domain"',
        'mediatype:audio AND collection:etree',
        'mediatype:audio AND (creator:beethoven OR creator:mozart OR creator:bach OR creator:chopin)',
    ]
    all_items = []
    seen = set()
    for q in queries:
        print(f"Query: {q[:60]}...")
        for p in range(1, 8):  # more pages
            docs, total = search_ia(q, rows=100, page=p)
            if not docs:
                break
            added = 0
            for d in docs:
                ident = d.get("identifier")
                if ident and ident not in seen:
                    seen.add(ident)
                    all_items.append(d)
                    added += 1
            print(f"  page {p}: +{added} (unique total {len(all_items)})")
            time.sleep(0.35)
            if len(all_items) > 4000:
                return all_items
    return all_items

def collect_openopus():
    works = []
    data = fetch_json("https://api.openopus.org/composer/list/pop.json")
    if data and "composers" in data:
        for c in data["composers"][:20]:
            cid = c.get("id")
            if not cid:
                continue
            wdata = fetch_json(f"https://api.openopus.org/work/list/composer/{cid}/genre/Popular.json")
            if wdata and "works" in wdata:
                for w in wdata["works"]:
                    works.append({
                        "title": w.get("title"),
                        "composer": c.get("complete_name"),
                        "genre": w.get("genre"),
                        "source": "Open Opus"
                    })
            time.sleep(0.25)
    return works

def main():
    DATA_DIR.mkdir(exist_ok=True)
    print("=== Internet Archive 수집 ===")
    ia_items = collect_ia()
    print(f"IA items: {len(ia_items)}")

    print("=== Open Opus 수집 ===")
    opus_works = collect_openopus()
    print(f"Open Opus works: {len(opus_works)}")

    works = []
    composers = Counter()

    for item in ia_items[:3500]:
        ident = item.get("identifier")
        creator = item.get("creator") or "Various"
        if isinstance(creator, list):
            creator = creator[0] if creator else "Various"
        composers[creator] += 1
        works.append({
            "id": f"ia-{ident}",
            "title": item.get("title") or ident,
            "composer": creator,
            "era": "Public Domain / Archive",
            "genre": "Audio",
            "description": f"Internet Archive. License: {item.get('licenseurl', 'see page')}",
            "recordings": [{
                "title": item.get("title") or ident,
                "url": f"https://archive.org/download/{ident}/{ident}.mp3",
                "identifier": ident,
                "license": item.get("licenseurl") or "See archive.org",
                "source": "Internet Archive",
                "details": f"https://archive.org/details/{ident}"
            }]
        })

    for w in opus_works:
        composers[w["composer"]] += 1
        works.append({
            "id": f"opus-{len(works)}",
            "title": w["title"],
            "composer": w["composer"],
            "era": "Classical",
            "genre": w.get("genre") or "Classical",
            "description": "Open Opus metadata",
            "recordings": []
        })

    # 작곡가 목록 (상위 50)
    top_composers = [
        {"name": name, "count": count, "epoch": "Various", "portrait": ""}
        for name, count in composers.most_common(50)
    ]

    catalog = {
        "updated": datetime.utcnow().isoformat() + "Z",
        "source": "Internet Archive PD/CC + Open Opus",
        "total_works": len(works),
        "total_composers": len(composers),
        "note": "Best-effort streaming URLs. Some may require details page.",
        "composers": top_composers,
        "works": works
    }

    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {len(works)} works, {len(composers)} unique composers")

if __name__ == "__main__":
    main()
