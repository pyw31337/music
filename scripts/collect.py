#!/usr/bin/env python3
"""
렛츠뮤직 수집기
- Open Opus에서 인기 작곡가 목록 수집
- Internet Archive에서 PD 녹음 검색 스턴
- 렛츠피플 연동 확인

사용: pip install requests 
실행: python3 scripts/collect.py
"""

import json
import urllib.request
from pathlib import Path

DATA_DIR = Path(__file__).parent.parent / "data"
CATALOG = DATA_DIR / "catalog.json"

def fetch_json(url: str):
    try:
        with urllib.request.urlopen(url, timeout=15) as r:
            return json.loads(r.read().decode())
    except Exception as e:
        print(f"Fetch failed {url}: {e}")
        return None

def collect_composers():
    data = fetch_json("https://api.openopus.org/composer/list/pop.json")
    if not data or "composers" not in data:
        return []
    return data["composers"]

def search_ia(title: str, limit=2):
    # 간단한 IA 검색 스턴 (PD 위주)
    q = urllib.parse.quote(f'title:({title}) AND mediatype:audio AND licenseurl:*publicdomain*')
    url = f"https://archive.org/advancedsearch.php?q={q}&fl[]=identifier,title,licenseurl&output=json&rows={limit}"
    data = fetch_json(url)
    if data and "response" in data and "docs" in data["response"]:
        return data["response"]["docs"]
    return []

def collect():
    print("Collecting popular composers from Open Opus...")
    composers = collect_composers()
    print(f"Found {len(composers)} popular composers")

    # 기존 카탈로그 유지 + 새 작품 추가 로직은 이어서 확장
    # 실제 대량 수집은 이 함수들을 활용해 GitHub Actions에서 실행 권장
    print("Collector ready. Run periodically via GitHub Actions for expansion.")

if __name__ == "__main__":
    collect()
