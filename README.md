# 렛츠뮤직 (Let's Music)

퍼블릭 도메인·크리에이티브 커먼즈 음원을 **렛츠뮤직 안에서 바로 듣는** 정적 웹 서비스입니다.
화면에 오르는 모든 곡은 수집 시 실제 재생(HTTP 206)을 확인한 곡이고, 표지는 원본 음반 레이블 스캔·앨범 아트입니다.

- 라이브: https://pyw31337.github.io/music/
- 액자 모드: https://pyw31337.github.io/music/frame.html

## 화면

| 페이지 | 내용 |
|---|---|
| `index.html` | 턴테이블 라운지 — 회전 LP·톤암·실시간 파형, 작곡가/해설 패널, 테마 선반, 나만의 플레이리스트 |
| `explore.html` | 장르·시대·무드·라이선스 필터, 검색, 전체 카탈로그 |
| `player.html` | 곡 상세(해설·메타·가사·출처)와 같은 선반의 다음 곡 |
| `stats.html` | 수집 현황(장르·연대·라이선스·작곡가·재생 가능률) |
| `frame.html` | **액자 모드** — 플레이리스트를 전체화면으로. ① LP 턴테이블 ② 감성 배경(렛츠아트 그림) ③ 파동·해설 |

## 데이터

- `data/playable_catalog.json.gz` — 재생 검증된 카탈로그 (2026-12-07 기준 3,023곡·약 164시간·작곡가 61명)
- `data/featured.json` — 첫 화면용 경량 목록
- `data/curation.json` — 사람이 쓴 한글 제목·작품 해설
- `data/art_feed.json` — 렛츠아트 그림 피드 캐시
- `data/catalog.json.gz` — 이전 원장(레거시, 화면 미사용)

수집·검증·일일 파이프라인은 [docs/PLAYABLE_PIPELINE.md](docs/PLAYABLE_PIPELINE.md) 참고.

## 이미지

ESSENTIAL 배경과 액자 모드의 그림은 **렛츠아트**(https://pyw31337.github.io/art/)가 수집·관리하는 공개 작품 피드를 그대로 씁니다. 렛츠아트가 매일 그림을 더하면 렛츠뮤직 액자도 함께 새로워집니다. 자세한 설계는 [reports/letsmusic-media-and-audio-sourcing-2026-12-07.md](../reports/letsmusic-media-and-audio-sourcing-2026-12-07.md).

## 자동 수집

- iMac LaunchAgent(`ops/launchagents/com.lets.music.collect.plist`, 매일 06:00 KST)가 `scripts/auto_collect.sh`를 실행합니다.
- 초기 1회는 백필(`LETS_MUSIC_BACKFILL_PAGES=12 ./scripts/auto_collect.sh`)로 최대한 모으고, 이후에는 이미 본 아이템을 건너뛰고 **신규·갱신분만** 더합니다.
- 원본 카탈로그는 외장 볼륨(`/Volumes/LETS-Developer/LETS_DATA_VAULT/music/catalog.json`)에 보관하고, GitHub Pages에는 gzip 배포본만 올립니다.

## 권리

제공처가 표시한 라이선스도 권리의 정확성이나 국가별 이용 가능성을 보증하지 않습니다. 상업 서비스 전에는 녹음물과 작곡·가사 권리를 각각 확인해야 합니다.
