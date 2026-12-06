#!/usr/bin/env python3
"""렛츠뮤직 큐레이션 — 해설·한글 제목을 data/curation.json 으로 만든다.

카탈로그가 다시 수집되어도 id가 유지되면 해설이 그대로 붙는다.
id는 실제 수집된 항목에서 제목 키워드로 찾아 넣는다.
"""
import gzip
import json
import re
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
cat = json.load(gzip.open(DATA / "playable_catalog.json.gz", "rt"))
tracks = cat["tracks"]


def find(*words, composer=None):
    for t in tracks:
        title = (t.get("title") or "").lower()
        if all(w.lower() in title for w in words) and (composer is None or t.get("composer") == composer):
            return t
    return None


def rec(**kw):
    return {k: v for k, v in kw.items() if v not in (None, "", [])}


CUR = {}
HERO = []


def add(words, hero=False, **fields):
    t = find(*words) if isinstance(words, tuple) else find(words)
    if not t:
        print("missing:", words)
        return
    CUR[t["id"]] = rec(**fields)
    if hero:
        HERO.append(t["id"])


# ---------- 클래식 · 오페라 ----------
t = find("prelude in c sharp minor op. 3", composer="Sergei Rachmaninoff")
if not t:
    t = find("prelude in c-sharp minor op. 3", composer="Sergei Rachmaninoff")
if t:
    CUR[t["id"]] = rec(
        titleKo="올림다단조 전주곡, 작품 3의 2",
        composerKo="세르게이 라흐마니노프", life="1873–1943",
        instr="피아노", part="다섯 개의 환상소곡집 Op.3 중 2번 (1892)",
        note="라흐마니노프가 열아홉에 쓴 곡입니다. 낮은 음역에서 세 번 울리는 ‘종’ 동기가 곡 전체를 떠받치고, 가운데에서 격정으로 부풀었다가 처음의 고요로 돌아옵니다. 이 음원은 작곡가 자신이 1919년에 남긴 피아노 녹음입니다.",
    )
    HERO.append(t["id"])

t = find("celeste aida", composer="Giuseppe Verdi")
if t:
    CUR[t["id"]] = rec(
        titleKo="아이다 — 하늘의 아이다 (1막)",
        composerKo="주세페 베르디", life="1813–1901",
        instr="테너와 관현악", part="오페라 《아이다》 1막 아리아 (1871)",
        note="고대 이집트를 배경으로 한 베르디의 후기 오페라입니다. 노예 소녀 아이다를 향한 라다메스의 첫 아리아로, ‘하늘의 아이다’라는 노랫말이 곡의 중심을 이룹니다. 1911년 엔리코 카루소의 녹음으로, 78회전 시대 테너의 소리를 그대로 담았습니다.",
    )
    HERO.append(t["id"])

t = find("lucevan le stelle")
if t:
    CUR[t["id"]] = rec(
        titleKo="토스카 — 별은 빛나건만 (3막)",
        composerKo="자코모 푸치니", life="1858–1924",
        instr="테너와 관현악", part="오페라 《토스카》 3막 아리아 (1900)",
        note="사형을 앞둔 화가 카바라도시가 사랑과 삶을 되돌아보는 아리아입니다. 푸치니 특유의 현악 선율이 목소리를 감싸고, 마지막에 이르러 감정이 무너지듯 가라앉습니다. 카루소가 1909년에 남긴 녹음은 이 아리아의 기준처럼 여겨집니다.",
    )
    HERO.append(t["id"])

add(("rienzi", "overture"), hero=True,
    titleKo="리엔치 서곡", composerKo="리하르트 바그너", life="1813–1883",
    instr="관현악", part="오페라 《리엔치》 서곡 (1842)",
    note="바그너가 스물아홉에 완성한 초기 오페라의 서곡입니다. 서주에서 느린 장엄함이 흐르다가 주제가 힘차게 솟구치며, 뒤에 나올 《뉘른베르크의 명가수》를 예고하는 듯한 행진 리듬이 인상적입니다.")

add(("william tell", "part 1"),
    titleKo="윌리엄 텔 서곡 — 1부", composerKo="조아키노 로시니", life="1792–1868",
    instr="관현악", part="오페라 《윌리엄 텔》 서곡 (1829)",
    note="첼로 다섯 대가 이끄는 서주 ‘새벽’으로 시작하는 서곡의 앞부분입니다. 폭풍과 목가를 거쳐 마지막에는 모두가 아는 질주하는 갤럽으로 이어집니다.")

add(("turkish march",), composer="Ludwig van Beethoven",
    titleKo="터키 행진곡", composerKo="루트비히 판 베토벤", life="1770–1827",
    instr="피아노", part="《아테네의 폐허》 부수음악 중 (1811)",
    note="베토벤이 빈의 궁정극장 개관을 위해 쓴 부수음악에서 나온 곡입니다. 당시 유행하던 ‘터키 음악’의 북소리와 심벌 리듬을 피아노로 옮겨, 단순하지만 걸음걸이가 또렷한 행진이 됩니다.")

add(("minuet in g",), composer="Ludwig van Beethoven",
    titleKo="사장조 미뉴에트", composerKo="루트비히 판 베토벤", life="1770–1827",
    instr="바이올린과 피아노", part="여섯 개의 미뉴에트 WoO 10 중 2번",
    note="짧고 우아한 미뉴에트입니다. 이 녹음은 1912년 미샤 엘만의 바이올린으로, 당대 연주회에서 앙코르로 사랑받던 편곡을 들려줍니다.")

add(("nocturne-e flat",), hero=True,
    titleKo="녹턴 — 내림마장조", composerKo="프레데리크 쇼팽", life="1810–1849",
    instr="피아노", part="녹턴 Op.9 No.2 (1832)",
    note="쇼팽의 녹턴 가운데 가장 널리 알려진 곡입니다. 오른손이 노래하고 왼손이 흔들리듯 반주하며, 끝에 이르러 선율이 장식으로 풀립니다. 1913년 한스 크로놀트의 녹음으로 기계 시대 초기의 피아노 소리를 담았습니다.")

add(("hungarian rhapsody", "no. 2"), hero=True,
    titleKo="헝가리 광시곡 2번", composerKo="프란츠 리스트", life="1811–1886",
    instr="관현악", part="피아노 곡의 관현악 편곡 (1847)",
    note="느린 라사에서 시작해 차르다시의 빠른 리듬으로 치닫는 곡입니다. 1927년 필라델피아 관현악단의 녹음으로, 관현악 편곡이 만드는 폭발적인 마무리를 들을 수 있습니다.")

add(("liebestraum",), composer="Franz Liszt",
    titleKo="사랑의 꿈 3번", composerKo="프란츠 리스트", life="1811–1886",
    instr="피아노", part="세 개의 야상곡 중 3번 (1850)",
    note="독일 시를 바탕으로 한 세 곡의 야상곡 중 마지막 곡입니다. 넓게 흐르는 선율과 중간부의 열정이 대비를 이루며, 마지막 화음은 아주 여리게 사라집니다.")

add(("hungarian dance no. 5",), hero=False,
    titleKo="헝가리 춤곡 5번", composerKo="요하네스 브람스", life="1833–1897",
    instr="관현악", part="21개의 헝가리 춤곡 중 5번 (1869)",
    note="브람스가 헝가리 여행에서 만난 집시 음악의 리듬을 옮긴 춤곡입니다. 빠른 첫 주제와 느린 중간부가 번갈아 나오며, 1927년 샌프란시스코 관현악단의 녹음이 경쾌한 리듬을 살립니다.")

add(("salut d",),
    titleKo="사랑의 인사", composerKo="에드워드 엘가", life="1857–1934",
    instr="바이올린과 피아노", part="살롱 소품 (1888)",
    note="엘가가 약혼자에게 바친 짧은 살롱 소품입니다. 사랑스러운 주제가 두 번 반복된 뒤 조용히 마무리되는, 5분이 채 되지 않는 작은 선물 같은 곡입니다.")

add(("kol nidrei",), hero=True,
    titleKo="콜 니드레이", composerKo="막스 브루흐", life="1838–1920",
    instr="첼로와 관현악 (바이올린 편곡)", part="유대 전례 선율에 의한 아다지오 (1881)",
    note="속죄일 전야 예배의 선율을 바탕으로 한 곡입니다. 낮게 읊조리듯 시작해 점점 간절해지고, 다시 처음의 기도로 돌아갑니다. 1921년 미샤 엘만의 바이올린 녹음입니다.")

add(("anitra", "dance"),
    titleKo="페르 귄트 모음곡 — 아니트라의 춤", composerKo="에드바르 그리그", life="1843–1907",
    instr="관현악", part="《페르 귄트》 모음곡 1번 중 3곡 (1875)",
    note="입센의 희곡을 위한 부수음악에서 나온 곡입니다. 약한 북소리 위로 동양적인 선율이 흐르며, 사막의 오아시스에서 추는 춤을 그립니다.")

add(("thais",),
    titleKo="타이스 — 명상곡", composerKo="쥘 마스네", life="1842–1912",
    instr="바이올린과 관현악", part="오페라 《타이스》 2막 간주곡 (1894)",
    note="오페라 막 사이에 흐르는 짧은 간주곡입니다. 바이올린이 길게 노래하고 관현악이 그 아래를 받치며, 종교적 고요와 세속적 그리움이 겹칩니다.")

add(("bell song",), hero=True,
    titleKo="락메 — 종의 노래 (2막)", composerKo="레오 들리브", life="1836–1891",
    instr="소프라노와 관현악", part="오페라 《락메》 2막 아리아 (1883)",
    note="인도의 사원에 숨은 딸을 찾아온 이야기를 담은 오페라의 아리아입니다. 높은 음역의 장식적인 악구가 이어져, 당대 소프라노의 기교를 그대로 겨루는 곡입니다. 1917년 아멜리타 갈리쿠르치의 녹음입니다.")

add(("faune", "part i"),
    titleKo="목신의 오후 전주곡 — 1부", composerKo="클로드 드뷔시", life="1862–1918",
    instr="관현악", part="교향시 (1894)",
    note="플루트 독주가 잠에서 깨어나듯 시작하는 곡입니다. 고정된 리듬 없이 색채가 흐르고, 20세기 음악의 출발점으로 자주 인용됩니다.")

# ---------- 행진곡 · 대중음악 ----------
add(("stars and stripes forever",), composer="John Philip Sousa", hero=True,
    titleKo="성조기여 영원하라", composerKo="존 필립 수자", life="1854–1932",
    instr="관악 편성", part="행진곡 (1896)",
    note="미국의 대표적인 행진곡입니다. 트라이오 부분에서 피콜로가 주제를 이어받을 때 음악이 한 번 솟구치며, 마지막에는 행진 대형이 다시 처음으로 돌아오는 구조입니다.")

add(("el capitan",),
    titleKo="엘 캐피탄 행진곡", composerKo="존 필립 수자", life="1854–1932",
    instr="관악 편성", part="오페레타 《엘 캐피탄》 (1896)",
    note="수자가 직접 쓴 오페레타의 주제를 행진곡으로 다시 만든 곡입니다. 경쾌한 첫 주제와 노래하듯 흐르는 트라이오가 대비를 이룹니다.")

add(("memphis blues",), composer="W.C. Handy", hero=True,
    titleKo="멤피스 블루스", composerKo="W. C. 핸디", life="1873–1958",
    instr="재즈 밴드", part="블루스 (1912)",
    note="핸디가 출판한 초기 블루스 가운데 하나로, ‘블루스의 아버지’라는 이름을 굳힌 곡입니다. 12마디 블루스의 틀 위에 래그타임의 리듬이 겹치며, 이후 재즈 밴드의 레퍼토리가 되었습니다.")

add(("song is ended",),
    titleKo="노래는 끝났지만", composerKo="어빙 벌린", life="1888–1989",
    instr="바리톤과 관현악", part="1927년 노래",
    note="벌린이 1927년에 쓴 발라드입니다. ‘노래는 끝났지만 선율은 남는다’는 가사처럼, 짧은 주제가 마지막까지 여운을 남깁니다.")

add(("do it again",), composer="George Gershwin",
    titleKo="다시 해 줘", composerKo="조지 거슈윈", life="1898–1937",
    instr="댄스 오케스트라", part="뮤지컬 《프렌치 돌》 (1922)",
    note="거슈윈이 스물네 살에 쓴 뮤지컬 삽입곡입니다. 재즈의 스윙과 유럽 오페레타의 우아함이 섞인 초기 거슈윈의 대표적인 노래입니다.")

# ---------- 재즈 · 블루스 · 포크 ----------
add(("margie",), hero=True,
    titleKo="마지", composerKo="", life="",
    instr="코넷과 재즈 밴드", part="1920년 노래 · 1928년 녹음",
    note="빅스 비더벡의 코넷이 밴드 위에서 또렷하게 노래하는 녹음입니다. 1920년대 후반 시카고 재즈의 즉흥과 편곡이 함께 담겨 있습니다.")

add(("mississippi mud",),
    titleKo="미시시피 머드", instr="재즈 밴드", part="1927년 노래 · 1928년 녹음",
    note="빅스 비더벡과 프랭키 트럼바워가 함께한 1928년 녹음입니다. 느긋한 리듬 위로 코넷과 색소폰이 주고받는 초기 스윙의 모습을 들을 수 있습니다.")

add(("29th and dearborn",),
    titleKo="29번가와 디어본가", instr="재즈 밴드", part="1926년 녹음",
    note="시카고 남부의 재즈 클럽 거리를 가리키는 제목의 곡입니다. 킹 올리의 트롬본과 조지 미첼의 코넷이 번갈아 나오며, 1920년대 시카고 재즈의 즉흥을 보여줍니다.")

add(("bohunkus blues",),
    titleKo="보헝커스 블루스", instr="재즈 밴드", part="1926년 녹음",
    note="조니 도즈의 클라리넷이 이끄는 블루스입니다. 워시보드 밴드의 리듬 위에서 클라리넷이 자유롭게 흐느끼듯 노래합니다.")

add(("see that my grave",),
    titleKo="내 무덤을 잘 돌봐 주오", instr="기타와 노래", part="1928년 녹음 · 파라마운트",
    note="블라인드 레몬 제퍼슨의 대표곡입니다. 서른한 살에 세상을 떠난 가수지만, 텍사스 블루스의 목소리를 이 한 곡에 담아냈습니다. 묻는 듯한 기타와 낮은 노래가 오래 남습니다.")

add(("wildwood flower",), hero=True,
    titleKo="와일드우드 플라워", instr="기타·오토하프와 노래", part="1928년 녹음",
    note="카터 패밀리가 부른 포크 발라드입니다. 오토하프의 반복되는 선율과 메이벨 카터의 노래가 어우러져, 컨트리 음악의 뿌리를 들려줍니다.")

# ---------- 결과 ----------
cur = {"updated": "2026-12-07", "hero": HERO, "tracks": CUR}
(DATA / "curation.json").write_text(json.dumps(cur, ensure_ascii=False, indent=1), encoding="utf-8")
print("curated tracks:", len(CUR), "hero:", len(HERO))
