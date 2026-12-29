#!/usr/bin/env python3
"""여러 플랫폼의 공개 음악을 장르별로 골고루 모은다 (2026-12-24).

출처
- Jamendo · 넷레이블 : Internet Archive 에 보관된 앨범(collection:jamendo-albums, netlabels). 장르 태그로 찾는다.
- Free Music Archive : Internet Archive 가 보관한 사본(collection:freemusicarchive). 파일에 적힌 장르를 쓴다.
  freemusicarchive.org 는 약관에서 외부 직접 재생과 자동 수집을 막으므로 그쪽 주소는 쓰지 않는다.
- Incompetech · Scott Buckley · Josh Woodward : 음악가가 직접 운영하는 사이트. 전곡 CC BY 4.0, 외부 재생 허용.
  (Audionautix 는 외부 재생을 막고, Dogmazic 은 수집 봇을 막아 쓰지 않는다)

지키는 것
- 곡마다 라이선스 주소가 있어야 하고(NC·ND 는 data/license_policy.json 을 따른다), Range 요청으로 실제 재생을 확인한 곡만 남긴다.
- AI 음악도 받는다(2026-12-24 영우님 결정). AI 로 만들었다고 밝힌 곡은 source_type='ai' 로 표시하고 ai_genre.py 가 장르·분위기를 정한다.
  2023년 이후 Jamendo 곡에는 AI 여부가 적혀 있지 않은 곡이 섞여 있다. 확인할 수 없으므로 추측해 표시하지 않는다.
- 새로 찾은 곡은 data/open_batch.json.gz 에 먼저 쌓고 build_playable.py --merge 가 본 카탈로그에 합친다.
  합쳐진 곡은 다음 실행 때 batch 에서 빠지고, 어디까지 봤는지는 data/open_state.json 에 남는다(중단돼도 이어 간다).

사용: python3 scripts/collect_open_music.py [--per 장르당 새 곡 수] [--budget 초] [--only 록,팝] [--sites]
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import gzip
import html
import json
import re
import sys
import time
import urllib.parse
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ai_genre  # noqa: E402
import build_playable as bp  # noqa: E402

DATA = bp.DATA
BATCH = DATA / "open_batch.json.gz"
STATE = DATA / "open_state.json"
CC = "licenseurl:*creativecommons*"
JAMENDO, BOTH = "collection:jamendo-albums", "(collection:jamendo-albums OR collection:netlabels)"
# 넷레이블은 전자음악·힙합이 중심이라 그 밖의 장르 태그는 믿기 어렵다(라틴 태그가 붙은 노이즈 등)
NET = {"덥", "드럼앤베이스", "덥스텝", "트랜스", "테크노", "하우스", "신스팝", "칩튠", "베이퍼웨이브", "트립합", "로파이", "힙합", "디스코", "일렉트로닉"}
LABEL = re.compile(r"\b(net-?label|records?|recordings|rec\.?|label|netaudio|collective)\b", re.I)
YEARS = "year:[2000 TO 2022]"
RECENT = "year:[2023 TO 2099]"
# 스스로 AI 음악이라고 밝힌 것. 'suno' 만 찾으면 힌디어 '들어라'가 섞이지만 음악이 아니거나 AI 라는 말이 없으면 is_ai 에서 걸러진다
AI_TAGS = ("suno|udio|\"suno ai\"|\"ai music\"|\"ai generated\"|\"ai-generated\"|\"ai generated music\"|\"ai-generated music\"|aimusic|\"generative ai\"|"
           "\"artificial intelligence music\"|\"ai song\"|\"ai songs\"|riffusion|musicgen|\"stable audio\"")
AI_QUERY = (f"mediatype:audio AND {CC} AND (subject:({AI_TAGS.replace('|', ' OR ')}) OR "
            "description:(\"suno ai\" OR \"made with suno\" OR \"created with suno\" OR \"generated with suno\" OR \"udio.com\"))")
AI_SAID = re.compile(r"\b(suno ?(ai|v\d[\d.]*)|(with|by|using|via|on) (suno|udio)|udio ?(ai|\.com)|riffusion|musicgen|mubert|stable audio|minimax music|ai[\s-]?(generated|assisted|music|songs?|composer|artist|band)|"
                     r"(generative|artificial) (ai|intelligence)|m[uú]sica (ia|creada con ia|con ia)|cantautor ia)\b", re.I)
# AI 이름표가 붙었어도 음악이 아니거나(대담·뉴스·음성 합성) 남의 노래·캐릭터를 가져다 쓴 것
AI_BLOCK = re.compile(r"\b(podcasts?|episode|ep \d+|news|journalism|speech synthesis|text[\s-]to[\s-]speech|tts|voice ?over|voz generada\w*|voice clon\w*|elevenlabs|"
                      r"audio ?books?|hangosk[oö]nyv|audiolibros?|h[oö]rbuch|poetry reading|lecture|ai covers?|covers?|cover duet|remix(es)?|mashup|karaoke|bubble guppies|wow wow wubbzy|hazbin|disney|pok[eé]mon|spongebob|sternist|my little pony|donkey kong|nintendo|super mario|nelvana|"
                      r"hello world test|soundboard|asmr)\b", re.I)

# (화면 장르, 계열, 태그, 장르당 상한) — 좁은 장르가 먼저 고르고 넓은 장르(록·팝·전자)가 나중에 고른다.
Q = [
    ("보사노바", "world", "bossanova|bossa|\"bossa nova\"", 300), ("플라멩코", "world", "flamenco", 200),
    ("탱고", "world", "tango", 200), ("살사", "world", "salsa|cumbia|merengue", 300),
    ("라틴", "world", "latin|latino|mariachi|samba|reggaeton", 600),
    ("켈틱", "world", "celtic|irish", 400), ("아프리카", "world", "african|africa|afrobeat|afro", 400),
    ("인도·중동", "world", "indian|india|arabic|oriental|sitar|raga|\"middle eastern\"", 400),
    ("발칸·집시", "world", "balkan|gypsy|klezmer|\"gypsy jazz\"", 300),
    ("월드", "world", "world|worldfusion|ethnic|\"world music\"", 700),
    ("덥", "reggae", "dub", 400), ("스카", "reggae", "ska", 300), ("레게", "reggae", "reggae|dancehall|rocksteady", 900),
    ("소울", "soul", "soul|neosoul", 900), ("R&B", "soul", "rnb|\"r&b\"", 700), ("펑크(Funk)", "soul", "funk|funky", 900),
    ("디스코", "electronic", "disco|nudisco", 500), ("가스펠", "gospel", "gospel|christian|worship", 400),
    ("블루스", "blues", "blues|bluesrock", 700), ("컨트리", "folk", "country|americana|bluegrass", 600),
    ("재즈", "jazz", "jazz|acidjazz|smoothjazz|swing|nujazz|bebop", 1500), ("라운지", "electronic", "lounge|easylistening", 500),
    ("드럼앤베이스", "electronic", "drumnbass|\"drum and bass\"|dnb|jungle|breakbeat", 500),
    ("덥스텝", "electronic", "dubstep", 300), ("트랜스", "electronic", "trance|psytrance|goa", 600),
    ("테크노", "electronic", "techno|minimaltechno", 700), ("하우스", "electronic", "house|deephouse|techhouse", 900),
    ("신스팝", "electronic", "synthpop|synthwave|electropop|newwave|retrowave", 700),
    ("칩튠", "electronic", "chiptune|8bit|chipmusic|videogame", 300), ("베이퍼웨이브", "electronic", "vaporwave|chillwave", 300),
    ("트립합", "electronic", "triphop|\"trip-hop\"", 400), ("로파이", "modern", "lofi|chillhop", 400),
    ("힙합", "hiphop", "hiphop|rap|\"hip-hop\"|\"hip hop\"|boombap|trap", 1800),
    ("메탈", "metal", "metal|heavymetal|deathmetal|blackmetal|metalcore|powermetal", 900),
    ("펑크 록", "rock", "punk|punkrock|poppunk|hardcore", 900), ("포스트록", "modern", "postrock|\"post-rock\"", 400),
    ("슈게이즈", "modern", "shoegaze", 200), ("드림팝", "modern", "dreampop|\"dream pop\"", 250),
    ("싱어송라이터", "folk", "singersongwriter|\"singer-songwriter\"|chanson", 900),
    ("어쿠스틱", "folk", "acoustic|acousticguitar", 700), ("포크", "folk", "folk|folkrock|indiefolk", 700),
    ("인디", "rock", "indie|indierock|indiepop|alternative", 1500), ("록", "rock", "rock|poprock|hardrock|classicrock|grunge", 1800),
    ("팝", "popular", "pop|dancepop|ballad", 1800), ("뉴에이지", "modern", "newage|\"new age\"", 400),
    ("피아노", "classical", "pianosolo|piano", 600), ("네오클래시컬", "modern", "neoclassical", 300),
    ("사운드트랙", "stage", "soundtrack|filmscore", 500), ("일렉트로닉", "modern", "electronic|electronica|electro", 700),
    ("동요", "children", "children|kids|lullaby|childrensmusic", 200),
]
# Free Music Archive 의 파일 장르 → 화면 장르
FMA = {
    "rock": ("록", "rock"), "indie-rock": ("인디", "rock"), "indie rock": ("인디", "rock"), "pop": ("팝", "popular"),
    "hip-hop": ("힙합", "hiphop"), "hip-hop/rap": ("힙합", "hiphop"), "hip hop": ("힙합", "hiphop"), "rap": ("힙합", "hiphop"),
    "jazz": ("재즈", "jazz"), "blues": ("블루스", "blues"), "folk": ("포크", "folk"), "country": ("컨트리", "folk"),
    "soul-rnb": ("소울", "soul"), "soul": ("소울", "soul"), "r&b": ("R&B", "soul"), "funk": ("펑크(Funk)", "soul"),
    "punk": ("펑크 록", "rock"), "punk rock": ("펑크 록", "rock"), "metal": ("메탈", "metal"), "reggae": ("레게", "reggae"),
    "dub": ("덥", "reggae"), "ska": ("스카", "reggae"), "latin": ("라틴", "world"), "international": ("월드", "world"),
    "world": ("월드", "world"), "psych-rock": ("록", "rock"), "garage": ("록", "rock"), "alternative": ("인디", "rock"),
    "indie": ("인디", "rock"), "singer-songwriter": ("싱어송라이터", "folk"), "soundtrack": ("사운드트랙", "stage"),
    "synth pop": ("신스팝", "electronic"), "techno": ("테크노", "electronic"), "house": ("하우스", "electronic"),
    "chiptune": ("칩튠", "electronic"), "disco": ("디스코", "electronic"), "trip-hop": ("트립합", "electronic"),
    "post-rock": ("포스트록", "modern"), "shoegaze": ("슈게이즈", "modern"), "classical": ("클래식", "classical"),
    "americana": ("컨트리", "folk"), "bluegrass": ("컨트리", "folk"), "surf": ("록", "rock"), "electronic": ("일렉트로닉", "modern"),
}
CAP = {g: c * 2 for g, _, _, c in Q}      # 표의 상한을 2022년까지와 그 뒤에 한 번씩
PER_ALBUM, PER_ARTIST = 8, 12
# 권리가 불분명하거나(커버·부트렉·믹스) 음악으로 듣기 어려운 것(효과음·루프·주파수)
BLOCK = re.compile(
    r"\b(mix\s?tape|dj[\s-]?(mix|set)|live\s?set|podcast|karaoke|tribute|covers?|bootleg|mash-?ups?|medley|remake|parody|"
    r"originally\s+by|in\s+the\s+style\s+of|type\s+beat|sample\s?pack|loops?|sound\s?(effects?|fx)|jingles?|stingers?|ring\s?tones?|"
    r"asmr|white\s?noise|binaural|solfeggio|\d{3}\s?hz|sfx|interview|audio\s?book|edison\s+cylinders?|speech|sermon|radio\s?show|dj)\b", re.I)
STOCK = {"loop", "advertising", "corporate", "commercial", "soundeffects", "jingle", "spokenword", "speech", "noise", "harshnoise",
         "audiobook", "podcast", "ai", "suno", "udio", "covers", "cover", "mashup", "karaoke"}
LEWD = re.compile(r"\b(masturbat\w*|fuck\w*|porn\w*|cunts?|cocks?|puss(y|ies)|blow ?jobs?|orgasm\w*|rape[ds]?|sluts?|whores?|cunnilingus|fellatio|vagin(a|as|atarians)?|penis(es)?|sex ?tape\w*|(archi|uni)?sex|anal|motherfuck\w*|\w*bitch\w*|\w+fucker|nigg\w*|nazi\w*|hitler)\b", re.I)


MANY = re.compile(r"\b(various|v\.?/?a\.?|compilation|sampler|split)\b", re.I)


def log(*a):
    print(*a, flush=True)


def today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


TAKE = re.compile(r"[\s(\[-]*\b(\d+\s*[ªº]?\s*vers(ion|[aã]o|i[oó]n|ione)|vers(ion|[aã]o|i[oó]n|ione)\s*\d*|alt(ernate)?(\s+(version|take|mix))?|take\s*\d+)\s*[)\]]*\s*$", re.I)


def key_of(t: dict) -> tuple[str, str]:
    """같은 곡인지 보는 열쇠. AI 음악은 같은 가사로 두세 번 뽑은 판('- 2 Versao', '(Alternate Version)')을 한 곡으로 본다."""
    title = t["title"]
    if t.get("collector") == "ai":
        title = TAKE.sub("", title) or title
    return nk(title), nk(t.get("artist"))[:24]


def nk(s: str) -> str:
    return re.sub(r"[^\w]", "", (s or "").lower())


def license_info(url: str, policy: dict) -> tuple[tuple[str, str], dict] | None:
    url = bp.clean(url)
    lic = bp.license_of({"licenseurl": url}, "license-field", None)
    if lic:
        return lic, {"licUrl": re.sub(r"^http:", "https:", url)}
    lic = bp.restricted_license(url)
    if not lic:
        return None
    f = {"nc": "NC" in lic[0], "nd": "ND" in lic[0]}
    f = {k: v for k, v in f.items() if v}
    if not bp.policy_allows(f, policy):
        return None
    return lic, {**f, "licUrl": re.sub(r"^http:", "https:", url)}


def tags_of(v) -> list[str]:
    return [t for x in bp.as_list(v) if x for t in map(bp.clean, re.split(r"[;,]", str(x))) if t and t.lower() not in ("single", "album", "ep", "neutral")]


def blocked(title: str, tags: list[str]) -> bool:
    return bool("\u00c3" in title or {t.lower().replace(" ", "") for t in tags} & STOCK or BLOCK.search(title) or LEWD.search(title)
                or bp.ADULT.search(title) or bp.SPOKEN.search(" ".join([title, *tags])))


def genre_words() -> dict[str, str]:
    return {w.strip('"').replace(" ", "").replace("-", ""): g for g, _, tags, _ in Q for w in tags.split("|")}


WORDS = genre_words()


def scattered(tags: list[str]) -> bool:
    """서로 다른 장르가 넷 이상 붙은 앨범은 어느 장르인지 알 수 없다."""
    return len({WORDS[k] for k in (t.lower().replace(" ", "").replace("-", "") for t in tags) if k in WORDS}) >= 4


def label_of(meta: dict) -> str:
    c = bp.as_list(meta.get("collection"))
    if "jamendo-albums" in c:
        return "Jamendo · Internet Archive 보관본"
    if "freemusicarchive" in c:
        return "Free Music Archive · Internet Archive 보관본"
    return "Internet Archive · 넷레이블"


def read_item(ident: str, genre: tuple[str, str] | None, policy: dict, ai: bool = False) -> list[dict]:
    """아이템 하나 → 재생이 확인된 곡 목록. genre 가 없으면 파일에 적힌 장르를 쓴다."""
    meta = json.loads(bp.http_get("https://archive.org/metadata/" + urllib.parse.quote(ident), tries=2))
    md = meta.get("metadata") or {}
    title = bp.clean(bp.as_list(md.get("title"))[0] if md.get("title") else "")
    creators = list(dict.fromkeys(bp.clean(c) for c in bp.as_list(md.get("creator")) if c))
    tags = tags_of(md.get("subject"))
    lic = license_info(bp.as_list(md.get("licenseurl"))[0] if md.get("licenseurl") else "", policy)
    desc = bp.clean(re.sub(r"<[^>]+>", " ", " ".join(map(str, bp.as_list(md.get("description") or "")))))[:1200]
    said = bool({"suno", "udio"} & {t.lower() for t in tags}) or bool(AI_SAID.search(" , ".join([title, *creators, *tags, desc])))
    if ai:
        if str(md.get("addeddate") or md.get("publicdate") or "9")[:4] < "2022":       # 노래하는 AI 가 나오기 전에 올라온 것
            return []
        if not lic or not title or not said or AI_BLOCK.search(" , ".join([title, *creators, *tags])) or blocked(title, []):
            return []
        creators = [c for c in (re.sub(r"\s*\([^)]*\bAI\b[^)]*\)|^AI-assisted project\s+", "", c).strip() for c in creators) if c and "://" not in c]
    elif not lic or not title or blocked(title, tags) or (genre and scattered(tags)):
        return []
    artist = creators[0] if creators else ("AI 음악" if ai else "")
    if MANY.search(title) and len({f.get("artist") for f in meta.get("files") or [] if f.get("artist")}) < 3:
        return []                  # 여러 음악가 모음집인데 곡마다 이름이 적혀 있지 않으면 저작자를 잘못 적게 된다
    if artist and title.lower().startswith(artist.lower() + " - "):   # Jamendo 보관본은 '음악가 - 앨범' 으로 적는다
        title = title[len(artist) + 3:].strip() or title
    m = re.search(r"(19[5-9]\d|20\d\d)", str(md.get("date") or md.get("year") or ""))
    year = int(m.group(1)) if m else None
    raw = {f.get("name"): f for f in meta.get("files") or []}
    files = [f for f in bp.pick_files(meta) if f["name"].lower().endswith(".mp3") and 60 <= f["dur"] <= 900]
    # 같은 음원의 다른 음질(_64kb 등)은 원본 하나만
    orig = [f for f in files if (raw.get(f["name"]) or {}).get("source") == "original"]
    files = orig or files
    base = f"https://{meta['d1']}{meta['dir']}" if meta.get("d1") and meta.get("dir") else ""
    cover = bp.cover_of(ident, []) if own_cover(meta) else ""
    single = len(files) == 1
    out, heard = [], None
    for i, f in enumerate(files):
        if len(out) >= (60 if ai else PER_ALBUM):
            break
        g = genre or FMA.get(bp.clean((raw.get(f["name"]) or {}).get("genre")).lower().split(";")[0].split(",")[0].strip())
        who = artist if ai else f["artist"] or artist
        t = bp.clean(re.sub(r"_+", " ", f["title"] or f["name"].rsplit("/", 1)[-1].rsplit(".", 1)[0]))
        t = re.sub(r"^\d{1,2}\s*[-.)]\s*", "", t).strip()
        if who and t.lower().startswith(who.lower() + " - "):
            t = t[len(who) + 3:].strip()
        if LABEL.search(who) and " - " in t:      # 레이블 이름이 음악가 칸에 적힌 모음집: 제목 앞쪽이 실제 음악가
            who, t = (x.strip() for x in t.split(" - ", 1))
        if ai:
            t = ai_title(title if single else t, who)
            g = ai_genre.classify(title if single else f"{t} , {title}", tags, desc)
        if (not g and not ai) or not who or LABEL.search(who) or bp.VARIOUS.match(who) or len(t) < 2 or bp.HASH_TITLE.match(t) or blocked(t, []):
            continue
        canon = bp.stream_url(ident, f["name"])
        url = base + "/" + urllib.parse.quote(f["name"]) if base else canon
        ok = bp.http_ok(url)[0]
        if not ok and url != canon and bp.http_ok(canon)[0]:
            ok, url = True, canon
        if not ok:
            continue
        if not g:                                 # 적힌 말이 없으면 소리로 — 재는 데 오래 걸려 앨범마다 한 곡만
            heard = heard or ai_genre.by_sound(canon if single else url, f["dur"])
            g = heard
        if not g:
            continue
        out.append({
            "id": f"ia-{ident}" if single else f"ia-{ident}-{i + 1}", "title": t, "artist": who, "composer": "", "creators": creators[:4],
            "year": year, "dur": round(f["dur"], 1), "genre": g[1], "genreKo": g[0],
            "region": "KR" if bp.KOREAN_RX.search(" ".join([title, who, *tags])) else "", "scene": "현대",
            "moods": ai_genre.moods(bp.mood_of(g[0], t, year), t, title, " ".join(tags), desc) if said else bp.mood_of(g[0], t, year), "lic": lic[0][0], "licKo": lic[0][1], **lic[1],
            "stream": url, "streamAlt": canon, "page": "https://archive.org/details/" + ident, "img": cover,
            **({"source_type": "ai"} if said else {}),
            "source": "Internet Archive · AI 음악" if ai else label_of(md), "publisher": "", "subject": ", ".join(tags[:4]), "era": bp.era_of(year),
            "album": "" if single else title, "track": 0 if single else i + 1, "pop": 0, "added": today(), "collector": "ai" if ai else "open",
        })
    return out


def own_cover(meta: dict) -> bool:
    """올린 사람이 넣은 그림이 있는지. 없으면 archive.org 는 소리 파형을 표지로 내주므로 우리 표지를 쓴다."""
    return any(f.get("source") == "original" and str(f.get("name", "")).lower().endswith((".jpg", ".jpeg", ".png", ".gif", ".webp"))
               and not str(f.get("name", "")).startswith("__ia_thumb") for f in meta.get("files") or [])


def ai_title(title: str, who: str) -> str:
    """'Aeon - Track 205: Reverie' → 'Reverie', 'Motion Test - 01a (Drum and Bass × Art Rock)' → 'Motion Test 01a'."""
    t = re.sub(r"\s*\([^)]*( [×x] |×)[^)]*\)(\s*-\s*(long|short) lyrics)?", "", title, flags=re.I).strip() or title
    t = re.sub(r"\s+by\s+" + re.escape(who) + r"\s*$", "", t, flags=re.I)
    t = re.sub(r"\s*[—–-]\s*" + re.escape(who) + r"(\s*\([^)]*\))?\s*$", "", t, flags=re.I)
    t = re.sub(r"^" + re.escape(who) + r"\b(\s*\([^)]*\))?(\s+AI)?(\s+music)?\s*[+]?\s*[—–:-]*\s*", "", t, flags=re.I)
    t = re.sub(r"^(track\s*)?#?\d{1,3}\s*[—–:.-]+\s*", "", t, flags=re.I)
    t = re.sub(r"\s+-\s+(\d{1,2}[a-z])$", r" \1", t).strip(" -—–:")
    return t if len(t) >= 2 else title


def tag_query(tags: str) -> str:
    return "subject:(" + " OR ".join(tags.split("|")) + ")"


class Run:
    def __init__(self, budget: float):
        self.policy = bp.load_policy()
        self.t0, self.budget = time.time(), budget
        self.asked = self.missed = 0
        self.state = json.loads(STATE.read_text()) if STATE.exists() else {"cursors": {}, "seen": []}
        self.seen = set(self.state["seen"])
        cat = bp.load_existing()["tracks"]
        have = {t["id"] for t in cat}
        try:
            with gzip.open(BATCH, "rt", encoding="utf-8") as fh:
                self.batch = [t for t in json.load(fh)["tracks"] if t["id"] not in have]
        except (OSError, ValueError):
            self.batch = []
        every = cat + self.batch
        self.idents = {t["page"].rsplit("/", 1)[-1] for t in every if "archive.org/details/" in (t.get("page") or "")}
        self.keys = {key_of(t) for t in every}
        mine = [t for t in every if t.get("collector") == "open"]
        self.count = Counter(t["genreKo"] for t in mine)
        self.artists = Counter(nk(t.get("artist")) for t in mine)
        self.limited = sum(map(bp.is_restricted, every))
        self.skipped_restricted = 0        # 비상업 곡 상한에 막혀 건너뛴 곡 수
        self.added = Counter()

    def left(self) -> float:
        return self.budget - (time.time() - self.t0)

    def take(self, recs: list[dict], per: int) -> None:
        for r in recs:
            g, a, k = r["genreKo"], nk(r["artist"]), key_of(r)
            limit = r["collector"] == "open"
            if k in self.keys or (limit and (self.artists[a] >= PER_ARTIST or self.added[g] >= per or self.count[g] >= CAP.get(g, 700))):
                continue
            if bp.is_restricted(r):
                if self.limited >= self.policy["max_restricted_tracks"]:
                    self.skipped_restricted += 1
                    continue
                self.limited += 1
            self.keys.add(k)
            self.artists[a] += 1
            self.count[g] += 1
            self.added[g] += 1
            self.batch.append(r)

    def save(self) -> None:
        self.state["seen"] = sorted(self.seen)
        self.state["updated"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        for path, data in ((BATCH, {"meta": {"total": len(self.batch)}, "tracks": self.batch}), (STATE, self.state)):
            tmp = path.with_suffix(".tmp")
            txt = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
            tmp.write_bytes(gzip.compress(txt.encode(), 9)) if path.suffix == ".gz" else tmp.write_text(txt, encoding="utf-8")
            tmp.replace(path)

    def queue(self, key: str, query: str, genre: tuple[str, str] | None, per: int, pages: int = 40, ai: bool = False) -> None:
        """검색 결과를 순서대로 읽어 장르가 per 곡 늘 때까지 담는다."""
        page = int(self.state["cursors"].get(key, 1))
        start = sum(self.added.values()) if genre is None else 0
        dry = 0
        for _ in range(pages):
            if self.left() <= 0:
                return
            grown = self.added[genre[0]] if genre else sum(self.added.values()) - start
            if grown >= per or (genre and self.count[genre[0]] >= CAP[genre[0]]):
                return
            # 비상업(NC·ND) 곡 상한에 닿아도 검색은 계속한다 — 상한은 비상업 곡에만 적용되고
            # 무료 라이선스 곡은 더 담을 수 있다. 검색 실패(missed)도 그대로 드러나야 한다.
            capped = self.limited >= self.policy["max_restricted_tracks"]
            before = sum(self.added.values())
            docs = bp.search({"key": key, "query": query, "rows": 50}, page)
            self.asked += 1
            if docs is None:
                self.missed += 1
                return              # 검색 실패 — 커서를 그대로 두고 다음 실행에서 다시
            todo = [d for d in docs if d.get("identifier") and d["identifier"] not in self.seen and d["identifier"] not in self.idents
                    and not blocked(bp.clean(bp.as_list(d.get("title") or "")[0]), [] if ai else tags_of(d.get("subject")))
                    and (ai or self.artists[nk(bp.clean(bp.as_list(d.get("creator") or "")[0] if d.get("creator") else ""))] < PER_ARTIST)]
            with cf.ThreadPoolExecutor(max_workers=12) as ex:
                futs = {ex.submit(read_item, d["identifier"], genre, self.policy, ai): d["identifier"] for d in todo}
                for fut in cf.as_completed(futs):
                    try:
                        recs = fut.result()
                    except Exception:  # noqa: BLE001 — 네트워크 오류는 본 것으로 치지 않아 다음에 다시 본다
                        continue
                    self.seen.add(futs[fut])
                    self.take(recs, 10 ** 9 if genre is None else per)
            page = page + 1 if len(docs) == 50 else 1
            self.state["cursors"][key] = page
            self.save()
            log(f"  {key} p{page - 1}: 새 곡 {sum(self.added.values())} · {genre[0] + ' ' + str(self.count[genre[0]]) if genre else ''} · {time.time() - self.t0:.0f}s")
            if page == 1:
                return
            # 상한에 닿은 뒤에는 무료 라이선스 곡이 드문 장르를 끝없이 훑지 않는다 — 두 쪽 연속 새 곡이 없으면 다음 실행에서 이어 본다
            if capped and sum(self.added.values()) == before:
                dry += 1
                if dry >= 2:
                    return
            else:
                dry = 0


# ---------------------------------------------------------------- 음악가가 직접 운영하는 사이트
BY4 = {"lic": "CC BY", "licKo": "크리에이티브 커먼즈 저작자표시", "licUrl": "https://creativecommons.org/licenses/by/4.0/"}
# Incompetech 장르 번호 → 화면 장르. 14 뮤지컬·23 짧은 신호음·9 연말 음악은 따로 처리한다
INC = {"2": ("아프리카", "world"), "3": ("블루스", "blues"), "4": ("클래식", "classical"), "5": ("어쿠스틱", "folk"), "6": ("디스코", "electronic"),
       "7": ("일렉트로닉", "modern"), "8": ("펑크(Funk)", "soul"), "9": ("크리스마스", "seasonal"), "10": ("시네마틱", "modern"),
       "11": ("재즈", "jazz"), "12": ("라틴", "world"), "13": ("네오클래시컬", "modern"), "15": ("월드", "world"), "16": ("팝", "popular"),
       "18": ("레게", "reggae"), "19": ("록", "rock"), "20": ("래그타임", "jazz"), "21": ("스카", "reggae"), "22": ("사운드트랙", "stage"),
       "24": ("실험", "modern"), "25": ("월드", "world"), "26": ("힙합", "hiphop")}
TEMPO_VARIANT = re.compile(r"[\s(-]+(vivace|allegro|allegretto|moderato|andante|adagio|largo|presto|lento|shorter|longer|short|faster|slower|instrumental|v\d|loop\w*)\)?$", re.I)


def site_rec(site: str, slug: str, title: str, artist: str, year, dur, g, url: str, page: str, album: str = "", track: int = 0, note: str = "") -> dict:
    return {"id": f"{site}-{re.sub(r'[^a-z0-9]+', '-', slug.lower()).strip('-')}", "title": title, "artist": artist, "composer": "", "creators": [artist],
            "year": year, "dur": round(dur, 1), "genre": g[1], "genreKo": g[0], "region": "", "scene": "현대", "moods": bp.mood_of(g[0], title, year),
            **BY4, "stream": url, "streamAlt": "", "page": page, "img": "", "source": artist + " 공식 사이트", "publisher": "", "subject": note,
            "era": bp.era_of(year), "album": album, "track": track, "pop": 0, "added": today(), "cors": False, "collector": "site"}


def incompetech() -> list[dict]:
    root = "https://incompetech.com/music/royalty-free/"
    out, seen = [], set()
    for x in json.loads(bp.http_get(root + "pieces.json", timeout=60)):
        g, title = INC.get(str(x.get("genre"))), bp.clean(x.get("title"))
        sec = bp.parse_len(x.get("length")) or 0
        key = nk(TEMPO_VARIANT.sub("", title))
        if not g or sec < 60 or sec > 900 or key in seen or blocked(title, []):
            continue               # 빠르기만 다른 판은 하나만
        seen.add(key)
        m = re.match(r"(\d{4})", str(x.get("uploaded") or ""))
        out.append(site_rec("inc", title, title, "Kevin MacLeod", int(m.group(1)) if m else None, sec, g,
                            root + "mp3-royaltyfree/" + urllib.parse.quote(x["filename"]),
                            root + "music.html?" + urllib.parse.urlencode({"Search": title}), note=bp.clean(x.get("instruments"))[:80]))
    return out


def scott_buckley() -> list[dict]:
    root, out = "https://www.scottbuckley.com.au/library/", []
    for page in range(1, 9):
        try:
            posts = json.loads(bp.http_get(f"{root}wp-json/wp/v2/posts?per_page=50&page={page}", timeout=60, tries=2))
        except Exception:  # noqa: BLE001 — 마지막 쪽을 넘으면 400
            break
        for p in posts:
            body, title = p["content"]["rendered"], bp.clean(p["title"]["rendered"])
            m = re.search(r'href="(https?://[^"]+\.mp3)"', body)
            if not m or "licenses/by/4.0" not in body or blocked(title, []) or re.search(r"remix", title, re.I):
                continue           # 리믹스는 원곡 저작권이 따로 있어 음악가가 CC 에서 뺀다
            text = html.unescape(re.sub(r"<[^>]+>", " ", body.split("<!--more-->")[0])).lower()
            g = (("앰비언트", "modern") if re.search(r"ambient|drone|meditat|sleep|calm", text) else ("네오클래시컬", "modern")
                 if re.search(r"piano|string quartet|intimate", text) else ("시네마틱", "modern"))
            out.append(site_rec("sb", p["slug"], title, "Scott Buckley", int(p["date"][:4]), 0, g, m.group(1).replace("http:", "https:"), p["link"]))
        if len(posts) < 50:
            break
    return out


JW_GENRE = [(r"rock|punk", ("록", "rock")), (r"pop", ("팝", "popular")), (r"country|bluegrass", ("컨트리", "folk")), (r"folk", ("포크", "folk")),
            (r"jazz", ("재즈", "jazz")), (r"blues", ("블루스", "blues")), (r"acoustic", ("어쿠스틱", "folk"))]


def josh_woodward() -> list[dict]:
    root, out, seen = "https://www.joshwoodward.com", [], set()
    home = bp.http_get(root + "/").decode("utf-8", "replace")
    for al in sorted(set(re.findall(r'href="/album/([A-Za-z]\w+)"', home))):
        # 곡 정보는 화면 데이터(JSON 조각)에 들어 있다 — 조각 경계를 이어 붙여 읽는다
        page = bp.http_get(f"{root}/album/{al}").decode("utf-8", "replace").replace('"])</script><script>self.__next_f.push([1,"', "").replace('\\"', '"')
        name = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", al)
        urls = dict(re.findall(r'"song_id":(\d+),"type":"Primary","url":"(/mp3/[^"]+\.mp3)"', page))
        for sid, title, logged, genre, sec in re.findall(r'"song_id":(\d+),"name":"([^"]+)","logdate":(\d+),"num_plays":\d+,"genre":"([^"]*)".{0,200}?"seconds":(\d+)', page):
            title = bp.clean(title.encode().decode("unicode_escape") if "\\u" in title else title)
            if sid in seen or sid not in urls or blocked(title, []):
                continue
            seen.add(sid)
            g = next((v for rx, v in JW_GENRE if re.search(rx, genre, re.I)), ("싱어송라이터", "folk"))
            here = re.search(r"-(\d\d)-\w+\.mp3$", urls[sid])
            out.append(site_rec("jw", sid, title, "Josh Woodward", datetime.fromtimestamp(int(logged), timezone.utc).year, float(sec), g,
                                root + urls[sid], f"{root}/album/{al}", name, int(here.group(1)) if here else 0, genre))
        time.sleep(1)
    return out


def mp3_seconds(url: str) -> float:
    """목록에 길이가 없는 사이트: 앞부분 헤더로 길이를 잰다(ffprobe 가 없으면 크기로 어림하지 않고 0)."""
    import shutil
    import subprocess
    if not shutil.which("ffprobe"):
        try:
            import io
            import urllib.request
            from mutagen.mp3 import MP3
            req = urllib.request.Request(url, headers={"User-Agent": bp.UA, "Range": "bytes=0-1500000"})
            with urllib.request.urlopen(req, timeout=40) as r:
                size, raw = int(r.headers["Content-Range"].rsplit("/", 1)[-1]), r.read()
            info = MP3(io.BytesIO(raw)).info
            # VBR 헤더가 있으면 그 길이가 곡 전체이고, 없으면 읽은 만큼의 길이라 전체 크기 비율로 늘린다
            return info.length if info.bitrate_mode.name in ("VBR", "ABR") else info.length * size / len(raw)
        except Exception:  # noqa: BLE001
            return 0
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", url], capture_output=True, text=True, timeout=60)
    return bp.parse_len(r.stdout.strip()) or 0


def collect_sites(run: Run) -> None:
    for name, fn in (("incompetech", incompetech), ("scottbuckley", scott_buckley), ("joshwoodward", josh_woodward)):
        try:
            recs = [r for r in fn() if (nk(r["title"]), nk(r["artist"])[:24]) not in run.keys]
        except Exception as e:  # noqa: BLE001
            log(f"[{name}] 목록을 받지 못함 — {type(e).__name__} {e}")
            continue

        def check(r):
            if not bp.http_ok(r["stream"])[0]:
                return None
            r["dur"] = r["dur"] or round(mp3_seconds(r["stream"]), 1)
            return r if 45 <= r["dur"] <= 1200 else None
        with cf.ThreadPoolExecutor(max_workers=4) as ex:     # 개인이 운영하는 서버라 천천히
            good = [r for r in ex.map(check, recs) if r]
        before = len(run.batch)
        run.take(good, 10 ** 9)
        run.save()
        log(f"[{name}] 후보 {len(recs)} · 재생 확인 {len(good)} · 새 곡 {len(run.batch) - before}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--per", type=int, default=20, help="이번 실행에서 장르마다 늘릴 곡 수")
    ap.add_argument("--budget", type=int, default=2400, help="최대 실행 시간(초)")
    ap.add_argument("--only", default="", help="이 장르만(쉼표)")
    ap.add_argument("--sites", action="store_true", help="음악가 사이트만")
    ap.add_argument("--recent", action="store_true", help="2023년 이후 곡만")
    ap.add_argument("--no-sites", action="store_true", help="월요일이어도 음악가 사이트는 건너뛴다")
    a = ap.parse_args()
    run = Run(a.budget)
    if not a.only and not a.no_sites and (a.sites or datetime.now(timezone.utc).weekday() == 0):   # 사이트 목록은 월요일에만 새로 본다
        collect_sites(run)
    if not a.sites:
        only = set(a.only.split(",")) if a.only else set()
        # 적게 모인 장르부터 채운다 — 시간이 모자라도 편중이 줄어든다
        if (not only and not a.recent) or "ai" in only:
            run.queue("ai", AI_QUERY, None, 10 ** 6 if a.per > 100 else 400, 80, ai=True)
        order = sorted((q for q in Q if not only or q[0] in only), key=lambda q: run.count[q[0]] // 50)
        total = Counter()
        for suffix, years in ((("", YEARS),) if not a.recent else ()) + ((" 최근", RECENT),):      # 최근 곡은 커서를 따로 두고 같은 양만큼 더 받는다
            total += run.added
            run.added = Counter()
            for g, fam, tags, _ in order:
                run.queue(g + suffix, f"mediatype:audio AND {BOTH if g in NET else JAMENDO} AND {CC} AND {years} AND {tag_query(tags)}", (g, fam), a.per)
        run.added += total
        if not only or "fma" in only:
            run.queue("fma", f"mediatype:audio AND collection:freemusicarchive AND {CC}", None, a.per * 12)
    run.save()
    log(f"끝: 새 곡 {sum(run.added.values())} · 합치기 대기 {len(run.batch)} · 비상업 조건 {run.limited} · {time.time() - run.t0:.0f}s")
    if run.limited >= run.policy["max_restricted_tracks"]:
        log(f"비상업 곡 상한 도달 {run.limited:,}/{run.policy['max_restricted_tracks']:,} — 새 비상업 곡은 담지 않고(건너뜀 {run.skipped_restricted:,}) 무료 라이선스 곡만 계속 담습니다")
    log(dict(run.added.most_common()))
    if run.missed > run.asked / 2:          # 한두 번은 흔한 일이지만 절반이 넘으면 그날 수집은 안 된 것이다
        log(f"검색 {run.asked}번 가운데 {run.missed}번 실패")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
