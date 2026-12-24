#!/usr/bin/env python3
"""수집 결과를 올리기 전에 직전 공개본(git HEAD)과 견줘 이상하면 막는다.

2026-12-24 한 음악가의 곡 914곡이 지워졌는데도 수집은 '성공'으로 끝나 그대로 공개됐다.
평소 하루에 빠지는 곡은 8~19곡이었다(12-23~24 수집 실측). 그보다 훨씬 많이, 또는 한 음악가·출처에서 몰아서 빠지면 멈춘다.
신고로 내린 곡과 라이선스 스위치로 뺀 곡은 일부러 뺀 것이므로 세지 않는다.

일부러 많이 줄이는 날에는 LETS_MUSIC_ALLOW_SHRINK=1 로 곡 수 검사만 건너뛴다(파일 검사는 그대로 한다).
돌려주는 값: 0 올려도 됨 · 1 막음
"""
from __future__ import annotations

import gzip
import json
import os
import subprocess
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_playable as bp  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CATALOG = "data/playable_catalog.json.gz"
TOTAL_MIN, TOTAL_RATE = 200, 0.005     # 전체: 200곡과 0.5% 가운데 큰 쪽을 넘게 빠지면
GROUP_MIN = 50                         # 음악가·출처: 50곡 이상이면서
RATE = {"artist": 0.5, "source": 0.2}  # 그 음악가의 절반, 그 출처의 20% 이상이 한꺼번에 빠지면


def losses(old: list[dict], new: list[dict], removed: set[str], policy: dict) -> list[str]:
    """막아야 할 까닭들. 비어 있으면 정상."""
    have = {t["id"] for t in new}
    old = [t for t in old if t["id"] not in removed and bp.policy_allows(t, policy)]
    lost = [t for t in old if t["id"] not in have]
    out = []
    limit = max(TOTAL_MIN, int(len(old) * TOTAL_RATE))
    if len(lost) > limit:
        out.append(f"곡이 한꺼번에 {len(lost):,}곡 빠졌습니다(하루 허용 {limit:,}곡)")
    for key, name in (("artist", "음악가"), ("source", "출처")):
        total = Counter(t.get(key) or "" for t in old)
        for who, n in Counter(t.get(key) or "" for t in lost).most_common():
            if who and n >= GROUP_MIN and n >= total[who] * RATE[key]:
                out.append(f"{name} '{who}' 의 곡 {total[who]:,}곡 가운데 {n:,}곡이 빠졌습니다")
    return out


def broken(root: Path, new: list[dict]) -> list[str]:
    """화면이 읽는 파일이 깨졌거나 서로 어긋나는지."""
    out = []
    if not new:
        out.append("곡 목록이 비어 있습니다")
    ids = [t["id"] for t in new]
    if len(set(ids)) != len(ids):
        out.append(f"같은 id 가 {len(ids) - len(set(ids)):,}번 겹칩니다")
    if (bad := sum(not (t.get("stream") and t.get("title") and t.get("lic")) for t in new)):
        out.append(f"재생 주소·제목·라이선스가 빠진 곡이 {bad:,}곡 있습니다")
    try:
        home = json.loads((root / "data/home.json").read_text(encoding="utf-8"))
        if not home["tracks"] or not home["cats"]["indie"] or not home["cats"]["ai"]:
            out.append("홈 화면 목록이 비어 있습니다")
        elif len(gone := {t["id"] for t in home["tracks"]} - set(ids)) > len(home["tracks"]) * 0.05:      # 홈 단계가 실패해 직전 것이 남으면 몇 곡은 어긋난다
            out.append(f"홈 화면이 곡 목록에 없는 곡 {len(gone):,}곡을 가리킵니다")
    except (OSError, ValueError, KeyError, TypeError) as e:
        out.append(f"홈 화면 데이터를 읽지 못했습니다: {type(e).__name__} {e}")
    return out


def main() -> int:
    try:
        old = json.loads(gzip.decompress(subprocess.run(["git", "show", "HEAD:" + CATALOG], cwd=ROOT, capture_output=True, check=True).stdout))["tracks"]
        new = json.loads(gzip.decompress((ROOT / CATALOG).read_bytes()))["tracks"]
    except Exception as e:  # noqa: BLE001 — 견줄 수 없으면 올리지 않는 쪽이 안전하다
        print(f"::error::수집 결과를 직전 공개본과 견주지 못해 올리지 않습니다: {type(e).__name__} {e}")
        return 1
    why = broken(ROOT, new)
    shrink = losses(old, new, bp.load_takedowns("removed"), bp.load_policy())
    if shrink and os.environ.get("LETS_MUSIC_ALLOW_SHRINK") == "1":
        print("::warning::일부러 줄이는 실행이라 곡 수 검사를 건너뜁니다: " + " / ".join(shrink))
        shrink = []
    why += shrink
    for w in why:
        print("::error::" + w)
    print(f"올리기 전 확인: {len(old):,}곡 → {len(new):,}곡 · " + ("막음" if why else "정상"))
    return 1 if why else 0


if __name__ == "__main__":
    sys.exit(main())
