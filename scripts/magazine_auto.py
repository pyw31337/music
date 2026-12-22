"""읽을거리 자동 생성 — 카탈로그에서 실제로 센 값만 글로 만든다(LLM·외부 호출 없음).

- 하루 한 편. 종류는 돌려 가며 고르고, 이미 쓴 주제는 다시 쓰지 않는다.
    new      오늘 새로 들어온 곡   (그날 added 가 50곡 이상일 때만)
    composer 작곡가 소개           (생몰 연도가 확인된 작곡가만, 사전 DB 아래)
    artist   연주자·레이블 소개    (곡 20개 이상)
    decade   연대별 한 장면
    genre    장르 소개             (곡 100개 이상)
- 글은 만든 날 값으로 굳혀 data/magazine_auto.json 에 쌓는다(최대 MAX_KEEP편).
  같은 날 여러 번 돌려도 같은 글이 나온다(멱등). 곡 id 가 사라지면 build() 가 빼준다.
- 수치는 모두 카탈로그 실측이다. 지어낸 숫자·평가는 쓰지 않는다(RULE #75).
"""
from __future__ import annotations

import json
import re
from collections import Counter
from datetime import date
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
ARCHIVE = DATA / "magazine_auto.json"
MAX_KEEP = 400
MIN_CHARS = 380      # 본문이 이보다 짧은 자동 글은 내지 않는다
MIN_TRACKS = 8       # 선반이 이보다 적은 글은 내지 않는다
MIN_LIVE = 6         # 보관 글의 살아 있는 곡이 이보다 줄면 폐기한다
AUTO_BAD = re.compile(r"kill|butcher|666|antichrist|satan|suicide|murder|rape|slaughter|gore|death", re.I)
_USABLE = lambda t: True   # author_magazine.ok 가 auto_articles() 에서 주입된다

# 작곡가 생몰 연도(확인된 것만). 목록에 없는 작곡가는 글로 만들지 않는다.
COMPOSER_YEARS = {
    "Giuseppe Verdi": ("주세페 베르디", 1813, 1901, "이탈리아"),
    "Giacomo Puccini": ("자코모 푸치니", 1858, 1924, "이탈리아"),
    "Charles Gounod": ("샤를 구노", 1818, 1893, "프랑스"),
    "Jules Massenet": ("쥘 마스네", 1842, 1912, "프랑스"),
    "Frédéric Chopin": ("프레데리크 쇼팽", 1810, 1849, "폴란드"),
    "Ruggero Leoncavallo": ("루제로 레온카발로", 1857, 1919, "이탈리아"),
    "Georges Bizet": ("조르주 비제", 1838, 1875, "프랑스"),
    "Irving Berlin": ("어빙 벌린", 1888, 1989, "미국"),
    "Gaetano Donizetti": ("가에타노 도니체티", 1797, 1848, "이탈리아"),
    "Gioachino Rossini": ("조아키노 로시니", 1792, 1868, "이탈리아"),
    "Ludwig van Beethoven": ("루트비히 판 베토벤", 1770, 1827, "독일"),
    "Sergei Rachmaninoff": ("세르게이 라흐마니노프", 1873, 1943, "러시아"),
    "Pietro Mascagni": ("피에트로 마스카니", 1863, 1945, "이탈리아"),
    "Felix Mendelssohn": ("펠릭스 멘델스존", 1809, 1847, "독일"),
    "Victor Herbert": ("빅터 허버트", 1859, 1924, "미국"),
    "John Philip Sousa": ("존 필립 수자", 1854, 1932, "미국"),
    "Vincenzo Bellini": ("빈첸초 벨리니", 1801, 1835, "이탈리아"),
    "Johannes Brahms": ("요하네스 브람스", 1833, 1897, "독일"),
    "Franz Liszt": ("프란츠 리스트", 1811, 1886, "헝가리"),
    "W.C. Handy": ("W.C. 핸디", 1873, 1958, "미국"),
    "Léo Delibes": ("레오 들리브", 1836, 1891, "프랑스"),
    "John Field": ("존 필드", 1782, 1837, "아일랜드"),
    "Pablo de Sarasate": ("파블로 데 사라사테", 1844, 1908, "스페인"),
    "Jacques Offenbach": ("자크 오펜바흐", 1819, 1880, "프랑스"),
    "Edvard Grieg": ("에드바르 그리그", 1843, 1907, "노르웨이"),
    "George Gershwin": ("조지 거슈윈", 1898, 1937, "미국"),
    "George Frideric Handel": ("게오르크 프리드리히 헨델", 1685, 1759, "독일"),
    "Antonin Dvorak": ("안토닌 드보르자크", 1841, 1904, "체코"),
    "Hector Berlioz": ("엑토르 베를리오즈", 1803, 1869, "프랑스"),
}

DECADE_NOTE = {
    1900: "음반이 막 상품이 되던 때로, 녹음은 나팔에 대고 직접 소리를 불어 넣는 어쿠스틱 방식이었습니다.",
    1910: "78회전 음반이 가정에 널리 퍼지던 시기입니다. 한 면에 몇 분밖에 담지 못해 곡이 짧게 다듬어졌습니다.",
    1920: "1925년 전기 녹음이 도입되며 소리의 폭이 넓어진 시기입니다. 재즈와 블루스, 댄스 밴드가 음반에 담겼습니다.",
    1990: "디지털 녹음과 컴퓨터 음악이 일반화되며 개인이 음반을 만들기 시작하던 때입니다.",
    2000: "인터넷 레이블이 늘어나며, 개인이 만든 음악이 무료로 공개되기 시작한 시기입니다.",
    2010: "스트리밍과 넷레이블이 함께 자라며, 라이선스를 열어 둔 음악이 꾸준히 늘어난 시기입니다.",
    2020: "가장 최근의 곡들입니다. 창작자가 직접 올린 음악과 새로운 도구로 만든 음악이 섞여 있습니다.",
}


def nf(n: int) -> str:
    return f"{n:,}"


def _spread(pool, quality, n=10, key_album=True):
    """품질순으로 고르되 같은 앨범·같은 제목이 겹치지 않게 n곡."""
    pool = sorted([t for t in pool if _USABLE(t) and not AUTO_BAD.search(t.get("title") or "")], key=lambda t: -quality(t))
    out, seen = [], set()
    for t in pool:
        k = (t.get("album") or "") if key_album and t.get("album") else re.sub(r"\s+", "", (t.get("title") or "").lower())
        if k in seen:
            continue
        seen.add(k)
        out.append(t["id"])
        if len(out) >= n:
            break
    return out


def _top(counter: Counter, n=3, skip=("", None, "Various Artists")):
    return [(k, v) for k, v in counter.most_common(n + 3) if k not in skip][:n]


def josa(word: str, with_final: str, without_final: str) -> str:
    """받침 유무에 따라 조사를 고른다(은/는, 이/가, 을/를, 이고/고 …). 한글이 아니면 받침 없음으로 본다."""
    for ch in reversed(str(word)):
        if "가" <= ch <= "힣":
            return with_final if (ord(ch) - 0xAC00) % 28 else without_final
        if ch.isalnum():
            return without_final
    return without_final


def _join(items):
    items = [str(i) for i in items]
    if len(items) <= 1:
        return "".join(items)
    return ", ".join(items[:-1]) + " 그리고 " + items[-1]


def _minutes(body):
    return max(2, round(sum(len(p.get("v", "")) for p in body) / 350))


def _mk(id_, cat, title, kicker, dek, letter, body, tracks, playlist, day):
    return {
        "id": id_, "cat": cat, "title": title, "kicker": kicker, "dek": dek,
        "letter": letter, "date": day.isoformat(), "minutes": _minutes(body),
        "body": body, "tracks": tracks, "playlist": playlist, "auto": True,
    }


# ---------------------------------------------------------------- 종류별 생성기
def make_new(tracks, quality, day, used):
    iso = day.isoformat()
    ids_ = f"auto-{iso.replace('-', '')}-new"
    if ids_ in used:
        return None
    today = [t for t in tracks if (t.get("added") or "")[:10] == iso]
    if len(today) < 50:
        return None
    genres = _top(Counter(t.get("genreKo") for t in today), 3)
    srcs = _top(Counter(t.get("source") for t in today), 2)
    years = [t["year"] for t in today if t.get("year")]
    body = [
        {"t": "p", "v": f"{iso.replace('-', '.')} 하루 동안 카탈로그에 새로 들어온 곡은 {nf(len(today))}곡입니다. 모두 재생 가능 여부를 확인한 뒤 올린 곡입니다."},
        {"t": "h2", "v": "무엇이 늘었나"},
        {"t": "p", "v": f"분류별로 가장 많이 늘어난 것은 {_join([f'{k}({nf(v)}곡)' for k, v in genres])}입니다." +
                       (f" 출처로는 {_join([k for k, _ in srcs])}에서 가져온 곡이 많았습니다." if srcs else "")},
    ]
    if years:
        body.append({"t": "p", "v": f"녹음·발표 연도는 {min(years)}년부터 {max(years)}년까지 걸쳐 있습니다."})
    body.append({"t": "p", "v": "아래 선반에는 오늘 들어온 곡 가운데 곡 정보가 비교적 잘 갖춰진 곡을 골랐습니다. 처음 보는 이름이라면 한 곡만 끝까지 들어 보세요."})
    tr = _spread(today, quality, 10)
    return _mk(ids_, "음악 이야기", f"{day.month}월 {day.day}일, 새로 들어온 곡들", "오늘의 새 곡",
               f"하루 사이 {nf(len(today))}곡이 늘었습니다. 그중 먼저 들어 볼 만한 곡을 골랐습니다.", "새", body, tr, "오늘의 새 곡", day)


def make_composer(tracks, quality, day, used):
    cnt = Counter(t.get("composer") for t in tracks if t.get("composer") in COMPOSER_YEARS)
    for name, n in cnt.most_common():
        ids_ = "auto-composer-" + re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
        if ids_ in used or n < 5:
            continue
        ko, b, d, country = COMPOSER_YEARS[name]
        mine = [t for t in tracks if t.get("composer") == name]
        yrs = [t["year"] for t in mine if t.get("year")]
        perf = _top(Counter(re.split(r"\s*·\s*", t.get("artist") or "")[0] for t in mine), 3)
        genres = _top(Counter(t.get("genreKo") for t in mine), 3)
        body = [
            {"t": "p", "v": f"{ko}({b}–{d}){josa(ko, '은', '는')} {country}의 작곡가입니다. 렛츠뮤직 카탈로그에는 그의 곡을 연주하거나 노래한 음반이 {nf(n)}곡 들어 있습니다."},
            {"t": "h2", "v": "카탈로그에서 보이는 모습"},
        ]
        if yrs:
            body.append({"t": "p", "v": f"이 음반들의 녹음 연도는 {min(yrs)}년부터 {max(yrs)}년까지입니다. 작곡가가 세상을 떠난 뒤에도 연주와 녹음이 이어졌다는 뜻입니다." if max(yrs) > d else f"이 음반들의 녹음 연도는 {min(yrs)}년부터 {max(yrs)}년까지입니다."})
        if genres:
            body.append({"t": "p", "v": f"분류로는 {_join([f'{k}({nf(v)}곡)' for k, v in genres])}이 많습니다." +
                                       (f" 연주자·단체로는 {_join([k for k, _ in perf])}의 이름이 자주 나옵니다." if perf else "")})
        body.append({"t": "p", "v": "같은 곡을 다른 연주자로 번갈아 들으면 해석의 차이가 들립니다. 선반은 한 곡이 한 번씩만 나오도록 골랐습니다."})
        tr = _spread(mine, quality, 10, key_album=False)
        return _mk(ids_, "작곡가", f"{ko}의 곡을 듣다", f"{ko} · {b}–{d}",
                   f"{country}의 작곡가 {ko}. 카탈로그에 담긴 {nf(n)}곡 가운데 먼저 들어 볼 곡을 골랐습니다.",
                   ko[0], body, tr, f"{ko} 선반", day)
    return None


def make_artist(tracks, quality, day, used):
    by = Counter(t.get("artist") for t in tracks)
    for name, n in by.most_common():
        if not name or name == "Various Artists" or n < 20 or re.search(r"\d", name):
            continue
        mine = [t for t in tracks if t.get("artist") == name]
        # 78회전 음반의 artist 칸은 올린 사람 이름인 경우가 있어, 넷레이블 음악에서만 아티스트 글을 쓴다
        if Counter(t.get("source") for t in mine).most_common(1)[0][0].find("넷레이블") < 0:
            continue
        ids_ = "auto-artist-" + re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:40]
        if ids_ == "auto-artist-" or ids_ in used:
            continue
        # 제목이 자극적인 곡이 5% 넘게 섞인 아티스트는 편집 글로 소개하지 않는다
        if sum(1 for t in mine if AUTO_BAD.search(t.get("title") or "")) > 0.05 * len(mine):
            continue
        yrs = [t["year"] for t in mine if t.get("year")]
        genres = _top(Counter(t.get("genreKo") for t in mine), 3)
        lic = _top(Counter(t.get("lic") for t in mine), 2)
        albums = {t.get("album") for t in mine if t.get("album")}
        src = _top(Counter(t.get("source") for t in mine), 1)
        body = [
            {"t": "p", "v": f"‘{name}’ 이름으로 올라온 곡이 카탈로그에 {nf(n)}곡 있습니다." +
                           (f" 곡들은 {len(albums)}개의 앨범에 나뉘어 있습니다." if albums else "")},
            {"t": "h2", "v": "어떤 음악인가"},
            {"t": "p", "v": (f"분류로는 {_join([f'{k}({nf(v)}곡)' for k, v in genres])} 순으로 많습니다. " if genres else "") +
                           (f"녹음·발표 연도는 {min(yrs)}년부터 {max(yrs)}년까지입니다." if yrs else "")},
            {"t": "p", "v": (f"출처는 {src[0][0]}{josa(src[0][0], '이고', '고')}, " if src else "") +
                           (f"라이선스는 {_join([k for k, _ in lic])}입니다. 라이선스 조건은 곡 상세 화면에서 곡마다 확인할 수 있습니다." if lic else "")},
        ]
        top_albums = [(k, v) for k, v in Counter(t.get("album") for t in mine if t.get("album")).most_common(3)]
        if top_albums:
            body.append({"t": "p", "v": "곡이 가장 많이 묶인 앨범은 " + _join([f"‘{k}’({nf(v)}곡)" for k, v in top_albums]) + "입니다. 앨범 단위로 이어 들으면 이 아티스트가 곡을 배열하는 방식이 보입니다."})
        peak = Counter(t["year"] for t in mine if t.get("year")).most_common(1)
        if peak:
            body.append({"t": "p", "v": f"곡이 가장 많이 발표된 해는 {peak[0][0]}년({nf(peak[0][1])}곡)입니다."})
        body.append({"t": "p", "v": "아래 선반은 앨범이 겹치지 않도록 한 곡씩 골랐습니다. 이름이 낯설다면, 마음에 드는 한 곡을 먼저 찾아 보세요."})
        tr = _spread(mine, quality, 10)
        return _mk(ids_, "음악 이야기", f"{name}의 곡들을 듣다", f"{name} · 아티스트 소개",
                   f"카탈로그에 {nf(n)}곡이 있는 이름, {name}. 대표로 들을 만한 곡을 골랐습니다.",
                   name[0].upper() if name[0].isascii() else name[0], body, tr, f"{name} 선반", day)
    return None


def make_decade(tracks, quality, day, used):
    cnt = Counter((t.get("year") or 0) // 10 * 10 for t in tracks if t.get("year"))
    for dec, n in sorted(cnt.items()):
        ids_ = f"auto-decade-{dec}"
        if dec not in DECADE_NOTE or ids_ in used or n < 50:
            continue
        mine = [t for t in tracks if (t.get("year") or 0) // 10 * 10 == dec]
        genres = _top(Counter(t.get("genreKo") for t in mine), 3)
        lic = _top(Counter(t.get("lic") for t in mine), 2)
        body = [
            {"t": "p", "v": f"{dec}년대에 만들어지거나 녹음된 곡이 카탈로그에 {nf(n)}곡 있습니다. {DECADE_NOTE[dec]}"},
            {"t": "h2", "v": "이 시대의 선반을 채운 것"},
            {"t": "p", "v": f"가장 많은 분류는 {_join([f'{k}({nf(v)}곡)' for k, v in genres])}입니다."},
            {"t": "p", "v": f"라이선스는 {_join([f'{k}({nf(v)}곡)' for k, v in lic])} 순입니다." +
                           (" 1928년 이전에 미국에서 발표된 음반은 저작권이 만료되어 자유롭게 들을 수 있습니다." if dec <= 1920 else "")},
            {"t": "p", "v": "선반은 같은 앨범이나 같은 제목이 겹치지 않도록 골랐습니다. 한 시대를 한 번에 훑는 용도로 들어 보세요."},
        ]
        tr = _spread(mine, quality, 12)
        return _mk(ids_, "음악 이야기", f"{dec}년대의 소리", f"{dec}년대 · 연대별 한 장면",
                   f"{dec}년대의 곡 {nf(n)}곡 가운데 먼저 들어 볼 곡을 골랐습니다.", "연", body, tr, f"{dec}년대 선반", day)
    return None


def make_genre(tracks, quality, day, used):
    cnt = Counter(t.get("genreKo") for t in tracks if t.get("genreKo"))
    for gname, n in cnt.most_common():
        ids_ = "auto-genre-" + re.sub(r"\W+", "-", gname).strip("-")
        if n < 100 or ids_ in used:
            continue
        mine = [t for t in tracks if t.get("genreKo") == gname]
        yrs = Counter((t["year"] // 10 * 10) for t in mine if t.get("year"))
        moods = _top(Counter(m for t in mine for m in (t.get("moods") or [])), 3)
        lic = _top(Counter(t.get("lic") for t in mine), 2)
        body = [
            {"t": "p", "v": f"‘{gname}’으로 분류된 곡이 카탈로그에 {nf(n)}곡 있습니다."},
            {"t": "h2", "v": "언제, 어떤 분위기로"},
        ]
        if yrs:
            body.append({"t": "p", "v": f"연대별로는 {_join([f'{k}년대({nf(v)}곡)' for k, v in yrs.most_common(3)])}에 몰려 있습니다."})
        if moods:
            body.append({"t": "p", "v": f"곡에 붙은 분위기 표지로는 {_join([k for k, _ in moods])}{josa(moods[-1][0], '이', '가')} 많습니다. 분위기 표지는 곡을 자동 분석해 붙인 것이라 참고용입니다."})
        body.append({"t": "p", "v": f"라이선스는 {_join([f'{k}({nf(v)}곡)' for k, v in lic])} 순입니다. 선반은 앨범이 겹치지 않도록 한 곡씩 골랐습니다."})
        tr = _spread(mine, quality, 10)
        return _mk(ids_, "음악 이야기", f"{gname}, 카탈로그 안의 한 갈래", f"{gname} · 장르 소개",
                   f"{nf(n)}곡이 담긴 ‘{gname}’ 갈래에서 먼저 들어 볼 곡을 골랐습니다.", gname[0], body, tr, f"{gname} 선반", day)
    return None


MAKERS = {"new": make_new, "composer": make_composer, "artist": make_artist, "decade": make_decade, "genre": make_genre}
ROTATION = ["new", "composer", "artist", "decade", "artist", "genre", "composer", "artist"]


def _load():
    try:
        d = json.loads(ARCHIVE.read_text(encoding="utf-8"))
        return d.get("articles", []), d.get("retired", [])
    except Exception:
        return [], []


def _chars(a):
    return sum(len(b.get("v", "")) for b in a.get("body", []))


def review(arts, by_id):
    """보관된 자동 글을 매번 다시 검사해 기준 미달이면 뺀다. (남길 글, 폐기 [(id, 사유)])"""
    keep, drop = [], []
    for a in arts:
        live = [t for t in a["tracks"] if t in by_id]
        titles = [re.sub(r"\s+", "", (by_id[t].get("title") or "").lower()) for t in live]
        if len(live) < MIN_LIVE:
            drop.append((a["id"], f"살아 있는 곡 {len(live)}곡"))
        elif _chars(a) < MIN_CHARS:
            drop.append((a["id"], f"본문 {_chars(a)}자"))
        elif len(titles) - len(set(titles)) > 2:
            drop.append((a["id"], "선반에 같은 제목이 너무 많음"))
        else:
            keep.append(a)
    return keep, drop


def auto_articles(tracks, by_id, quality, day: date, usable=None):
    """보관된 글을 검수하고, 오늘 글이 아직 없으면 하루 한 편을 만들어 더한 뒤, 보관된 전체를 돌려준다."""
    global _USABLE
    if usable:
        _USABLE = usable
    arts, retired = _load()
    arts, dropped = review(arts, by_id)
    for rid, why in dropped:
        print(f"magazine-auto: 폐기 {rid} — {why}")
        if rid not in retired:
            retired.append(rid)
    used = {a["id"] for a in arts} | set(retired)
    today_iso = day.isoformat()
    if not any(a.get("date") == today_iso for a in arts):
        start = day.toordinal() % len(ROTATION)
        for i in range(len(ROTATION)):
            kind = ROTATION[(start + i) % len(ROTATION)]
            a = MAKERS[kind](tracks, quality, day, used)
            if a and len(a["tracks"]) >= MIN_TRACKS and _chars(a) >= MIN_CHARS:
                arts.append(a)
                print(f"magazine-auto: +{a['id']} ({len(a['tracks'])}곡)")
                break
        else:
            print("magazine-auto: 오늘 새로 쓸 주제가 없습니다")
    arts = arts[-MAX_KEEP:]
    tmp = ARCHIVE.with_suffix(".tmp")
    tmp.write_text(json.dumps({"updated": today_iso, "retired": retired[-1000:], "articles": arts}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(ARCHIVE)
    out = []
    for a in arts:
        a = dict(a)
        a["tracks"] = [t for t in a["tracks"] if t in by_id]
        if a["tracks"]:
            out.append(a)
    return sorted(out, key=lambda a: a["date"], reverse=True)
