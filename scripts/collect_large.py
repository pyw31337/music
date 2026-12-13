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
from datetime import datetime, timezone
import time
from collections import Counter
import re
import os
from package_catalog import package_catalog

FETCH_FAILURES = []
FETCH_SUCCESSES = 0

DATA_DIR = Path(__file__).parent.parent / "data"
CATALOG = Path(os.environ.get("LETS_MUSIC_SOURCE_CATALOG", DATA_DIR / "catalog.json"))
PUBLIC_CATALOG = DATA_DIR / "catalog.json.gz"
MAX_NEW_PER_RUN = 800
MOJIBAKE_MARKERS = ("Ã", "Â", "�")
SPOKEN_WORD_PATTERN = re.compile(
    r"\b(interviews?|podcasts?|talk\s+shows?|newscasts?|news\s+programs?|lectures?|speeches?|sermons?|"
    r"audiobooks?|audio\s+books?|documentaries|debates?|conferences?|storytelling|spoken\s+word|"
    r"radio\s+programs?)\b",
    re.IGNORECASE,
)
FILTERED_SPOKEN_WORDS = 0


def _as_text(value):
    """IA 메타는 같은 키가 리스트로 오는 경우가 있다(2026-12-13 수집 중단: 'list' object has no attribute 'lower')."""
    if isinstance(value, (list, tuple)):
        return " ".join(str(v) for v in value if v not in (None, ""))
    return "" if value is None else str(value)


def repair_mojibake_text(value):
    """Reverse only lossless UTF-8-as-Latin-1/CP1252 title corruption."""
    if not isinstance(value, str) or not any(marker in value for marker in MOJIBAKE_MARKERS):
        return value
    try:
        candidate = value.encode("latin-1").decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return value
    old_markers = sum(value.count(marker) for marker in MOJIBAKE_MARKERS)
    new_markers = sum(candidate.count(marker) for marker in MOJIBAKE_MARKERS)
    return candidate if new_markers < old_markers else value


def is_obvious_spoken_word(item):
    """Keep clear interviews/news/talks out of the music catalog."""
    fields = []
    for key in ("title", "subject", "creator"):
        value = item.get(key) or ""
        fields.extend(value if isinstance(value, list) else [value])
    return bool(SPOKEN_WORD_PATTERN.search(" ".join(str(value) for value in fields)))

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
    global FETCH_SUCCESSES
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "LetsMusicCollector/6.0"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            result = json.loads(r.read().decode("utf-8"))
            FETCH_SUCCESSES += 1
            return result
    except Exception as e:
        print(f"Fetch error: {e}")
        FETCH_FAILURES.append({"url": url, "error": str(e)})
        return None

def is_reusable_license(value):
    """Only admit audio with terms compatible with broad redistribution and adaptation."""
    if isinstance(value, list):
        return any(is_reusable_license(item) for item in value)
    license_url = str(value or "").strip()
    if not license_url:
        return False
    parsed = urllib.parse.urlparse(license_url)
    if parsed.hostname not in {"creativecommons.org", "www.creativecommons.org"}:
        return False
    path = parsed.path.lower().rstrip("/") + "/"
    return path.startswith((
        "/publicdomain/zero/",
        "/publicdomain/mark/",
        "/licenses/publicdomain/",
        "/licenses/by/",
        "/licenses/by-sa/",
    ))

def rights_record(license_url):
    """Describe the source-declared license; keep the recording at its source."""
    path = urllib.parse.urlparse(str(license_url or "")).path.lower()
    if "/publicdomain/zero/" in path:
        category = "cc0"
    elif "/publicdomain/mark/" in path:
        category = "public_domain_mark"
    elif "/licenses/publicdomain/" in path:
        category = "public_domain"
    elif "/licenses/by-sa/" in path:
        category = "cc_by_sa"
    elif "/licenses/by/" in path:
        category = "cc_by"
    else:
        category = "unknown"
    return {
        "status": "needs_review" if category == "unknown" else "source_declared",
        "category": category,
        "license_url": license_url or "",
        "source_page": "",
        "playback_mode": "source_stream" if category != "unknown" else "source_page",
        "audio_mirrored": False,
        "attribution_required": category in {"cc_by", "cc_by_sa"},
        "commercial_allowed_by_license": category in {"cc0", "public_domain", "public_domain_mark", "cc_by", "cc_by_sa"},
        "verified_by": "Internet Archive metadata licenseurl; verify item page before reuse",
    }

def search_ia(query: str, rows: int = 100, page: int = 1):
    params = {
        "q": query,
        "fl[]": ["identifier", "title", "creator", "date", "licenseurl", "mediatype", "subject", "language", "album", "track", "publisher"],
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
    text = f"{_as_text(title)} {_as_text(subject)} {_as_text(creator)}".lower()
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
    text = _as_text(title).lower()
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
    global FILTERED_SPOKEN_WORDS
    queries = [
        'mediatype:audio AND licenseurl:*publicdomain*',
        'collection:78rpm AND mediatype:audio AND licenseurl:*',
        'mediatype:audio AND (subject:classical OR subject:jazz OR subject:folk OR subject:blues) AND licenseurl:*publicdomain*',
        'mediatype:audio AND subject:"public domain"',
        'mediatype:audio AND (creator:beethoven OR creator:mozart OR creator:bach OR creator:chopin)',
        'mediatype:audio AND subject:opera',
        'mediatype:audio AND subject:"chamber music"',
    ]
    new_items = []
    per_query, extra_slots = divmod(MAX_NEW_PER_RUN, len(queries))
    for query_index, q in enumerate(queries):
        query_budget = per_query + (1 if query_index < extra_slots else 0)
        query_added = 0
        print(f"Query: {q[:60]}...")
        for p in range(1, 15):
            docs, _ = search_ia(q, rows=100, page=p)
            if not docs:
                break
            added = 0
            for d in docs:
                if len(new_items) >= MAX_NEW_PER_RUN:
                    return new_items
                if is_obvious_spoken_word(d):
                    FILTERED_SPOKEN_WORDS += 1
                    continue
                ident = d.get("identifier")
                if ident and is_reusable_license(d.get("licenseurl")) and f"ia-{ident}" not in existing_ids:
                    new_items.append(d)
                    existing_ids.add(f"ia-{ident}")
                    added += 1
                    query_added += 1
                    if query_added >= query_budget or len(new_items) >= MAX_NEW_PER_RUN:
                        break
            print(f"  page {p}: +{added} new (total new {len(new_items)})")
            time.sleep(0.3)
            if query_added >= query_budget or len(new_items) >= MAX_NEW_PER_RUN:
                break
    return new_items

def collect_openopus(existing_ids: set, limit: int):
    new_works = []
    if limit <= 0:
        return new_works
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
                        if len(new_works) >= limit:
                            return new_works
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
    if not CATALOG.is_file():
        raise FileNotFoundError(f"Authoritative raw catalog is missing: {CATALOG}; refusing to start an empty replacement")
    catalog, existing_works, existing_ids = load_existing()
    print(f"Existing works: {len(existing_works)}")

    print("=== 새로운 Internet Archive 항목 수집 ===")
    ia_new = collect_ia(existing_ids)
    print(f"New IA items: {len(ia_new)}")

    print("=== 새로운 Open Opus 항목 수집 ===")
    opus_new = collect_openopus(existing_ids, MAX_NEW_PER_RUN - len(ia_new))
    print(f"New Open Opus works: {len(opus_new)}")

    if FETCH_FAILURES and len(FETCH_FAILURES) >= 2 and not ia_new and not opus_new:
        raise RuntimeError(f"All source requests failed; refusing to report an empty successful collection ({len(FETCH_FAILURES)} failures)")

    new_works = []
    for item in ia_new:
        ident = item.get("identifier")
        license_value = item.get("licenseurl")
        license_url = next((url for url in license_value if is_reusable_license(url)), "") if isinstance(license_value, list) else license_value
        title = item.get("title") or ident
        title = _as_text(title) or ident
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
            "title_original": title,
            "title_ko": "",
            "translation": {"status": "missing", "source": "", "reviewed": False},
            "composer": "",
            "source_creator": creator,
            "composer_verified": False,
            "lyricist": "",
            "album": item.get("album", ""),
            "track_number": item.get("track", ""),
            "label": item.get("publisher", ""),
            "era": era,
            "era_ko": ERA_KO.get(era, era),
            "genre": genre,
            "genre_ko": GENRE_KO.get(genre, genre),
            "language": infer_language(title, subject, item.get("language")),
            "image": f"https://archive.org/services/img/{ident}",
            "description": f"Internet Archive. License: {license_url or 'see page'}",
            "description_ko": f"인터넷 아카이브 음원. 라이선스: {license_url or '원본 페이지 참고'}",
            "recordings": [{
                "title": title,
                "identifier": ident,
                "license": license_url or "See archive.org",
                "rights": {**rights_record(license_url), "source_page": f"https://archive.org/details/{ident}"},
                "source": "Internet Archive",
                "details": f"https://archive.org/details/{ident}"
            }],
            "added": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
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
    for work in all_works:
        work["title"] = repair_mojibake_text(work.get("title"))
        for recording in work.get("recordings") or []:
            if isinstance(recording, dict):
                recording["title"] = repair_mojibake_text(recording.get("title"))
    composers = Counter(w.get("composer") for w in all_works if w.get("composer") and w.get("composer_verified", True))
    top_composers = [
        {"name": name, "count": count, "epoch": "Various", "portrait": ""}
        for name, count in composers.most_common(60)
    ]

    catalog.update({
        "updated": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "source": "Internet Archive PD/CC + Open Opus (incremental)",
        "total_works": len(all_works),
        "total_composers": len(composers),
        "last_added": len(new_works),
        "last_collection": {
            "observed_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "added": len(new_works),
            "request_successes": FETCH_SUCCESSES,
            "request_failures": len(FETCH_FAILURES),
            "filtered_spoken_word": FILTERED_SPOKEN_WORDS,
            "failed_sources": sorted({urllib.parse.urlparse(item["url"]).hostname or "unknown" for item in FETCH_FAILURES}),
        },
        "note": "Incremental. Images via archive.org/services/img. Korean labels included.",
        "composers": top_composers,
        "works": all_works
    })

    CATALOG.parent.mkdir(parents=True, exist_ok=True)
    temp_path = CATALOG.with_suffix(".json.tmp")
    temp_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temp_path, CATALOG)
    packed_size = package_catalog(CATALOG, PUBLIC_CATALOG)
    print(f"Total works now: {len(all_works)} (+{len(new_works)} new)")
    print(f"Compressed public catalog: {packed_size:,} bytes")

if __name__ == "__main__":
    main()
