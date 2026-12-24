"""AI 음악의 장르·분위기를 제목·태그·설명에 실제로 적힌 말로 정한다 (LLM·외부 호출 없음).

AI 음악은 장르 칸이 비어 있고 'Dark Italo Disco', 'Atmospheric Rock × Ambient' 처럼 제목이나 태그에 적힌 경우가 많다.
제목에서 가장 먼저 나온 장르를 쓰고, 없으면 태그, 설명 순으로 본다. 어디에도 없으면 악기·분위기 말로 고른다.
"""
from __future__ import annotations

import re

# (화면 장르, 계열, 말) — 같은 자리에서 겹치면 긴 말이 이긴다("symphonic metal" > "symphonic")
RULES = [
    ("보사노바", "world", r"bossa(\s?nova)?"), ("플라멩코", "world", r"flamenco|rumba flamenca"), ("탱고", "world", r"tango"),
    ("살사", "world", r"salsa|cumbia|merengue|bachata|mambo|cha[\s-]?cha([\s-]?cha)?"),
    ("라틴", "world", r"latin\w*|samba\w*|pagode\w*|sertanej\w*|forr[oó]|brega|ax[eé]|mpb|reggaet[oó]n|mariachi|lambada|ranchera|corrido\w*|bolero|rumba|baile funk|funk carioca|piseiro|arrocha"),
    ("켈틱", "world", r"celtic|irish( folk)?|scottish|sea shant(y|ies)"), ("아프리카", "world", r"afro[\s-]?\w*|african?|amapiano|highlife|soukous"),
    ("인도·중동", "world", r"india[n]?|bollywood|raga|sitar|hindustani|carnatic|bhajan|arab(ic|ian)?|persian|turkish|egyptian|middle[\s-]eastern|oriental|sufi|qawwali|hindi|bhangra"),
    ("발칸·집시", "world", r"balkan|gypsy( jazz| swing)?|klezmer|jewish|hebrew"),
    ("월드", "world", r"world (music|fusion)|ethnic|tribal|shamisen|koto|enka|asian|chinese|japanese folk|tibetan|native american|polynesian|hawaiian|nordic folk|viking"),
    ("덥", "reggae", r"dub(?!step)( reggae| techno)?"), ("스카", "reggae", r"ska( punk)?"), ("레게", "reggae", r"reggae|dancehall|rocksteady|roots reggae"),
    ("소울", "soul", r"(neo[\s-]?)?soul(ful)?|motown"), ("R&B", "soul", r"r\s?(&|and|n)\s?b|rnb|quiet storm"), ("펑크(Funk)", "soul", r"funk\w*|(jazz|electro|synth|p)[\s-]funk"),
    ("디스코", "electronic", r"((italo|euro|nu|space|dark)[\s-]?)?disco|eurobeat|hi[\s-]?nrg|italo( dance)?|eurodance"),
    ("가스펠", "gospel", r"gospel|christian|worship|hymns?|praise|spirituals?"), ("블루스", "blues", r"(delta |electric |chicago )?blues( rock)?"),
    ("컨트리", "folk", r"country( rock| pop| western)?|americana|bluegrass|outlaw|honky[\s-]?tonk"),
    ("래그타임", "jazz", r"ragtime"), ("재즈", "jazz", r"((smooth|acid|nu|free|cool|dark|vocal|latin) )?jazz( fusion)?|swing|big band|be[\s-]?bop|dixieland"),
    ("라운지", "electronic", r"lounge|easy listening|elevator|exotica"),
    ("드럼앤베이스", "electronic", r"(drum\s?(&|and|n|'n'?)\s?bass|dnb|d&b|jungle|breakbeat|breakcore|neurofunk)"),
    ("덥스텝", "electronic", r"dubstep|brostep|riddim|future bass|bass music"), ("트랜스", "electronic", r"(psy|goa |hard |uplifting |progressive )?trance|hands up"),
    ("테크노", "electronic", r"((minimal|detroit|acid|hard|melodic|industrial) )?techno( ?wave)?|minimal tech|hardstyle|gabber|hardcore techno|ebm"),
    ("하우스", "electronic", r"((deep|tech|progressive|future|acid|tropical|afro|electro|french) )?house|(uk|future|speed) garage|edm|club( music)?|dance( music)?"),
    ("신스팝", "electronic", r"synth[\s-]?(pop|wave)|darksynth|retro[\s-]?wave|out[\s-]?run|new wave|dark[\s-]?wave|cold[\s-]?wave|electro[\s-]?pop|80s"),
    ("칩튠", "electronic", r"chip[\s-]?tunes?|8[\s-]?bit|16[\s-]?bit|video ?game( music)?|game music"), ("베이퍼웨이브", "electronic", r"vapor[\s-]?wave|chill[\s-]?wave|future funk|weirdcore|dreamcore"),
    ("트립합", "electronic", r"trip[\s-]?hop|down[\s-]?tempo"), ("로파이", "modern", r"lo[\s-]*fi\w*( hip[\s-]*hop)?|chill[\s-]?hop|study beats|chill beats"),
    ("힙합", "hiphop", r"hip[\s-]*hop|rap|trap( soul)?|boom[\s-]?bap|drill|phonk|grime"),
    ("메탈", "metal", r"((heavy|death|black|doom|gothic|post|power|symphonic|folk|thrash|nu|industrial|progressive|sludge)[\s-]?)?metal(core)?|djent"),
    ("펑크 록", "rock", r"(pop|post|folk|cow|hardcore|garage|cyber)?[\s-]?punk( rock)?|emo|screamo"), ("포스트록", "modern", r"post[\s-]?rock|math rock"), ("슈게이즈", "modern", r"shoe[\s-]?gaze"),
    ("드림팝", "modern", r"dream[\s-]?pop|ethereal( pop| wave)?"),
    ("싱어송라이터", "folk", r"singer[\s-]?songwriter|cantautor\w*|canci[oó]n de autor|chanson"), ("어쿠스틱", "folk", r"acoustic( guitar| ballad)?|fingerstyle|unplugged"),
    ("포크", "folk", r"((indie|dark|gay|psychedelic|neo|contemporary) )?folk( rock| pop)?"),
    ("인디", "rock", r"indie( pop| rock)?|alternative( rock)?|art rock|alt[\s-]rock"),
    ("록", "rock", r"((atmospheric|classic|hard|soft|symphonic|progressive|prog|psychedelic|stoner|southern|surf|arena|industrial|gothic|electronic) )?rock( ballad| opera)?|grunge|rockabilly|brit[\s-]?pop"),
    ("팝", "popular", r"((chamber|dance|art|power|adult|baroque|dark|k|j|city|teen|electronic|orchestral) ?-?)?pop( ballad)?|adult contemporary|(synth |power |emotional )?(ballads?|baladas?|ballate)|schlager|top 40|love songs?"),
    ("뉴에이지", "modern", r"new[\s-]age|healing|meditat\w+|yoga|spa( music)?|relax\w*|zen"), ("앰비언트", "modern", r"((dark|space) )?ambient( electronic| music)?|drone|sleep( music)?|soundscapes?|atmospheric"),
    ("피아노", "classical", r"(solo )?piano( solo)?"), ("네오클래시컬", "modern", r"neo[\s-]?classical|(contemporary|modern) classical|chamber( music| noir)?|minimalis[mt]"),
    ("오페라", "opera", r"opera(tic)?|aria"), ("클래식", "classical", r"classical|baroque|symphon(y|ic|ies)|sonatas?|concerto|string quartet|fugue|waltz|mozart|bach"),
    ("시네마틱", "modern", r"cinematic|epic|trailer|orchestral|orchestra|brass"), ("사운드트랙", "stage", r"(film|movie) ?(score|music)|soundtrack|score|musical theatre|musicals|ost|trilha sonora|colonna sonora|banda sonora"),
    ("동요", "children", r"children('?s)?( music| songs?)?|kids|lullab(y|ies)|nursery"), ("크리스마스", "seasonal", r"christmas|xmas|navidad|carols?"),
    ("실험", "modern", r"experimental|avant[\s-]?garde|glitch|noise|industrial|musique concrete"),
    ("일렉트로닉", "modern", r"electronic( music)?|electronica|electro|idm|synth(esizer)?s?|edm"),
]
# 여러 곳에 흔히 붙어 장르를 가르지 못하는 넓은 말 — 더 구체적인 장르가 있으면 그쪽이 이긴다
BROAD = {"일렉트로닉", "실험", "팝", "록", "인디", "앰비언트", "시네마틱", "사운드트랙"}
SUBJECT_ONLY = re.compile(r"\b(persian|egyptian|hebrew|jewish|hindi|arabic|chinese|japanese|asian) (poet\w*|gods?|text|lyrics|language|philosoph\w*)\b", re.I)   # 가사 소재이지 음악 장르가 아니다
RX = [(g, f, re.compile(r"(?<![\w-])(?:" + p + r")(?![\w])", re.I)) for g, f, p in RULES]
FAMILY = {g: f for g, f, _ in RULES}
# 장르가 없을 때 악기·분위기 말로 고른다
FEEL = [(re.compile(r"\b(violin|cello|viola|strings?|harp|celesta|english horn|oboe|clarinet|flute|bassoon|quartet)\b", re.I), "네오클래시컬"),
        (re.compile(r"\b(calm|peace\w*|serene|dreamy|float\w*|ethereal|stillness|tranquil|gentle)\b", re.I), "앰비언트"),
        (re.compile(r"\b(guitar|ukulele|harmonica|banjo)\b", re.I), "어쿠스틱"),
        (re.compile(r"\b(beats?|bass|dj|remix|groove)\b", re.I), "일렉트로닉"),
        (re.compile(r"\b(heroic|battle|adventure|dramatic|tension|suspense)\b", re.I), "시네마틱")]
MOOD = [(re.compile(r"\b(sleep\w*|calm|peace\w*|serene|dream\w*|ethereal|stillness|tranquil|solemn\w*|contemplative|meditat\w*|sad\w*|melanchol\w*|bittersweet|lonel\w*|reflective|sonh\w*|sogn\w*|sue[ñn]\w*|trist\w*|l[aá]grim\w*|lacrim\w*|solid[aã]o|soledad|silen\w*|chor\w*|adeus|addio|adi[oó]s)\b", re.I), "새벽"),
        (re.compile(r"\b(night|midnight|moon\w*|dark\w*|noir|neon|epic|intense|gothic|suspense|haunting|mysterious|doom|noites?|notti?|notte|noches?|lua|luna|madrugada|escur\w*|estrelas?|stelle|neon|dram[aá]tic\w*)\b", re.I), "밤"),
        (re.compile(r"\b(romantic|love\w*|tender|warm|heartfelt|nostalgi\w*|soulful|sunset|evening|amor\w*|amar\w*|paix[aã]o|pasi[oó]n|cora[cç]\w*|cuore|coraz[oó]n|saudade\w*|beijo\w*|baci\w*|romantic[ao]s?|rom[aâ]ntic\w*)\b", re.I), "저녁"),
        (re.compile(r"\b(happy|uplifting|joy\w*|hopeful|cheerful|upbeat|energetic|morning|sunshine|summer|party|bright|festa\w*|fiesta|dan[cç]\w*|bail\w*|ball[aoi]\w*|sol|sole|alegr\w*|feliz\w*|felic\w*|ver[aã]o|estate|verano|sorris\w*)\b", re.I), "주말 아침"),
        (re.compile(r"\b(focus|study\w*|concentrat\w*|background|minimal\w*|instrumental|coding|work)\b", re.I), "집중"),
        (re.compile(r"\b(forest|nature|river|mountain|walk\w*|road|wander\w*|rain|spring|garden|acoustic|folk|estrada|strada|camin\w*|chuva|pioggia|lluvia|vento|mar|mare|flor\w*|campo)\b", re.I), "산책")]


def _first(text: str) -> tuple[str, str] | None:
    hits = []
    for g, f, rx in RX:
        m = rx.search(text)
        if m:
            hits.append((g in BROAD, m.start(), -(m.end() - m.start()), g, f))
    # 같은 자리에서 시작하는 넓은 말이 더 길면 그 말이 뜻이다('symphonic rock' 은 클래식이 아니라 록)
    for h in sorted(hits):
        inside = [x for x in hits if x[1] <= h[1] and x[1] - x[2] >= h[1] - h[2] and x[2] < h[2]]
        if not inside:
            return h[3], h[4]
    return None


def classify(title: str, tags: list[str], desc: str = "") -> tuple[str, str] | None:
    """(화면 장르, 계열). 근거가 없으면 None."""
    texts = [SUBJECT_ONLY.sub(" ", x or "") for x in (title, " , ".join(tags), (desc or "")[:600])]
    texts = [re.sub(r"\b(ai|suno|udio)[\s-]+(pop|music|songs?)\b", " ", t, flags=re.I) for t in texts]
    for t in texts:
        if (hit := _first(t)):
            return hit
    whole = " ".join(texts)
    return next(((g, FAMILY[g]) for rx, g in FEEL if rx.search(whole)), None)


def by_sound(url: str, dur: float = 0) -> tuple[str, str] | None:
    """적힌 말이 하나도 없는 곡: 30초를 들어 박자가 또렷하면 팝, 아니면 앰비언트로 둔다. 재지 못하면 None."""
    import measure_bpm
    if not measure_bpm.FFMPEG:
        return None
    r = measure_bpm.measure({"stream": url, "dur": dur})
    if r is None:
        return None
    return ("팝", "popular") if r["bpm"] else ("앰비언트", "modern")


def moods(genre_moods: list[str], *texts: str) -> list[str]:
    """제목·태그·설명에 적힌 분위기가 먼저, 모자라면 장르의 기본 분위기."""
    found = []
    for t in texts:                     # 곡 제목 → 앨범 → 태그 → 설명 순으로 믿는다
        found += [m for _, _, m in sorted(((len(rx.findall(t or "")), -i, m) for i, (rx, m) in enumerate(MOOD) if rx.search(t or "")), reverse=True)]
    return list(dict.fromkeys(found[:2] + list(genre_moods)))[:3] or ["저녁"]
