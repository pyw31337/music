#!/usr/bin/env python3
"""아티스트 색인 (data/artists_index.json) — 렛츠뮤직 아티스트 페이지(artist.html?a=<slug>)의 빠른 이름·곡 수.

아티스트 한 명 = 카탈로그 `creators` 의 이름(없으면 `artist`)을 소문자·구두점 정리한 슬러그 하나로 묶는다.
- 'Mystified' 와 'mystified', 'Various Artists' 와 'various artists' 처럼 대소문자만 다른 표기는 한 명으로 합친다.
- 'Various Artists'·'VA'·'V/A'·'AI Songs' 같은 묶음 이름은 아티스트로 세지 않는다(BUNDLE_RX).
- 곡 목록 자체는 색인에 넣지 않는다 — 화면은 이미 받아 둔 카탈로그(L.loadAll)에서 같은 슬러그의 곡을 찾는다(100% 라이브).
  그래서 2,879장(상위 10곡 이상) 정적 페이지 대신 쿼리 화면 한 장 + 2MB 색인으로 저장소와 Pages 용량을 아낀다.

사용: python3 scripts/build_artists.py [--check] [--catalog PATH] [--out PATH]
"""
from __future__ import annotations

import argparse
import gzip
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CATALOG = DATA / "playable_catalog.json.gz"
OUT = DATA / "artists_index.json"
SCHEMA = "music.artists.v1"

# 아티스트가 아니라 묶음(컴필레이션) 이름 — 페이지를 만들지 않고 링크도 걸지 않는다.
# 'Various Hamsters' 처럼 'Various' 로 시작해도 'Various Artists' 가 아니면 남긴다.
BUNDLE_RX = re.compile(
    r"^(?:various(?:\s+artists?\b.*)?|v\.?\s*/?\s*a\.?|va|ai\s+(?:songs|음악|music)|compilation|unknown)$",
    re.I,
)


def norm_space(name: str) -> str:
    return re.sub(r"\s+", " ", str(name or "").strip())


def is_bundle(name: str) -> bool:
    return bool(BUNDLE_RX.match(norm_space(name)))


def slugify(name: str) -> str:
    """'La Machine de la Mort' → 'la-machine-de-la-mort', 'léo472' → 'léo472'.
    assets/ui6.js 의 U.artistSlug 와 같은 규칙이어야 한다(tests/test_artists.py 가 대조한다)."""
    s = unicodedata.normalize("NFKC", str(name or "")).lower()
    out, dash = [], False
    for ch in s:
        if ch.isalnum():
            out.append(ch)
            dash = False
        elif not dash and out:
            out.append("-")
            dash = True
    return "".join(out).rstrip("-")


def artist_names(track: dict) -> list[str]:
    """곡의 창작자 이름들 — 카탈로그 `creators` (비어 있으면 `artist`). 순서를 지키고 같은 이름은 한 번만.
    원장 실측(31,836 아티스트 문자열)과 같은 규칙: creators 가 있으면 creators 만 쓴다."""
    cs = [norm_space(c) for c in (track.get("creators") or []) if norm_space(c)]
    names = cs or ([norm_space(track.get("artist"))] if norm_space(track.get("artist")) else [])
    return list(dict.fromkeys(names))


def build_index(catalog: dict) -> dict:
    tracks = catalog.get("tracks") or []
    ent: dict[str, dict] = defaultdict(lambda: {"names": Counter(), "tracks": set(), "genres": Counter()})
    for i, t in enumerate(tracks):
        for n in artist_names(t):
            if is_bundle(n):
                continue
            slug = slugify(n)
            if not slug:
                continue
            e = ent[slug]
            e["names"][n] += 1
            e["tracks"].add(i)
            g = norm_space(t.get("genreKo"))
            if g:
                e["genres"][g] += 1

    entries = []
    for slug, e in ent.items():
        name = sorted(e["names"].items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
        genre = sorted(e["genres"].items(), key=lambda kv: (-kv[1], kv[0]))[0][0] if e["genres"] else ""
        entries.append((len(e["tracks"]), slug, name, genre))
    entries.sort(key=lambda x: (-x[0], x[1]))

    tiers = {}
    for k in (3, 10):
        picked = [e for e in ent.values() if len(e["tracks"]) >= k]
        covered = set()
        for e in picked:
            covered |= e["tracks"]
        tiers[str(k)] = {"artists": len(picked), "tracks": len(covered)}

    return {
        "schema": SCHEMA,
        "updated": (catalog.get("meta") or {}).get("updated") or "",
        "trackTotal": len(tracks),
        "artistTotal": len(entries),
        "tiers": tiers,
        "artists": [[slug, name, count, genre] for count, slug, name, genre in entries],
    }


def load_catalog(path: Path = CATALOG) -> dict:
    if path.suffix == ".gz":
        with gzip.open(path, "rt", encoding="utf-8") as fh:
            return json.load(fh)
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--catalog", default=str(CATALOG))
    ap.add_argument("--out", default=str(OUT))
    ap.add_argument("--check", action="store_true", help="색인이 현재 카탈로그와 같은지 확인만 한다")
    a = ap.parse_args()
    doc = build_index(load_catalog(Path(a.catalog)))
    out = Path(a.out)
    if a.check:
        try:
            have = json.loads(out.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            print("아티스트 색인 없음 — scripts/build_artists.py 를 실행하세요")
            return 1
        ok = have == doc
        print(f"아티스트 색인 {'최신' if ok else '낡음'} · {doc['artistTotal']:,}명 · 곡 {doc['trackTotal']:,}")
        if not ok:
            print("scripts/build_artists.py 로 다시 만드세요")
            return 1
        return 0
    text = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    tmp = out.with_suffix(".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(out)
    t3, t10 = doc["tiers"]["3"], doc["tiers"]["10"]
    pct = lambda n: f"{100 * n / max(1, doc['trackTotal']):.1f}%"
    print(f"아티스트 색인: {doc['artistTotal']:,}명 · {len(text) / 1024:.0f}KB · 곡 {doc['trackTotal']:,}")
    print(f"  ≥10곡 {t10['artists']:,}명 → {t10['tracks']:,}곡 ({pct(t10['tracks'])}) · ≥3곡 {t3['artists']:,}명 → {t3['tracks']:,}곡 ({pct(t3['tracks'])})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
