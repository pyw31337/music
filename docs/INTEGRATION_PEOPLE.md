# 렛츠피플 연동 가이드

## 연동 방식
- 작곡가/작사가는 Wikidata QID를 기준으로 한다.
- 링크: `https://pyw31337.github.io/people/person.html?id=wd-{QID}`
- 렛츠피플이 `wd-Q...` ID를 사용하므로 일치시키면 자동 연결.

## 없는 인물 처리
1. 수집 시 `check_people(qid)` 실행
2. 없으면 `data/missing_people.json` 또는 catalog의 `missing_people` 배열에 기록
3. 렛츠피플 수집기(`people` 레포의 scripts) 또는 워크플로우에서 해당 인물을 추가 수집할 수 있도록 알림 이슈 생성 권장
4. 렛츠피플에 추가되면 다음 수집 시 자동으로 `in_people: true`로 변경

## 구현 힌트
- people 레포에 "음악 인물" 태그를 두고, music에서 미싱 리스트를 읽어 수집 큐에 넣는 스크립트를 추가하면 자동화 가능
- 현재 people은 Wikidata 기반 수집이므로, 음악 작곡가는 대부분 이미 있거나 쉽게 추가 가능

이 문서는 초기 기획입니다. 실제 구현 시 업데이트하세요.
