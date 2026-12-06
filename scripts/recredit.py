#!/usr/bin/env python3
"""렛츠뮤직 카탈로그 신용·링크 재점검 (recredit)

- 이미 수집된 곡의 크레딧(작곡가·연주자·연대·장르·주제)을 원본 메타데이터에서 다시 계산한다.
  (초기 수집 때 성씨만 보고 작곡가로 잘못 세운 경우를 바로잡는다)
- 저장된 스트림 URL이 아직 살아 있는지 확인하고, 죽었으면 아이템 메타데이터에서
  같은 곡의 새 파일명을 찾아 고친다.
- 결과는 data/playable_catalog.json.gz 에 그대로 반영한다. (매일 파이프라인에서도 실행)
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import gzip
import json
import re
import sys
import time
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_playable as B  # noqa: E402

DATA = Path(__file__).resolve().parent.parent / "data"
CATALOG = DATA / "playable_catalog.json.gz"
CHUNK = 400
STATE = DATA / "recredit_state.json"


def item_id(track: dict) -> str:
    page = track.get("page") or ""
    m = re.search(r"/details/([^/?#]+)", page)
    return m.group(1) if m else ""


def audio_files(meta: dict) -> list[dict]:
    out = []
    for f in meta.get("files") or []:
        name = f.get("name") or ""
        if not name.lower().endswith((".mp3", ".ogg", ".flac")):
            continue
        if (f.get("format") or "") not in B.STREAM_FORMATS:
            continue
        out.append(f)
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify", action="store_true", help="살아 있는 링크도 실제로 확인한다(느림)")
    ap.add_argument("--all", action="store_true", help="이미 점검한 아이템도 다시 점검")
    ap.add_argument("--limit", type=int, default=0)
    args = ap.parse_args()
    if not CATALOG.exists():
        print("no catalog")
        return 1
    with gzip.open(CATALOG, "rt", encoding="utf-8") as fh:
        data = json.load(fh)
    tracks = data.get("tracks", [])
    full, surname = B.build_composer_index(DATA / "openopus_dump.json")
    B._BIRTH.update(B.load_birth_years(DATA / "openopus_dump.json"))

    by_item: dict[str, list[dict]] = {}
    for t in tracks:
        iid = item_id(t)
        if iid:
            by_item.setdefault(iid, []).append(t)

    ids = list(by_item)
    done = set()
    if STATE.exists() and not args.all:
        try:
            done = set(json.loads(STATE.read_text()).get("done", []))
        except Exception:  # noqa: BLE001
            done = set()
    ids = [i for i in ids if i not in done]
    if args.limit:
        ids = ids[:args.limit]
    print(f"{len(tracks)} tracks across {len(by_item)} items — {len(ids)} to check")
    checked = fixed_credit = repaired = dead = 0
    started = time.time()

    def work(iid: str):
        try:
            meta = json.loads(B.http_get("https://archive.org/metadata/" + urllib.parse.quote(iid), timeout=25, tries=2))
        except Exception:  # noqa: BLE001
            return iid, None
        return iid, meta

    for start in range(0, len(ids), CHUNK):
        batch = ids[start:start + CHUNK]
        with cf.ThreadPoolExecutor(max_workers=10) as ex:
            for iid, meta in ex.map(work, batch):
                mine = by_item[iid]
                if not meta:
                    dead += len(mine)
                    continue
                md = meta.get("metadata") or {}
                creators = [B.clean(c) for c in B.as_list(md.get("creator"))]
                subjects = B.split_subjects([B.clean(s) for s in B.as_list(md.get("subject"))])
                files = audio_files(meta)
                node_base = ("https://" + str(meta["d1"]) + str(meta["dir"])) if (meta.get("d1") and meta.get("dir")) else ""
                by_name = {f["name"]: f for f in files}
                for t in mine:
                    # 1) 크레딧 재계산
                    composer, cname = B.find_composer(creators, t.get("title") or "", full, surname,
                                                     context=iid.replace("-", " "))
                    if B.anachronistic(composer, t.get("year")):
                        composer, cname = "", ""
                    perf = [c for c in creators if c != cname]
                    new_artist = " · ".join(perf[:2]) if perf else B.clean(md.get("publisher")) or ""
                    if (t.get("composer") or "") != composer:
                        t["composer"] = composer
                        fixed_credit += 1
                    if new_artist and new_artist != t.get("artist"):
                        t["artist"] = new_artist
                    if subjects:
                        t["subject"] = ", ".join(dict.fromkeys(subjects))[:120]
                        g = B.genre_of(subjects, t.get("title") or "")
                        if g and t.get("genreKo") in (None, "", "기타"):
                            t["genreKo"], t["genre"] = g
                    # 2) 링크 점검·복구
                    cur = t.get("stream") or ""
                    name = urllib.parse.unquote(cur.rsplit("/", 1)[-1]) if cur else ""
                    checked += 1
                    if name in by_name:
                        canonical = B.stream_url(iid, name)
                        if node_base:
                            t["stream"] = node_base + "/" + urllib.parse.quote(name)
                            t["streamAlt"] = canonical
                        if args.verify:
                            ok, _, _ = B.http_ok(cur)
                            if ok:
                                t["verified"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
                                continue
                        else:
                            t["verified"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
                            continue
                    # 같은 이름이 없거나 죽었으면 같은 인덱스/제목의 파일을 찾아 교체
                    cand = None
                    for f in files:
                        ft = B.clean(f.get("title"))
                        if ft and ft.lower() == (t.get("title") or "").lower():
                            cand = f
                            break
                    if not cand:
                        mp3 = [f for f in files if f["name"].lower().endswith(".mp3")]
                        damaged = [f for f in mp3 if "damaged" not in f["name"].lower()]
                        pool = damaged or mp3 or files
                        idx = max(0, (t.get("track") or 1) - 1)
                        cand = pool[idx] if len(mine) > 1 and idx < len(pool) else pool[0] if pool else None
                    if cand:
                        new_url = (node_base + "/" + urllib.parse.quote(cand["name"])) if node_base else B.stream_url(iid, cand["name"])
                        canonical_cand = B.stream_url(iid, cand["name"])
                        ok, _, _ = B.http_ok(new_url)
                        if ok:
                            t["stream"] = new_url
                            t["streamAlt"] = canonical_cand
                            dur = B.parse_len(cand.get("length"))
                            if dur and 40 <= dur <= 1800:
                                t["dur"] = round(dur, 1)
                            t["verified"] = datetime.now(timezone.utc).strftime("%Y-%m-%d")
                            repaired += 1
                            continue
                    dead += 1
        # 중간 저장
        done.update(batch)
        STATE.write_text(json.dumps({"done": sorted(done)}, ensure_ascii=False), encoding="utf-8")
        tracks = B.normalize_tracks(tracks)
        data["tracks"] = tracks
        data["meta"] = B.build_meta(tracks, datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
        data["meta"]["recredit"] = {"checked": checked, "fixed_credit": fixed_credit, "repaired": repaired, "dead": dead}
        tmp = CATALOG.with_suffix(".tmp")
        with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=9) as fh:
            json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
        tmp.replace(CATALOG)
        print(f"  {min(start + CHUNK, len(ids))}/{len(ids)} items — credit fixed {fixed_credit}, link repaired {repaired}, dead {dead} ({time.time()-started:.0f}s)", flush=True)

    B.log(f"done: checked {checked}, credit fixed {fixed_credit}, repaired {repaired}, dead {dead}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
