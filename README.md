# 렛츠뮤직 (Let's Music)

퍼블릭 도메인·크리에이티브 커먼즈 음원을 **렛츠뮤직 안에서 바로 듣는** 정적 웹 서비스입니다.
화면에 오르는 모든 곡은 수집 시 실제 재생(HTTP 200/206 오디오 응답)을 확인한 곡이고, 표지는 원본 음반 레이블 스캔·앨범 아트입니다.

- 라이브: https://pyw31337.github.io/music/
- 액자 모드: https://pyw31337.github.io/music/frame.html

## 화면

| 페이지 | 내용 |
|---|---|
| `index.html` | 턴테이블 라운지 — 회전 LP·톤암·실시간 파형, 국내/현대 입구, 읽을거리, 테마 선반, 나만의 플레이리스트 |
| `explore.html` | 장르·시대·무드·라이선스·범위(국내/현대) 필터, 검색, 전체 카탈로그 |
| `genres.html` | **장르** — 국내 음악(국악·민요·판소리·한국 인디)과 현대음악(앰비언트·시네마틱·로파이) 허브 |
| `magazine.html` | **읽을거리** — 17편의 글. 모든 글에 실제 카탈로그 곡 선반이 붙어 바로 재생 |
| `playlists.html` | **플레이리스트** — 국악 산책부터 쇼팽의 밤까지 열두 개의 테마 |
| `ai.html` | **AI 채널** — 렛츠뮤직이 직접 생성한 로파이·앰비언트·재즈·포커스 BGM 12곡(전곡 CC0). 컬렉션 4개·곡별 생성 프롬프트 공개 |
| `player.html` | 곡 상세(해설·메타·가사·출처·관련 읽을거리)와 같은 선반의 다음 곡 |
| `stats.html` | 수집 현황(장르·연대·라이선스·범위·출처·작곡가·재생 가능률) |
| `taste.html` | **내 취향** — 좋아요·싫어요의 공통 요소(장르·국가·언어·보컬·비트·음색·악기)로 취향 지도와 맞춤 추천 |
| `frame.html` | **액자 모드** — 플레이리스트를 전체화면으로. ① LP 턴테이블 ② 감성 배경(렛츠아트 그림) ③ 파동·해설 |

## 데이터

- `data/playable_catalog.json.gz` — 재생 검증된 카탈로그 (2026-12-07 기준 6,148곡·약 360시간·작곡가 63명)
- `data/featured.json` — 첫 화면용 경량 목록
- `data/curation.json` — 사람이 쓴 한글 제목·작품 해설
- `data/modern_catalog.json.gz` — 현대음악·국내 앨범(Kevin MacLeod·Musopen·가리온·거리의 시인들·파란노을·Huremic)
- `data/gugak_catalog.json.gz` — 국립국악원 국악디지털음원 악구(민요·판소리·산조·정악)
- `data/magazine.json` — 읽을거리 원고와 곡 연결
- `data/analysis.json.gz` — 곡별 다차원 분석(장르·국가·언어·보컬·BPM·음색·무드·악기·키워드). `scripts/analyze_tracks.py`가 만들고 `auto_collect.sh`가 매일 갱신
- `data/analysis_summary.json` — 분석 커버리지·분포(보고·검증용, 사이트에서는 내려받지 않음)
- `data/art_feed.json` — 렛츠아트 그림 피드 캐시
- `data/ai_channel.json` — AI 채널 12곡(제목·BPM·무드·악기·길이·생성 프롬프트·라이선스). `audio/ai-channel/*.mp3`(128 kbps, −16 LUFS), 표지 `assets/covers/ai/*.webp`
- `data/ai_analysis.json` — AI 채널 곡의 취향 분석용 facet. `taste.js`가 카탈로그 분석과 합쳐 쓴다
- `data/catalog.json.gz` — 이전 원장(레거시, 화면 미사용)

수집·검증·일일 파이프라인은 [docs/PLAYABLE_PIPELINE.md](docs/PLAYABLE_PIPELINE.md) 참고.

## AI 채널

유튜브·스트리밍의 AI 음원을 긁어오는 방식은 약관과 저작권 리스크가 있어 쓰지 않습니다. 대신 `media-generation`의 `music` CLI로 장르·악기·BPM·무드를 지정해 직접 생성한 12곡을 `audio/ai-channel/`에 두고, `data/ai_channel.json`이 카탈로그와 **별도 목록**으로 설명합니다.

- 화면: `ai.html` (컬렉션 4개·전체 목록·좋아요·액자 모드). 홈의 `#aichannel` 밴드와 상단 메뉴가 진입점
- 로더: `LM.loadAiChannel()` — `LM.ai`에 담고 `LM.byId`에만 등록한다. `LM.tracks`(쇼핑 선반·통계·취향 모수)는 건드리지 않는다
- 액자 모드: `frame.html?list=ai:all` 또는 `list=ai:dawn|focus|acoustic|neon`
- 라이선스: 자체 생성물을 CC0 1.0으로 공개. 곡별 프롬프트는 `ai.html#about` 표와 `data/ai_channel.json`의 `prompt`에 그대로 남긴다
- 다시 만들기: `scripts/gen_ai_channel.sh <번호>` (워크스페이스 루트에서 실행)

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
