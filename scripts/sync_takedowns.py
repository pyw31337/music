#!/usr/bin/env python3
"""신고로 내린 곡 목록을 lets-account 서버에서 받아 data/takedowns.json 에 저장한다.

- 화면은 서버 목록을 바로 읽고, 서버가 안 될 때만 이 파일을 쓴다.
- 받지 못하거나 형식이 다르면 직전 파일을 그대로 두고 성공으로 끝낸다(RULE #79).
"""
import json
import os
import sys
import urllib.request
from pathlib import Path

URL = os.environ.get("LETS_ACCOUNT_BASE", "https://lets-account.pages.dev").rstrip("/") + "/music/blocks"
OUT = Path(__file__).resolve().parent.parent / "data" / "takedowns.json"


def parse(raw: bytes) -> dict:
    d = json.loads(raw)
    out = {k: d[k] for k in ("hidden", "removed")}
    if not all(isinstance(v, list) and all(isinstance(x, str) for x in v) for v in out.values()):
        raise ValueError("목록 형식이 다릅니다")
    return {k: sorted(set(v)) for k, v in out.items()}


def main(url: str = URL, out: Path = OUT) -> int:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "lets-music-collector"})
        with urllib.request.urlopen(req, timeout=20) as r:
            d = parse(r.read())
    except Exception as e:  # noqa: BLE001
        print(f"신고 목록을 받지 못해 직전 목록을 유지합니다: {e}")
        return 1      # 수집은 계속되지만 실패한 단계로 남는다
    out.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"신고 목록: 임시로 내린 곡 {len(d['hidden'])} · 완전히 내린 곡 {len(d['removed'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
