# 렛츠뮤직 (Let's Music)

고전 음악 및 저작권 없는(PD/CC) 음원을 모아 플레이리스트로 감상하는 웹 서비스입니다.
렛츠아트의 디자인 언어(종이 톤 배경, Noto Serif KR + Pretendard, 티알 강조)를 참조해 구성했습니다.

## 현재 상태 (2026-12-06)
- 인기 작곡가 7명 + 대표 작품 9곡 수집 완료
- 실제 Internet Archive PD 녹음 연결 (Beethoven 5번, Mozart Eine Kleine 등)
- 플레이어: 플레이리스트 전환, 키보드 조작, Media Session API (배경 재생) 지원
- Open Opus 인기 작곡가 목록 + 초상화 연동
- 렛츠피플 Wikidata QID 연동

## 개요
- 작곡가 / 시대 / 장르 / 플레이리스트 탐색
- 음원 재생 (Internet Archive 등 외부 PD 음원 URL 스트리밍)
- 작품 정보, 이미지, 설명, 작곡가·작사가 연동
- 렛츠피플(인물 정보) 연동: 작곡가는 Wikidata QID 기반으로 링크

## GitHub Pages 활성화
1. https://github.com/pyw31337/music/settings/pages 이동
2. Source: `Deploy from a branch` → Branch: `main` / `/ (root)`
3. Save 후 잠시 기다리면 https://pyw31337.github.io/music/ 에서 확인 가능

## 수집 자동화
`.github/workflows/collect.yml` 이 매일 실행되어 카탈로그를 갱신합니다.
수동 실행: Actions 탭 → Collect Music Catalog → Run workflow

## 로컬 실행
```bash
python3 -m http.server 8000
# http://localhost:8000
```

## 구조
```
index.html          홈
explore.html        탐색
player.html         재생기 (플레이리스트 + 키보드 + 배경재생)
assets/app/         CSS/JS
data/catalog.json   작품 카탈로그
scripts/collect.py  수집기
.github/workflows/  자동 수집
docs/               연동 문서
```

렛츠 허브에 등록되었습니다. 추가 작품과 녹음은 수집 워크플로우로 계속 확장됩니다.
