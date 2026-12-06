#!/usr/bin/env python3
"""
렛츠뮤직 수집 스켈레톤
- Open Opus API에서 작품/작곡가 메타데이터 수집
- Internet Archive에서 매칭되는 PD/CC 녹음 검색
- 렛츠피플에 작곡가가 있는지 확인 (Wikidata QID 기반)
- 없는 인물은 missing_people에 기록 → 렛츠피플 수집기에서 추가 가능하도록 알림

실행 예시: python3 scripts/collect.py
실제 API 호출은 나중 구현. 현재는 스켈레톤.
"""

import json
from pathlib import Path

DATA_DIR = Path(__file__).parent.parent / "data"
CATALOG = DATA_DIR / "catalog.json"

def load_catalog():
    if CATALOG.exists():
        return json.loads(CATALOG.read_text())
    return {"works": [], "composers": [], "missing_people": []}

def check_people(qid: str) -> bool:
    # TODO: people 데이터나 API로 확인. 현재는 스턱 플레이스홀더
    # 예: requests.get(f"https://pyw31337.github.io/people/data/profiles/....json") 또는 원장 조회
    known = {"Q255", "Q1339"}  # 예시
    return qid in known

def collect():
    cat = load_catalog()
    # TODO:
    # 1. Open Opus: https://api.openopus.org/composer/list/name/all.json 등
    # 2. 각 작품에 대해 IA advancedsearch.php 로 "title:(...) AND mediatype:audio AND licenseurl:*publicdomain*" 검색
    # 3. 작곡가 QID로 people 확인
    # 4. missing 있으면 cat["missing_people"].append(...)
    print("Collector skeleton. Expand with real API calls.")
    print(f"Current works: {len(cat.get('works', []))}")
    # 저장
    # CATALOG.write_text(json.dumps(cat, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    collect()
