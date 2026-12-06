# 렛츠뮤직 (Let's Music)

고전 음악 및 저작권 없는(PD/CC) 음원을 모아 플레이리스트로 감상하는 웹 서비스입니다.
렛츠아트의 디자인 언어(종이 톤 배경, Noto Serif KR + Pretendard, 티알 강조)를 참조해 구성했습니다.

## 개요
- 작곡가 / 시대 / 장르 / 플레이리스트 탐색
- 음원 재생 (Internet Archive 등 외부 PD 음원 URL 스트리밍)
- 작품 정보, 이미지, 설명, 작곡가·작사가 연동
- 렛츠피플(인물 정보) 연동: 작곡가는 Wikidata QID 기반으로 링크. 없으면 추가 수집 대상으로 표시

## 주요 기능 (계획)
- 홈: 히어로 + 오늘의 음악 + 작곡가 / 시대 / 플레이리스트
- 탐색 (explore.html): 작곡가, 시대, 장르, 검색
- 재생 (player.html 또는 전용 페이지): 플레이리스트, 배경 재생, 키보드/스와이프
- 작품 상세: 설명, 여러 녹음 버전, 작곡가 프로필 링크
- 관리 화면 (/admin): 수집 상태

## 데이터 소스
- 메타데이터: [Open Opus](https://openopus.org/) (PD)
- 음원: Internet Archive (PD/CC 녹음 위주), Musopen 관련 업로드, 기타 명확한 PD 소스
- 인물: 렛츠피플 (`pyw31337/people`) 에 Wikidata QID로 연동. 없는 인물은 수집 스크립트에서 추가 대상으로 표시하고, 렛츠피플 수집기를 통해 보강 가능하도록 구성

## 구조
```
index.html          홈
explore.html        탐색
player.html         재생기
work.html           작품 상세 (동적 또는 정적)
assets/app/         CSS/JS (렛츠아트 디자인 시스템 반영)
data/               카탈로그 JSON (works.json, composers.json 등)
scripts/            수집기 (Open Opus + IA 검색, 렛츠피플 연동 체크)
admin/              관리 화면
docs/               기획 문서
```

## 로컬 실행
```bash
python3 -m http.server 8000
# http://localhost:8000
```

GitHub Pages: Settings → Pages → main / root 로 설정하면 https://pyw31337.github.io/music/ 에서 서비스 가능

## 수집 및 확장
- `scripts/collect.py`: Open Opus에서 작품 수집 → IA에서 매칭 PD 녹음 찾기 → data/ 갱신
- 작곡가가 렛츠피플에 없으면 `people` 수집 대상 목록을 남거나 이슈로 알림
- 최대한 많은 음악과 정보를 목표로 하되, 저작권 확인을 우선

## 렛츠 허브 연동
`pyw31337/lets` 에 렛츠뮤직을 가족 서비스로 등록하세요.

이 레포는 초기 스켈레톤입니다. 데이터 수집과 UI를 이어서 확장해 주세요.
