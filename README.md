# 렛츠뮤직 (Let's Music)

퍼블릭 도메인·개방형 라이선스 녹음과 음악 작품 정보를 탐색하고 감상하는 정적 웹 서비스입니다. 외장하드 원장을 기준으로 매일 수집·분류하고, Pages에는 압축 카탈로그만 게시합니다.

## 현재 기능
- **탐색**: 장르 / 시대 / 언어 필터 + 검색 + 페이지네이션
- **한국어 탐색**: 한글 번역과 원제를 함께 표시하고 한글·원어·크레딧으로 검색
- **플레이리스트**: 곡을 저장하고 재생하는 개인 플레이리스트. 현재 브라우저의 로컬 저장소에만 보관
- **플레이어**: 권리 조건이 허용된 원본 음원만 제공처에서 스트리밍하고 Spotify·YouTube Music·Melon·Bugs 검색 링크를 제공
- **시각화**: 장르·시대·작곡가·언어 분포 차트 (`stats.html`)
- **누적 수집**: 매일 자동으로 새로운 음원을 기존 카탈로그에 추가
- **수집 검증**: 새 음원은 퍼블릭 도메인, CC0, CC BY, CC BY-SA만 자동 수집합니다. 출처 라이선스가 불명확하거나 비상업·변경금지 조건인 녹음은 직접 재생하지 않고 원본 페이지로 연결합니다.
- **품질 보강**: 매일 오래된 카탈로그에서 명백한 인터뷰·팟캐스트 등을 표시해 음악 화면에서 제외하고, 원본 등록자 크레딧을 작곡가로 오인하지 않도록 분리합니다.
- **로컬 번역 초안**: iMac의 Ollama `gemma3:12b`가 하루 최대 15개 제목을 한국어로 번역합니다. 번역은 검수 전 초안으로 표시되고 외부 번역 API로 전송되지 않습니다.

## 자동 수집

### iMac LaunchAgent
매일 KST 오전 6시에 로컬에서 수집합니다. 원본 카탈로그는 외장 볼륨의
`/Volumes/LETS-Developer/LETS_DATA_VAULT/music/catalog.json`에 보관하고,
GitHub Pages에는 사이트가 읽는 gzip 배포본만 올립니다. 외장 볼륨이 연결되지 않으면
수집과 게시를 건너뜁니다. GitHub Actions는 압축 배포본의 구조 검증만 수행합니다.
LaunchAgent 정의는 `ops/launchagents/com.lets.music.collect.plist`에 있습니다.

### 로컬 자동화 스크립트
```bash
chmod +x scripts/auto_collect.sh
./scripts/auto_collect.sh
```
위 명령 하나로 외장 원본에서 수집·품질 분류·번역 초안 작성·압축 검증을 하고, gzip 배포본만 커밋·푸시합니다. 외장 디스크나 Ollama를 사용할 수 없으면 번역은 건너뛰고 나머지 로컬 수집은 계속합니다.

자세 내용은 [docs/INCREMENTAL.md](docs/INCREMENTAL.md) 참고.

원본 카탈로그는 외장 볼륨에만 보관합니다. 공개 압축 카탈로그에는 원본 음원 파일을 올리지 않습니다. 제공처가 표시한 라이선스도 권리의 정확성이나 국가별 이용 가능성을 보증하지 않으며, 상업 서비스 전에는 녹음물과 작곡·가사 권리를 각각 확인해야 합니다. 자세한 구조와 소스 우선순위는 [음악 카탈로그 운영 설계](docs/MUSIC_CATALOG_ARCHITECTURE.md)를 참고하세요.

## 사이트
GitHub Pages가 설정되어 있으면:  
https://pyw31337.github.io/music/

## 주요 파일
- `index.html` — 홈
- `explore.html` — 탐색 + 필터 + 재생
- `player.html` — 플레이어
- `stats.html` — 데이터 시각화
- `data/catalog.json.gz` — 사이트가 사용하는 압축 카탈로그
- `scripts/collect_large.py` — 누적 수집기
- `scripts/auto_collect.sh` — 로컬 자동화 스크립트

과거 Git 이력에는 이전의 비압축 카탈로그가 남아 있습니다. 현재 배포 브랜치에서는 압축본만 제공합니다.
