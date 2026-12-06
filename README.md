# 렛츠뮤직 (Let's Music)

고전 음악 및 저작권 없는(PD/CC) 음원을 모아 플레이리스트로 감상하는 웹 서비스입니다.

## 현재 기능
- **탐색**: 장르 / 시대 / 언어 필터 + 검색 + 페이지네이션
- **바로 재생**: 탐색 페이지에서 재생 버튼 클릭 시 플레이어로 이동하여 즉시 재생
- **플레이어**: Internet Archive 메타데이터를 통해 실제 MP3 파일을 찾아 스트리밍
- **시각화**: 장르·시대·작곡가·언어 분포 차트 (`stats.html`)
- **누적 수집**: 매일 자동으로 새로운 음원을 기존 카탈로그에 추가
- **수집 검증**: 매 실행 최대 800개, 명시적 PD/CC 라이선스가 표시된 신규 Internet Archive 녹음만 수집하고 배포 전에 카탈로그 구조를 검사

## 자동 수집

### GitHub Actions (완전 자동)
매일 KST 오전 6시에 자동 실행됩니다.  
Actions 탭에서 수동 실행도 가능합니다.

### 로컬 자동화 스크립트
```bash
chmod +x scripts/auto_collect.sh
./scripts/auto_collect.sh
```
위 명령 하나로 `git pull` → 수집 → 커밋 → 푸시까지 한 번에 처리합니다.

자세 내용은 [docs/INCREMENTAL.md](docs/INCREMENTAL.md) 참고.

기존 카탈로그에는 이전 수집분의 권리 상태·분류·인코딩이 완전히 검증되지 않은 항목이 남아 있습니다. 상세 페이지의 개별 라이선스를 확인한 뒤 이용해 주세요.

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
- `scripts/auto_collect.sh` — 로컬 자동화 스크립트
