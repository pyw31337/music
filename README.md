# 렛츠뮤직 (Let's Music)

퍼블릭 도메인·크리에이티브 커먼즈 음원을 **렛츠뮤직 안에서 바로 듣는** 정적 웹 서비스입니다.
화면에 오르는 모든 곡은 수집 시 실제 재생(HTTP 200/206 오디오 응답)을 확인한 곡이고, 표지는 원본 음반 레이블 스캔·앨범 아트입니다.

- 라이브: https://pyw31337.github.io/music/
- 액자 모드: https://pyw31337.github.io/music/frame.html

## 화면

| 페이지 | 내용 |
|---|---|
| `index.html` | 턴테이블 라운지 — 오늘의 한 장(회전 LP·톤암·파형), **오늘의 추천**(12곡·작곡가·플레이리스트·그림), 오늘의 테마 선반 3개 |
| `explore.html` | **탐색** — 장르·시대·무드·라이선스·범위(국내/현대) 필터, 검색, 전체 카탈로그, 읽을거리 진입 |
| `genres.html` | **장르** — 국내 음악(국악·민요·판소리·한국 인디)과 현대음악(앰비언트·시네마틱·로파이) 허브 + 테마 선반 열 개 |
| `magazine.html` | **읽을거리**(탐색의 하위) — 40편의 글과 매일 한 편씩 쌓이는 자동 집계 글. 모든 글에 실제 카탈로그 곡 선반이 붙어 바로 재생 |
| `playlists.html` | **플레이리스트** — 오늘의 날짜로 다시 고르는 열두 테마 + 지금 내 목록(큐) |
| `player.html` | 곡 상세(해설·메타·가사·출처·관련 읽을거리)와 같은 선반의 다음 곡 |
| `stats.html` | 수집 현황(탐색의 하위) — 장르·연대·라이선스·범위·출처·작곡가·재생 가능률 |
| `taste.html` | **내 취향**(마이페이지) — 좋아요·싫어요의 공통 요소로 취향 지도와 맞춤 추천 |
| `frame.html` | **액자** — 전체화면 감상. ① LP 턴테이블 ② 감성 배경(렛츠아트 그림) ③ 파동·해설 |

### 메뉴 구조 (상단·모바일 동일 5개, 로고 클릭 = 홈)

`탐색` · `장르` · `플레이리스트` · `액자` · `마이페이지`

- **읽을거리**는 탐색 안의 밴드와 글 링크로, **수집 현황**은 탐색 하단·바닥 각주 링크로 들어간다(독립 메뉴 아님).
- 메인은 히어로 한 장 + 오늘의 추천 + 테마 선반 3개 + 더 둘러보기 3칸으로 끝난다. 지금 큐·내 목록은 `playlists.html`로 옮겼다.
- 화면 아래 각주는 `<details class="fineprint">` 접이식 — 근거·한계 안내는 펼쳐야 보인다.

## 오늘의 추천 (데일리 로테이션)

메인·플레이리스트의 진열은 매일 바뀝니다. 렛츠캠핑과 같은 **한국 날짜 시드** 방식입니다(`assets/core.js`).

- `LM.dayKey()` — 한국 시각 `YYYY-MM-DD`. `LM.dayLabel()`은 `2026.12.08 (화)` 표기.
- `LM.dayHash(salt)` — `날짜:문자열`을 FNV-1a로 섞어 0~1 사이 고정값. 같은 날은 항상 같은 값, 날짜가 바뀌면 새 값.
- `LM.daySelect(pool, n, salt, opts)` — 날짜 해시 + 품질 점수 + **좋아요 취향 가중치**로 n곡 선택. 한 연주자·한 장르가 목록을 독차지하지 않게 상한을 두고, 모자라면 상한을 풀어 채운다.
- `LM.daily()` — 화면 하나가 쓰는 오늘의 묶음: `hero`(오늘의 한 장) · `tracks`(12곡) · `composer` · `playlist` · `shelves`(3개). 하루 동안 캐시(`LM.dailyReset()`으로 비움).
- 취향은 로그인 상태의 `LetsAuth.reactions`(좋아요 1 / 싫어요 -1)에서 장르·작곡가·연주자·지역 가중치(`LM.tasteProfile`·`LM.tasteBoost`)를 만들어 점수에 30% 반영한다. 서버를 부르지 않고 브라우저에서 계산한다.
- 작곡가·플레이리스트·선반은 `LM.dayIndex()`(한국 날짜 일련번호)로 하루에 한 칸씩 돌아가서, 연속된 날에 같은 것이 다시 나오지 않는다.
- 검증 방법: 페이지의 `Date`를 고정한 뒤 `window.__lmDaily`를 비교한다 — 같은 날 다시 열면 12/12 같은 곡, 다음 날은 0/12 새 곡, 좋아요를 누른 장르가 목록에 늘어나는지 확인(2026-12-08~10 실측).

## 데이터

- `data/playable_catalog.json.gz` — 재생 검증된 카탈로그 (2026-12-08 기준 7,174곡·420시간·작곡가 63명, 그중 AI 음원 1,026곡)
- `data/featured.json` — 첫 화면용 경량 목록
- `data/curation.json` — 사람이 쓴 한글 제목·작품 해설
- `data/modern_catalog.json.gz` — 현대음악·국내 앨범(Kevin MacLeod·Musopen·가리온·거리의 시인들·파란노을·Huremic)
- `data/gugak_catalog.json.gz` — 국립국악원 국악디지털음원 악구(민요·판소리·산조·정악)
- `data/ai_catalog.json.gz` — 외부 CC0 AI 음원(Open Lo-Fi 166곡 + Internet Archive의 CC0 AI 컬렉션 860곡). `scripts/collect_ai_music.py`가 수집·검증하고, 다른 보조 카탈로그처럼 본 카탈로그에 합쳐진다
- `data/license_policy.json` — 비상업(NC)·변경금지(ND) 곡 스위치와 상한. 수익이 생기면 `allow_nc`를 끄고 `python3 scripts/build_playable.py --skip-collect`를 실행하면 해당 곡이 한 번에 빠진다
- `data/ai_openlofi.json` — Open Lo-Fi 166곡의 제목·길이·카테고리와 라이선스 근거
- `data/ai_sources.json` — AI 음원 출처·라이선스·아이템별 수록/제외 기록(사람이 읽는 근거)
- `data/ai_state.json` — AI 수집 커서·재생 검증 이력(매일 증분 확인용)
- `data/magazine.json` — 읽을거리 원고와 곡 연결
- `data/analysis.json.gz` — 곡별 다차원 분석(장르·국가·언어·보컬·BPM·음색·무드·악기·키워드). `scripts/analyze_tracks.py`가 만들고 `auto_collect.sh`가 매일 갱신
- `data/analysis_summary.json` — 분석 커버리지·분포(보고·검증용, 사이트에서는 내려받지 않음)
- `data/art_feed.json` — 렛츠아트 그림 피드 캐시
- `data/catalog.json.gz` — 이전 원장(레거시, 화면 미사용)

수집·검증·일일 파이프라인은 [docs/PLAYABLE_PIPELINE.md](docs/PLAYABLE_PIPELINE.md) 참고.

## AI가 만든 음악

AI 생성 음원도 **별도 메뉴·채널 없이** 같은 카탈로그 안에서 탐색·재생·취향 분석됩니다. 카드와 곡 상세에 `AI · CC0` 배지가 붙고, 출처 링크는 원본 컬렉션으로 갑니다.

- **Open Lo-Fi** (https://github.com/btahir/open-lofi) — Suno v5로 만든 로파이 166곡, CC0 1.0로 공개된 컬렉션. 음원은 Cloudflare R2 `letsmusic-audio/ai/open-lofi/`에 두고 재생합니다.
- **Internet Archive** — 업로더 `jamespetts@yahoo.com`의 `AI …` 컬렉션 47개(클래식·바로크·재즈·블루스·록·신스팝·디스코·시네마틱·크리스마스 등) 중 **아이템 라이선스가 CC0 1.0**인 것만. 곡별 출처는 `data/ai_sources.json`과 곡 상세의 원본 링크에 남깁니다.
- 수집 원칙: CC0(또는 CC BY)로 명시된 아이템만, 45초~25분 길이만, 수록 전 실제 Range 요청(200/206)으로 재생 확인. 라이선스 불명은 넣지 않습니다. NC·ND로 공개된 AI 음악은 `build_playable.py`의 비상업 전용 소스가 따로 받습니다.
- 다시 받기: `python3 scripts/collect_ai_music.py` (증분) · `--full` (전체 재검증). `auto_collect.sh`가 매일 새 컬렉션·새 파일만 확인합니다.

## 계정과 개인화

- 로그인은 **렛츠 통합 계정**(`https://lets-account.pages.dev`, Cloudflare Worker + D1)을 씁니다. 렛츠아트와 같은 계정입니다.
- 로그인하면 좋아요(👍)·싫어요(👎), 나만의 플레이리스트, 화면 테마·글자 크기가 서버에 저장됩니다. 비로그인 감상은 그대로입니다.
- SDK: `assets/lets-auth.js` · 취향 분석: `assets/taste.js` · 내 플레이리스트: `assets/myplaylists.js`
- 설계와 확장 계획: [`../lets/docs/ROADMAP.md`](../lets/docs/ROADMAP.md)

## 이미지

ESSENTIAL 배경과 액자 모드의 그림은 **렛츠아트**(https://pyw31337.github.io/art/)가 수집·관리하는 공개 작품 피드를 그대로 씁니다. 렛츠아트가 매일 그림을 더하면 렛츠뮤직 액자도 함께 새로워집니다. 자세한 설계는 [reports/letsmusic-media-and-audio-sourcing-2026-12-07.md](../reports/letsmusic-media-and-audio-sourcing-2026-12-07.md).

## 자동 수집

- iMac LaunchAgent(`ops/launchagents/com.lets.music.collect.plist`, 매일 06:00 KST)가 `scripts/auto_collect.sh`를 실행합니다.
- 초기 1회는 백필(`LETS_MUSIC_BACKFILL_PAGES=12 ./scripts/auto_collect.sh`)로 최대한 모으고, 이후에는 이미 본 아이템을 건너뛰고 **신규·갱신분만** 더합니다.
- 매일 `collect_modern.py` → `collect_gugak.py` → `build_playable.py --skip-collect --merge ...` → `author_magazine.py` 순서로 보조 카탈로그와 읽을거리 곡 링크를 다시 맞춥니다.
- 원본 카탈로그는 외장 볼륨(`/Volumes/LETS-Developer/LETS_DATA_VAULT/music/catalog.json`)에 보관하고, GitHub Pages에는 gzip 배포본만 올립니다.

## 권리

제공처가 표시한 라이선스도 권리의 정확성이나 국가별 이용 가능성을 보증하지 않습니다. 상업 서비스 전에는 녹음물과 작곡·가사 권리를 각각 확인해야 합니다.
