#!/usr/bin/env python3
"""
렛츠뮤직 playable catalog builder v1 (2026-12-07)

본서비스에 노출되는 모든 곡이 렛츠뮤직 자체 <audio> 플레이어에서 즉시 재생되도록
Internet Archive 아이템의 실제 파일 목록(/metadata/{id})에서 음원 URL을 확정하고,
HTTP Range 요청으로 재생 가능 여부를 검증한 카탈로그를 만든다.

원칙
- 재생 가능(`stream` 확정 + 검증) 음원만 `data/playable_catalog.json.gz`에 들어간다.
- 비음악(설교·라디오·인터뷰·팟캐스트·해시 문자열)은 수집 단계에서 제외한다.
- 라이선스는 PD / CC0 / CC BY / CC BY-SA 가 기본. 비상업(NC)·변경금지(ND) 곡은 전용 소스(`"restricted": True`)로만
  받아 `nc`/`nd` 표시를 달고, `data/license_policy.json` 하나로 끄거나 상한을 바꾼다. 라이선스 불명은 제외.
- 이미지는 archive.org 아이템 이미지(78회전 레이블 스캔·앨범 아트)를 쓰고,
  실패하면 화면에서 타이포 표지로 폴백한다(깨진 <img> 0건).
- 매일 실행하면 커서(page)를 이어받아 새 음원을 조금씩 더 검증·복구한다.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import gzip
import html
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import ai_genre  # noqa: E402
from track_cleanup import clean_track

DATA = Path(__file__).resolve().parent.parent / "data"
CATALOG = DATA / "playable_catalog.json.gz"
STATE = DATA / "playable_state.json"
CURATION = DATA / "curation.json"
FEATURED = DATA / "featured.json"
LICENSE_POLICY = DATA / "license_policy.json"
TAKEDOWNS = DATA / "takedowns.json"
UA = "letsmusic-catalog/1.0 (personal public-domain music archive; +https://pyw31337.github.io/music/)"

# ---------------------------------------------------------------- 소스 정의
# weight: 한 번 실행에서 페이지를 몇 장까지 볼지. 매일 커서를 이어받는다.
RESTRICTED_QUERY = "(licenseurl:*by-nc* OR licenseurl:*by-nd*)"
SOURCES = [
    {
        "key": "78rpm-pd",
        "label": "Internet Archive · 78회전 퍼블릭 도메인",
        "query": 'collection:78rpm AND mediatype:audio AND licenseurl:*publicdomain* AND year:[1900 TO 1928]',
        "pages": 6, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "gb-classical",
        "label": "Internet Archive · Great 78 클래식",
        "query": 'collection:georgeblood AND mediatype:audio AND year:[1900 TO 1928] AND subject:Classical',
        "pages": 4, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "gb-instrumental",
        "label": "Internet Archive · Great 78 기악",
        "query": 'collection:georgeblood AND mediatype:audio AND year:[1900 TO 1928] AND subject:Instrumental',
        "pages": 4, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "gb-opera",
        "label": "Internet Archive · Great 78 오페라·성악",
        "query": 'collection:georgeblood AND mediatype:audio AND year:[1900 TO 1928] AND subject:Opera',
        "pages": 3, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "gb-vocal",
        "label": "Internet Archive · Great 78 성악",
        "query": 'collection:georgeblood AND mediatype:audio AND year:[1900 TO 1928] AND subject:Vocal',
        "pages": 3, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "gb-jazz",
        "label": "Internet Archive · Great 78 재즈",
        "query": 'collection:georgeblood AND mediatype:audio AND year:[1900 TO 1928] AND subject:Jazz',
        "pages": 3, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "gb-blues",
        "label": "Internet Archive · Great 78 블루스",
        "query": 'collection:georgeblood AND mediatype:audio AND year:[1900 TO 1928] AND subject:Blues',
        "pages": 2, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "gb-folk",
        "label": "Internet Archive · Great 78 포크",
        "query": 'collection:georgeblood AND mediatype:audio AND year:[1900 TO 1928] AND subject:Folk',
        "pages": 2, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "gb-dance",
        "label": "Internet Archive · Great 78 춤곡",
        "query": 'collection:georgeblood AND mediatype:audio AND year:[1900 TO 1928] AND subject:Dance',
        "pages": 2, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "gb-country",
        "label": "Internet Archive · Great 78 컨트리",
        "query": 'collection:georgeblood AND mediatype:audio AND year:[1900 TO 1928] AND subject:Country',
        "pages": 1, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "gb-popular",
        "label": "Internet Archive · Great 78 대중음악",
        "query": 'collection:georgeblood AND mediatype:audio AND year:[1900 TO 1928] AND subject:Popular',
        "pages": 4, "rows": 100, "rights": "pd-by-year",
    },
    {
        "key": "netlabels",
        "label": "Internet Archive · 넷레이블 (CC)",
        "query": 'collection:netlabels AND mediatype:audio',
        "pages": 5, "rows": 100, "rights": "license-field",
    },
    {
        "key": "musopen",
        "label": "Internet Archive · Musopen",
        "query": 'collection:musopen AND mediatype:audio',
        "pages": 2, "rows": 100, "rights": "license-field",
    },
    # ---- 현대음악 (크리에이티브 커먼즈 넷레이블) ----
    {
        "key": "nl-ambient",
        "label": "Internet Archive · 넷레이블 앰비언트",
        "query": 'collection:netlabels AND mediatype:audio AND (subject:ambient OR subject:\"drone\" OR subject:\"field recording\")',
        "pages": 6, "rows": 100, "rights": "license-field", "scene": "현대",
    },
    {
        "key": "nl-electronic",
        "label": "Internet Archive · 넷레이블 일렉트로닉",
        "query": 'collection:netlabels AND mediatype:audio AND (subject:electronic OR subject:electronica OR subject:idm OR subject:downtempo OR subject:\"trip-hop\")',
        "pages": 6, "rows": 100, "rights": "license-field", "scene": "현대",
    },
    {
        "key": "nl-lofi",
        "label": "Internet Archive · 넷레이블 로파이·칠",
        "query": 'collection:netlabels AND mediatype:audio AND (subject:lofi OR subject:\"lo-fi\" OR subject:chillhop OR subject:chillout OR subject:\"chill out\")',
        "pages": 4, "rows": 100, "rights": "license-field", "scene": "현대",
    },
    {
        "key": "nl-postrock",
        "label": "Internet Archive · 넷레이블 포스트록",
        "query": 'collection:netlabels AND mediatype:audio AND (subject:\"post-rock\" OR subject:postrock OR subject:shoegaze OR subject:\"dream pop\")',
        "pages": 5, "rows": 100, "rights": "license-field", "scene": "현대",
    },
    {
        "key": "nl-neoclassical",
        "label": "Internet Archive · 넷레이블 네오클래시컬",
        "query": 'collection:netlabels AND mediatype:audio AND (subject:neoclassical OR subject:\"neo-classical\" OR subject:\"contemporary classical\" OR subject:minimal) ', 
        "pages": 4, "rows": 100, "rights": "license-field", "scene": "현대",
    },
    {
        "key": "nl-cinematic",
        "label": "Internet Archive · 넷레이블 시네마틱",
        "query": 'collection:netlabels AND mediatype:audio AND (subject:cinematic OR subject:\"film score\" OR subject:soundtrack OR subject:score)',
        "pages": 5, "rows": 100, "rights": "license-field", "scene": "현대",
    },
    # ---- 비상업(NC)·변경금지(ND) 조건 — 비상업으로 운영하는 동안만 싣는다 (license_policy.json) ----
    {
        "key": "cc-nc-korea",
        "label": "Internet Archive · 넷레이블 (비상업 CC)",
        "query": 'collection:netlabels AND mediatype:audio AND (korea OR korean OR seoul) AND ' + RESTRICTED_QUERY,
        "pages": 1, "rows": 100, "rights": "license-field", "scene": "현대", "restricted": True,
    },
    {
        "key": "cc-nc-netlabels",
        "label": "Internet Archive · 넷레이블 (비상업 CC)",
        "query": 'collection:netlabels AND mediatype:audio AND ' + RESTRICTED_QUERY,
        "pages": 3, "rows": 100, "rights": "license-field", "scene": "현대", "restricted": True,
    },
]

# 비음악 — 메타데이터 어느 필드에든 있으면 제외
SPOKEN = re.compile(
    r"\b(sermons?|preach\w*|radio|airchecks?|podcasts?|interviews?|lectures?|speeches?|talks?\s+show|"
    r"audiobooks?|audio\s*books?|storytelling|spoken\s*word|newscasts?|news\s*programs?|debates?|"
    r"conferences?|emisi[oó]n|programa\s+de\s+radio|predigt|predik\w*|conferencia|"
    r"field\s+recordings?|sound\s+effects?|test\s+tones?|tuning\s+note|"
    r"documentar\w*|comedy\s+sketch|stand[\s-]?up)\b",
    re.I,
)
SPOKEN_COLLECTIONS = {
    "librivoxaudio", "radio", "radioprograms", "sermons", "podcasts", "audio_bookspoetry",
    "oldradioprograms", "radioprograms", "78rpm_speech", "spokenword", "opensource_audio_speech",
    "american_storytellers", "education", "news", "tvarchive",
}
BAD_SUBJECTS = {"speech", "spoken word", "comedy", "sermon", "field recording", "radio", "interview",
                "audiobook", "poetry", "political", "lecture", "sound effect", "test"}
HASH_TITLE = re.compile(r"^(?:[0-9a-f]{10,}|[A-Za-z0-9+/=]{24,})$")

# 라이선스
LICENSE_OK = [
    (re.compile(r"publicdomain/zero|/zero/", re.I), "CC0", "크리에이티브 커먼즈 0 (퍼블릭 도메인 기증)"),
    (re.compile(r"publicdomain/mark|/mark/|licenses/publicdomain", re.I), "PD", "퍼블릭 도메인 마크"),
    (re.compile(r"licenses/by-sa/", re.I), "CC BY-SA", "크리에이티브 커먼즈 저작자표시-동일조건변경허락"),
    (re.compile(r"licenses/by/", re.I), "CC BY", "크리에이티브 커먼즈 저작자표시"),
]
LICENSE_BAD = re.compile(r"by-nc|by-nd|/nc/|/nd/|sampling|devnations", re.I)
# NC·ND 계열 — 'by-nd-nc'처럼 옛 순서로 적힌 주소도 같은 이름으로 모은다
RESTRICTED_RX = re.compile(r"creativecommons\.org/licenses/(by(?:-(?:nc|nd|sa))+)/\d", re.I)
RESTRICTED_KO = {"NC": "비영리", "ND": "변경금지", "SA": "동일조건변경허락"}
ADULT = re.compile(r"\b(porn\w*|xxx|hentai)\b", re.I)
VARIOUS = re.compile(r"^(v\.?/?a\.?|various(\s+artists?)?|compilation|unknown)$", re.I)


def restricted_license(url: str) -> tuple[str, str] | None:
    """NC·ND 라이선스 주소 → (표기, 한글 이름). 그 밖의 라이선스는 None."""
    m = RESTRICTED_RX.search(url or "")
    parts = set(m.group(1).upper().split("-")) if m else set()
    if not parts & {"NC", "ND"}:
        return None
    use = [p for p in ("NC", "ND", "SA") if p in parts]
    return "CC BY-" + "-".join(use), "저작자표시-" + "-".join(RESTRICTED_KO[p] for p in use)


def load_policy() -> dict:
    """비상업 곡 스위치. 파일이 없거나 깨지면 싣지 않는 쪽(안전한 쪽)으로 읽는다."""
    try:
        p = json.loads(LICENSE_POLICY.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        p = {}
    return {"allow_nc": p.get("allow_nc") is True, "allow_nd": p.get("allow_nd") is True,
            "max_restricted_tracks": int(p.get("max_restricted_tracks") or 0)}


def is_restricted(t: dict) -> bool:
    return bool(t.get("nc") or t.get("nd"))


def add_track_within_cap(tracks: dict, track: dict, restricted_now: int, cap: int) -> tuple[str, int]:
    """비상업(NC·ND) 곡 수 상한을 지키며 트랙을 넣는다 → ('added'|'duplicate'|'capped', 새 비상업 곡 수).

    상한은 곡 단위로 센다(2026-12-30: 페이지 시작 때만 세 곡이 상한을 101곡 넘어섰고,
    상한을 넘긴 뒤에는 수집 전체가 멈췄다). 무료 라이선스 곡은 상한과 무관하게 넣는다."""
    tid = track.get("id")
    if not tid or tid in tracks:
        return "duplicate", restricted_now
    if is_restricted(track):
        if restricted_now >= cap:
            return "capped", restricted_now
        restricted_now += 1
    tracks[tid] = track
    return "added", restricted_now


def policy_allows(t: dict, policy: dict) -> bool:
    return (not t.get("nc") or policy["allow_nc"]) and (not t.get("nd") or policy["allow_nd"])

# 장르
GENRE_MAP = {
    "jazz": ("재즈", "jazz"), "blues": ("블루스", "blues"), "classical": ("클래식", "classical"),
    "opera": ("오페라", "opera"), "vocal": ("성악", "vocal"), "orchestral": ("관현악", "classical"),
    "instrumental": ("기악", "classical"), "chamber": ("실내악", "classical"),
    "piano": ("피아노", "classical"), "keyboard": ("건반", "classical"),
    "folk": ("포크", "folk"), "country": ("컨트리", "folk"), "oldtime": ("옛 노래", "folk"),
    "dance": ("춤곡", "dance"), "waltz": ("왈츠", "dance"), "tango": ("탱고", "world"),
    "popular": ("대중음악", "popular"), "pop": ("팝", "popular"), "latin": ("라틴", "world"),
    "world": ("월드", "world"), "gospel": ("가스펠", "gospel"), "christmas": ("크리스마스", "seasonal"),
    "ragtime": ("래그타임", "jazz"), "march": ("행진곡", "march"), "military": ("군악", "march"),
    "electronic": ("전자", "electronic"), "ambient": ("앰비언트", "electronic"),
    "hip-hop": ("힙합", "electronic"), "hiphop": ("힙합", "electronic"), "rock": ("록", "rock"),
    "indie": ("인디", "rock"), "acoustic": ("어쿠스틱", "folk"), "singer-songwriter": ("싱어송라이터", "folk"),
    "soundtrack": ("사운드트랙", "stage"), "experimental": ("실험", "electronic"),
    "chillout": ("칠아웃", "electronic"), "downtempo": ("다운템포", "electronic"),
    "trip-hop": ("트립합", "electronic"), "lo-fi": ("로파이", "electronic"),
    # 현대음악
    "lofi": ("로파이", "modern"), "chillhop": ("로파이", "modern"),
    "ambient": ("앰비언트", "modern"), "drone": ("드론", "modern"),
    "neoclassical": ("네오클래시컬", "modern"), "neo-classical": ("네오클래시컬", "modern"),
    "contemporary classical": ("네오클래시컬", "modern"), "minimal": ("미니멀", "modern"),
    "minimalism": ("미니멀", "modern"), "new age": ("뉴에이지", "modern"),
    "post-rock": ("포스트록", "modern"), "postrock": ("포스트록", "modern"),
    "post rock": ("포스트록", "modern"), "shoegaze": ("슈게이즈", "modern"),
    "dream pop": ("드림팝", "modern"), "dreampop": ("드림팝", "modern"),
    "cinematic": ("시네마틱", "modern"), "film score": ("시네마틱", "modern"),
    "score": ("시네마틱", "modern"), "electronica": ("일렉트로닉", "modern"),
    "idm": ("IDM", "modern"), "glitch": ("글리치", "modern"),
    # 국내 음악
    "gugak": ("국악", "korean"), "korean traditional": ("국악", "korean"),
    "traditional korean": ("국악", "korean"), "minyo": ("민요", "korean"),
    "pansori": ("판소리", "korean"), "gayageum": ("국악", "korean"),
    "geomungo": ("국악", "korean"), "haegeum": ("국악", "korean"),
    "daegeum": ("국악", "korean"), "ajaeng": ("국악", "korean"),
    "korean indie": ("한국 인디", "korean"), "k-indie": ("한국 인디", "korean"),
    "korean hip hop": ("한국 힙합", "korean"), "korean hip-hop": ("한국 힙합", "korean"),
    "k-hip-hop": ("한국 힙합", "korean"), "korean rock": ("한국 록", "korean"),
    "korean": ("한국 음악", "korean"), "korea": ("한국 음악", "korean"),
    "seoul": ("한국 음악", "korean"),
}
KOREAN_RX = re.compile(r"(국악|판소리|민요|가야금|거문고|해금|대금|아쟁|아리랑|한국|조선|korean|korea|seoul|gugak|pansori|minyo)", re.I)
MODERN_GENRES = {
    "앰비언트", "드론", "네오클래시컬", "미니멀", "뉴에이지", "포스트록", "슈게이즈",
    "드림팝", "시네마틱", "일렉트로닉", "IDM", "글리치", "로파이", "다운템포", "칠아웃",
    "트립합", "실험", "전자",
}
GENRE_KO = {v[1]: v[0] for v in GENRE_MAP.values()}
ERA_LABEL = [(1900, "1890년대 이전"), (1910, "1900년대"), (1920, "1910년대"), (1930, "1920년대"),
             (1950, "1930–40년대"), (1970, "1950–60년대"), (1990, "1970–80년대"),
             (2010, "1990–2000년대"), (2100, "2010년대 이후")]

# 주요 작곡가 한글명·생몰년 (UI 표기용). Open Opus 덤프에서 생몰년을 보강한다.
COMPOSER_KO = {
    "Johann Sebastian Bach": ("요한 제바스티안 바흐", "1685–1750"),
    "Ludwig van Beethoven": ("루트비히 판 베토벤", "1770–1827"),
    "Wolfgang Amadeus Mozart": ("볼프강 아마데우스 모차르트", "1756–1791"),
    "Franz Schubert": ("프란츠 슈베르트", "1797–1828"),
    "Frédéric Chopin": ("프레데리크 쇼팽", "1810–1849"),
    "Frederic Chopin": ("프레데리크 쇼팽", "1810–1849"),
    "Pyotr Ilyich Tchaikovsky": ("표트르 일리치 차이콥스키", "1840–1893"),
    "Peter Ilyich Tchaikovsky": ("표트르 일리치 차이콥스키", "1840–1893"),
    "Johannes Brahms": ("요하네스 브람스", "1833–1897"),
    "Franz Liszt": ("프란츠 리스트", "1811–1886"),
    "Giuseppe Verdi": ("주세페 베르디", "1813–1901"),
    "Giacomo Puccini": ("자코모 푸치니", "1858–1924"),
    "Antonín Dvořák": ("안토닌 드보르자크", "1841–1904"),
    "Antonin Dvorak": ("안토닌 드보르자크", "1841–1904"),
    "Richard Wagner": ("리하르트 바그너", "1813–1883"),
    "Robert Schumann": ("로베르트 슈만", "1810–1856"),
    "Felix Mendelssohn": ("펠릭스 멘델스존", "1809–1847"),
    "Joseph Haydn": ("프란츠 요제프 하이든", "1732–1809"),
    "Franz Joseph Haydn": ("프란츠 요제프 하이든", "1732–1809"),
    "George Frideric Handel": ("게오르크 프리드리히 헨델", "1685–1759"),
    "Georg Friedrich Händel": ("게오르크 프리드리히 헨델", "1685–1759"),
    "Claude Debussy": ("클로드 드뷔시", "1862–1918"),
    "Maurice Ravel": ("모리스 라벨", "1875–1937"),
    "Sergei Rachmaninoff": ("세르게이 라흐마니노프", "1873–1943"),
    "Sergei Rachmaninov": ("세르게이 라흐마니노프", "1873–1943"),
    "Igor Stravinsky": ("이고르 스트라빈스키", "1882–1971"),
    "Gustav Mahler": ("구스타프 말러", "1860–1911"),
    "Johann Strauss II": ("요한 슈트라우스 2세", "1825–1899"),
    "Johann Strauss Jr": ("요한 슈트라우스 2세", "1825–1899"),
    "Johann Strauss Jr.": ("요한 슈트라우스 2세", "1825–1899"),
    "Antonio Vivaldi": ("안토니오 비발디", "1678–1741"),
    "George Gershwin": ("조지 거슈윈", "1898–1937"),
    "Edvard Grieg": ("에드바르 그리그", "1843–1907"),
    "Camille Saint-Saëns": ("카미유 생상스", "1835–1921"),
    "Gabriel Fauré": ("가브리엘 포레", "1845–1924"),
    "César Franck": ("세자르 프랑크", "1822–1890"),
    "Bedřich Smetana": ("베드르지흐 스메타나", "1824–1884"),
    "Jean Sibelius": ("장 시벨리우스", "1865–1957"),
    "Nikolai Rimsky-Korsakov": ("니콜라이 림스키코르사코프", "1844–1908"),
    "Modest Mussorgsky": ("모데스트 무소륵스키", "1839–1881"),
    "Alexander Borodin": ("알렉산드르 보로딘", "1833–1887"),
    "Gaetano Donizetti": ("가에타노 도니체티", "1797–1848"),
    "Gioachino Rossini": ("조아키노 로시니", "1792–1868"),
    "Ruggero Leoncavallo": ("루제로 레온카발로", "1857–1919"),
    "Pietro Mascagni": ("피에트로 마스카니", "1863–1945"),
    "Jules Massenet": ("쥘 마스네", "1842–1912"),
    "Charles Gounod": ("샤를 구노", "1818–1893"),
    "Jacques Offenbach": ("자크 오펜바흐", "1819–1880"),
    "Arthur Sullivan": ("아서 설리번", "1842–1900"),
    "Stephen Foster": ("스티븐 포스터", "1826–1864"),
    "Scott Joplin": ("스콧 조플린", "1868–1917"),
    "John Philip Sousa": ("존 필립 수자", "1854–1932"),
    "Irving Berlin": ("어빙 벌린", "1888–1989"),
    "Cole Porter": ("콜 포터", "1891–1964"),
    "Jerome Kern": ("제롬 컨", "1885–1945"),
    "Duke Ellington": ("듀크 엘링턴", "1899–1974"),
    "W.C. Handy": ("W. C. 핸디", "1873–1958"),
    "Pablo de Sarasate": ("파블로 데 사라사테", "1844–1908"),
    "Niccolò Paganini": ("니콜로 파가니니", "1782–1840"),
    "Mikhail Glinka": ("미하일 글린카", "1804–1857"),
    "Carl Maria von Weber": ("카를 마리아 폰 베버", "1786–1826"),
    "Christoph Willibald Gluck": ("크리스토프 빌리발트 글루크", "1714–1787"),
    "Domenico Scarlatti": ("도메니코 스카를라티", "1685–1757"),
    "Arcangelo Corelli": ("아르칸젤로 코렐리", "1653–1713"),
    "Henry Purcell": ("헨리 퍼셀", "1659–1695"),
    "Jean-Philippe Rameau": ("장필리프 라모", "1683–1764"),
    "Isaac Albéniz": ("이사크 알베니스", "1860–1909"),
    "Enrique Granados": ("엔리케 그라나도스", "1867–1916"),
    "Manuel de Falla": ("마누엘 데 파야", "1876–1946"),
    "Heitor Villa-Lobos": ("에이토르 빌라로부스", "1887–1959"),
}

# 한 사람의 성만으로 작곡가를 단정하기 위험한 성 — 정식 이름이 있어야만 인정
AMBIGUOUS_SURNAMES = {"wagner", "strauss", "weber", "harris", "barber", "elgar", "foster", "sullivan",
                      "bach", "mozart", "haydn", "schumann", "schubert", "fischer", "miller", "davis"}
# 연주자로 더 유명해 단독으로는 작곡가로 세우지 않는 이름 (다른 작곡가가 함께 있으면 그쪽을 택한다)
PERFORMER_LIKE = {"fritz kreisler", "enrico caruso", "john mccormack", "amelita galli-curci",
                  "jascha heifetz", "mischa elman", "efrem zimbalist", "pablo casals"}

STREAM_FORMATS = ["VBR MP3", "128Kbps MP3", "64Kbps MP3", "32Kbps MP3", "Ogg Vorbis", "Flac"]
LABEL_LIMIT = 26  # 아이템 하나에서 가져올 최대 트랙(앨범) 수


def log(*a):
    print(*a, flush=True)


def http_get(url: str, timeout: int = 30, tries: int = 3) -> bytes:
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(0.6 * (i + 1))
    raise last  # type: ignore[misc]


def http_ok(url: str, timeout: int = 25) -> tuple[bool, int, str]:
    """Range 요청으로 실제 오디오 응답을 확인한다. (HEAD는 302만 오므로 GET 2KB)"""
    for i in range(2):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Range": "bytes=0-2047"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                ct = (r.headers.get("Content-Type") or "").lower()
                r.read(512)
                return r.status in (200, 206) and ("audio" in ct or "octet-stream" in ct), r.status, ct
        except urllib.error.HTTPError as e:
            if e.code in (404, 403, 410):
                return False, e.code, ""
            time.sleep(0.5)
        except Exception:  # noqa: BLE001
            time.sleep(0.5)
    return False, 0, ""


def clean(s) -> str:
    s = html.unescape(str(s or ""))
    s = unicodedata.normalize("NFC", s)
    return re.sub(r"\s+", " ", s).strip()


def as_list(v) -> list:
    if v is None:
        return []
    return v if isinstance(v, list) else [v]


def parse_len(v) -> float | None:
    if v is None:
        return None
    s = str(v).strip()
    if not s:
        return None
    try:
        if ":" in s:
            parts = [float(p) for p in s.split(":")]
            sec = 0.0
            for p in parts:
                sec = sec * 60 + p
            return sec
        return float(s)
    except ValueError:
        return None


def license_of(meta: dict, rights_mode: str, year: int | None) -> tuple[str, str] | None:
    lic = clean(meta.get("licenseurl"))
    if lic:
        if LICENSE_BAD.search(lic):
            return None
        for rx, name, desc in LICENSE_OK:
            if rx.search(lic):
                return name, desc
        return None
    if rights_mode == "pd-by-year" and year and year <= 1928:
        return "PD", "1928년 이전 미국 발표 음반 — 퍼블릭 도메인"
    return None


def split_subjects(subjects: list[str]) -> list[str]:
    out = []
    for s in subjects:
        for part in re.split(r"[;/,]", s):
            part = part.strip()
            if part:
                out.append(part)
    return out


def genre_of(subjects: list[str], title: str) -> tuple[str, str] | None:
    for s in subjects:
        key = s.strip().lower()
        if key in GENRE_MAP:
            ko, fam = GENRE_MAP[key]
            return ko, fam
    t = title.lower()
    for word, (ko, fam) in GENRE_MAP.items():
        if re.search(r"\b" + re.escape(word) + r"\b", t):
            return ko, fam
    return None


def default_genre(src_key: str) -> tuple[str, str]:
    if src_key.startswith("78") or src_key.startswith("gb-"):
        return "옛 노래", "folk"
    if src_key.startswith(("netlabels", "nl-")):
        return "전자", "electronic"
    if src_key.startswith("musopen"):
        return "클래식", "classical"
    return "기타", "other"


def is_nonmusic(meta: dict, title: str, subjects: list[str]) -> bool:
    blob = " ".join([title] + subjects + as_list(meta.get("creator")) + [clean(meta.get("description"))[:400]])
    if SPOKEN.search(blob):
        return True
    if {s.strip().lower() for s in subjects} & BAD_SUBJECTS:
        return True
    colls = {c.strip().lower() for c in as_list(meta.get("collection"))}
    if colls & SPOKEN_COLLECTIONS:
        return True
    if HASH_TITLE.match(title.strip()):
        return True
    return False


def era_of(year: int | None) -> str:
    if not year:
        return "연도 미상"
    for edge, label in ERA_LABEL:
        if year < edge:
            return label
    return "2000년대 이후"


def mood_of(genre_ko: str, title: str, year: int | None) -> list[str]:
    t = title.lower()
    moods = []
    if genre_ko in ("클래식", "피아노", "실내악", "기악"):
        moods += ["집중", "새벽"]
    if genre_ko in ("재즈", "블루스", "래그타임"):
        moods += ["밤", "저녁"]
    if genre_ko in ("포크", "옛 노래", "컨트리"):
        moods += ["산책", "주말 아침"]
    if genre_ko in ("전자", "앰비언트", "칠아웃"):
        moods += ["집중", "밤"]
    if genre_ko in ("춤곡", "왈츠"):
        moods += ["저녁", "주말 아침"]
    if genre_ko in ("오페라", "성악", "가스펠"):
        moods += ["저녁"]
    # 장르 규칙이 없던 곳(2026-12-22): 빈 무드가 곡의 약 22%였다. 장르가 주는 대표 분위기만 붙인다.
    if genre_ko in ("어쿠스틱", "월드", "인디", "대중음악", "팝"):
        moods += ["산책", "저녁"]
    if genre_ko in ("로파이", "다운템포", "트립합", "드림팝", "슈게이즈"):
        moods += ["집중", "저녁"]
    if genre_ko in ("실험", "드론", "미니멀", "IDM", "글리치", "일렉트로닉", "신스팝"):
        moods += ["집중", "밤"]
    if genre_ko in ("시네마틱", "사운드트랙", "포스트록", "뉴에이지", "네오클래시컬"):
        moods += ["밤", "새벽"]
    if genre_ko in ("록", "한국 록", "힙합", "한국 힙합", "디스코", "행진곡", "사물놀이"):
        moods += ["주말 아침", "저녁"]
    # 2026-12-24 늘어난 장르
    if genre_ko in ("하우스", "테크노", "트랜스", "드럼앤베이스", "덥스텝", "베이퍼웨이브", "R&B", "덥"):
        moods += ["밤", "저녁"]
    if genre_ko in ("라틴", "살사", "스카", "아프리카", "펑크(Funk)", "발칸·집시", "동요", "펑크 록"):
        moods += ["주말 아침", "저녁"]
    if genre_ko in ("보사노바", "플라멩코", "탱고", "소울", "라운지", "싱어송라이터"):
        moods += ["저녁", "밤"]
    if genre_ko in ("켈틱", "레게", "인도·중동"):
        moods += ["산책", "주말 아침"]
    if genre_ko == "메탈":
        moods += ["밤"]
    if genre_ko == "칩튠":
        moods += ["집중", "주말 아침"]
    if genre_ko in ("민요", "정악", "정가", "산조", "판소리", "무악", "잡가", "독주"):
        moods += ["산책", "새벽"]
    if re.search(r"lullab|berceuse|자장|nocturne|nacht|night|moon|달", t):
        moods.append("밤")
    if re.search(r"spring|fr[uü]hl|봄|morning|morgen", t):
        moods.append("주말 아침")
    return list(dict.fromkeys(moods))[:3]


def build_composer_index(openopus_path: Path | None):
    """이름·성씨 → 정식 표기. 동명이 성씨는 제외해 오분류를 막는다."""
    full, by_surname = {}, defaultdict(list)
    if openopus_path and openopus_path.exists():
        try:
            data = json.loads(openopus_path.read_text())
            for c in data.get("composers", []):
                name = clean(c.get("complete_name"))
                if name:
                    full[name.lower()] = name
                    by_surname[c.get("name", "").lower()].append(name)
        except Exception as e:  # noqa: BLE001
            log("openopus load failed", e)
    for name in COMPOSER_KO:
        full.setdefault(name.lower(), name)
        by_surname.setdefault(name.split()[-1].lower(), []).append(name)
    unique = {k: v[0] for k, v in by_surname.items() if len(set(v)) == 1}
    return full, unique


_BIRTH: dict[str, int] = {}


def load_birth_years(path: Path | None) -> dict[str, int]:
    """Open Opus 덤프에서 작곡가 생년을 읽어, 녹음 연도보다 뒤에 태어난 이름을 걸러낼 수 있게 한다."""
    out = {}
    if path and path.exists():
        try:
            data = json.loads(path.read_text())
            for c in data.get("composers", []):
                name = clean(c.get("complete_name"))
                m = re.match(r"(\d{4})", str(c.get("birth") or ""))
                if name and m:
                    out[name] = int(m.group(1))
        except Exception:  # noqa: BLE001
            pass
    return out


def anachronistic(composer: str, year: int | None) -> bool:
    """녹음 연도보다 12년 이상 늦게 태어난 작곡가는 크레딧 오류로 본다."""
    if not composer or not year:
        return False
    birth = _BIRTH.get(composer)
    return bool(birth and birth > year - 12)


def find_composer(creators: list[str], title: str, full: dict, surname: dict, context: str = "") -> tuple[str, str]:
    """(composer 정식 표기, creator에서 매진 항목)
    - 정식 이름 일치를 우선하고, 성만으로의 추정은 위험한 경우 건너뛴다.
    - 연주자로 더 유명한 이름은 다른 작곡가가 함께 있을 때 양보한다.
    - 작곡가의 성이 제목·식별자(context)에도 나타날 때만 인정해 원본 메타데이터의
      잘못된 크레딧(예: 관계없는 곡에 붙은 이름)을 걸러낸다."""
    hay = (title + " " + context).lower()

    def corroborated(name: str) -> bool:
        if not context and not title:
            return True
        parts = [p for p in re.split(r"[\s.]+", name.lower()) if len(p) > 2]
        return any(p in hay for p in parts)

    matches: list[tuple[str, str]] = []
    for c in creators:
        low = c.lower().strip()
        base = re.sub(r"\(.*?\)", "", c).strip()
        low2 = base.lower()
        cand = None
        if low in full:
            cand = full[low]
        elif low2 in full:
            cand = full[low2]
        else:
            m = re.match(r"^([^,]+),\s*(.+)$", base)
            if m and (m.group(2) + " " + m.group(1)).lower() in full:
                cand = full[(m.group(2) + " " + m.group(1)).lower()]
            else:
                parts = base.split()
                if parts:
                    sn = parts[-1].lower().strip(".")
                    long_enough = len(base) > len(sn) + 2 or (len(parts) == 1 and len(sn) >= 5)
                    if sn in surname and long_enough and sn not in AMBIGUOUS_SURNAMES:
                        cand = surname[sn]
        if cand:
            matches.append((cand, c))
    matches = [m for m in matches if corroborated(m[0])]
    if matches:
        strong = [m for m in matches if m[0].lower() not in PERFORMER_LIKE]
        return (strong or matches)[0]
    # 제목에 성씨만 등장하는 경우 — 확실한 성만 인정
    for sn, name in surname.items():
        if len(sn) > 4 and sn not in AMBIGUOUS_SURNAMES and re.search(r"\b" + re.escape(sn) + r"\b", title, re.I):
            return name, ""
    return "", ""


def pick_files(meta: dict) -> list[dict]:
    files = meta.get("files") or []
    out = []
    for idx, f in enumerate(files):
        fmt = (f.get("format") or "").strip()
        name = f.get("name") or ""
        low = name.lower()
        if fmt not in STREAM_FORMATS:
            continue
        if not low.endswith((".mp3", ".ogg", ".flac")):
            continue
        dur = parse_len(f.get("length"))
        if dur is None:
            continue
        out.append({"name": name, "format": fmt, "dur": dur, "title": clean(f.get("title")), "idx": idx,
                    "artist": clean(f.get("artist")), "album": clean(f.get("album"))})
    # 앨범 트랙은 파일 순서를 유지, 포맷은 mp3 우선
    out.sort(key=lambda x: (0 if "mp3" in x["format"].lower() else 1 if "ogg" in x["format"].lower() else 2, x["idx"]))
    # 같은 곡의 다른 포맷 중복 제거 (제목/길이 기준)
    seen, uniq = set(), []
    for f in out:
        key = (re.sub(r"\W+", "", (f["title"] or f["name"]).lower()), round(f["dur"]))
        if key in seen:
            continue
        seen.add(key)
        uniq.append(f)
    return uniq


def stream_url(ident: str, name: str) -> str:
    return "https://archive.org/download/" + urllib.parse.quote(ident) + "/" + urllib.parse.quote(name)


def cover_of(ident: str, files: list[dict]) -> str:
    """archive.org가 아이템 대표 이미지(78회전 레이블 스캔·자켓)를 리사이즈해 주는 주소.
    파일 경로를 직접 조립하면 이름 변경·인코딩 문제로 404가 잦아 서비스 이미지를 쓴다."""
    return "https://archive.org/services/img/" + urllib.parse.quote(ident)


def process_item(doc: dict, src: dict, comp_full: dict, comp_surname: dict) -> tuple[list[dict], str]:
    ident = doc.get("identifier", "")
    if not ident:
        return [], "no-id"
    try:
        meta = json.loads(http_get("https://archive.org/metadata/" + urllib.parse.quote(ident)))
    except Exception:  # noqa: BLE001
        return [], "metadata-fail"
    md = meta.get("metadata") or {}
    files_all = meta.get("files") or []
    title = clean(doc.get("title") or md.get("title"))
    subjects = split_subjects([clean(s) for s in as_list(md.get("subject") or doc.get("subject"))])
    creators = [clean(c) for c in as_list(md.get("creator") or doc.get("creator"))]
    if is_nonmusic(md, title, subjects):
        return [], "nonmusic"
    year = None
    for raw in (doc.get("year"), md.get("date"), md.get("year"), md.get("publicdate")):
        m = re.search(r"(1[5-9]\d\d|20\d\d)", str(raw or ""))
        if m:
            year = int(m.group(1))
            break
    lic_url = clean(md.get("licenseurl"))
    if src.get("restricted"):
        lic = restricted_license(lic_url)
        if ADULT.search(" ".join([title, *subjects])):
            return [], "nonmusic"
    else:
        lic = license_of(md, src["rights"], year)
    if not lic:
        return [], "license"
    flags = {}
    if src.get("restricted"):
        flags = {"nc": "NC" in lic[0], "nd": "ND" in lic[0], "licUrl": re.sub(r"^http:", "https:", lic_url)}
        flags = {k: v for k, v in flags.items() if v}
        if not policy_allows(flags, load_policy()):
            return [], "license"
    if src.get("source_type"):
        flags["source_type"] = src["source_type"]
    g = genre_of(subjects, title) or default_genre(src["key"])
    genre_ko, genre_fam = g

    candidates = pick_files(meta)
    if not candidates:
        return [], "no-audio"
    # 앨범(여러 트랙)은 최대 LABEL_LIMIT 곡까지 하나의 아이템으로 수용
    album = bool(candidates[0].get("album") and len(candidates) > 1)
    candidates = candidates[:LABEL_LIMIT]

    composer, composer_creator = find_composer(creators, title, comp_full, comp_surname)
    performers = [c for c in creators if c != composer_creator]
    performer = " · ".join(performers[:6]) if performers else (clean(md.get("publisher")) or clean(md.get("album")) or "")
    # 새로 받는 비상업 곡만: 기획 단체 이름이 아니라 곡마다 적힌 연주자를 쓴다(기존 곡 표기는 그대로)
    per_file_artist = bool(src.get("restricted")) and (
        not creators or bool(VARIOUS.match(performer.strip()))
        or len({f["artist"].lower() for f in candidates if f.get("artist")}) >= 3)
    publisher = clean(md.get("publisher"))
    img = cover_of(ident, files_all)
    # archive.org의 /download 리다이렉트는 일부 네트워크에서 미디어 요청이 멈춘다.
    # 메타데이터가 알려 주는 직접 서버(d1 + dir) 주소를 우선 쓰고, 원래 주소를 예비로 둔다.
    node_base = ""
    if meta.get("d1") and meta.get("dir"):
        node_base = "https://" + str(meta["d1"]) + str(meta["dir"])
    out = []
    for i, f in enumerate(candidates):
        dur = f["dur"]
        if dur < 40 or dur > 1800:
            continue
        if album:
            raw = f.get("title") or f["name"].rsplit(".", 1)[0]
            track_title = clean(re.sub(r"[_]+", " ", raw))
            track_title = re.sub(r"^\d{1,2}\s*[-.]\s*", "", track_title).strip()
            if not track_title or track_title.lower() in ("audio", "track") or track_title.lower() == title.lower():
                track_title = f"{title} · {i + 1}"
        else:
            track_title = title
        canonical = stream_url(ident, f["name"])
        primary = node_base + "/" + urllib.parse.quote(f["name"]) if node_base else canonical
        ok, status, ct = http_ok(primary)
        if not ok and primary != canonical:
            ok, status, ct = http_ok(canonical)
            if ok:
                primary = canonical
        if not ok:
            continue
        tid = "ia-" + ident if not album else f"ia-{ident}-{i + 1}"
        rec = {
            "id": tid,
            "title": track_title,
            # 여러 연주자 음반은 파일에 적힌 연주자를 쓴다 — 저작자 표시는 라이선스의 조건이다
            "artist": f["artist"] if f.get("artist") and per_file_artist else performer,
            "composer": composer,
            "creators": creators[:12], "performers": performers[:6],
            "year": year,
            "dur": round(dur, 1),
            "genre": genre_fam,
            "genreKo": genre_ko,
            "region": "KR" if (src.get("region") == "KR" or KOREAN_RX.search(" ".join([title, " ".join(creators), " ".join(subjects)]))) else "",
            "scene": src.get("scene", "") or ("현대" if genre_ko in MODERN_GENRES else ""),
            "moods": mood_of(genre_ko, track_title, year),
            "lic": lic[0],
            "licKo": lic[1],
            "stream": primary,
            "streamAlt": canonical,
            "page": "https://archive.org/details/" + ident,
            "img": img,
            "source": src["label"],
            "publisher": publisher,
            "subject": ", ".join(subjects[:4]),
            "era": era_of(year),
            "album": title if album else "",
            "track": i + 1 if album else 0,
            "pop": int(doc.get("downloads") or 0),
            "added": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        }
        rec.update(flags)
        out.append(rec)
    return out, ("ok" if out else "verify-fail")


KEEP_COLLECTORS = {"open", "site", "ai"}    # collect_open_music.py 가 모은 곡 — 한 번 합치면 대기 파일에서 빠지므로 지우면 되살아나지 않는다


def purge_owned(tracks: dict, em: dict) -> None:
    """보조 카탈로그의 주인이 예전에 넣은 곡을 비운다. 출처 이름이 겹쳐도 다른 수집기의 곡은 건드리지 않는다."""
    owner, purge, pid = em.get("owner"), em.get("purge") or [], em.get("purge_ids") or ""
    for tid, t in list(tracks.items()):
        by = t.get("collector")
        if by == owner or (pid and tid.startswith(pid)) or \
                (by not in KEEP_COLLECTORS and any((t.get("source") or "").startswith(x) for x in purge)):
            tracks.pop(tid)


DEEP = 10000                            # archive.org 검색은 한 정렬에서 1만 건까지만 넘겨 볼 수 있다(그 뒤는 507)
SORTS = ("downloads desc", "downloads asc", "date desc", "date asc")


def page_of(rows: int, page: int) -> tuple[str, int] | None:
    """이어지는 쪽 번호 → (정렬, 그 정렬 안의 쪽). 1만 건을 넘기면 다음 정렬의 1쪽으로 이어 간다."""
    per = DEEP // rows
    k = (page - 1) // per
    return (SORTS[k], (page - 1) % per + 1) if k < len(SORTS) else None


def search(src: dict, page: int) -> list[dict] | None:
    at = page_of(src["rows"], page)
    if at is None:
        return []                       # 네 정렬을 다 봤다 — 처음으로 돌아간다
    params = {
        "q": src["query"], "fl[]": ["identifier", "title", "creator", "year", "subject", "downloads"],
        "sort[]": at[0], "rows": src["rows"], "page": at[1], "output": "json",
    }
    url = "https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(params, doseq=True)
    try:
        data = json.loads(http_get(url))
        return data.get("response", {}).get("docs", [])
    except Exception as e:  # noqa: BLE001
        log("  search failed", src["key"], page, e)
        return None


def load_existing() -> dict:
    if not CATALOG.exists():
        return {"meta": {}, "tracks": [], "state": {"cursors": {}, "seen": []}}
    with gzip.open(CATALOG, "rt", encoding="utf-8") as fh:
        d = json.load(fh)
    d.setdefault("tracks", [])
    d.setdefault("meta", {})
    return d


def load_state() -> dict:
    if STATE.exists():
        try:
            return json.loads(STATE.read_text())
        except Exception:  # noqa: BLE001
            pass
    return {"cursors": {}, "seen": [], "runs": []}


def merge_curation(tracks: list[dict]) -> list[dict]:
    if not CURATION.exists():
        return tracks
    try:
        cur = json.loads(CURATION.read_text())
    except Exception:  # noqa: BLE001
        log("curation.json parse failed")
        return tracks
    by_id = {t["id"]: t for t in tracks}
    for cid, extra in cur.get("tracks", {}).items():
        t = by_id.get(cid)
        if not t:
            continue
        for k, v in extra.items():
            if v not in (None, "", []):
                t[k] = v
    return tracks


_COMPOSER_INDEX: tuple[dict, dict] = ({}, {})


def load_takedowns(kind: str) -> set[str]:
    """신고로 내린 곡(scripts/sync_takedowns.py). removed 는 카탈로그에서 지우고, hidden 은 확인이 끝날 때까지
    기록은 두고 첫 화면 목록에서만 뺀다(다시 공개하면 그대로 돌아온다)."""
    try:
        return set(json.loads(TAKEDOWNS.read_text(encoding="utf-8")).get(kind) or [])
    except (OSError, ValueError):
        return set()


def normalize_tracks(tracks: list[dict]) -> list[dict]:
    """카탈로그 전체에 규칙을 소급 적용한다 — 장르 재계산·연대 재계산·중복 제거·곡 정보 정리.

    매일 도는 수집이 기존 곡을 다시 합치므로, 정리 규칙(scripts/track_cleanup.py)도 여기서 매번 적용해
    한 번 고친 제목·작곡가가 되돌아가지 않게 한다(결정적·멱등)."""
    out, seen = [], {}
    policy = load_policy()
    removed = load_takedowns("removed")
    for t in tracks:
        if t.get("id") in removed or not policy_allows(t, policy):
            continue
        clean_track(t, _COMPOSER_INDEX[0], _COMPOSER_INDEX[1], AMBIGUOUS_SURNAMES, PERFORMER_LIKE, anachronistic)
        subs = split_subjects([s for s in (t.get("subject") or "").split(",") if s.strip()])
        if subs:
            t["subject"] = ", ".join(dict.fromkeys(subs))[:120]
        if t.get("source_type") == "ai" and not t.get("collector"):      # 예전 수집분(대부분 '기타')도 제목·태그에 적힌 장르로 나눈다
            tags = (t.get("subject") or "").split(",")
            if (g := ai_genre.classify(t.get("title") or "", tags)):
                t["genreKo"], t["genre"] = g
                t["moods"] = ai_genre.moods(mood_of(g[0], t.get("title") or "", t.get("year")), t.get("title") or "", " ".join(tags))
        if not t.get("genreKo") or t["genreKo"] == "기타":
            g = genre_of(subs, t.get("title") or "")
            if g:
                t["genreKo"], t["genre"] = g
        if t.get("year"):
            t["era"] = era_of(t.get("year"))
        elif not t.get("era"):
            t["era"] = "연도 미상"
        if not t.get("region") and KOREAN_RX.search(" ".join([t.get("title") or "", t.get("artist") or "", t.get("subject") or ""])):
            t["region"] = "KR"
        if not t.get("scene") and t.get("genreKo") in MODERN_GENRES:
            t["scene"] = "현대"
        if not t.get("moods"):
            t["moods"] = mood_of(t.get("genreKo") or "", t.get("title") or "", t.get("year"))
        title = (t.get("title") or "").strip()
        # 넷레이블 곡의 빈약한 제목·표기를 다듬는다 — 트랙 번호, 레이블 접두, 소문자 아티스트
        if "넷레이블" in (t.get("source") or ""):
            clean_title = re.sub(r"^\[[^\]]{1,48}\]\s*", "", title)
            clean_title = re.sub(r"^\d{1,3}\s*[-.]\s*", "", clean_title).strip()
            if len(clean_title) >= 2:
                t["title"] = clean_title
                title = clean_title
            artist = (t.get("artist") or "").strip()
            if artist and re.fullmatch(r"[a-z0-9 .'&\-]+", artist) and artist == artist.lower():
                t["artist"] = artist.title()
        if len(title) < 2 or HASH_TITLE.match(title):
            continue
        key = (re.sub(r"[^\w가-힣]", "", title.lower()), re.sub(r"[^\w가-힣]", "", (t.get("artistRaw") or t.get("artist") or "").lower())[:24])
        prev = seen.get(key)
        if prev:
            # 같은 곡이면 조건이 덜한 라이선스, 그다음 다운로드가 많은(먼저 수집된) 쪽을 남긴다
            if (not is_restricted(t), t.get("pop") or 0) > (not is_restricted(prev), prev.get("pop") or 0):
                out[out.index(prev)] = t
                seen[key] = t
            continue
        seen[key] = t
        out.append(t)
    return out


def build_meta(tracks: list[dict], picked_at: str) -> dict:  # noqa: C901
    def cnt(key, top=14):
        c = Counter(t.get(key) or "미상" for t in tracks)
        return [[k, v] for k, v in c.most_common(top)]

    composers = Counter(t["composer"] for t in tracks if t.get("composer"))
    by_genre = defaultdict(int)
    for t in tracks:
        by_genre[t.get("genreKo") or "기타"] += 1
    by_year = Counter()
    for t in tracks:
        if t.get("year"):
            by_year[(t["year"] // 10) * 10] += 1
    moods = Counter(m for t in tracks for m in (t.get("moods") or []))
    by_region = Counter(t.get("region") or "해외" for t in tracks)
    by_scene = Counter(t.get("scene") or "전통·고전" for t in tracks)
    src_counter = Counter((t.get("source") or "Internet Archive").split(" · ")[0] for t in tracks)
    return {
        "updated": picked_at,
        "total": len(tracks),
        "regions": [[k, v] for k, v in by_region.most_common()],
        "scenes": [[k, v] for k, v in by_scene.most_common()],
        "children": sum(1 for t in tracks if t.get("track")),
        "composers": len(composers),
        "genres": [[k, v] for k, v in sorted(by_genre.items(), key=lambda x: -x[1])],
        "decades": [[k, v] for k, v in sorted(by_year.items())],
        "moods": [[k, v] for k, v in moods.most_common(8)],
        "licenses": cnt("lic", 14),
        "eras": cnt("era", 10),
        "topComposers": [[k, v] for k, v in composers.most_common(18)],
        "totalSeconds": round(sum(t.get("dur") or 0 for t in tracks)),
        "sources": [[k, v] for k, v in src_counter.most_common(8)],
        "verified": "모든 곡은 수집 시 실제 오디오 응답(Range 206)으로 재생 가능 여부를 확인했습니다.",
    }


def pick_featured(tracks: list[dict]) -> list[dict]:
    """홈 액자·선반에 바로 쓰는 경량 파일 — 가장 먼저 로드된다."""
    cur = {}
    if CURATION.exists():
        try:
            cur = json.loads(CURATION.read_text())
        except Exception:  # noqa: BLE001
            cur = {}
    hero_ids = cur.get("hero") or []
    by_id = {t["id"]: t for t in tracks}
    featured = [by_id[i] for i in hero_ids if i in by_id]
    seen = {t["id"] for t in featured}
    # 장르별로 곡을 채워 선반이 비지 않게 한다
    by_genre = defaultdict(list)
    for t in tracks:
        by_genre[t.get("genreKo")].append(t)
    for genre, items in by_genre.items():
        items.sort(key=lambda t: (0 if t.get("composer") else 1, -(t.get("year") or 0)))
        for t in items[:14]:
            if t["id"] not in seen:
                featured.append(t)
                seen.add(t["id"])
    return featured


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sources", default="", help="comma separated source keys (기본: 모두)")
    ap.add_argument("--pages", type=int, default=0, help="소스별 페이지 수 강제 지정")
    ap.add_argument("--reset", action="store_true", help="카탈로그·커서를 새로 시작")
    ap.add_argument("--openopus", default=str(DATA / "openopus_dump.json"))
    ap.add_argument("--merge", default="", help="합칠 보조 카탈로그(.json/.json.gz) 경로 — 콤마 구분")
    ap.add_argument("--skip-collect", action="store_true", help="수집 없이 합치기·메타·featured만 다시 만든다")
    args = ap.parse_args()

    DATA.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    existing = {"meta": {}, "tracks": []} if args.reset else load_existing()
    state = {"cursors": {}, "seen": [], "runs": []} if args.reset else load_state()
    tracks = {t["id"]: t for t in existing["tracks"]}
    stats = Counter()
    policy = load_policy()
    restricted_now = sum(map(is_restricted, tracks.values()))
    for mpath in [p for p in args.merge.split(",") if p.strip()]:
        mp = Path(mpath.strip())
        if not mp.is_absolute():
            mp = Path(__file__).resolve().parent.parent / mp
        try:
            if mp.suffix == ".gz":
                with gzip.open(mp, "rt", encoding="utf-8") as fh:
                    extra = json.load(fh)
            else:
                extra = json.loads(mp.read_text(encoding="utf-8"))
            em = extra.get("meta", {})
            owner = em.get("owner")
            if owner:
                purge_owned(tracks, em)
                restricted_now = sum(map(is_restricted, tracks.values()))
            added = 0
            for t in extra.get("tracks", []):
                why, restricted_now = add_track_within_cap(tracks, t, restricted_now, policy["max_restricted_tracks"])
                if why == "added":
                    added += 1
                elif why == "capped":
                    stats["skipped_restricted"] += 1
            log(f"[merge] {mp.name}: +{added} (총 {len(tracks)})")
        except Exception as e:  # noqa: BLE001
            log(f"[merge] {mp} 실패 — {e}")
    seen = set(state.get("seen") or [])

    comp_full, comp_surname = build_composer_index(Path(args.openopus))
    global _COMPOSER_INDEX
    _COMPOSER_INDEX = (comp_full, comp_surname)
    _BIRTH.update(load_birth_years(Path(args.openopus)))
    sources = [s for s in SOURCES if not args.sources or s["key"] in args.sources.split(",")]
    # 비상업 곡은 예전에 라이선스 때문에 거른 아이템이라 `seen` 에 이미 들어 있다 — 본 목록을 따로 둔다
    seen_restricted = set(state.get("seen_restricted") or [])
    if not (policy["allow_nc"] and policy["allow_nd"]):
        # 껐다 다시 켜면 빠졌던 곡을 처음부터 다시 받을 수 있게 비운다
        seen_restricted = set()
        for s in SOURCES:
            if s.get("restricted"):
                state["cursors"].pop(s["key"], None)

    def checkpoint() -> None:
        """페이지 단위 중간 저장 — 긴 백필이 중단되어도 진행을 잃지 않는다."""
        now_s = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        tl = merge_curation(normalize_tracks(list(tracks.values())))
        tl.sort(key=lambda t: (t.get("genreKo") or "", -(t.get("year") or 0), t.get("title") or ""))
        meta_s = build_meta(tl, now_s)
        meta_s["progress"] = True
        tmp = CATALOG.with_suffix(".tmp")
        with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=9) as fh:
            json.dump({"meta": meta_s, "tracks": tl}, fh, ensure_ascii=False, separators=(",", ":"))
        tmp.replace(CATALOG)
        state["seen"] = sorted(seen)[-400000:]
        state["seen_restricted"] = sorted(seen_restricted)
        STATE.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")

    for src in ([] if args.skip_collect else sources):
        restricted = bool(src.get("restricted"))
        if restricted and not (policy["allow_nc"] or policy["allow_nd"]):
            continue
        src_seen = seen_restricted if restricted else seen
        pages = args.pages or src["pages"]
        start = int(state["cursors"].get(src["key"], 1))
        log(f"[{src['key']}] pages {start}..{start + pages - 1} — {src['label']}")
        reached = False
        restricted_now = sum(map(is_restricted, tracks.values())) if restricted else 0
        for page in ([1] + list(range(start, start + pages)) if start > 1 else range(start, start + pages)):
            if restricted and restricted_now >= policy["max_restricted_tracks"]:
                log("  비상업 곡 상한에 닿아 멈춤"); reached = True; break
            docs = search(src, page)
            if docs is None:            # 검색 실패 — 보지 못한 쪽을 건너뛰지 않고 다음 실행에서 다시 본다
                state["cursors"][src["key"]] = start if page == 1 else page
                reached = True
                break
            if not docs:
                state["cursors"][src["key"]] = 1
                break
            todo = [d for d in docs if d.get("identifier") and d["identifier"] not in src_seen]
            stats["candidates"] += len(todo); why = "none"
            with cf.ThreadPoolExecutor(max_workers=10) as ex:
                futs = {ex.submit(process_item, d, src, comp_full, comp_surname): d for d in todo}
                for fut in cf.as_completed(futs):
                    d = futs[fut]
                    try:
                        recs, why = fut.result()
                    except Exception as e:  # noqa: BLE001
                        recs, why = [], "error:" + type(e).__name__
                    src_seen.add(d["identifier"])
                    stats[why] += 1
                    for r in recs:
                        ok, restricted_now = add_track_within_cap(tracks, r, restricted_now, policy["max_restricted_tracks"])
                        if ok == "added":
                            stats["added"] += 1
                            stats["added_" + r["genre"]] += 1
                        elif ok == "capped":
                            stats["skipped_restricted"] += 1
            state["cursors"][src["key"]] = page + 1
            checkpoint()
            log(f"  page {page}: +{stats['added']} total {len(tracks)} ({why})")
            time.sleep(0.25)
        if reached:
            continue  # 커서는 마지막으로 끝낸 페이지에 둔다
        state["cursors"][src["key"]] = 1 if state["cursors"].get(src["key"]) == 1 and start > 1 else start + pages

    tracks_list = merge_curation(normalize_tracks(list(tracks.values())))
    tracks_list.sort(key=lambda t: (t.get("genreKo") or "", -(t.get("year") or 0), t.get("title") or ""))
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    meta = build_meta(tracks_list, now)
    try:
        _cur = json.loads(CURATION.read_text()).get("hero", []) if CURATION.exists() else []
    except Exception:
        _cur = []
    meta["hero"] = _cur

    meta["run"] = {
        "started": datetime.fromtimestamp(t0, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "seconds": round(time.time() - t0, 1),
        "candidates": stats["candidates"], "added": stats["added"],
        "rejected": {k: v for k, v in stats.items() if k in ("nonmusic", "license", "no-audio", "verify-fail", "no-genre", "metadata-fail")},
    }
    out = {"meta": meta, "tracks": tracks_list}
    tmp = CATALOG.with_suffix(".tmp")
    with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=9) as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    tmp.replace(CATALOG)

    hidden = load_takedowns("hidden")
    featured = pick_featured([t for t in tracks_list if t["id"] not in hidden])[:170]
    out = {"meta": meta, "tracks": tracks_list}
    FEATURED.write_text(json.dumps({"updated": now, "meta": meta, "tracks": featured},
                                   ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    state["seen"] = sorted(seen)[-400000:]
    state["seen_restricted"] = sorted(seen_restricted)
    state.setdefault("runs", []).append({"at": now, "added": stats["added"], "total": len(tracks_list)})
    state["runs"] = state["runs"][-60:]
    STATE.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")

    log(f"done: {len(tracks_list)} tracks, {len(featured)} featured, {time.time() - t0:.0f}s")
    log("added by genre:", {k[6:]: v for k, v in stats.items() if k.startswith("added_")})
    return 0


if __name__ == "__main__":
    sys.exit(main())
