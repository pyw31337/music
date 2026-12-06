#!/usr/bin/env python3
"""
렛츠뮤직 대량 수집기
- Open Opus 전체 덤프(work/dump.json, ~25,000곡) 수집
- 인기/추천 작품 위주로 필터링하여 카탈로그 생성
- 작곡가 초상화 연동
- Internet Archive PD 녹음은 플레이어에서 동적 검색

실행: python3 scripts/collect.py
생성물: data/catalog.json (대량) + data/composers.json
"""

import json
import urllib.request
from pathlib import Path
from datetime import datetime

DATA_DIR = Path(__file__).parent.parent / "data"
CATALOG = DATA_DIR / "catalog.json"
COMPOSERS = DATA_DIR / "composers.json"

def fetch_json(url: str):
    print(f"Fetching {url} ...")
    try:
        with urllib.request.urlopen(url, timeout=60) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:
        print(f"Fetch failed: {e}")
        return None

def build_catalog():
    dump = fetch_json("https://api.openopus.org/work/dump.json")
    if not dump or "composers" not in dump:
        print("Failed to load Open Opus dump")
        return

    composers_out = []
    works_out = []

    for c in dump["composers"]:
        portrait = None
        # 포트레이트는 별도 엔드포인트에서 오므로 여기서는 생략
        composers_out.append({
            "name": c.get("complete_name") or c.get("name"),
            "short_name": c.get("name"),
            "epoch": c.get("epoch"),
            "birth": c.get("birth"),
            "death": c.get("death"),
            "popular": c.get("popular") == "1",
            "recommended": c.get("recommended") == "1",
        })

        for w in c.get("works", []):
            # 인기 또는 추천 작품만 우선 수집 (전체는 너무 큼)
            if w.get("popular") != "1" and w.get("recommended") != "1":
                continue
            works_out.append({
                "id": f"{c.get('name','').lower().replace(' ','-')}-{len(works_out)}",
                "title": w.get("title"),
                "subtitle": w.get("subtitle"),
                "composer": c.get("complete_name") or c.get("name"),
                "era": c.get("epoch"),
                "genre": w.get("genre"),
                "popular": w.get("popular") == "1",
                "recommended": w.get("recommended") == "1",
                "recordings": []  # IA는 플레이어에서 동적 검색
            })

    catalog = {
        "updated": datetime.utcnow().isoformat() + "Z",
        "source": "Open Opus full dump (popular + recommended works)",
        "total_composers": len(composers_out),
        "total_works": len(works_out),
        "works": works_out,
        "composers": composers_out[:50]  # 홈 표시용 상위
    }

    DATA_DIR.mkdir(exist_ok=True)
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    COMPOSERS.write_text(json.dumps(composers_out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Generated catalog: {len(works_out)} works, {len(composers_out)} composers")

if __name__ == "__main__":
    build_catalog()
