#!/usr/bin/env python3
"""현대음악·국내 음악 수집 — 로열티프리 라이브러리와 한국 아티스트 앨범.

- Kevin MacLeod 공개 음악(CC0 · CC BY)을 폴더(앨범)별로 장르에 매핑해 모은다.
- 국내 아티스트의 CC0/CC BY 앨범(가리온, 거리의 시인들, 파란노을, Huremic)을 모은다.
- 모든 곡은 archive.org 메타데이터의 실제 파일 주소로 Range 요청을 보내 재생 가능(오디오 응답)을 확인한 뒤에만 남긴다.
- 결과: data/modern_catalog.json.gz  (build_playable.py --merge 로 본 카탈로그에 합친다)
"""
from __future__ import annotations

import gzip
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_playable as bp  # noqa: E402

DATA = Path(__file__).resolve().parent.parent / "data"
OUT = DATA / "modern_catalog.json.gz"
UA = bp.UA

# ------------------------------------------------------------------ 라이브러리
# (identifier, 최대 곡 수, 폴더당 최대 곡 수, 폴더→장르 규칙)
LIBRARIES = [
    {
        "ident": "parannoul-to-see-the-next-part-of-the-dream-04-white-ceiling",
        "label": "Internet Archive · 파란노을 (Parannoul)",
        "artist": "파란노을 (Parannoul)",
        "genre": "슈게이즈", "region": "KR", "scene": "현대",
        "album": "To See the Next Part of the Dream", "year": 2021, "cover": True,
        "note": "파란노을이 2021년에 공개한 앨범. 포스트록·슈게이즈의 기타 노이즈와 한국어 보컬이 겹치는 사운드로, 해외에서 먼저 이름을 얻은 국내 인디 씬의 대표작입니다.",
        "per_folder": 0, "limit": 20,
    },
    {
        "ident": "huremic-seeking-darkness",
        "label": "Internet Archive · Huremic",
        "artist": "Huremic",
        "genre": "실험", "region": "KR", "scene": "현대",
        "album": "Seeking Darkness", "year": 2025, "cover": True,
        "note": "국악기와 노이즈 기타를 겹쳐 놓은 Huremic의 2025년 작. 한 대목이 10분을 넘나들며 천천히 형태를 바꿉니다.",
        "per_folder": 0, "limit": 10,
    },
    {
        "ident": "Garion-2",
        "label": "Internet Archive · 가리온",
        "artist": "가리온 (Garion)",
        "genre": "한국 힙합", "region": "KR", "scene": "현대",
        "album": "Garion 2", "year": 2010, "cover": True,
        "note": "MC 메타와 나찰의 2010년 정규 2집. 한국어 리듬과 전통적 서사가 맞물리는 국내 힙합의 기준점으로 꼽히는 앨범입니다.",
        "per_folder": 0, "limit": 20,
    },
    {
        "ident": "street-poets",
        "label": "Internet Archive · 거리의 시인들",
        "artist": "거리의 시인들 (Street Poets)",
        "genre": "한국 록", "region": "KR", "scene": "현대",
        "album": "Street Poets", "year": 1999, "cover": True,
        "note": "1999년에 나온 거리의 시인들 1집. 록 밴드의 기타와 한국어 가사가 거친 질감으로 남아 있는 앨범입니다.",
        "per_folder": 0, "limit": 22,
    },
    {
        "ident": "musopen-chopin",
        "label": "Musopen · 쇼팽 전집 (CC0)",
        "artist": "Musopen",
        "composer": "Frédéric Chopin",
        "genre": "클래식", "region": "", "scene": "",
        "album": "The Complete Chopin Collection", "year": None, "cover": "assets/covers/chopin.svg",
        "era": "현대",
        "note": "퍼블릭 도메인으로 공개된 Musopen의 쇼팽 전집 녹음. 녹턴·발라드·연습곡·마주르카까지, 쇼팽의 피아노 작품을 한자리에서 듣습니다.",
        "per_folder": 0, "limit": 110,
    },
    {
        "ident": "KevinMacLeod",
        "label": "Kevin MacLeod · 로열티프리 (CC0)",
        "artist": "Kevin MacLeod",
        "genre": "", "region": "", "scene": "현대",
        "album": "", "year": None, "cover": False,
        "note": "",
        "per_folder": 9, "limit": 220,
    },
    {
        "ident": "KevinMacLeod_2019-04_Discography",
        "label": "Kevin MacLeod · 로열티프리 (CC BY)",
        "artist": "Kevin MacLeod",
        "genre": "", "region": "", "scene": "현대",
        "album": "", "year": None, "cover": False,
        "note": "",
        "per_folder": 6, "limit": 300,
    },
]

# 폴더·앨범 이름 → (장르, 무드) 매핑. 위에서부터 먼저 맞는 규칙을 쓴다.
FOLDER_RULES = [
    (r"(ambient|calming|ethereal|healing|tranquil|meditation|mesmerize|dream catcher|ever mindful|garden music|magic scout|touching moments)", "앰비언트"),
    (r"(famous classics|video classica|brandenburg|concerto|suite|sonata)", "클래식"),
    (r"(action|primal|final battle|impact|darkness|dark world|ghost|horror|ossuary|descent|haunting|shadowland|tenebrous|silent film|film noire|danse macabre|destruction|mystery|madness|psycho|vicious|falcon banner|atlantean|netherworld|supernatural)", "시네마틱"),
    (r"(electronic|laser|miami|disco|techno|trance|dance)", "일렉트로닉"),
    (r"(jazz|groovy|rollin)", "재즈"),
    (r"(piano|bitter suite|virtutes|romance|sadness|mad pianist)", "네오클래시컬"),
    (r"(world|vadodara|thatched|continent|latinesque|reggae|polka|christmas|holiday|african|latin)", "월드"),
    (r"(rock|happyrock|take the lead|spring chicken|exhilarate|reunited)", "록"),
    (r"(experimental|oddities|cephalopod|ferret|sheep|utility|royalty free)", "실험"),
]

GENRE_NOTE = {
    "앰비언트": "케이빈 맥클라우드가 공개한 앰비언트·명상 음악. 잔잔한 화음이 길게 이어져 작업과 독서의 배경이 됩니다.",
    "시네마틱": "영상에 얹히도록 만든 시네마틱 스코어. 짧은 동기와 넓은 현악이 장면을 밀어 올립니다.",
    "일렉트로닉": "신시사이저와 리듬 머신으로 만든 전자 음악. 2000년대 이후 넷 공동체에서 퍼진 로열티프리 사운드입니다.",
    "재즈": "재즈의 어법을 빌려 만든 로열티프리 곡. 작은 앙상블의 즉흥을 연상시키는 편곡입니다.",
    "네오클래시컬": "피아노와 현악 중심의 현대 클래식. 짧은 선율이 반복되며 서서히 감정을 쌓습니다.",
    "월드": "각 지역의 리듬과 선법을 빌려온 월드 뮤직. 타악기와 관악의 색이 뚜렷합니다.",
    "록": "기타와 드럼이 앞에 선 록 트랙. 로열티프리 라이브러리 안에서도 가장 몸이 반응하는 축입니다.",
    "실험": "장르의 문법을 일부러 비틀어 만든 실험적인 트랙. 소리의 질감 자체를 듣는 음악입니다.",
}


def log(*a):
    print(*a, flush=True)


def genre_for_folder(folder: str, fallback: str = "실험") -> str:
    low = (folder or "").lower()
    for rx, genre in FOLDER_RULES:
        if re.search(rx, low):
            return genre
    return fallback


def parse_len(v):
    return bp.parse_len(v)


def cover_ok(ident: str) -> str:
    return "https://archive.org/services/img/" + urllib.parse.quote(ident)


def fetch_meta(ident: str) -> dict:
    return json.loads(bp.http_get("https://archive.org/metadata/" + urllib.parse.quote(ident), timeout=60, tries=2))


def record_for(meta: dict, f: dict, idx: int, album_name: str, folder: str, lib: dict,
               lic: tuple[str, str], node_base: str) -> dict | None:
    dur = parse_len(f.get("length"))
    if dur is None or dur < 40 or dur > 1800:
        return None
    ident = meta["metadata"]["identifier"]
    name = f["name"]
    canonical = bp.stream_url(ident, name)
    primary = node_base + "/" + urllib.parse.quote(name) if node_base else canonical
    ok, status, ct = bp.http_ok(primary)
    if not ok and primary != canonical:
        ok, status, ct = bp.http_ok(canonical)
        if ok:
            primary = canonical
    if not ok:
        return None
    raw_title = bp.clean(f.get("title") or name.rsplit("/", 1)[-1].rsplit(".", 1)[0])
    raw_title = re.sub(r"^\d{1,3}\s*[-.]\s*", "", raw_title)
    raw_title = re.sub(r"^Kevin MacLeod\s*-\s*\d{1,3}\s*-\s*", "", raw_title, flags=re.I).strip()
    genre = lib.get("genre") or genre_for_folder(folder)
    title = raw_title or f"{album_name} · {idx + 1}"
    rec = {
        "id": f"ia-{ident}-{idx + 1}",
        "title": title,
        "artist": lib.get("artist") or bp.clean(meta.get("metadata", {}).get("creator") or ""),
        "composer": lib.get("composer", ""),
        "creators": [lib.get("artist")] if lib.get("artist") else [],
        "year": lib.get("year"),
        "dur": round(dur, 1),
        "genre": genre,
        "genreKo": genre,
        "region": lib.get("region", ""),
        "scene": lib.get("scene", "현대"),
        "moods": bp.mood_of(genre, title, lib.get("year")),
        "lic": lic[0],
        "licKo": lic[1],
        "stream": primary,
        "streamAlt": canonical,
        "page": "https://archive.org/details/" + ident,
        "img": (lib["cover"] if isinstance(lib.get("cover"), str) else cover_ok(ident)) if lib.get("cover") else "",
        "source": lib["label"],
        "publisher": "Internet Archive",
        "subject": bp.clean(folder or album_name),
        "era": lib.get("era") or ("현대" if not lib.get("year") else bp.era_of(lib.get("year"))),
        "album": album_name,
        "track": idx + 1,
        "pop": int(f.get("downloads") or 0),
        "added": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "verified": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "note": lib.get("note") or GENRE_NOTE.get(genre, ""),
        "collector": "modern",
    }
    # 국립국악원처럼 CORS 헤더가 없는 곳은 플레이어가 crossOrigin 없이 불러오게 표시
    if lib.get("noCors"):
        rec["cors"] = False
    return rec


def collect_library(lib: dict) -> list[dict]:
    log(f"[{lib['ident']}] {lib['label']}")
    try:
        meta = fetch_meta(lib["ident"])
    except Exception as e:  # noqa: BLE001
        log("  metadata failed", e)
        return []
    md = meta.get("metadata") or {}
    lic = bp.license_of(md, "license-field", None)
    if not lic:
        log("  license rejected:", md.get("licenseurl"))
        return []
    node_base = ""
    if meta.get("d1") and meta.get("dir"):
        node_base = "https://" + str(meta["d1"]) + str(meta["dir"])
    audio = [f for f in meta.get("files", []) if (f.get("format") or "") in bp.STREAM_FORMATS
             and (f.get("name") or "").lower().endswith((".mp3", ".ogg", ".flac"))]
    # mp3 우선, 같은 제목의 다른 포맷은 하나만
    audio.sort(key=lambda f: (0 if "mp3" in (f.get("format") or "").lower() else 1, f.get("name") or ""))
    uniq, seen = [], set()
    for f in audio:
        key = re.sub(r"\W+", "", (f.get("title") or f.get("name") or "").lower())
        if key in seen:
            continue
        seen.add(key)
        uniq.append(f)

    # 폴더별 상한을 먼저 적용해 후보를 고르고, 재생 확인은 병렬로 한다
    cand, per_folder = [], {}
    for i, f in enumerate(uniq):
        parts = (f.get("name") or "").split("/")
        folder = parts[1] if len(parts) >= 3 else (parts[0] if len(parts) == 2 else "")
        if lib.get("per_folder") and per_folder.get(folder, 0) >= lib["per_folder"]:
            continue
        per_folder[folder] = per_folder.get(folder, 0) + 1
        album_name = (lib.get("album") or folder or md.get("title") or "").strip()
        cand.append((i, f, album_name, folder))
    out = []
    with ThreadPoolExecutor(max_workers=12) as ex:
        futs = {ex.submit(record_for, meta, f, i, album, folder, lib, lic, node_base): (i, f)
                for i, f, album, folder in cand}
        for fut in futs:
            try:
                rec = fut.result()
            except Exception:  # noqa: BLE001
                rec = None
            if rec:
                out.append(rec)
                if len(out) >= lib["limit"]:
                    break
    out.sort(key=lambda r: r["id"])
    log(f"  +{len(out)} tracks")
    return out


def main() -> int:
    stats = []
    all_tracks: dict[str, dict] = {}
    for lib in LIBRARIES:
        got = collect_library(lib)
        for t in got:
            all_tracks[t["id"]] = t
        stats.append({"ident": lib["ident"], "tracks": len(got)})
        time.sleep(0.3)
    tracks = list(all_tracks.values())
    meta = {
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "total": len(tracks),
        "seconds": round(sum(t["dur"] for t in tracks)),
        "libs": stats,
        "owner": "modern",
        "purge": ["Kevin MacLeod", "Internet Archive · 파란노을", "Internet Archive · Huremic",
                  "Internet Archive · 가리온", "Internet Archive · 거리의 시인들"],
        "verified": "모든 곡은 수집 시 실제 오디오 응답으로 재생 가능 여부를 확인했습니다.",
    }
    tmp = OUT.with_suffix(".tmp")
    with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=9) as fh:
        json.dump({"meta": meta, "tracks": tracks}, fh, ensure_ascii=False, separators=(",", ":"))
    tmp.replace(OUT)
    log(f"done: {len(tracks)} tracks · {meta['seconds'] / 3600:.1f}h -> {OUT.name}")
    for s in stats:
        log("  ", s["ident"], s["tracks"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
