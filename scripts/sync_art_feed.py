#!/usr/bin/env python3
"""렛츠아트 → 렛츠뮤직 그림 피드 동기화

렛츠아트(pyw31337/art)가 수집·관리하는 공개 작품 목록에서
액자 모드·ESSENTIAL 배경에 쓸 목록만 추려 data/art_feed.json 으로 저장한다.
- 렛츠아트가 SSOT. 이 스크립트는 읽기만 한다.
- 화면은 먼저 이 캐시를 쓰고, 온라인일 때 렛츠아트 피드의 최신본으로 덧쓴다.
"""
from __future__ import annotations

import json
import os
import re
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

BASE = os.environ.get("ART_BASE_URL", "https://pyw31337.github.io/art/data/v2/lists/")
OUT = Path(__file__).resolve().parent.parent / "data" / "art_feed.json"
UA = "letsmusic-art-sync/1.0 (+https://pyw31337.github.io/music/)"

# 음악 무드와 이어지는 렛츠아트 목록
LISTS = {
    "highlights": "special/highlights",
    "night": "theme/night",
    "calm": "theme/m-calm",
    "dreamy": "theme/m-dreamy",
    "solitude": "theme/m-solitude",
    "warm": "theme/m-warm",
    "rain": "theme/w-rain",
    "spring": "theme/spring",
    "sea": "theme/p-sea",
    "music": "theme/m-music",
    # Pexels 배경화면(렛츠아트 배경화면 그룹 · wp-*) — 액자 모드 '배경' 테마에서 고른다
    "wallpapers": "theme/wp-all",
    "wp_dark": "theme/wp-dark",
    "wp_space": "theme/wp-space",
    "wp_nature": "theme/wp-nature",
    "wp_ocean": "theme/wp-ocean",
    "wp_sky": "theme/wp-sky",
    "wp_flowers": "theme/wp-flowers",
    "wp_city": "theme/wp-city",
    "wp_minimal": "theme/wp-minimal",
    "wp_pastel": "theme/wp-pastel",
    "wp_winter": "theme/wp-winter",
}
# 목록별 모아 둘 장 수 (전체 피드가 너무 커지지 않게)
# 배경화면은 가로·세로를 번갈아 담으므로 화면 방향마다 절반이다. 더 많은 사진은 화면이 렛츠아트 원본 목록에서 직접 받는다(core.js wallpapers)
LIMITS = {"wallpapers": 120}
WP_LIMIT = 80


def get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def slim(item: dict) -> dict:
    keys = ("i", "t", "a", "y", "th", "im", "m", "r", "wo")
    return {k: item[k] for k in keys if item.get(k)}


def norm(item: dict, key: str) -> dict:
    """렛츠아트 배경화면 목록은 경량 항목(i·t·a·th·r·wp·wt·wo)이다 — 화면이 쓰는 m·y 를 채운다.
    (2026-12-21 테마별 샤딩: lists/theme/wp-*.json 인덱스 0쪽에 상위 장이 들어 있다)"""
    d = slim(item)
    if key.startswith("wp_") or key == "wallpapers" or item.get("wp"):
        d.setdefault("m", "Pexels")
        if not d.get("y"):
            d["y"] = ""
        d.pop("im", None)          # 큰 그림 주소는 th 의 폭만 바꾸면 되므로 화면이 만든다
    return d


def main() -> int:
    lists, errors = {}, {}
    for key, path in LISTS.items():
        try:
            data = get_json(BASE + path + ".json")
            raw = [x for x in (data.get("items") or []) if x.get("th") or x.get("im")]
            # 풍경형(가로가 긴) 그림을 조금 앞에 두되, 전체를 남긴다.
            # 배경화면은 렛츠아트가 해상도 순으로 가로·세로를 번갈아 놓은 순서를 그대로 쓴다(세로 모바일 배경 포함).
            if not (key.startswith("wp_") or key == "wallpapers" or any(x.get("wp") for x in raw[:3])):
                raw.sort(key=lambda x: (0 if (x.get("r") or 1) >= 1.15 else 1, -(x.get("r") or 0)))
            items = [norm(x, key) for x in raw]
            cap = LIMITS.get(key) or (WP_LIMIT if key.startswith("wp_") else 90)
            lists[key] = items[:cap]
        except Exception as e:  # noqa: BLE001
            errors[key] = str(e)
    payload = {
        "source": "렛츠아트 (pyw31337/art) 공개 작품 피드",
        "source_url": "https://pyw31337.github.io/art/",
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "counts": {k: len(v) for k, v in lists.items()},
        "errors": errors,
        "lists": lists,
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("art feed:", payload["counts"], "errors:", errors)
    return 0 if lists else 1


if __name__ == "__main__":
    raise SystemExit(main())
