# 렛츠뮤직 (Let's Music)

고전 음악 및 저작권 없는(PD/CC) 음원을 모아 플레이리스트로 감상하는 웹 서비스입니다.

## 현재 기능
- **탐색**: 장르 / 시대 / 언어 필터 + 검색 + 페이지네이션
- **바로 재생**: 탐색 페이지에서 재생 버튼 클릭 시 플레이어로 이동하여 즉시 재생
- **플레이어**: Internet Archive 메타데이터를 통해 실제 MP3 파일을 찾아 스트리밍
- **시각화**: 장르·시대·작곡가·언어 분포 차트 (`stats.html`)
- **누적 수집**: 매일 자동으로 새로운 음원을 기존 카탈로그에 추가

## 누적 수집
`scripts/collect_large.py`가 기존 데이터를 읽고 새로운 항목만 추가합니다.

- GitHub Actions: 매일 KST 오전 6시 자동 실행
- 수동 실행: Actions 탭 → Collect Music Catalog (Incremental) → Run workflow

자세 내용은 [docs/INCREMENTAL.md](docs/INCREMENTAL.md) 참고.

## 사이트
GitHub Pages가 설정되어 있으면:  
https://pyw31337.github.io/music/

## 주요 파일
- `index.html` — 홈
- `explore.html` — 탐색 + 필터 + 재생
- `player.html` — 플레이어
- `stats.html` — 데이터 시각화
- `data/catalog.json` — 음원 카탈로그
- `scripts/collect_large.py` — 누적 수집기
