# 렛츠뮤직 (Let's Music)

고전 음악 작품 메타데이터와 오픈 아카이브 녹음 링크를 탐색하고 감상하는 정적 웹 서비스입니다. 사용자가 직접 만든 플레이리스트나 개인화 추천은 아직 제공하지 않습니다.

## 현재 기능
- **탐색**: 장르 / 시대 / 언어 필터 + 검색 + 페이지네이션
- **바로 재생**: 탐색 페이지에서 재생 버튼 클릭 시 플레이어로 이동하여 즉시 재생
- **플레이어**: Internet Archive 메타데이터를 통해 원본 MP3 파일을 찾아 스트리밍
- **시각화**: 장르·시대·작곡가·언어 분포 차트 (`stats.html`)
- **누적 수집**: 매일 자동으로 새로운 음원을 기존 카탈로그에 추가
- **수집 검증**: 매 실행 최대 800개, 명시적 PD/CC 라이선스가 표시된 신규 Internet Archive 녹음만 수집하고 명백한 인터뷰·팟캐스트·강연 등 말소리 항목은 제외하며 배포 전에 카탈로그 구조를 검사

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
위 명령 하나로 외장 원본에서 수집·분석하고, gzip 배포본만 커밋·푸시합니다.

자세 내용은 [docs/INCREMENTAL.md](docs/INCREMENTAL.md) 참고.

기존 카탈로그에는 이전 수집분의 권리 상태·분류·인코딩이 완전히 검증되지 않은 항목이 남아 있습니다. 2026-12-06에는 정확히 되돌릴 수 있는 제목 인코딩 오류 63건을 복원하고 원문은 외장 볼륨에 기록했습니다. 이미 대체 문자가 들어가 복원이 불가능한 제목 3건은 원문을 추측하지 않고 경고로 남겼습니다. 신규 자동 수집은 명시적 PD/CC URL을 확인하지만, 이 확인만으로 원본 권리의 정확성이나 모든 국가에서의 이용 가능성이 보장되지는 않습니다. 상세 페이지의 개별 라이선스를 확인해 주세요.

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
