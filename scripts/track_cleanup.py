#!/usr/bin/env python3
"""곡 정보 정리 — 깨진 제목 복구, 의미 없는 제목 보완, 빈 작곡가 채우기.

build_playable.normalize_tracks() 가 매 실행마다 카탈로그 전체에 이 규칙을 소급 적용한다.
규칙은 결정적(같은 입력 → 같은 결과)이고 멱등(여러 번 돌려도 결과가 같다)이라서,
매일 도는 수집이 기존 곡을 다시 합쳐도 수정한 내용이 되돌아가지 않는다.

원칙
- 원문은 지우지 않는다: 제목을 바꾸면 titleRaw 에, 아티스트를 바꾸면 artistRaw 에 옛 값을 남긴다.
- 확실한 것만 채운다: 작곡가는 Open Opus 의 정식 이름과 일치하고, 후보가 하나뿐이며,
  녹음보다 늦게 태어난 사람이 아닐 때만 넣는다. 애매하면 비워 둔다.
"""
import re

MOJI_MARKERS = ("Ã", "Â", "â€", "Ð", "Ñ")
_BAD = re.compile(r"[\x80-\x9f]")


def _marker_count(s: str) -> int:
    return sum(s.count(m) for m in MOJI_MARKERS) + len(_BAD.findall(s))


def repair_mojibake(value: str) -> str:
    """UTF-8 을 Latin-1 로 잘못 읽은 손상을 겹겹이 풀어 원래대로 돌린다. 풀리지 않으면 그대로 둔다."""
    if not isinstance(value, str) or _marker_count(value) == 0:
        return value
    cur = value
    for _ in range(40):
        if _marker_count(cur) == 0:
            break
        try:
            nxt = cur.encode("latin-1").decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            break
        if _marker_count(nxt) >= _marker_count(cur) and len(nxt) >= len(cur):
            break
        cur = nxt
    if _marker_count(cur) < _marker_count(value):
        return cur
    return value


_RUN = re.compile(r"[\u00c0-\u00ff\u0080-\u00bf]{2,}")


def repair_mojibake_runs(value: str) -> str:
    """온전한 글자와 손상이 섞인 제목은 손상된 구간만 따로 풀어 본다."""
    if not isinstance(value, str) or _marker_count(value) == 0:
        return value
    whole = repair_mojibake(value)
    if whole != value:
        return whole
    return _RUN.sub(lambda m: repair_mojibake(m.group(0)), value)


GENERIC_TITLE = re.compile(
    r"^(?:\W*|(?:track|untitled|unknown|no title|audio|part)[\s_\-#.]*\d*|\d{1,6}|\d{1,2}\s*[-.]\s*\d{1,2}|[0-9\s\-_.]{1,12})$",
    re.I,
)


def is_generic_title(title: str) -> bool:
    return bool(GENERIC_TITLE.match((title or "").strip()))


def _album_label(album: str, artist: str) -> str:
    a = re.sub(r"^\[[^\]]{1,40}\]\s*", "", album or "").strip()
    a = re.sub(r"\s*\[[^\]]{1,40}\]\s*$", "", a).strip()
    if artist and a.lower().startswith(artist.lower() + " - "):
        a = a[len(artist) + 3:].strip()
    return a[:60]


def label_generic_title(t: dict) -> None:
    """'01'·'Track 3'·'Untitled' 같은 제목에 앨범(또는 아티스트)을 붙여 목록에서 구분되게 한다."""
    title = (t.get("title") or "").strip()
    if t.get("titleRaw") or not is_generic_title(title) or len(title) > 24:
        return
    artist = (t.get("artist") or "").strip()
    album = _album_label(t.get("album") or "", artist)
    base = album or artist
    if not base:
        return
    # 순수한 1~3자리 번호나 'Track N'·'Untitled N' 일 때만 번호를 쓰고, 날짜·긴 숫자는 원문을 그대로 붙인다
    m = re.fullmatch(r"(?:(?:track|untitled|part)[\s_\-#.]*)?(\d{1,3})?", title, re.I)
    if m and m.group(1):
        label = m.group(1).lstrip("0") or "0"
    elif m and (t.get("track") or 0) > 0:
        label = str(t["track"])
    else:
        label = title
    t["titleRaw"] = title
    t["title"] = f"{base} · {label}"


def _dedupe(seq):
    return list(dict.fromkeys(seq))


def _segments(t: dict) -> list[str]:
    """아티스트·creators 를 이름 조각으로 나눈다 ('A · B', 'a, b ; c, d' 등)."""
    raw = []
    if t.get("creators"):
        raw += [c for c in t["creators"] if isinstance(c, str)]
    elif t.get("artist"):
        raw.append(t["artist"])
    segs = []
    for r in raw:
        for part in re.split(r"\s*[·;|]\s*", r):
            part = part.strip()
            if part:
                segs.append(part)
    return _dedupe(segs)


def _resolve(seg: str, full: dict, surname: dict, ambiguous: set) -> str:
    base = re.sub(r"\(.*?\)", "", seg).strip()
    low = base.lower()
    if low in full:
        return full[low]
    m = re.match(r"^([^,]+),\s*(.+)$", base)
    if m:
        k = (m.group(2) + " " + m.group(1)).lower()
        if k in full:
            return full[k]
        if m.group(2).strip().strip(".").isalpha() is False and len(m.group(2)) <= 6:
            pass
    parts = base.split()
    if len(parts) == 1:
        sn = parts[0].lower().strip(".")
        if len(sn) >= 5 and sn in surname and sn not in ambiguous:
            return surname[sn]
    return ""


def backfill_composer(t: dict, full: dict, surname: dict, ambiguous: set, performer_like: set, anachronistic) -> bool:
    """빈 작곡가를 채운다. 확실할 때만 True."""
    if t.get("composer") or not full:
        return False
    if (t.get("genreKo") or "") not in {"기악", "오페라", "성악", "클래식", "관현악", "독주", "피아노", "정악"}:
        return False
    segs = _segments(t)
    if len(segs) < 2:
        return False
    # 'A · B' 형식은 첫 조각이 대표 연주자다. LOC 주크박스의 '성, 이름 ; …' 형식은 순서에 뜻이 없어 전부 본다.
    loc_style = any(isinstance(c, str) and ";" in c for c in (t.get("creators") or [t.get("artist") or ""]))
    found = {}
    for seg in (segs if loc_style else segs[1:]):
        if re.search(r"orchestra|band|quartet|trio|chorus|choir|ensemble|symphony", seg, re.I):
            continue
        name = _resolve(seg, full, surname, ambiguous)
        if name and name.lower() not in performer_like:
            found[name] = seg
    # 한 명뿐일 때만 — 둘 이상이면 어느 쪽이 작곡가인지 알 수 없다
    if len(found) != 1:
        return False
    name, seg = next(iter(found.items()))
    if anachronistic(name, t.get("year")):
        return False
    if not loc_style and name.lower().split()[-1] in segs[0].lower():  # 연주자와 같은 성이면 건너뛴다
        return False
    t["composer"] = name
    artist = t.get("artist") or ""
    parts = [p for p in re.split(r"\s*·\s*", artist) if p.strip().lower() != seg.lower()]
    new_artist = " · ".join(parts)
    if new_artist and new_artist != artist and "artistRaw" not in t:
        t["artistRaw"] = artist
        t["artist"] = new_artist
    return True


def clean_track(t: dict, full: dict, surname: dict, ambiguous: set, performer_like: set, anachronistic) -> None:
    for key in ("title", "artist", "album"):
        v = t.get(key)
        if isinstance(v, str):
            fixed = repair_mojibake_runs(v)
            if fixed != v:
                if key == "title" and "titleRaw" not in t:
                    t["titleRaw"] = v
                t[key] = fixed
    label_generic_title(t)
    backfill_composer(t, full, surname, ambiguous, performer_like, anachronistic)
