# 렛츠뮤직 (Let's Music)

고전 음악 및 저작권 없는(PD/CC) 음원을 모아 플레이리스트로 감상하는 웹 서비스입니다.

## 대규모 수집 (2026-12-06)
- `scripts/collect_large.py` 실행 결과: **Internet Archive에서 PD/CC 오디오 약 1,900개** + Open Opus 인기 작품 수집
- 전체 카탈로그 파일 크기 때문에 샘플을 올려두었습니다. 전체 데이터는 스크립트로 재생성 가능
- 주요 소스: Internet Archive (publicdomain, 78rpm, classical/jazz/folk), Open Opus

## 수집 방법
```bash
python3 scripts/collect_large.py
```
실행 시 수천 곡 수준의 `data/catalog.json`이 생성됩니다.

## GitHub Pages
https://github.com/pyw31337/music/settings/pages 에서 `main` / root 설정 후
https://pyw31337.github.io/music/ 에서 확인할 수 있습니다.

## 현재 기능
- 작품 탐색 / 플레이리스트 재생
- 렛츠피플 연동
- 키보드 + 배경 재생
- 대규모 수집 스크립트 준비
