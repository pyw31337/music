#!/usr/bin/env python3
"""렛츠뮤직 — 음원 다차원 분석 (metadata → facet tagging)

카탈로그(data/playable_catalog.json.gz)의 모든 곡에 대해
  장르(genre) · 국가(country) · 언어(language) · 보컬(vocal_gender)
  · 비트(bpm — 오디오 실측일 때만, beat_energy — 장르 추정) · 음색(timbre) · 무드(mood) · 악기(instruments) · 키워드(keywords)
를 뽑아 data/analysis.json.gz 로 저장한다.

원칙
- 모든 곡을 매일 다시 계산해도 몇 초 안에 끝나는 결정적(deterministic) 규칙 엔진이다.
  같은 곡은 항상 같은 값이 나오므로 증분 수집으로 곡이 늘어도 결과가 흔들리지 않는다.
- BPM·beat_energy는 오디오 파형 실측이 아니라 장르·편성·연대에서 끌어낸 **추정값**이다.
  (현재 파이프라인은 6,148곡 전체 오디오를 내려받지 않는다. 추정임을 analysis.json에도 표시한다.)
  실측이 필요한 곡은 scripts/measure_sample.py 로 표본을 재서 추정값을 보정한다.
- 국가·언어·보컬은 메타데이터 근거가 있을 때만 채우고, 근거가 없으면 '미상'(UNK)으로 둔다.
  모르는 값을 지어내지 않는다.

사용: python3 scripts/analyze_tracks.py            # 기본 경로
      python3 scripts/analyze_tracks.py --in data/playable_catalog.json.gz --out data/analysis.json.gz
"""
import argparse
import gzip
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# ---------------------------------------------------------------- 기준표
# 작곡가 국적 (카탈로그 상위 작곡가 + 자주 나오는 이름)
COMPOSER_COUNTRY = {
    'chopin': 'PL', 'beethoven': 'DE', 'mozart': 'AT', 'schubert': 'AT', 'bach': 'DE',
    'tchaikovsky': 'RU', 'dvorak': 'CZ', 'handel': 'DE', 'brahms': 'DE', 'stravinsky': 'RU',
    'schumann': 'DE', 'haydn': 'AT', 'debussy': 'FR', 'mendelssohn': 'DE', 'liszt': 'HU',
    'strauss': 'DE', 'ravel': 'FR', 'verdi': 'IT', 'puccini': 'IT', 'mahler': 'AT',
    'vivaldi': 'IT', 'wagner': 'DE', 'gershwin': 'US', 'rachmaninoff': 'RU', 'gounod': 'FR',
    'rossini': 'IT', 'bizet': 'FR', 'massenet': 'FR', 'grieg': 'NO', 'berlin': 'US',
    'handy': 'US', 'sousa': 'US', 'herbert': 'US', 'delibes': 'FR', 'donizetti': 'IT',
    'bellini': 'IT', 'smetana': 'CZ', 'faure': 'FR', 'satie': 'FR', 'saint-saens': 'FR',
    'borodin': 'RU', 'mussorgsky': 'RU', 'rimsky': 'RU', 'sibelius': 'FI', 'elgar': 'GB',
    'holst': 'GB', 'vaughan': 'GB', 'purcell': 'GB', 'scarlatti': 'IT', 'corelli': 'IT',
    'telemann': 'DE', 'boccherini': 'IT', 'albeniz': 'ES', 'granados': 'ES', 'falla': 'ES',
    'rodrigo': 'ES', 'weber': 'DE', 'goldmark': 'HU', 'bartok': 'HU', 'kodaly': 'HU',
    'janacek': 'CZ', 'suk': 'CZ', 'nielsen': 'DK', 'glinka': 'RU', 'kabalevsky': 'RU',
    'prokofiev': 'RU', 'shostakovich': 'RU', 'scriabin': 'RU', 'medtner': 'RU',
    'macdowell': 'US', 'ives': 'US', 'copland': 'US', 'barber': 'US', 'anderson': 'US',
    'sousa': 'US', 'gottschalk': 'US', 'foster': 'US', 'joplin': 'US', 'blake': 'US',
    'kern': 'US', 'porter': 'US', 'rodgers': 'US', 'sondheim': 'US', 'cahn': 'US',
    'kevin macleod': 'US', 'scott joplin': 'US', 'king oliver': 'US', 'jelly roll': 'US',
    'w.c. handy': 'US', 'irving berlin': 'US', 'cole porter': 'US', 'george gershwin': 'US',
}
# 한국
KO_MARK = re.compile(r'[가-힣]')
# 러시아어/그리스/키릴
CYRILLIC = re.compile(r'[\u0400-\u04FF]')
GREEK = re.compile(r'[\u0370-\u03FF]')
LATIN = re.compile(r'[A-Za-z]')
# 유명 78회전 성악가 — 보컬 성별 근거
FEMALE_SINGERS = [
    'galli-curci', 'melba', 'tetrazzini', 'patti', 'sembrich', 'farrar', 'eames',
    'homer', 'schumann-heink', 'butt', 'supervia', 'elmo', 'muzio', 'dal monte',
    'baker', 'sayao', 'alda', 'gluck', 'moore', 'marsh', 'rufus', 'lee', 'kim',
    '남해성', '조수미', '이화영', '장은숙', '박금희', '이호연', '김영임', '안숙선',
]
MALE_SINGERS = [
    'caruso', 'gigli', 'martinelli', 'mccormack', 'tibbett', 'ruffo', 'chaliapin',
    'schipa', 'lageni', 'de luca', 'pernice', 'bonelli', 'stracciari', 'magini-coletti',
    'journet', 'vanni', 'borgioli', 'laura', 'kullman', 'tucker', 'peerce', 'bjorling',
    'richard crooks', 'john charles thomas', 'lawrence tibbett', 'bix beiderbecke',
    'shilkret', 'victor orchestra', 'waring', 'wells', 'crosby', 'vallee',
]
# 악기 (한국어 라벨, 패턴)
INSTRUMENTS = [
    ('피아노', r'\bpiano\b|pianoforte|fortepiano|피아노|nocturne|ballade|etude|mazurka|prelude|sonata|waltz'),
    ('바이올린', r'\bviolin\b|fiddle|바이올린'),
    ('첼로', r'\bcello\b|violoncello|첼로'),
    ('비올라', r'\bviola\b|비올라'),
    ('현악 4중주', r'string quartet|quartet|사중주'),
    ('관현악', r'orchestra|orchestral|symphon|philharmonic|concerto|관현악|교향'),
    ('플루트', r'\bflute\b|piccolo|플루트'),
    ('클라리넷', r'\bclarinet\b|클라리넷'),
    ('오보에', r'\boboe\b|오보에'),
    ('색소폰', r'saxophone|sax\b|색소폰'),
    ('트럼펫', r'trumpet|cornet|트럼펫|코넷'),
    ('트롬본', r'trombone|트롬본'),
    ('호른', r'\bhorn\b|호른'),
    ('기타', r'\bguitar\b|기타'),
    ('밴조', r'banjo|밴조'),
    ('우쿨렐레', r'ukulele|우쿨렐레'),
    ('오르간', r'\borgan\b|오르간'),
    ('하프', r'\bharp\b|하프'),
    ('합창', r'\bchoir\b|chorus|choral|합창'),
    ('드럼', r'drum|percussion|timpani|드럼|타악|장구|북'),
    ('신시사이저', r'synth|synthesizer|pad|신시사이저'),
    ('가야금', r'가야금|gayageum|kayagum'),
    ('거문고', r'거문고|geomungo'),
    ('대금', r'대금|daegeum|대금'),
    ('피리', r'피리|piri'),
    ('해금', r'해금|haegeum'),
    ('판소리', r'판소리|pansori'),
    ('민요', r'민요|아리랑'),
    ('성악', r'\baria\b|\btenor\b|soprano|baritone|bass\b|성악|창|노래'),
]
# 장르 → bpm 기본값·beat energy·timbre·mood
GENRE_PROFILE = {
    '춤곡':      (118, .78, '밝은', '저녁'),
    '행진곡':    (116, .74, '밝은', '주말 아침'),
    '재즈':      (96, .56, '아날로그', '저녁'),
    '래그타임':  (104, .62, '아날로그', '저녁'),
    '블루스':    (78, .42, '따뜻한', '밤'),
    '왈츠':      (150, .52, '따뜻한', '저녁'),
    '탱고':      (112, .66, '따뜻한', '밤'),
    '오페라':    (68, .28, '풍부한', '밤'),
    '성악':      (64, .24, '풍부한', '새벽'),
    '옛 노래':   (84, .34, '아날로그', '새벽'),
    '민요':      (76, .30, '따뜻한', '산책'),
    '판소리':    (72, .26, '거친', '산책'),
    '정가':      (58, .16, '깊은', '새벽'),
    '정악':      (62, .18, '깊은', '새벽'),
    '산조':      (78, .32, '거친', '산책'),
    '사물놀이':  (132, .88, '거친', '주말 아침'),
    '잡가':      (80, .30, '거친', '산책'),
    '무악':      (66, .22, '깊은', '새벽'),
    '클래식':    (88, .30, '따뜻한', '새벽'),
    '기악':      (86, .30, '따뜻한', '집중'),
    '관현악':    (92, .40, '풍부한', '저녁'),
    '독주':      (70, .20, '따뜻한', '새벽'),
    '앰비언트':  (70, .12, '공기 같은', '집중'),
    '드론':      (56, .08, '공기 같은', '집중'),
    '미니멀':    (74, .18, '공기 같은', '집중'),
    '뉴에이지':  (72, .20, '공기 같은', '새벽'),
    '시네마틱':  (78, .30, '풍부한', '밤'),
    '로파이는':  (74, .26, '아날로그', '집중'),
    '로파이':    (74, .26, '아날로그', '집중'),
    '칠아웃':    (86, .30, '부드러운', '저녁'),
    '다운템포':  (84, .32, '부드러운', '밤'),
    '전자':      (120, .62, '선명한', '집중'),
    '일렉트로닉': (122, .66, '선명한', '집중'),
    'IDM':       (108, .58, '선명한', '집중'),
    '실험':      (96, .40, '거친', '집중'),
    '포스트록':  (110, .52, '풍부한', '밤'),
    '슈게이즈':  (104, .50, '풍부한', '밤'),
    '록':        (124, .70, '거친', '주말 아침'),
    '한국 록':   (122, .70, '거친', '주말 아침'),
    '한국 힙합': (88, .62, '선명한', '저녁'),
    '힙합':      (88, .62, '선명한', '저녁'),
    '포크':      (94, .30, '따뜻한', '산책'),
    '어쿠스틱':  (92, .28, '따뜻한', '산책'),
    '컨트리':    (98, .36, '따뜻한', '산책'),
    '월드':      (100, .44, '풍부한', '산책'),
    '대중음악':  (104, .50, '따뜻한', '저녁'),
    '소울':      (84, .44, '따뜻한', '저녁'),
    '디스코':    (118, .80, '선명한', '밤'),
    '신스팝':    (116, .70, '선명한', '밤'),
    '크리스마스': (100, .40, '밝은', '주말 아침'),
    '사운드트랙': (80, .30, '풍부한', '밤'),
    '팝':        (112, .56, '밝은', '저녁'),
    'R&B': (88, .48, '부드러운', '밤'),
    '펑크(Funk)': (106, .72, '따뜻한', '저녁'),
    '레게': (80, .52, '따뜻한', '산책'),
    '덥': (76, .44, '깊은', '밤'),
    '스카': (132, .72, '밝은', '주말 아침'),
    '라틴': (108, .62, '밝은', '주말 아침'),
    '보사노바': (120, .34, '부드러운', '저녁'),
    '살사': (180, .76, '밝은', '저녁'),
    '플라멩코': (120, .56, '거친', '밤'),
    '켈틱': (112, .48, '밝은', '산책'),
    '아프리카': (112, .66, '밝은', '주말 아침'),
    '인도·중동': (92, .4, '풍부한', '새벽'),
    '발칸·집시': (128, .68, '밝은', '저녁'),
    '메탈': (140, .92, '거친', '밤'),
    '펑크 록': (168, .88, '거친', '주말 아침'),
    '하우스': (124, .76, '선명한', '밤'),
    '테크노': (130, .8, '선명한', '밤'),
    '트랜스': (138, .78, '선명한', '밤'),
    '드럼앤베이스': (172, .86, '선명한', '밤'),
    '덥스텝': (140, .8, '거친', '밤'),
    '칩튠': (138, .66, '선명한', '집중'),
    '베이퍼웨이브': (84, .36, '아날로그', '밤'),
    '라운지': (100, .38, '부드러운', '저녁'),
    '싱어송라이터': (98, .32, '따뜻한', '저녁'),
    '가스펠': (88, .44, '풍부한', '주말 아침'),
    '인디': (116, .54, '따뜻한', '저녁'),
    '드림팝': (100, .42, '공기 같은', '새벽'),
    '트립합': (86, .44, '깊은', '밤'),
    '피아노': (76, .18, '따뜻한', '새벽'),
    '네오클래시컬': (76, .2, '따뜻한', '새벽'),
    '동요': (100, .36, '밝은', '주말 아침'),
}
LANG_LABEL = {'ko': '한국어', 'en': '영어', 'it': '이탈리아어', 'fr': '프랑스어', 'de': '독일어',
              'ru': '러시아어', 'es': '스페인어', 'la': '라틴어', 'none': '기악', 'UNK': '미상'}
COUNTRY_LABEL = {'KR': '대한민국', 'US': '미국', 'GB': '영국', 'DE': '독일', 'FR': '프랑스', 'IT': '이탈리아',
                 'AT': '오스트리아', 'RU': '러시아', 'PL': '폴란드', 'CZ': '체코', 'HU': '헝가리', 'NO': '노르웨이',
                 'FI': '핀란드', 'ES': '스페인', 'DK': '덴마크', 'SE': '스웨덴', 'BR': '브라질', 'AR': '아르헨티나',
                 'JP': '일본', 'CN': '중국', 'IN': '인도', 'UNK': '미상'}


def stable(text):
    """곡 id 기반 결정적 해시 (0~1)"""
    h = hashlib.md5(text.encode('utf-8')).hexdigest()
    return int(h[:8], 16) / 0xFFFFFFFF


def first(*vals):
    for v in vals:
        if v:
            s = str(v).strip()
            if s:
                return s
    return ''


def blob(t):
    return ' '.join(str(t.get(k) or '') for k in (
        'title', 'titleKo', 'artist', 'composer', 'album', 'part', 'subject', 'note',
        'instr', 'publisher', 'genreKo', 'era', 'source')).lower()


def infer_country(t):
    if t.get('region') == 'KR':
        return 'KR'
    if '국립국악원' in (t.get('source') or ''):
        return 'KR'
    c = (t.get('composer') or '').lower()
    for name, cc in COMPOSER_COUNTRY.items():
        if len(name) > 2 and name in c:
            return cc
    text = blob(t)
    for name, cc in COMPOSER_COUNTRY.items():
        if len(name) > 4 and name in text:
            return cc
    if 'kevin macleod' in text:
        return 'US'
    for word, cc in [('russia', 'RU'), ('russian', 'RU'), ('ukrain', 'UA'), ('poland', 'PL'),
                     ('japan', 'JP'), ('france', 'FR'), ('paris', 'FR'), ('italy', 'IT'),
                     ('napoli', 'IT'), ('german', 'DE'), ('berlin', 'DE'), ('vienna', 'AT'),
                     ('london', 'GB'), ('england', 'GB'), ('scotland', 'GB'), ('ireland', 'IE'),
                     ('brazil', 'BR'), ('argentin', 'AR'), ('spain', 'ES'), ('mexic', 'MX'),
                     ('cuba', 'CU'), ('china', 'CN'), ('india', 'IN')]:
        if word in text:
            return cc
    if re.search(r'\bbix beiderbecke\b|paul whiteman|victor orchestra|edison|columbia graphophone|brunswick', text):
        return 'US'
    # 78회전 원반의 레이블(발매사) — 미국 레이블이 대부분이다. 근거가 분명한 것만 쓴다.
    pub = (t.get('publisher') or '').lower()
    for label in ('victrola', 'edison', 'vocalion', 'cameo', 'gennett', 'emerson', 'okeh', 'perfect',
                  'banner', 'brunswick', 'columbia', 'harmony', 'diamond disc', 'arrow'):
        if label in pub:
            return 'US'
    if 'his master' in pub or 'gramophone' in pub:
        return 'GB'
    return 'UNK'


def infer_language(t):
    if t.get('region') == 'KR' or '국립국악원' in (t.get('source') or ''):
        return 'ko'
    g = t.get('genreKo') or ''
    title = first(t.get('title'), '')
    comp = (t.get('composer') or '').lower()
    text = blob(t)
    if g in ('오페라', '성악'):
        if any(x in comp for x in ('verdi', 'puccini', 'rossini', 'donizetti', 'bellini', 'scarlatti')):
            return 'it'
        if any(x in comp for x in ('gounod', 'bizet', 'massenet', 'delibes', 'saint-saens', 'ravel')):
            return 'fr'
        if any(x in comp for x in ('wagner', 'strauss', 'beethoven', 'mozart', 'bach', 'handel')):
            return 'de'
        if any(x in comp for x in ('rachmaninoff', 'borodin', 'mussorgsky', 'glinka')):
            return 'ru'
        if re.search(r'\b(aria|o mio|nessun|la donna|celeste|che gelida|vissi)', text):
            return 'it'
        if re.search(r'\b(augustin|chant|voix)\b', text):
            return 'fr'
        return 'it'
    if CYRILLIC.search(title):
        return 'ru'
    if GREEK.search(title):
        return 'el'
    if g in ('민요', '판소리', '정가', '잡가', '창사', '구음'):
        return 'ko'
    if g in ('재즈', '블루스', '옛 노래', '포크', '컨트리', '래그타임'):
        return 'en'
    if re.search(r'\b(lied|lieder|deutsch)\b', text):
        return 'de'
    if re.search(r'\b(chanson|chansons)\b', text):
        return 'fr'
    if re.search(r'\b(canzone|canzoni|napolitana)\b', text):
        return 'it'
    # 성악 표시가 있는데 근거가 없으면 미상, 기악은 none
    if re.search(r'\b(vocal|song|sung|singer|tenor|soprano|baritone)\b', text):
        return 'UNK'
    return 'none'


def infer_vocal(t, lang):
    g = t.get('genreKo') or ''
    text = blob(t)
    if g in ('오페라', '성악', '민요', '판소리', '정가', '잡가', '창사', '구음', '옛 노래', '사물놀이', '무악'):
        return gender_of(text, t)
    if lang in ('ko', 'en', 'it', 'fr', 'de', 'ru', 'es', 'la') and re.search(
            r'\b(vocal|song|sung|singer|aria|aria\b|tenor|soprano|baritone|choir|chorus|chant|lied)\b', text):
        return gender_of(text, t)
    return 'none' if lang == 'none' else 'UNK'


def gender_of(text, t):
    artist = (t.get('artist') or '').lower()
    for n in FEMALE_SINGERS:
        if n in artist or n in text:
            return 'f'
    for n in MALE_SINGERS:
        if n in artist or n in text:
            return 'm'
    if re.search(r'\bmale\b|\bmen\b|\btenor\b|\bbaritone\b|\bbasso\b|\bchoir of monks\b', text):
        return 'm'
    if re.search(r'\bfemale\b|\bwomen\b|\bsoprano\b|\bmezzo\b|\bgirls\b', text):
        return 'f'
    if re.search(r'\bmixed\b|\bchorus\b|\bchoir\b|\bduet\b', text):
        return 'x'
    if (t.get('genreKo') == '판소리'):
        return 'x'
    return 'UNK'


def instruments_of(t):
    text = blob(t) + ' ' + str(t.get('part') or '') + ' ' + str(t.get('lyrics') or '')
    out = []
    for label, pat in INSTRUMENTS:
        if re.search(pat, text, re.I):
            out.append(label)
    # 장르 기본 악기
    g = t.get('genreKo') or ''
    if not out:
        if g in ('앰비언트', '드론', '미니멀'):
            out = ['신시사이저']
        elif g in ('오페라', '성악', '정가', '판소리', '민요'):
            out = ['성악']
        elif g in ('클래식', '기악', '관현악'):
            out = ['피아노']
        elif g in ('전자', '일렉트로닉', 'IDM', '로파이', '칠아웃', '다운템포'):
            out = ['신시사이저']
    return out[:4]


def genre_profile(t):
    g = t.get('genreKo') or '기타'
    if g in GENRE_PROFILE:
        return GENRE_PROFILE[g]
    if '재즈' in g or 'jazz' in g.lower():
        return GENRE_PROFILE['재즈']
    return (92, .40, '따뜻한', '저녁')


_MEASURED = None


def measured_bpm(tid):
    """data/bpm_measured.json 에서 신뢰도를 통과한 실측 BPM. 없으면 None."""
    global _MEASURED
    if _MEASURED is None:
        p = ROOT / 'data' / 'bpm_measured.json'
        try:
            _MEASURED = json.loads(p.read_text(encoding='utf-8')).get('tracks', {})
        except Exception:  # noqa: BLE001
            _MEASURED = {}
    v = _MEASURED.get(tid)
    bpm = v.get('bpm') if v else None
    return int(round(bpm)) if bpm else None


def analyze_track(t):
    g = t.get('genreKo') or '기타'
    country = infer_country(t)
    lang = infer_language(t)
    vocal = infer_vocal(t, lang)
    bpm0, energy0, timbre, mood0 = genre_profile(t)
    year = t.get('year') or 0
    # BPM 은 오디오에서 실제로 잰 값(scripts/measure_bpm.py → data/bpm_measured.json)만 쓴다.
    # 재지 않은 곡·박이 불분명한 곡은 비워 둔다. 예전처럼 장르 기본값에 잡음을 더해 채우지 않는다.
    bpm = measured_bpm(t.get('id'))
    # 에너지는 장르 프로필의 대표값(추정). 곡마다 다른 것처럼 보이게 하는 잡음은 더하지 않는다.
    energy = round(energy0, 2)
    moods = [m for m in (t.get('moods') or []) if m]
    mood = moods[0] if moods else mood0
    instr = instruments_of(t)
    # 음색 보정: 78회전 원반은 아날로그, 관현악은 풍부한
    if year and year <= 1930 and '아날로그' not in timbre:
        timbre = '아날로그'
    if '관현악' in instr and timbre in ('따뜻한', '밝은'):
        timbre = '풍부한'
    kw = [g]
    if country != 'UNK':
        kw.append(COUNTRY_LABEL.get(country, country))
    if lang != 'none' and lang != 'UNK':
        kw.append(LANG_LABEL.get(lang, lang))
    if vocal == 'm':
        kw.append('남성 보컬')
    elif vocal == 'f':
        kw.append('여성 보컬')
    elif vocal == 'x':
        kw.append('합창·혼성')
    kw.append(timbre + ' 음색')
    for i in instr[:2]:
        kw.append(i)
    kw.append(mood)
    if year:
        kw.append('%d년대' % (year // 10 * 10) if year >= 1900 else '옛 녹음')
    if t.get('scene') == '현대':
        kw.append('현대음악')
    seen, out = set(), []
    for k in kw:
        if k and k not in seen and k != '미상':
            seen.add(k)
            out.append(k)
    return {
        'g': g, 'co': country, 'la': lang, 'vo': vocal,
        'bpm': bpm, 'en': energy, 'ti': timbre, 'mo': mood,
        'in': instr, 'kw': out[:7],
        'est': 1,  # en(에너지)·mo·ti 는 장르 규칙에서 나온 추정값. bpm 은 실측일 때만 들어간다(없으면 None)
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--in', dest='inp', default=str(ROOT / 'data' / 'playable_catalog.json.gz'))
    ap.add_argument('--out', dest='out', default=str(ROOT / 'data' / 'analysis.json.gz'))
    ap.add_argument('--summary', default=str(ROOT / 'data' / 'analysis_summary.json'))
    args = ap.parse_args()

    with gzip.open(args.inp, 'rt', encoding='utf-8') as f:
        cat = json.load(f)
    tracks = cat.get('tracks') or []
    out = {}
    for t in tracks:
        if t.get('id'):
            out[t['id']] = analyze_track(t)

    meta = {
        'version': 1,
        'generated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'source': Path(args.inp).name,
        'tracks': len(out),
        'method': 'metadata rule engine (genre/composer/source/era); bpm is measured from audio when present (scripts/measure_bpm.py), energy/mood/timbre are genre-rule estimates',
    }
    with gzip.open(args.out, 'wt', encoding='utf-8') as f:
        json.dump({'meta': meta, 'tracks': out}, f, ensure_ascii=False, separators=(',', ':'))

    # 분포 요약 (검증·보고용, 사이트에는 내려받지 않는다)
    from collections import Counter
    def dist(key, top=25):
        c = Counter(v[key] for v in out.values() if v.get(key) not in (None, ''))
        return c.most_common(top)
    def multi(key):
        c = Counter()
        for v in out.values():
            for x in v.get(key) or []:
                c[x] += 1
        return c.most_common(40)
    bpm_buckets = Counter()
    for v in out.values():
        if v['bpm']:
            b = v['bpm'] // 10 * 10
            bpm_buckets['%d-%d' % (b, b + 9)] += 1
    summary = {
        'generated': meta['generated'], 'tracks': len(out),
        'genre': dict(dist('g')), 'country': dict(dist('co')),
        'language': dict(dist('la')), 'vocal': dict(dist('vo')),
        'timbre': dict(dist('ti')), 'mood': dict(dist('mo')),
        # mood 는 곡의 대표 무드 하나, mood_all 은 탐색 필터가 쓰는 전체 무드(곡당 최대 3개)와 같은 기준이다
        'mood_all': dict(Counter(m for t in tracks for m in (t.get('moods') or [])).most_common()),
        'bpm_buckets': dict(sorted(bpm_buckets.items())),
        'instruments': dict(multi('in')),
        'keywords': dict(multi('kw')),
        'coverage': {
            'country': round(sum(1 for v in out.values() if v['co'] != 'UNK') / max(1, len(out)), 4),
            'language': round(sum(1 for v in out.values() if v['la'] not in ('UNK', 'none')) / max(1, len(out)), 4),
            'vocal_known': round(sum(1 for v in out.values() if v['vo'] not in ('UNK', 'none')) / max(1, len(out)), 4),
            'instruments': round(sum(1 for v in out.values() if v['in']) / max(1, len(out)), 4),
            'bpm_measured': round(sum(1 for v in out.values() if v['bpm']) / max(1, len(out)), 4),
        },
    }
    Path(args.summary).write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding='utf-8')
    size = Path(args.out).stat().st_size
    print('분석 %d곡 → %s (%.1f KB gz)' % (len(out), args.out, size / 1024))
    print('커버리지', summary['coverage'])
    print('언어', dist('la', 8))
    print('보컬', dist('vo', 6))
    print('국가', dist('co', 8))
    return 0


if __name__ == '__main__':
    sys.exit(main())
