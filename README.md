# 렛츠뮤직 (Let's Music)

고전 음악 및 저작권 없는(PD/CC) 음원을 모아 플레이리스트로 감상하는 웹 서비스입니다.
렛츠아트의 디자인 언어를 참조해 구성했습니다.

## 규모
- Open Opus 전체 덤프: **약 25,000곡**
- 수집 스크립트(`scripts/collect.py`)는 이중 **인기 + 추천 작품**을 추리려 수천 곡 수준의 카탈로그를 생성합니다.
- 수십만 곡 전체를 단일 정적 파일로 보관하는 것은 GitHub Pages 한계로 비현실적입니다. 자세한 내용은 `docs/SCALE.md` 참고.

## 수집
```bash
python3 scripts/collect.py
```
실행 후 `data/catalog.json`에 수천 곡이 채워집니다.

GitHub Actions도 매일 자동 실행됩니다.

## GitHub Pages
https://github.com/pyw31337/music/settings/pages 에서 `main` / root 설정 후
https://pyw31337.github.io/music/ 에서 확인할 수 있습니다.

## 현재 기능
- 작곡가 / 작품 탐색
- 플레이리스트 재생 (IA 녹음 연결)
- 렛츠피플 연동
- 키보드 + 배경 재생 지원
