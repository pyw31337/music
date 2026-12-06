#!/usr/bin/env python3
"""
렛츠뮤직 누적 수집기 v6
- 앨범 이미지 추가 (IA services/img)
- 한글 라벨 (장르, 시대)
- 작곡가 정보 강화
"""

import json
import urllib.request
import urllib.parse
from pathlib import Path
from datetime import datetime
import time
from collections import Counter
import re

DATA_DIR = Path(__file__).parent.parent / "data"
CATALOG = DATA_DIR / "catalog.json"

GENRE_KO = {
    "Jazz": "재즈",
    "Blues": "블루스",
    "Folk": "포크",
    "Classical": "클래식",
    "78rpm / Historical": "78rpm / 역사 음원",
    "Korean": "한국 음악",
    "Indian Classical": "인도 전통 음악",
    "Electronic": "전자음악",
    "Other / Audio": "기타",
    "Orchestral": "관현악",
    "Keyboard": "키보드",
    "Chamber": "실내악",
    "Vocal": "성악",
    "Stage": "무대 음악",
}

ERA_KO = {
    "Baroque": "바로크",
    "Classical": "고전",
    "Romantic": "로만틱",
    "Early 20th Century": "20세기 초",
    "Modern": "현대",
    "Unknown": "미상",
    "Public Domain / Archive": "퍼블릭 도메인",
}

def fetch_json(url: str, timeout=40):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "LetsMusicCollector/6.0"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:
        print(f"Fetch error: {e}")
        return None

def search_ia(query: str, rows: int = 100, page: int = 1):
    params = {
        "q": query,
        "fl[]": ["identifier", "title", "creator", "date", "licenseurl", "mediatype", "subject", "language"],
        "rows": rows,
        "page": page,
        "output": "json"
    }
    url = "https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(params, doseq=True)
    data = fetch_json(url)
    if data and "response" in data:
        return data["response"].get("docs", []), data["response"].get("numFound", 0)
    return [], 0

def infer_genre(title, subject, creator):
    text = f"{title or ''} {subject or ''} {creator or ''}".lower()
    if any(k in text for k in ["jazz", "swing", "bebop", "dixieland"]):
        return "Jazz"
    if any(k in text for k in ["blues", "ragtime"]):
        return "Blues"
    if any(k in text for k in ["folk", "traditional", "ballad", "old time"]):
        return "Folk"
    if any(k in text for k in ["classical", "symphony", "sonata", "concerto", "opera", "beethoven", "mozart", "bach", "chopin", "vivaldi"]):
        return "Classical"
    if any(k in text for k in ["78rpm", "78 rpm", "cylinder"]):
        return "78rpm / Historical"
    if any(k in text for k in ["korean", "한국", "k-pop", "trot"]):
        return "Korean"
    if any(k in text for k in ["indian", "hindustani", "carnatic", "raga"]):
        return "Indian Classical"
    if any(k in text for k in ["electronic", "ambient", "experimental"]):
        return "Electronic"
    return "Other / Audio"

def infer_era(title, date_str):
    text = (title or "").lower()
    if date_str:
        m = re.search(r"(18|19|20)\d{2}", str(date_str))
        if m:
            year = int(m.group())
            if year < 1750: return "Baroque"
            if year < 1820: return "Classical"
            if year < 1900: return "Romantic"
            if year < 1950: return "Early 20th Century"
            return "Modern"
    if any(k in text for k in ["baroque", "bach", "handel", "vivaldi"]):
        return "Baroque"
    if any(k in text for k in ["classical", "mozart", "haydn", "beethoven"]):
        return "Classical"
    if any(k in text for k in ["romantic", "chopin", "liszt", "tchaikovsky"]):
        return "Romantic"
    return "Unknown"

def infer_language(title, subject, language):
    text = f"{title or ''} {subject or ''}".lower()
    if language and isinstance(language, str):
        return language
    if any(k in text for k in ["korean", "한국어", "hangul"]):
        return "Korean"
    if any(k in text for k in ["japanese", "일본어"]):
        return "Japanese"
    if any(k in text for k in ["chinese", "중국어"]):
        return "Chinese"
    if any(k in text for k in ["french", "français"]):
        return "French"
    if any(k in text for k in ["german", "deutsch"]):
        return "German"
    if any(k in text for k in ["italian", "italiano"]):
        return "Italian"
    if any(k in text for k in ["spanish", "español"]):
        return "Spanish"
    return "Unknown"

def collect_ia(existing_ids: set):
    queries = [
        'mediatype:audio AND licenseurl:*publicdomain*',
        'collection:78rpm AND mediatype:audio',
        'mediatype:audio AND (subject:classical OR subject:jazz OR subject:folk OR subject:blues) AND licenseurl:*publicdomain*',
        'mediatype:audio AND subject:"public domain"',
        'mediatype:audio AND collection:etree',
        'mediatype:audio AND (creator:beethoven OR creator:mozart OR creator:bach OR creator:chopin)',
        'mediatype:audio AND subject:opera',
        'mediatype:audio AND subject:"chamber music"',
    ]
    new_items = []
    for q in queries:
        print(f"Query: {q[:60]}...")
        for p in range(1, 15):
            docs, _ = search_ia(q, rows=100, page=p)
            if not docs:
                break
            added = 0
            for d in docs:
                ident = d.get("identifier")
                if ident and f"ia-{ident}" not in existing_ids:
                    new_items.append(d)
                    existing_ids.add(f"ia-{ident}")
                    added += 1
            print(f"  page {p}: +{added} new (total new {len(new_items)})")
            time.sleep(0.3)
            if len(new_items) > 5000:
                return new_items
    return new_items

def collect_openopus(existing_ids: set):
    new_works = []
    data = fetch_json("https://api.openopus.org/composer/list/pop.json")
    if data and "composers" in data:
        for c in data["composers"][:25]:
            cid = c.get("id")
            if not cid:
                continue
            wdata = fetch_json(f"https://api.openopus.org/work/list/composer/{cid}/genre/Popular.json")
            if wdata and "works" in wdata:
                for w in wdata["works"]:
                    wid = f"opus-{w.get('title','')[:40]}-{c.get('complete_name','')}"
                    if wid not in existing_ids:
                        new_works.append({
                            "id": wid,
                            "title": w.get("title"),
                            "composer": c.get("complete_name"),
                            "genre": w.get("genre"),
                            "source": "Open Opus"
                        })
                        existing_ids.add(wid)
            time.sleep(0.25)
    return new_works

def load_existing():
    if CATALOG.exists():
        try:
            data = json.loads(CATALOG.read_text(encoding="utf-8"))
            works = data.get("works", [])
            ids = {w.get("id") for w in works if w.get("id")}
            return data, works, ids
        except Exception as e:
            print(f"Load existing failed: {e}")
    return {}, [], set()

def main():
    DATA_DIR.mkdir(exist_ok=True)
    catalog, existing_works, existing_ids = load_existing()
    print(f"Existing works: {len(existing_works)}")

    print("=== 새로운 Internet Archive 항목 수집 ===")
    ia_new = collect_ia(existing_ids)
    print(f"New IA items: {len(ia_new)}")

    print("=== 새로운 Open Opus 항목 수집 ===")
    opus_new = collect_openopus(existing_ids)
    print(f"New Open Opus works: {len(opus_new)}")

    new_works = []
    for item in ia_new:
        ident = item.get("identifier")
        title = item.get("title") or ident
        creator = item.get("creator") or "Various"
        if isinstance(creator, list):
            creator = creator[0] if creator else "Various"
        subject = item.get("subject") or ""
        if isinstance(subject, list):
            subject = " ".join(subject)
        date_str = item.get("date") or ""

        genre = infer_genre(title, subject, creator)
        era = infer_era(title, date_str)

        new_works.append({
            "id": f"ia-{ident}",
            "title": title,
            "composer": creator,
            "lyricist": "",
            "era": era,
            "era_ko": ERA_KO.get(era, era),
            "genre": genre,
            "genre_ko": GENRE_KO.get(genre, genre),
            "language": infer_language(title, subject, item.get("language")),
            "image": f"https://archive.org/services/img/{ident}",
            "description": f"Internet Archive. License: {item.get('licenseurl', 'see page')}",
            "description_ko": f"인터넷 아카이브 음원. 저작권: {item.get('licenseurl', '상세 페이지 참고')}",
            "recordings": [{
                "title": title,
                "identifier": ident,
                "license": item.get("licenseurl") or "See archive.org",
                "source": "Internet Archive",
                "details": f"https://archive.org/details/{ident}"
            }],
            "added": datetime.utcnow().isoformat() + "Z"
        })

    for w in opus_new:
        genre = w.get("genre") or "Classical"
        new_works.append({
            "id": w["id"],
            "title": w["title"],
            "composer": w["composer"],
            "lyricist": "",
            "era": "Classical",
            "era_ko": "고전",
            "genre": genre,
            "genre_ko": GENRE_KO.get(genre, genre),
            "language": "Unknown",
            "image": "",
            "description": "Open Opus metadata",
            "description_ko": "Open Opus 메타데이터",
            "recordings": [],
            "added": datetime.utcnow().isoformat() + "Z"
        })

    all_works = existing_works + new_works
    composers = Counter(w.get("composer", "Various") for w in all_works)
    top_composers = [
        {"name": name, "count": count, "epoch": "Various", "portrait": ""}
        for name, count in composers.most_common(60)
    ]

    catalog.update({
        "updated": datetime.utcnow().isoformat() + "Z",
        "source": "Internet Archive PD/CC + Open Opus (incremental)",
        "total_works": len(all_works),
        "total_composers": len(composers),
        "last_added": len(new_works),
        "note": "Incremental. Images via archive.org/services/img. Korean labels included.",
        "composers": top_composers,
        "works": all_works
    })

    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Total works now: {len(all_works)} (+{len(new_works)} new)")

if __name__ == "__main__":
    main()
