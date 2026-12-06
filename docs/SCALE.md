# 렛츠뮤직 규모 제한

## 현실적인 상한
- **Open Opus 전체 덤프**: 약 25,000곡 (고전 음악 메타데이터 최대 공개 소스)
- 이중 **인기 + 추천 작품**만 추리리 수천 곡 수준
- **수십만 곡**은 단일 정적 JSON으로 GitHub Pages에 올리는 것이 비현실적
  - 파일 크기 제한, 브라우저 로딩 속도, 저장소 용량 문제

## 권장 아키텍처
1. 카탈로그를 작곡가별 / 시대별 샤드로 분할 (`data/works/bach.json` 등)
2. 프론트에서 검색 시 Open Opus API 직접 호출 (omnisearch)
3. 음원은 Internet Archive advancedsearch를 플레이어에서 동적으로 조회
4. 초기 로딩은 인기 작품만, 나머지는 사용자 검색으로 확장

## 수집 방법
```bash
python3 scripts/collect.py
```
실행 시 인기/추천 작품 수천 곡이 포함된 `data/catalog.json`이 생성됩니다.

GitHub Actions에서도 동일한 스크립트가 실행됩니다.
