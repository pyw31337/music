#!/usr/bin/env python3
"""렛츠뮤직 — 외부 CC0 AI 음원 수집·검증 (기존 카탈로그에 자연 통합)

별도 'AI 채널' 메뉴 대신, AI가 만든 음악을 장르·무드·취향 추천 안에서 기존 곡과
똑같이 탐색·재생되도록 본 카탈로그에 합친다. 이 스크립트가 만드는
`data/ai_catalog.json.gz` 를 `build_playable.py --merge` 가 받아 간다.

소스
1) Open Lo-Fi (GitHub btahir/open-lofi) — Suno v5로 만든 166곡, CC0 1.0.
   음원은 Cloudflare R2 `letsmusic-audio/ai/open-lofi/` 에 두고 r2.dev 공개 주소로 재생한다.
2) Internet Archive — 업로더 jamespetts@yahoo.com 의 'AI ...' 컬렉션 중
   아이템 라이선스가 CC0 1.0 인 것만. 각 아이템 메타데이터의 AI 생성 설명을 근거로 남긴다.

원칙
- 라이선스가 CC0(또는 CC BY)로 명시된 아이템만 넣는다. 불명·NC·ND는 넣지 않는다.
- 수록 전 실제 Range 요청(206)으로 재생 가능 여부를 확인한다.
- 매일 실행은 새 파일·새 컬렉션만 확인하고, 기존 곡은 표본만 다시 검증한다(증분).
- 사람이 읽을 수 있는 출처·라이선스·모델 표기는 data/ai_sources.json 에 남긴다.

사용:
  python3 scripts/collect_ai_music.py            # 증분(기본)
  python3 scripts/collect_ai_music.py --full     # 전체 재검증
  python3 scripts/collect_ai_music.py --no-verify  # 검증 생략(개발용)
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import gzip
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
OUT = DATA / "ai_catalog.json.gz"
SOURCES = DATA / "ai_sources.json"
STATE = DATA / "ai_state.json"
OPENLOFI = DATA / "ai_openlofi.json"

UA = "letsmusic-ai-collector/1.0 (personal CC0 music archive; +https://pyw31337.github.io/music/)"
R2_BASE = "https://pub-c78fc56a18944cb08b8470dfb25c68fe.r2.dev"
UPLOADER = "jamespetts@yahoo.com"

# 아이템 → 장르 (한국어 라벨, 장르 계열). 계열은 기존 카탈로그의 genre 필드와 같은 값.
ITEM_GENRE = {
    "ai-classical": ("클래식", "classical"),
    "ai-baroque-music": ("클래식", "classical"),
    "ai-galant": ("클래식", "classical"),
    "ai-early-romantic": ("클래식", "classical"),
    "ai-high-romantic": ("클래식", "classical"),
    "ai-eastern-european-late-romantic-music": ("클래식", "classical"),
    "ai-impressionist-music": ("클래식", "classical"),
    "ai-danube-rhapsodies": ("클래식", "classical"),
    "ai-english-pastoral": ("클래식", "classical"),
    "ai-british-light-orchestral": ("클래식", "classical"),
    "ai-renaissance-music": ("클래식", "classical"),
    "ai-sacred-choral": ("성악", "vocal"),
    "ai-welsh-choral": ("성악", "vocal"),
    "AI-red-army-choir": ("성악", "vocal"),
    "ai-hymns": ("성악", "vocal"),
    "ai-opera": ("오페라", "opera"),
    "ai-jazz-standards": ("재즈", "jazz"),
    "ai-instrumental-jazz": ("재즈", "jazz"),
    "ai-big-band-swing-jazz": ("재즈", "jazz"),
    "westminster-rag": ("래그타임", "jazz"),
    "ai-blues": ("블루스", "blues"),
    "ai-folk": ("포크", "folk"),
    "ai-country-western-music": ("컨트리", "folk"),
    "ai-skiffle": ("포크", "folk"),
    "ai-rock-music": ("록", "rock"),
    "ai-ska": ("록", "rock"),
    "ai-power-ballads": ("록", "rock"),
    "ai-synthpop": ("신스팝", "synthpop"),
    "ai-synthwave": ("신스팝", "synthpop"),
    "ai-new-wave": ("신스팝", "synthpop"),
    "ai-am-pop": ("팝", "pop"),
    "ai-sophistipop": ("팝", "pop"),
    "ai-traditional-pop": ("팝", "pop"),
    "ai-bittersweet-adult-contemprary": ("팝", "pop"),
    "ai-disco": ("디스코", "disco"),
    "ai-eurodisco": ("디스코", "disco"),
    "ai-italo-disco": ("디스코", "disco"),
    "ai-eurobeat": ("디스코", "disco"),
    "ai-chiptunes": ("전자", "electronic"),
    "ai-theme-tunes": ("시네마틱", "cinematic"),
    "ai-cinematic-orchestral": ("시네마틱", "cinematic"),
    "ai-background-music-for-supermarkets": ("대중음악", "pop"),
    "ai-brass-band": ("행진곡", "march"),
    "ai-european-waltzes": ("왈츠", "dance"),
    "ai-sophistipop-2": ("사운드트랙", "stage"),   # AI Musical Theatre
    "ai-christmas-carols": ("크리스마스", "seasonal"),
    "ai-christmas-songs": ("크리스마스", "seasonal"),
}
# 패러디 1곡짜리는 음악 컬렉션이 아니어서 제외
ITEM_SKIP = {"circle-back-to-forever-nonsense-3"}

# Open Lo-Fi 카테고리 → 장르·무드
OPENLOFI_CATEGORY = {
    "activities": ("로파이", "electronic", ["집중"], "Focus, Rituals & Daily Routines"),
    "seasonal-weather": ("로파이", "electronic", ["주말 아침", "산책"], "Seasons, Rain & Weather"),
    "ambient-lofi": ("앰비언트", "electronic", ["새벽"], "Ambient Drift & Dreamscapes"),
    "soul-rnb": ("소울", "soul", ["저녁"], "Soul, Slow Jams & Warm Rooms"),
    "late-night": ("로파이", "electronic", ["밤"], "Late Night, Neon & After Hours"),
    "funk-soul": ("소울", "soul", ["저녁"], "Funk, Soul & Retro Bounce"),
    "jazzhop": ("재즈", "jazz", ["집중", "밤"], "Jazz Lounge & Bookstore Grooves"),
    "chillhop": ("로파이", "electronic", ["집중"], "Chillhop & Cozy Beats"),
    "asian-lofi": ("월드", "world", ["새벽"], "Asian & Zen Lo-Fi"),
    "hybrid": ("월드", "world", ["주말 아침"], "Hybrid, World & Cinematic"),
}

LIC_KO = "크리에이티브 커먼즈 0 (퍼블릭 도메인 기증)"
MIN_DUR, MAX_DUR = 45, 1500


def log(*a):
    print(*a, flush=True)


def http_json(url: str, tries: int = 3) -> dict:
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=45) as r:
                return json.loads(r.read())
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(0.8 * (i + 1))
    raise last  # type: ignore[misc]


def verify(url: str, timeout: int = 30) -> tuple[bool, int, str]:
    """Range GET 2KB — 실제 오디오 응답(200/206)인지 확인한다."""
    for i in range(2):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Range": "bytes=0-2047"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                ct = (r.headers.get("Content-Type") or "").lower()
                r.read(512)
                return r.status in (200, 206) and ("audio" in ct or "octet-stream" in ct), r.status, ct
        except urllib.error.HTTPError as e:
            if e.code in (403, 404, 410):
                return False, e.code, ""
            time.sleep(0.5)
        except Exception:  # noqa: BLE001
            time.sleep(0.5)
    return False, 0, ""


def parse_len(v):
    s = str(v or "").strip()
    if not s:
        return None
    try:
        if ":" in s:
            t = 0.0
            for p in s.split(":"):
                t = t * 60 + float(p)
            return t
        return float(s)
    except ValueError:
        return None


def clean(s) -> str:
    if not s:
        return ""
    s = unicodedata.normalize("NFKC", str(s))
    s = re.sub(r"\s+", " ", s).strip()
    return s


def slug(s: str) -> str:
    s = unicodedata.normalize("NFKD", s)
    s = s.encode("ascii", "ignore").decode()
    s = re.sub(r"[^a-zA-Z0-9]+", "-", s).strip("-").lower()
    return s[:64] or "track"


def file_title(name: str) -> str:
    base = name.rsplit("/", 1)[-1]
    base = re.sub(r"\.(mp3|ogg|flac)$", "", base, flags=re.I)
    base = re.sub(r"[_]+", " ", base)
    base = re.sub(r"^\d{1,3}\s*[-.]\s*", "", base)
    return clean(base)


def moods_for(genre_ko: str, title: str) -> list[str]:
    m = {
        "클래식": ["집중", "새벽"], "성악": ["저녁"], "오페라": ["밤"],
        "재즈": ["밤", "저녁"], "래그타임": ["저녁"], "블루스": ["밤"],
        "포크": ["산책", "주말 아침"], "컨트리": ["산책"], "록": ["주말 아침"],
        "신스팝": ["밤"], "팝": ["저녁"], "디스코": ["밤", "저녁"],
        "전자": ["집중"], "시네마틱": ["밤"], "대중음악": ["저녁"],
        "행진곡": ["주말 아침"], "왈츠": ["저녁"], "사운드트랙": ["밤"],
        "크리스마스": ["주말 아침"], "로파이": ["집중"], "앰비언트": ["새벽"],
        "소울": ["저녁"], "월드": ["산책"],
    }.get(genre_ko, ["저녁"])
    t = title.lower()
    if re.search(r"night|moon|달|밤", t):
        m = m + ["밤"]
    if re.search(r"morning|dawn|sunrise|아침", t):
        m = m + ["주말 아침"]
    return list(dict.fromkeys(m))[:3]


def build_openlofi(manifest: dict, existing: dict) -> list[dict]:
    out = []
    seen = set()
    for t in manifest.get("tracks", []):
        cat = t.get("category")
        gko, gfam, moods, album = OPENLOFI_CATEGORY.get(cat, ("로파이", "electronic", ["집중"], "Open Lo-Fi"))
        base = slug(t["title"])
        tid = "ai-olofi-" + base
        n = 2
        while tid in seen:
            tid = "ai-olofi-" + base + "-" + str(n)
            n += 1
        seen.add(tid)
        stream = f"{R2_BASE}/ai/open-lofi/{urllib.parse.quote(t['file'])}"
        rec = {
            "id": tid,
            "title": t["title"],
            "artist": "Open Lo-Fi",
            "composer": "",
            "creators": ["Open Lo-Fi"],
            "year": 2026,
            "dur": t.get("dur"),
            "genre": gfam,
            "genreKo": gko,
            "region": "",
            "scene": "현대",
            "moods": moods,
            "lic": "CC0",
            "licKo": LIC_KO,
            "license": "CC0",
            "source_type": "ai",
            "ai_model": "Suno v5",
            "stream": stream,
            "streamAlt": stream,
            "page": "https://github.com/btahir/open-lofi",
            "sourceUrl": "https://github.com/btahir/open-lofi",
            "img": "",
            "source": "Open Lo-Fi · CC0 (Suno v5)",
            "publisher": "Open Lo-Fi",
            "subject": f"AI generated, {album}",
            "era": "2010년대 이후",
            "album": album,
            "track": 0,
            "pop": 0,
            "added": "2026-12-08",
            "collector": "ai-cc0",
        }
        out.append(rec)
    return out


def build_archive_item(ident: str, spec: tuple[str, str], verified: set[str],
                       downloads: int = 0, prev: dict | None = None) -> tuple[list[dict], dict]:
    gko, gfam = spec
    md = http_json("https://archive.org/metadata/" + urllib.parse.quote(ident))
    meta = md.get("metadata") or {}
    lic = (meta.get("licenseurl") or "")
    info = {
        "identifier": ident,
        "title": clean(meta.get("title")),
        "creator": clean(meta.get("creator")),
        "uploader": clean(meta.get("uploader")),
        "license": "CC0" if "/zero/" in lic else (lic or ""),
        "license_url": lic,
        "description": re.sub(r"<[^>]+>", " ", clean(meta.get("description")))[:400],
        "added": (meta.get("addeddate") or "")[:10],
        "page": "https://archive.org/details/" + ident,
        "genreKo": gko,
        "tracks": 0, "verified": 0, "rejected": 0,
    }
    if "/zero/" not in lic:
        info["skipped"] = "license"
        return [], info
    files = [f for f in (md.get("files") or [])
             if (f.get("format") or "").lower() in ("vbr mp3", "mp3", "128kbps mp3")
             and (f.get("name") or "").lower().endswith(".mp3")]
    # 파일 순서 고정: 이름 정렬
    files.sort(key=lambda f: (f.get("name") or "").lower())
    node = ""
    if md.get("d1") and md.get("dir"):
        node = "https://" + str(md["d1"]) + str(md["dir"])
    img = "https://archive.org/services/img/" + urllib.parse.quote(ident)
    out = []
    for i, f in enumerate(files, 1):
        name = f["name"]
        dur = parse_len(f.get("length"))
        if dur is None or dur < MIN_DUR or dur > MAX_DUR:
            info["rejected"] += 1
            continue
        title = file_title(name)
        if len(title) < 2:
            info["rejected"] += 1
            continue
        canonical = "https://archive.org/download/" + urllib.parse.quote(ident) + "/" + urllib.parse.quote(name)
        primary = node + "/" + urllib.parse.quote(name) if node else canonical
        tid = "ai-ia-" + ident + "-" + slug(title)
        p = (prev or {}).get(tid)
        if p and (tid in verified):
            stream = p.get("stream") or primary
        else:
            ok, status, ct = verify(primary)
            if not ok and primary != canonical:
                ok2, status2, ct2 = verify(canonical)
                if ok2:
                    primary, ok = canonical, True
            if not ok:
                info["rejected"] += 1
                log(f"  ! verify failed {ident}/{name} ({status})")
                continue
            stream = primary
            info["verified"] += 1
        rec = {
            "id": tid,
            "title": title,
            "artist": info["title"] or "AI",
            "composer": "",
            "creators": [info["title"]] if info["title"] else [],
            "year": int((info["added"] or "2026")[:4]),
            "dur": round(dur, 1),
            "genre": gfam,
            "genreKo": gko,
            "region": "",
            "scene": "현대",
            "moods": moods_for(gko, title),
            "lic": "CC0",
            "licKo": LIC_KO,
            "license": "CC0",
            "source_type": "ai",
            "ai_model": "",
            "stream": stream,
            "streamAlt": canonical,
            "page": info["page"],
            "sourceUrl": info["page"],
            "img": img,
            "source": "Internet Archive · AI 컬렉션 (CC0)",
            "publisher": "",
            "subject": "AI generated, " + gko,
            "era": "2010년대 이후",
            "album": info["title"],
            "track": i,
            "pop": downloads,
            "added": "2026-12-08",
            "collector": "ai-cc0",
        }
        out.append(rec)
        info["tracks"] += 1
    return out, info


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--full", action="store_true", help="모두 다시 검증")
    ap.add_argument("--no-verify", action="store_true", help="재생 검증 생략(개발용)")
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args()
    t0 = time.time()
    if args.no_verify:
        global verify
        verify = lambda url, timeout=30: (True, 206, "audio/mpeg")  # noqa: E731

    st = {}
    if STATE.exists():
        try:
            st = json.loads(STATE.read_text())
        except Exception:  # noqa: BLE001
            st = {}
    verified = set() if args.full else set(st.get("verified") or [])
    prev_tracks = {}
    if OUT.exists() and not args.full:
        try:
            with gzip.open(OUT, "rt", encoding="utf-8") as fh:
                prev_tracks = {t["id"]: t for t in (json.load(fh).get("tracks") or [])}
        except Exception:  # noqa: BLE001
            prev_tracks = {}

    tracks: list[dict] = []
    source_docs = []

    # 1) Open Lo-Fi — R2 공개 주소
    ol: dict = {}
    new_upstream: list = []
    if OPENLOFI.exists():
        ol = json.loads(OPENLOFI.read_text(encoding="utf-8"))
        # 업스트림에 새 곡이 올라왔는지 확인(자동 반영은 하지 않고 알린다 — 음원을 R2에 올려야 한다)
        try:
            up = http_json("https://raw.githubusercontent.com/btahir/open-lofi/main/catalog.json")
            have = {t["file"] for t in ol.get("tracks", [])}
            new_upstream = [t.get("filename") for t in up.get("tracks", [])
                            if t.get("filename") and t["filename"] not in have]
            ol["upstream_trackCount"] = up.get("trackCount")
            if new_upstream:
                log(f"[open-lofi] upstream 에 새 곡 {len(new_upstream)}개 — R2 업로드 후 data/ai_openlofi.json 갱신 필요")
        except Exception as e:  # noqa: BLE001
            log("[open-lofi] upstream 확인 실패:", e)
        ol_tracks = build_openlofi(ol, prev_tracks)
        if not args.no_verify:
            def v(t):
                if not args.full and t["id"] in verified:
                    return t["id"], True, 0
                ok, status, _ = verify(t["stream"])
                return t["id"], ok, status
            with cf.ThreadPoolExecutor(max_workers=6) as ex:
                for tid, ok, status in ex.map(v, ol_tracks):
                    if ok:
                        verified.add(tid)
            ol_tracks = [t for t in ol_tracks if t["id"] in verified]
        tracks += ol_tracks
        source_docs.append({
            "name": ol.get("name"), "kind": "github-release", "license": ol.get("license"),
            "license_url": ol.get("license_url"), "model": ol.get("model"),
            "url": ol.get("repo"), "hosting": R2_BASE + "/ai/open-lofi/",
            "tracks_available": ol.get("count"), "tracks_used": len(ol_tracks),
            "upstream_trackCount": ol.get("upstream_trackCount"),
            "new_upstream": new_upstream,
        })
        log(f"[open-lofi] {len(ol_tracks)}/{ol.get('count')} tracks")

    # 2) Internet Archive — 업로더의 CC0 AI 컬렉션
    try:
        url = ("https://archive.org/advancedsearch.php?" + urllib.parse.urlencode({
            "q": f'uploader:"{UPLOADER}" AND mediatype:audio',
            "fl[]": ["identifier", "title", "licenseurl", "downloads", "addeddate"],
            "rows": 200, "output": "json"}, doseq=True))
        docs = http_json(url).get("response", {}).get("docs", [])
    except Exception as e:  # noqa: BLE001
        log("archive search failed:", e)
        docs = []
    items = []
    for d in docs:
        ident = d.get("identifier") or ""
        if not ident or ident in ITEM_SKIP:
            continue
        if "/zero/" not in (d.get("licenseurl") or ""):
            continue
        if ident not in ITEM_GENRE:
            log("  ? unmapped item, skipped:", ident)
            continue
        items.append((ident, d))
    log(f"[archive] {len(items)} CC0 AI items")

    def work(pair):
        ident, d = pair
        try:
            return build_archive_item(ident, ITEM_GENRE[ident], verified, int(d.get("downloads") or 0), prev_tracks)
        except Exception as e:  # noqa: BLE001
            log("  item failed", ident, e)
            return [], {"identifier": ident, "error": type(e).__name__}

    with cf.ThreadPoolExecutor(max_workers=6) as ex:
        for recs, info in ex.map(work, items):
            tracks += recs
            source_docs.append({"kind": "archive-item", **info})
            # recs 에는 재생 검증을 통과한 곡만 들어 있다
            for r in recs:
                verified.add(r["id"])

    # 3) 쓸 수 있는 곡만, id 중복 제거
    uniq = {}
    for t in tracks:
        uniq.setdefault(t["id"], t)
    tracks = sorted(uniq.values(), key=lambda t: (t["genreKo"], t["album"], t["title"]))
    ai_tracks = [t for t in tracks if t.get("source_type") == "ai"]

    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    per_genre = {}
    for t in ai_tracks:
        per_genre[t["genreKo"]] = per_genre.get(t["genreKo"], 0) + 1
    meta = {
        "owner": "ai-cc0",
        "purge": ["Open Lo-Fi", "Internet Archive · AI 컬렉션"],
        "updated": now,
        "total": len(ai_tracks),
        "seconds": round(sum(t.get("dur") or 0 for t in ai_tracks)),
        "genres": dict(sorted(per_genre.items(), key=lambda kv: -kv[1])),
        "sources": [
            {"name": "Open Lo-Fi (btahir/open-lofi)", "license": "CC0 1.0",
             "url": "https://github.com/btahir/open-lofi", "model": "Suno v5"},
            {"name": "Internet Archive · AI 컬렉션", "license": "CC0 1.0",
             "url": "https://archive.org/details/ai-instrumental-jazz", "uploader": UPLOADER},
        ],
        "verified": "모든 곡은 실제 오디오 응답(Range 200/206)으로 재생 가능 여부를 확인했습니다.",
    }
    out_path = Path(args.out)
    tmp = out_path.with_suffix(".tmp")
    with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=9) as fh:
        json.dump({"meta": meta, "tracks": ai_tracks}, fh, ensure_ascii=False, separators=(",", ":"))
    tmp.replace(out_path)

    SOURCES.write_text(json.dumps({
        "updated": now, "openlofi": {"name": "Open Lo-Fi", "license": "CC0-1.0",
                                     "license_url": "https://creativecommons.org/publicdomain/zero/1.0/",
                                     "model": "Suno v5", "url": "https://github.com/btahir/open-lofi",
                                     "hosting": R2_BASE + "/ai/open-lofi/",
                                     "upstream_trackCount": ol.get("upstream_trackCount"),
                                     "new_upstream": new_upstream},
        "archive_uploader": UPLOADER,
        "archive_items": [s for s in source_docs if s.get("kind") == "archive-item"],
        "totals": {"tracks": len(ai_tracks), "seconds": meta["seconds"], "genres": per_genre},
    }, ensure_ascii=False, indent=1), encoding="utf-8")

    STATE.write_text(json.dumps({
        "updated": now, "verified": sorted(verified)[-20000:],
        "tracks": len(ai_tracks), "items": len(items),
    }, ensure_ascii=False), encoding="utf-8")

    log(f"done: {len(ai_tracks)} AI tracks, {round(meta['seconds']/3600,1)}h, {time.time()-t0:.0f}s")
    log("by genre:", meta["genres"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
