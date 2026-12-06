#!/usr/bin/env python3
"""렛츠아트 → 렛츠뮤직 그림 피드 동기화

렛츠아트(pyw31337/art)가 수집·관리하는 공개 작품 목록에서
액자 모드·ESSENTIAL 배경에 쓸 목록만 추려 data/art_feed.json 으로 저장한다.
- 렛츠아트가 SSOT. 이 스크립트는 읽기만 한다.
- 화면은 먼저 이 캐시를 쓰고, 온라인일 때 렛츠아트 피드의 최신본으로 덧쓴다.
"""
from __future__ import annotations

import json
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

BASE = "https://pyw31337.github.io/art/data/v2/lists/"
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
}


def get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def slim(item: dict) -> dict:
    keys = ("i", "t", "a", "y", "th", "im", "m")
    return {k: item[k] for k in keys if item.get(k)}


def main() -> int:
    lists, errors = {}, {}
    for key, path in LISTS.items():
        try:
            data = get_json(BASE + path + ".json")
            items = [slim(x) for x in (data.get("items") or []) if x.get("th") or x.get("im")]
            # 풍경형(가로가 긴) 그림을 조금 앞에 두되, 전체를 남긴다
            items.sort(key=lambda x: (0 if (x.get("r") or 1) >= 1.15 else 1, -(x.get("r") or 0)))
            lists[key] = items[:90]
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
