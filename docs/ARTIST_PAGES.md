# 아티스트 페이지 (2026-12-30)

렛츠뮤직 카탈로그에는 창작자 이름 문자열 31,836개(곡 121,109)가 있는데 아티스트 페이지가 하나도 없었다.
정적 HTML 2,879장(≥10곡)을 만드는 대신 **SPA 쿼리 화면 한 장(`artist.html?a=<slug>`) + 가벼운 색인**으로
묶음 이름을 뺀 **모든 아티스트 30,237명**(곡의 94.9%)을 덮는다. 저장소 추가분은 색인 2.3MB(전송 gzip 약 0.6MB)뿐이고,
곡 목록은 화면이 이미 받는 `data/playable_catalog.json.gz` 에서 그 슬러그의 곡을 찾으므로(100% 라이브) 매일 수집해도 내용이 낡지 않는다.

## 아티스트 한 명의 기준

- 카탈로그 `creators` 의 이름(비어 있으면 `artist`) 하나 = 아티스트 문자열. 원장 실측과 같은 규칙이다.
- 슬러그: NFKC 정규화 → 소문자 → 글자·숫자(`\p{L}\p{N}`)만 남기고 나머지 묶음은 `-` 하나로 → 양끝 `-` 제거.
  - `La Machine de la Mort` → `la-machine-de-la-mort`, `léo472` → `léo472`, `김일구, 김영자` → `김일구-김영자`
  - 대소문자만 다른 표기(`Mystified`/`mystified`, `SCHUMANN`/`Schumann`)는 한 명으로 합친다 → 문자열 31,836 → **30,237명**.
- 묶음(컴필레이션) 이름은 아티스트로 세지 않고 링크도 걸지 않는다:
  `Various Artists…`, `Various`, `VA`, `V/A`, `V.A.`, `v/a`, `AI Songs`, `AI 음악`, `AI Music`, `Compilation`, `Unknown`.
  (`Various Hamsters` 처럼 `Various Artists` 가 아닌 이름은 남긴다.)
- 규칙은 두 곳에 같은 내용으로 있다 — `scripts/build_artists.py`(Python)와 `assets/ui6.js` 의 `artist-slug-pure` 구간(JS).
  `tests/test_artists.py`(모든 이름 대조, node 필요)와 `tests/artist_slug.test.mjs` 가 같은지 검사한다.

## 색인 — `data/artists_index.json`

`scripts/build_artists.py` 가 카탈로그에서 만든다(`auto_collect.sh` 7-1단계, `--check` 로 최신 여부 확인).

```json
{"schema":"music.artists.v1","updated":"…","trackTotal":121109,"artistTotal":30237,
 "tiers":{"3":{"artists":9453,"tracks":97827},"10":{"artists":2887,"tracks":67119}},
 "artists":[["djeffersongs","DJefferSongs",6671,"디스코"], …]}
```

- `[슬러그, 대표 이름(가장 많이 쓰인 표기), 곡 수, 대표 장르]` — 곡 수 내림차순.
- 2026-12-30 실측: ≥10곡 **2,887명 → 67,119곡(55.4%)** · ≥3곡 **9,453명 → 97,827곡(80.8%)** · 1곡 이상 **30,237명 → 114,919곡(94.9%)**.
  (원장 문자열 기준 실측은 ≥10곡 2,879명 57.1% · ≥3곡 9,612명 83.0% — 슬러그 병합·묶음 제외로 차이가 난다.)
- 색인은 이름·곡 수·대표 장르만 담는다. 화면은 색인으로 이름을 먼저 칠하고, 곡·앨범·비슷한 아티스트는 카탈로그에서 계산한다.

## 화면 — `artist.html?a=<슬러그>` (`views/artist.html` + `assets/views/artist.js`)

- 히어로: 커버 모자이크 · 이름 · `N곡 · 재생시간 · 연도` · 장르 3 · **재생**(최대 500곡)`섞어 듣기``공유`.
  긴 이름은 `long`(17자~)·`xlong`(35자~)으로 글자를 줄여 320px에서도 넘치지 않는다.
- **앨범**: 이 아티스트 곡이 담긴 앨범 묶음(`U.keyOf`) 상위 12장.
- **곡**: 품질·인기 순, 80곡씩 `더 보기`. 행을 누르면 이 아티스트 곡 전체(재생목록 상한 500곡)로 재생한다.
- **비슷한 아티스트**: 대표 장르에서 곡이 많은 다른 아티스트 8명(타일).
- 없는 슬러그는 “아티스트를 찾지 못했습니다” + 둘러보기 링크. 마지막에 렛츠피플 검색 링크.

## 링크가 붙는 곳

`assets/ui6.js` 의 `U.whoLink`·`U.artistLink`·`U.albumLink` 가 `<a class="aw6" href="artist.html?a=…">` 를 만든다.

- 곡 줄(`U.tr`)·추천 카드(`U.rec`)·연도 히어로·앨범 카드·앨범 히어로·재생 화면(`player.html`) 연주/아티스트 줄·검색 결과.
- 링크 대상 슬러그는 `U.artistHrefOf(t)` — 그 곡이 실제로 속한 `creators` 첫 이름의 슬러그다(없으면 `artist`).
  표시 글자는 기존처럼 `U.who(t)`.
- 묶음 이름뿐인 곡은 링크 없이 기존 표시(또는 렛츠피플 `peopleName` 폴백)로 남는다. 작곡가(`U.composerLink`)는 그대로 렛츠피플 링크.
- 첫 화면 데이터(`data/home.json`·`data/new.json`)는 `build_home.py` 의 `KEEP` 에 `creators` 가 들어가야
  첫 화면 링크와 전체 카탈로그 링크가 같은 슬러그를 가리킨다(`tests/test_home_data.py` 가 지킨다).

## 검사

```bash
python3 scripts/build_artists.py --check
python3 -m unittest tests.test_artists tests.test_home_data -v   # node 가 있으면 슬러그 전체 대조
node --test tests/artist_slug.test.mjs
```

2026-12-30 헤드리스 브라우저(Playwright) 실측: 홈 곡 줄 링크 → 클릭 시 SPA 로 아티스트 화면 이동(재생 유지),
`artist.html?a=kevin-macleod` 1,305곡·앨범 12·비슷한 아티스트 8·더 보기 80→160·곡 클릭 시 500곡 재생목록,
390px 한국어 이름·320px 60자 이름 무넘침, 없는 슬러그 빈 화면, 재생 화면 링크, Various Artists 무링크 — 13/13 통과, 콘솔 오류 0.
