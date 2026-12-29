# 재생 카탈로그 파이프라인 (v2)

렛츠뮤직 화면에 오르는 곡은 모두 **수집 시 실제 재생을 확인한 곡**입니다.
이 문서는 그 카탈로그가 어떻게 만들어지고, 매일 어떻게 좋아지는지를 설명합니다.

## 파일

| 파일 | 역할 |
|---|---|
| `data/playable_catalog.json.gz` | 본서비스 카탈로그 (재생 검증 완료) |
| `data/featured.json` | 첫 화면용 경량 목록(해설 곡 + 장르별 대표) — 가장 먼저 로드 |
| `data/curation.json` | 사람이 쓴 한글 제목·작품 해설·작곡가 표기 |
| `data/playable_state.json` | 소스별 페이지 커서 + 이미 본 identifier 목록 |
| `data/artists_index.json` | 아티스트 색인(슬러그·이름·곡 수·대표 장르) — `scripts/build_artists.py`, 아티스트 페이지는 [ARTIST_PAGES.md](ARTIST_PAGES.md) |
| `data/recredit_state.json` | 크레딧·링크 재점검을 마친 아이템 목록 |
| `data/modern_catalog.json.gz` | 현대음악·국내 앨범 보조 카탈로그 |
| `data/gugak_catalog.json.gz` | 국립국악원 국악디지털음원 악구 보조 카탈로그 |
| `data/ai_catalog.json.gz` | 외부 CC0 AI 음원(Open Lo-Fi·Internet Archive AI 컬렉션) 보조 카탈로그 |
| `data/ai_sources.json` | AI 음원 아이템별 라이선스·수록/제외 근거 |
| `data/ai_state.json` | AI 음원 재생 검증 이력(증분 확인) |
| `data/magazine.json` | 읽을거리 원고와 곡 연결 |
| `data/art_feed.json` | 렛츠아트 공개 피드 캐시(액자 배경) |
| `data/catalog.json.gz` | 기존 원장(레거시). 화면에 쓰지 않고 백로그·비교용으로 보존 |

## 스크립트

### `scripts/build_playable.py` — 수집·검증

```bash
python3 scripts/build_playable.py                # 일일 증분 (기본 페이지 수)
python3 scripts/build_playable.py --pages 12     # 백필: 소스별 12페이지
python3 scripts/build_playable.py --sources gb-jazz,netlabels --pages 3
python3 scripts/build_playable.py --pages 0      # 수집 없이 메타·featured 재생성
```

- 소스: Internet Archive `78rpm`(PD) · `georgeblood`(클래식·기악·오페라·성악·재즈·블루스·포크·춤곡·컨트리·대중) · `netlabels`(앰비언트·일렉트로닉·로파이·포스트록·네오클래시컬·시네마틱, CC) · `musopen`.
- 각 아이템은 `/metadata/{id}`에서 실제 파일 목록을 받아 **직접 서버 주소**(`https://{d1}{dir}/{file}`)를 만들고 Range 요청으로 `206 audio/*`를 확인합니다. 표준 주소는 `streamAlt`로 함께 저장합니다.
- 필터: 설교·라디오·인터뷰·팟캐스트·해시 문자열·효과음·테스트 톤 제외, 불명 라이선스 제외, 40초 미만·30분 초과 제외.
- 비상업(NC)·변경금지(ND): 전용 소스 `cc-nc-korea`·`cc-nc-netlabels`로만 받고 곡에 `nc`·`nd`·`licUrl`을 남깁니다. 스위치와 상한은 `data/license_policy.json`. 같은 곡이 두 라이선스로 있으면 조건이 덜한 쪽을 남깁니다. 음원은 재가공하지 않고 원본 주소로만 재생합니다.
  - 상한(`max_restricted_tracks`)은 **곡 단위**로 지키고(`add_track_within_cap` — 수집 페이지와 `--merge` 모두), 상한에 닿으면 새 NC·ND 곡만 더 담지 않고 무료 라이선스 곡·검색은 계속합니다. 2026-12-30: 페이지 시작 때만 세던 탓에 60,000 상한을 101곡 넘겼고, 넘긴 뒤에는 `collect_open_music` 이 검색도 하지 않고 끝나 `SearchDown` 테스트까지 깨져서 고쳤습니다(상한은 60,000→80,000, 앞선 20,000→40,000→60,000 과 같은 +20,000).
- ccMixter는 외부 재생이 403이고 robots.txt가 `/api/`를 막아 수집하지 않습니다(2026-12-23 확인).
- 크레딧: Open Opus 작곡가 목록으로 작곡가를 찾고, 이름이 제목·식별자에도 나타날 때만 인정(오분류 방지), 녹음 연도보다 늦게 태어난 작곡가는 제외.
- 페이지마다 중간 저장(`checkpoint`)하므로 긴 백필이 중단돼도 진행이 남습니다.

### `scripts/collect_open_music.py` — 여러 플랫폼·넓은 장르 (2026-12-24)

- 출처: Jamendo 앨범·넷레이블·Free Music Archive(모두 Internet Archive 보관본, archive.org 에서 재생), Incompetech·Scott Buckley·Josh Woodward 공식 사이트(전곡 CC BY 4.0).
- 쓰지 않는 곳과 이유: freemusicarchive.org(약관이 외부 직접 재생·자동 수집 금지), Audionautix(외부 재생 차단), Dogmazic(수집 봇 차단), ccMixter(외부 재생 차단). Jamendo 공식 API·Openverse·Europeana 는 가입 키가 필요하다.
- 장르 50개를 적게 모인 순서로 채운다. 한 음악가 12곡·한 앨범 8곡, 장르별 상한은 `Q` 표. 라이선스 주소가 없거나 커버·부트렉·믹스·루프로 보이는 것은 뺀다.
- AI 음악(2026-12-24부터): AI로 만들었다고 밝힌 곡은 라이선스가 있으면 모두 받고 `source_type:"ai"`로 표시합니다. 장르·분위기는 `scripts/ai_genre.py`가 제목 → 태그 → 설명에 적힌 말로 정하고, 적힌 말이 없으면 30초를 들어 박자가 또렷하면 팝, 아니면 앰비언트로 둡니다. 같은 가사로 여러 번 뽑은 판은 하나만 둡니다. 팟캐스트·낭독·남의 노래 커버·캐릭터를 가져다 쓴 곡은 받지 않습니다.
- 2023년 이후 Jamendo·넷레이블 곡도 받습니다(커서 "장르 최근"). AI 여부가 적혀 있지 않으면 확인할 수 없으므로 추측해 표시하지 않습니다.
- 새 곡은 `data/open_batch.json.gz` 에 쌓이고 `build_playable.py --merge` 가 합친다. 진행 위치는 `data/open_state.json`. 사이트 목록은 월요일에만 다시 본다.
- 조절: `LETS_MUSIC_OPEN_PER`(장르당 하루 새 곡, 기본 24)·`LETS_MUSIC_OPEN_BUDGET`(초, 기본 1500). 비상업 곡 상한은 `data/license_policy.json`.
  - 상한에 닿아도 `queue` 는 검색을 계속합니다(무료 라이선스 곡은 더 담고, 검색 실패는 `missed` 로 보고해 `main()` 이 1을 돌려줍니다). 상한 뒤 무료 곡이 없는 장르는 두 쪽 연속 새 곡이 없으면 접고 다음 실행에서 이어 봅니다. 건너뛴 NC·ND 곡 수는 `skipped_restricted` 로 남깁니다.
- 새 장르를 넣으면 `assets/ui6.js` `U.GN` 과 `scripts/build_home.py` `GENRES` 를 같이 고친다(`tests/test_open_music.py` 가 비교한다).

### `scripts/collect_modern.py` — 현대음악·국내 앨범

```bash
python3 scripts/collect_modern.py
```

- Kevin MacLeod의 로열티프리 라이브러리(`Incompetech` · `KevinMacLeod` CC0 · `KevinMacLeod_2019-04_Discography` CC BY)를 폴더(앨범) 이름으로 장르에 매핑합니다.
- Musopen의 쇼팽 전집(CC0)과 국내 아티스트 앨범(가리온·거리의 시인들·파란노을·Huremic)을 모읍니다.
- 각 파일은 실제 오디오 응답을 확인하고, 결과를 `data/modern_catalog.json.gz`에 씁니다.

### `scripts/collect_gugak.py` — 국내 전통음악

```bash
python3 scripts/collect_gugak.py          # 캐시된 목록 사용(주 1회 자동 갱신)
python3 scripts/collect_gugak.py --refresh
```

- `apis.gugak.go.kr`의 악기·장르·악구 목록에서 대표 악구를 고릅니다(민요·판소리·산조·정가·정악·사물놀이·무악 등).
- 재생 주소로 Range 요청을 보내 오디오 응답을 확인하고, 파일 크기와 320kbps 기준으로 재생시간을 계산합니다.
- 라이선스는 공공누리 제1유형(출처표시). 결과는 `data/gugak_catalog.json.gz`.
- 2026-12-29 국악원 API 타임아웃으로 수집 단계가 실패한 뒤: 요청마다 20초 제한·3회 재시도, 목록 받기 240초·재생 확인 600초 상한을 두고, 목록을 못 받거나 저장된 목록(`data/gugak_sources.json`, 깃에는 안 올림)도 없으면 기존 `gugak_catalog.json.gz`를 그대로 둔 채 경고만 남기고 정상 종료합니다. 재생 확인이 덜 된 회차에는 직전 카탈로그의 곡을 합쳐 이미 모은 국악 곡이 빠지지 않게 합니다.

### `scripts/author_magazine.py` — 읽을거리

```bash
python3 scripts/author_magazine.py
```

- 원고 40편(`author_magazine.py` 17편 + `magazine_more.py` 23편)을 현재 카탈로그의 곡과 다시 연결하고, `magazine_auto.py`가 하루 한 편씩 카탈로그 실측 기반 글(새 곡·작곡가·아티스트·연대·장르)을 `data/magazine_auto.json`에 쌓아 `data/magazine.json`을 씁니다. 주제는 한 번 쓰면 다시 쓰지 않으며, 쓸 주제가 없는 날은 글을 만들지 않습니다. 곡이 사라지면 글의 선반에서 자동으로 빠집니다.

### `scripts/recredit.py` — 순환 점검

```bash
python3 scripts/recredit.py --limit 400     # 하루 400아이템씩 이어서
python3 scripts/recredit.py --all --verify  # 전체를 실제 링크 확인까지(느림)
```

- 원본 메타데이터를 다시 읽어 작곡가·연주자·연대·장르를 재계산합니다.
- 저장된 파일이 사라졌으면 같은 아이템에서 같은 곡의 새 파일명을 찾아 링크를 복구합니다.

### `scripts/sync_art_feed.py` — 렛츠아트 그림 피드

```bash
python3 scripts/sync_art_feed.py
```

- 렛츠아트 공개 목록(`/art/data/v2/lists/...`) 가운데 음악 무드와 이어지는 10개(highlights·night·m-calm·m-dreamy·m-solitude·m-warm·w-rain·spring·p-sea·m-music)를 90점씩 캐시합니다.
- 렛츠뮤직은 이 캐시를 먼저 쓰고, 온라인일 때 렛츠아트 최신 피드로 조용히 갱신합니다.

### `scripts/make_curation.py` — 해설·한글 제목

- 카탈로그에서 곡을 찾아 `data/curation.json`에 한글 제목·해설·작곡가 표기를 붙입니다.
- 카탈로그가 다시 수집돼도 id가 같으면 해설이 그대로 유지됩니다.

## 일일 실행

`scripts/auto_collect.sh` (LaunchAgent `com.lets.music.collect`, 매일 06:00 KST)

```
build_playable.py            # Internet Archive 신규분 수집·검증
collect_modern.py            # 현대음악·국내 앨범
collect_gugak.py             # 국립국악원 국악 악구
collect_ai_music.py          # 외부 CC0 AI 음원(새 파일만 확인·검증)
build_playable.py --skip-collect --merge ...   # 보조 카탈로그 합치기·메타 재계산
recredit.py --limit 400      # 오래된 곡 순환 점검
sync_art_feed.py             # 그림 피드 갱신
make_curation.py             # 해설 반영
author_magazine.py           # 읽을거리 곡 링크 갱신
validate_catalog.py
build_observability.py
git add/commit/push
```

### 안전장치 (2026-12-24)

- **올리기 전 확인**(`scripts/collect_guard.py`): 직전 공개본보다 200곡·0.5% 가운데 큰 쪽을 넘게 빠지거나, 한 음악가의 절반(50곡 이상)·한 출처의 20%(50곡 이상)가 한꺼번에 빠지거나, 곡 목록·홈 데이터가 깨졌으면 올리지 않습니다. 사이트는 직전 상태로 남고 수집이 바꾼 파일은 되돌립니다. 막힌 결과는 `$LETS_OPS_RUNTIME/blocked`에 둡니다. 평소 하루에 빠지는 곡은 8~19곡이었습니다(12-23~24 실측).
- **실패한 단계 표시**: 곁가지 단계가 실패하면 나머지는 계속하고 결과도 올리지만, 실행을 '실패'로 끝내고 실패한 단계 이름을 요약에 남깁니다.
- 일부러 많이 줄일 때: Actions에서 `allow_shrink`를 켜거나 `LETS_MUSIC_ALLOW_SHRINK=1`로 실행합니다. 신고로 내린 곡과 라이선스 스위치로 뺀 곡은 세지 않습니다.

초기 백필은 `LETS_MUSIC_BACKFILL_PAGES=12 ./scripts/auto_collect.sh` 처럼 한 번만 크게 돌립니다.
이후에는 같은 스크립트를 그대로 매일 돌리면 됩니다 — 이미 본 identifier는 `playable_state.json`이 걸러 냅니다.

## 화면에서의 로딩

1. `data/featured.json`(약 120곡)을 먼저 받아 첫 화면을 즉시 채웁니다.
2. `data/playable_catalog.json.gz`(약 340KB)를 `DecompressionStream`으로 풀어 전체 카탈로그로 교체합니다(15초 타임아웃, 실패 시 featured 유지).
3. 렛츠아트 피드는 캐시 → 백그라운드 갱신 순서로 쓰고, 이미지가 죽어 있으면 `im → th → 다음 작품` 순으로 넘어갑니다.

## 검증 명령

```bash
python3 - <<'PY'
import gzip, json, urllib.request
d = json.load(gzip.open('data/playable_catalog.json.gz', 'rt'))
bad = 0
for t in d['tracks'][:50]:
    req = urllib.request.Request(t['stream'], headers={'Range': 'bytes=0-1024'})
    with urllib.request.urlopen(req, timeout=20) as r:
        bad += not (r.status in (200, 206) and 'audio' in r.headers.get('content-type', ''))
print('tracks', len(d['tracks']), 'sample failures', bad)
PY
```

#### 읽을거리 자체 점검(`author_magazine.py`·`magazine_auto.py`)
- 선반 필터 `ok()`: AI 생성곡, 부적절한 제목·아티스트, 연도가 명백히 틀린 음반, 파일명식 제목은 편집 선반에서 뺍니다. 한 연주자는 선반에 최대 3곡(국악 제외).
- 손으로 쓴 글: 곡이 6개 미만이거나 본문이 450자 미만이면 `magazine-review: 확인 필요`를 출력합니다(자동 삭제는 하지 않음).
- 자동 글: 매 실행마다 재검사해 살아 있는 곡 6개 미만, 본문 380자 미만, 선반 중복 제목 과다이면 폐기하고 `retired`에 기록해 같은 주제를 다시 만들지 않습니다.

## 신고로 내린 곡 (2026-12-23)

- 곡 화면의 ‘신고하기’가 `lets-account` 서버(`POST /music/reports`)로 신고를 보내면 서버가 곡을 먼저 내린다. 화면은 `GET /music/blocks`를 읽어 목록·대기열·재생에서 뺀다(`core.js`의 `loadBlocks` 한 곳). 서버가 안 되면 기기의 마지막 목록과 `data/takedowns.json`을 쓴다.
- 관리: 렛츠허브 `music-reports.html`. 다시 공개하면 그대로 돌아오고, 완전히 내린 곡(`removed`)은 다음 수집 때 카탈로그에서 지워진다.
- 외부 의존 지점(RULE #79): `scripts/sync_takedowns.py`가 수집 시작 때 목록을 받는다. 실패하면 직전 파일을 유지하고 수집은 계속한다.
- 원본 음원은 출처(Internet Archive 등)에 있으므로, 우리 쪽에서 내려도 출처의 파일은 그대로 남는다.
