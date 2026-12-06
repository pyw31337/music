#!/usr/bin/env python3
"""
렛츠뮤직 대규모 수집기
- Internet Archive에서 PD/CC 오디오 대량 수집 (클래식, 재즈, 포크, 78rpm 등)
- Open Opus 인기 작품
- 여러 쿼리로 수천 항목 수집

실행: python3 scripts/collect_large.py
"""

import json
import urllib.request
import urllib.parse
from pathlib import Path
from datetime import datetime
import time

DATA_DIR = Path(__file__).parent.parent / "data"
CATALOG = DATA_DIR / "catalog.json"

def fetch_json(url: str, timeout=30):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "LetsMusicCollector/1.0"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:
        print(f"Fetch error: {e}")
        return None

def search_ia(query: str, rows: int = 100, page: int = 1):
    params = {
        "q": query,
        "fl[]": ["identifier", "title", "creator", "date", "licenseurl", "mediatype"],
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
        'mediatype:audio AND (subject:classical OR subject:jazz OR subject:folk) AND licenseurl:*publicdomain*',
        'mediatype:audio AND subject:"public domain"',
    ]
    all_items = []
    seen = set()
    for q in queries:
        print(f"Query: {q[:50]}...")
        for p in range(1, 6):
            docs, _ = search_ia(q, rows=100, page=p)
            if not docs:
                break
            for d in docs:
                ident = d.get("identifier")
                if ident and ident not in seen:
                    seen.add(ident)
                    all_items.append(d)
            time.sleep(0.4)
            if len(all_items) > 2500:
                return all_items
    return all_items

def main():
    DATA_DIR.mkdir(exist_ok=True)
    ia_items = collect_ia()
    works = []
    for item in ia_items[:2000]:
        ident = item.get("identifier")
        works.append({
            "id": f"ia-{ident}",
            "title": item.get("title") or ident,
            "composer": item.get("creator") or "Various",
            "era": "Public Domain / Archive",
            "genre": "Audio",
            "description": f"IA item. License: {item.get('licenseurl', 'see page')}",
            "recordings": [{
                "title": item.get("title") or ident,
                "url": f"https://archive.org/download/{ident}/{ident}.mp3",
                "identifier": ident,
                "license": item.get("licenseurl") or "See archive.org",
                "source": "Internet Archive",
                "details": f"https://archive.org/details/{ident}"
            }]
        })
    catalog = {
        "updated": datetime.utcnow().isoformat() + "Z",
        "source": "Internet Archive PD/CC large collection",
        "total_works": len(works),
        "note": "Best-effort streaming URLs. Some files may need details page.",
        "works": works
    }
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {len(works)} works")

if __name__ == "__main__":
    main()
