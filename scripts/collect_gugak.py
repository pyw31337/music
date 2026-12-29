#!/usr/bin/env python3
"""국립국악원 국악디지털음원 수집 — 국내 전통음악(국악).

- apis.gugak.go.kr 의 악기·장르·악구(phrase) 목록을 읽어 대표 악구를 고른다.
- 각 후보의 실제 재생 주소에 Range 요청을 보내 오디오 응답(200/206)을 확인하고,
  파일 크기와 320kbps 기준으로 재생시간을 계산한다.
- 라이선스: 공공누리 제1유형(출처표시) — 출처를 화면과 카드에 표시한다.
- 결과: data/gugak_catalog.json.gz  (build_playable.py --merge 로 합친다)
"""
from __future__ import annotations

import gzip
import http.client
import http.cookiejar
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeout, as_completed
from datetime import datetime, timezone
from pathlib import Path

BASE = "https://apis.gugak.go.kr/digitaleum/front"
DATA = Path(__file__).resolve().parent.parent / "data"
CACHE = DATA / "gugak_sources.json"
OUT = DATA / "gugak_catalog.json.gz"
PAGE = "https://apis.gugak.go.kr/digitaleum/front/phrase/list.do"
UA = {"User-Agent": "letsmusic-catalog/1.0 (personal public-domain music archive; +https://pyw31337.github.io/music/)",
      "Referer": PAGE}

TARGET = 190
CANDIDATES = 900
PER_COMPOSITION = 2
# 2026-12-29: 국악원 목록 API 연결이 40초 만에 타임아웃나 '국악 수집' 단계가 실패, 그날 수집 전체가 '실패'로 남았다.
# 요청마다 짧은 시간 제한·재시도를 두고, 전체 시간 상한과 저장된 목록(캐시)으로 버티며, 못 받으면 기존 카탈로그를 그대로 둔다.
REQUEST_TIMEOUT = 20          # 요청 하나의 연결·읽기 제한(초)
REQUEST_TRIES = 3             # 타임아웃·연결 오류 시 다시 시도하는 횟수
SOURCES_BUDGET_S = 240        # 목록 새로 받기 전체 상한(초) — 넘으면 받은 데까지 쓴다
PROBE_TIMEOUT = 15            # 재생 확인 요청 하나의 제한(초)
PROBE_BUDGET_S = 600          # 재생 확인 전체 상한(초) — 넘은 후보는 다음 회차로
PROBE_WORKERS = 10
CACHE_MAX_AGE_S = 7 * 86400
EXCLUDE_INSTR = {"반주장구", "정악장구", "소리북", "진도장구"}
GENRE_QUOTA = {
    "민요": 34, "판소리": 26, "산조": 24, "정가": 28, "정악": 26, "사물놀이": 8,
    "무악": 10, "창작국악": 8, "잡가": 6, "구음": 4, "행악": 3, "독주": 3, "민속악": 4,
    "창사": 4,
}
WORK_BONUS = re.compile(r"(춘향가|심청가|흥보가|수궁가|적벽가|아리랑|수제천|여민락|종묘|취타|대취타|산조|가곡|시조|풍류|사물|판소리|강강술래|농부가|창부타령|밀양|진도|정선|태평가|뱃노래)", re.I)

GENRE_KO = {
    "민요": "민요", "경기민요": "민요", "서도민요": "민요", "동부민요": "민요",
    "남도민요": "민요", "제주민요": "민요", "남도잡가": "잡가", "잡가": "잡가",
    "판소리": "판소리", "단가": "판소리", "정가": "정가", "가곡": "정가", "가사": "정가",
    "시조": "정가", "구음": "구음", "창사": "창사", "산조": "산조",
    "풍류": "정악", "민간풍류": "정악", "정악": "정악", "연례악": "정악", "연례": "정악",
    "사물": "사물놀이", "무악": "무악", "민속악": "민속악", "창작곡": "창작국악",
    "행악": "행악", "독주": "독주", "삼도": "무악", "웃다리": "무악",
    "경기도당굿": "무악", "영남가락": "무악", "진도씻김굿": "무악", "동해안 별신굿": "무악",
}
GENRE_PRIORITY = ["민요", "판소리", "산조", "정가", "정악", "사물놀이", "무악", "창작국악", "잡가", "구음", "행악", "독주", "민속악"]
GENRE_NOTE = {
    "민요": "지역마다 다른 사설과 선율로 이어져 온 민요입니다. 한 악구를 들어도 그 지역의 말맛과 장단이 살아 있습니다.",
    "판소리": "소리꾼과 고수가 장단으로 주고받는 서사 음악입니다. 한 대목만 들어도 장면의 공기가 느껴집니다.",
    "산조": "가야금·거문고 같은 악기로 느린 장단에서 빠른 장단으로 달려가는 기악 독주곡입니다. 진양조의 농현에서 자진모리의 몰아감까지 이어집니다.",
    "정가": "가곡·가사·시조로 이어지는 정통 성악입니다. 시조 한 수를 얹은 노래의 여백을 듣는 음악입니다.",
    "정악": "궁중과 선비의 자리에서 연주되던 기악입니다. 풍류와 연례악의 겹겹이 쌓인 선율이 특징입니다.",
    "사물놀이": "꽹과리·장구·북·징 네 악기가 만드는 타악 앙상블입니다. 장단이 곧 멜로디가 됩니다.",
    "무악": "굿과 의례에서 연주되던 음악입니다. 장구와 꽹과리의 반복이 몸을 먼저 움직입니다.",
    "창작국악": "전통 악기와 어법으로 새로 쓴 국악입니다. 오늘의 국악이 어디까지 왔는지 보여 주는 대목입니다.",
    "잡가": "서울·경기와 남도에서 불리던 긴 노래입니다. 이야기와 재담이 선율에 얹힙니다.",
    "구음": "악기의 소리를 입으로 옮겨 부르는 구음입니다. 장단과 음색을 목소리로 먼저 익히던 방식입니다.",
    "행악": "행진과 의례에서 쓰인 관악 위주의 음악입니다. 태평소와 피리의 밝은 소리가 앞섭니다.",
    "독주": "한 악기가 홀로 서는 독주 악구입니다. 악기의 질감을 가장 가까이에서 듣습니다.",
    "민속악": "민속 음악의 반주와 장단을 모은 악구입니다. 실제 연주에서 곁을 지키는 소리들입니다.",
}
MOOD = {
    "민요": ["산책", "주말 아침"], "판소리": ["저녁"], "산조": ["집중", "새벽"],
    "정가": ["새벽", "집중"], "정악": ["새벽", "집중"], "사물놀이": ["저녁"],
    "무악": ["밤"], "창작국악": ["집중"], "잡가": ["저녁"], "구음": ["집중"],
    "행악": ["주말 아침"], "독주": ["집중"], "민속악": ["저녁"],
}


def log(*a):
    print(*a, flush=True)


class SourceError(Exception):
    """국악원 API 요청이 실패함 (타임아웃·연결 오류·망가진 응답)."""


class SourceUnavailable(Exception):
    """목록을 새로 받지 못했고 쓸 저장 목록(캐시)도 없음."""


class Client:
    def __init__(self, timeout: float = REQUEST_TIMEOUT, tries: int = REQUEST_TRIES):
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.timeout = timeout
        self.tries = tries

    def _get(self, req, deadline: float, limit: int | None = None) -> bytes:
        last = None
        for attempt in range(self.tries):
            left = deadline - time.monotonic()
            if left <= 1:
                break
            try:
                with self.op.open(req, timeout=min(self.timeout, left)) as r:
                    return r.read(limit) if limit else r.read()
            except (urllib.error.URLError, TimeoutError, OSError, http.client.HTTPException) as e:
                last = e
                if attempt + 1 < self.tries:
                    time.sleep(min(4.0, 1.0 * (attempt + 1)))
        raise SourceError(f"{type(last).__name__}: {last}" if last else "시간 상한 초과")

    def warm(self, path="phrase", deadline: float | None = None):
        deadline = deadline if deadline is not None else time.monotonic() + SOURCES_BUDGET_S
        req = urllib.request.Request(f"{BASE}/{path}/list.do", headers={"User-Agent": UA["User-Agent"]})
        self._get(req, deadline, limit=4096)

    def post(self, path, data, deadline: float | None = None):
        deadline = deadline if deadline is not None else time.monotonic() + SOURCES_BUDGET_S
        req = urllib.request.Request(f"{BASE}/{path}", data=urllib.parse.urlencode(data).encode(), headers=UA)
        raw = self._get(req, deadline)
        try:
            return json.loads(raw.decode("utf-8"))
        except ValueError as e:
            raise SourceError(f"응답이 JSON 이 아님: {e}") from None


def _cached_sources() -> tuple[dict | None, float]:
    """저장된 목록과 그 나이(초). 없거나 망가졌으면 (None, inf)."""
    try:
        d = json.loads(CACHE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None, float("inf")
    if not isinstance(d, dict) or not d.get("groups"):
        return None, float("inf")
    return d, time.time() - float(d.get("_fetched") or 0)


def load_sources(force: bool = False, budget: float = SOURCES_BUDGET_S) -> dict:
    cached, age = _cached_sources()
    if cached and not force and age < CACHE_MAX_AGE_S:
        return cached
    deadline = time.monotonic() + budget
    c = Client()
    groups, errors = [], 0
    try:
        c.warm("phrase", deadline)
        instr = (c.post("phrase/getInstrumentList.do", {}, deadline) or {}).get("instrList") or []
        for i in instr:
            if time.monotonic() >= deadline:
                errors += 1
                log(f"목록 받기 시간 상한({budget:.0f}초)에 닿아 남은 악기는 건너뜁니다")
                break
            try:
                genres = (c.post("phrase/getGenreList.do", {"instrCd": i["instrCd"]}, deadline) or {}).get("list") or []
            except (SourceError, KeyError, TypeError, ValueError) as e:
                errors += 1
                log("genre failed", i.get("instrName"), e)
                continue
            for g in genres:
                try:
                    files = (c.post("phrase/getFileList.do", {"instrCd": i["instrCd"], "genreCd": g["genreCd"]}, deadline) or {}).get("list") or []
                except (SourceError, KeyError, TypeError, ValueError) as e:
                    errors += 1
                    log("files failed", i.get("instrName"), g.get("genreName"), e)
                    continue
                for f in files:
                    f["_instr"] = i["instrName"]
                    f["_genre"] = g["genreName"]
                groups.append({"instr": i["instrName"], "genre": g["genreName"], "items": files})
    except (SourceError, KeyError, TypeError, ValueError) as e:
        log(f"목록 API 실패: {e}")
        if cached:
            log(f"저장된 목록으로 계속합니다 (나이 {age / 3600:.1f}시간)")
            return cached
        raise SourceUnavailable(str(e)) from None
    got = sum(len(g["items"]) for g in groups)
    had = sum(len(g["items"]) for g in cached["groups"]) if cached else 0
    if cached and (not groups or (errors and got < had * 0.8)):
        log(f"목록을 다 받지 못했습니다(받은 악구 {got} · 실패 {errors}건) — 저장된 목록으로 계속합니다 (나이 {age / 3600:.1f}시간)")
        return cached
    if not groups:
        raise SourceUnavailable("목록이 비어 있음")
    d = {"_fetched": time.time(), "groups": groups}
    CACHE.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
    log(f"sources cached: {len(groups)} groups, {got} phrases" + (f" · 실패 {errors}건" if errors else ""))
    d["_partial"] = bool(errors)
    return d


def genre_rank(g: str) -> int:
    ko = GENRE_KO.get(g, "")
    return GENRE_PRIORITY.index(ko) if ko in GENRE_PRIORITY else 20


def pick_candidates(groups: list[dict], limit: int) -> list[dict]:
    """장르 할당량의 3배까지 후보를 모은다 — 재생 확인 뒤 긴 악구를 우선 고르기 위해서."""
    by_genre: dict[str, list[dict]] = {}
    for g in groups:
        if g["instr"] in EXCLUDE_INSTR:
            continue
        ko = GENRE_KO.get(g["genre"], "국악")
        by_genre.setdefault(ko, []).append(g)

    def score(f):
        blob = " ".join([f.get("cmpstnNmKor") or "", f.get("phrsNmKor") or "", f.get("_genre") or ""])
        s = 0
        if WORK_BONUS.search(blob):
            s -= 2
        if f.get("singer"):
            s -= 1
        return s

    picked, used, per_comp = [], set(), {}
    for ko in GENRE_PRIORITY + [k for k in by_genre if k not in GENRE_PRIORITY]:
        quota = GENRE_QUOTA.get(ko, 0) * 4
        if not quota or ko not in by_genre:
            continue
        gs = sorted(by_genre[ko], key=lambda g: g["instr"])
        for g in gs:
            g["items"] = sorted(g["items"], key=score)
        got = 0
        idx = {id(g): 0 for g in gs}
        while got < quota:
            progressed = False
            for g in gs:
                while idx[id(g)] < len(g["items"]):
                    f = g["items"][idx[id(g)]]
                    idx[id(g)] += 1
                    pid = f["phraseCd"]
                    if not pid or pid in used:
                        continue
                    comp = f.get("cmpstnNmKor") or f.get("phrsNmKor") or ""
                    if per_comp.get(comp, 0) >= PER_COMPOSITION:
                        continue
                    used.add(pid)
                    per_comp[comp] = per_comp.get(comp, 0) + 1
                    picked.append({**f, "_instr": g["instr"], "_genre": g["genre"]})
                    got += 1
                    progressed = True
                    break
                if got >= quota:
                    break
            if not progressed:
                break
        log(f"  pool {ko}: {got}")
        if len(picked) >= limit:
            break
    return picked[:limit]


def select_verified(verified: list[dict]) -> list[dict]:
    """재생이 확인된 후보 중 장르 할당량만큼, 긴 악구를 우선하되 작품이 겹치지 않게.
    제목·연주자가 같은 악구는 가장 긴 하나만 남긴다."""
    out, per_comp, counts, seen = [], {}, {}, {}
    for t in sorted(verified, key=lambda t: -t["dur"]):
        ko = t["genreKo"]
        if counts.get(ko, 0) >= GENRE_QUOTA.get(ko, 0):
            continue
        comp = t.get("album") or t["title"]
        if per_comp.get(comp, 0) >= 2:
            continue
        key = (t["title"], t["artist"])
        if key in seen:
            continue
        seen[key] = 1
        per_comp[comp] = per_comp.get(comp, 0) + 1
        counts[ko] = counts.get(ko, 0) + 1
        out.append(t)
    return out


def play_url(code: str) -> str:
    return BASE + "/preSound/phrase/play.do?phrase_cd=" + urllib.parse.quote(code)


def probe(item: dict, deadline: float | None = None) -> dict | None:
    url = play_url(item["phraseCd"])
    for _ in range(2):
        left = PROBE_TIMEOUT if deadline is None else min(PROBE_TIMEOUT, deadline - time.monotonic())
        if left <= 1:
            return None
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA["User-Agent"], "Range": "bytes=0-2047"})
            with urllib.request.urlopen(req, timeout=left) as r:
                ct = (r.headers.get("Content-Type") or "").lower()
                size = int(r.headers.get("Content-Length") or 0)
                r.read(256)
            if "audio" not in ct or size <= 0:
                return None
            dur = round(size / 40000, 1)  # 320kbps CBR
            if dur < 10 or dur > 1200:
                return None
            return {"dur": dur, "size": size, "url": url}
        except Exception:  # noqa: BLE001
            time.sleep(0.4)
    return None


def _load_existing() -> list[dict]:
    """직전에 올린 국악 카탈로그의 곡 목록 (없거나 못 읽으면 빈 리스트)."""
    try:
        with gzip.open(OUT, "rt", encoding="utf-8") as fh:
            return list((json.load(fh) or {}).get("tracks") or [])
    except (OSError, ValueError, KeyError, TypeError):
        return []


def merge_previous(out: list[dict], prev: list[dict]) -> list[dict]:
    """이번에 고른 곡 뒤에 직전 카탈로그에만 있던 곡을 붙인다.
    목록을 덜 받았거나 재생 확인이 덜 된 회차에도 이미 모은 국악 곡이 사라지지 않게 한다."""
    if not prev:
        return out
    have = {t.get("id") for t in out}
    extra = [t for t in prev if t.get("id") and t["id"] not in have]
    room = max(0, max(TARGET, len(prev)) - len(out))
    return out + extra[:room]


def title_of(item: dict) -> str:
    work = re.sub(r"\s+", " ", (item.get("cmpstnNmKor") or "").replace("_", " ")).strip()
    phrase = re.sub(r"\s+", " ", (item.get("phrsNmKor") or "").replace("_", " ")).strip()
    work = re.sub(r"-\d{3}$", "", work)
    phrase = re.sub(r"\s+\d{3,}$", "", phrase)
    # 작품명 뒤에 붙은 악기·가창자 표기를 덜어 낸다
    work = re.sub(r"\s+(?:[가-힣]{2,4}\s+)?가창$", "", work)
    work = re.sub(r"\s+(?:대금|피리|해금|가야금|거문고|양금|아쟁|단소|소금|태평소|북|장구|꽹과리|징|바라|남창|여창|반주장구)$", "", work)
    if "-" in work and " " not in work:
        work = work.replace("-", " · ")
    if phrase and phrase != work:
        phrase = re.sub(r"\s+\d{3,}$", "", phrase)
        if work and work not in phrase:
            title = f"{work} — {phrase}"
        else:
            title = phrase or work
    else:
        title = work or phrase or item["phraseCd"]
    title = re.sub(r"(?<=[가-힣])\d{2,4}$", "", title)
    return re.sub(r"\s+", " ", title).strip()


def record(item: dict, probe_info: dict) -> dict:
    genre = GENRE_KO.get(item["_genre"], "국악")
    work = (item.get("cmpstnNmKor") or "").strip()
    singer = (item.get("singer") or "").strip()
    instr = item.get("_instr") or ""
    artist = singer or instr or "국립국악원"
    rhythm = (item.get("rhythm") or "").strip()
    title = title_of(item)
    note = GENRE_NOTE.get(genre, "국립국악원이 공개한 국악 디지털음원의 악구입니다.")
    if rhythm:
        note += f" 장단은 {rhythm}."
    if work and work not in title:
        note += f" 바탕이 된 곡은 《{work}》."
    return {
        "id": "gugak-" + item["phraseCd"].lower(),
        "title": title,
        "artist": artist,
        "composer": "",
        "creators": [artist],
        "year": None,
        "dur": probe_info["dur"],
        "genre": "korean-traditional",
        "genreKo": genre,
        "region": "KR",
        "scene": "",
        "era": "전통",
        "moods": MOOD.get(genre, ["새벽"]),
        "lic": "KOGL 1",
        "licKo": "공공누리 제1유형 — 출처표시",
        "stream": probe_info["url"],
        "streamAlt": probe_info["url"],
        "cors": False,
        "page": PAGE,
        "img": "",
        "source": "국립국악원 · 국악디지털음원",
        "publisher": "국립국악원",
        "subject": ", ".join(x for x in [item.get("_genre"), instr, work, rhythm] if x)[:120],
        "album": work or "국립국악원 국악디지털음원",
        "track": 0,
        "pop": 0,
        "size": probe_info["size"],
        "added": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "verified": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "note": note,
        "collector": "gugak",
    }


def main() -> int:
    force = "--refresh" in sys.argv
    prev = _load_existing()
    try:
        d = load_sources(force)
    except SourceUnavailable as e:
        log(f"국악 목록을 받을 수 없어 이번 회차는 국악 수집을 건너뜁니다 — {e}")
        log(f"기존 국악 카탈로그({OUT.name}, {len(prev)}곡)는 그대로 둡니다")
        print("::warning::국악원 목록 API를 받지 못해 이번 회차 국악 수집을 건너뛰었습니다 (기존 카탈로그 유지)", flush=True)
        return 0
    cands = pick_candidates(d["groups"], CANDIDATES)
    log(f"candidates: {len(cands)}")
    verified, failed = [], 0
    deadline = time.monotonic() + PROBE_BUDGET_S
    with ThreadPoolExecutor(max_workers=PROBE_WORKERS) as ex:
        futs = {ex.submit(probe, c, deadline): c for c in cands}
        try:
            for fut in as_completed(futs, timeout=max(1.0, deadline - time.monotonic())):
                c = futs[fut]
                try:
                    info = fut.result()
                except Exception:  # noqa: BLE001
                    info = None
                if info:
                    verified.append(record(c, info))
                else:
                    failed += 1
        except FuturesTimeout:
            pass
        skipped = sum(1 for f in futs if not f.done())
        for f in futs:
            f.cancel()
    out = select_verified(verified)
    if not out:
        log(f"재생이 확인된 곡이 없습니다 (verified 0 · failed {failed} · skipped {skipped}) — 기존 카탈로그({len(prev)}곡)를 그대로 둡니다")
        print("::warning::국악 재생 확인이 하나도 되지 않아 기존 카탈로그를 유지했습니다", flush=True)
        return 0
    out = merge_previous(out, prev)
    # 정상 회차는 후보의 60% 안팎이 재생 확인된다(2026-12-28: 276/464) — 절반 아래면 부분 수집으로 기록
    partial = bool(d.get("_partial")) or skipped > 0 or len(verified) < max(1, len(cands) // 2)
    log(f"verified: {len(verified)} (failed {failed} · skipped {skipped}) · selected {len(out)}" + (" · 부분 수집" if partial else ""))
    meta = {
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "total": len(out),
        "seconds": round(sum(t["dur"] for t in out)),
        "source": "국립국악원 국악디지털음원 (apis.gugak.go.kr)",
        "license": "공공누리 제1유형 — 출처표시",
        "verified": "모든 악구는 실제 오디오 응답으로 재생 가능 여부를 확인했습니다.",
        "verified_count": len(verified),
        "failed_probes": failed,
        "skipped_probes": skipped,
        "partial": partial,
        "groups": sorted({f"{c['_instr']} · {c['_genre']}" for c in cands}),
        "owner": "gugak",
        "purge_ids": "gugak-",
    }
    tmp = OUT.with_suffix(".tmp")
    with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=9) as fh:
        json.dump({"meta": meta, "tracks": out}, fh, ensure_ascii=False, separators=(",", ":"))
    tmp.replace(OUT)
    log(f"done: {len(out)} tracks · {meta['seconds'] / 60:.1f}min -> {OUT.name}")
    from collections import Counter
    log(Counter(t["genreKo"] for t in out).most_common())
    return 0


if __name__ == "__main__":
    sys.exit(main())
