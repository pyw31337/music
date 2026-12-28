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

## 구현 (2026-12-28)
- `assets/ui6.js`의 `U.whoLink`/`U.composerLink`/`U.artistLink`/`U.albumLink`/`U.peopleName`이 곡 줄·카드·앨범·재생 화면의 아티스트/작곡가 이름을 렛츠피플로 연결한다.
- ID 우선: 트랙의 `artist_qid`/`composer_qid`(또는 `*_people_id`, 아티스트는 `wikidata_qid`/`qid`/`people_id`도)가 있고 렛츠피플 프로필 색인(`data/profiles/…`, 별칭 포함)에 실재함이 확인될 때만 `person.html?id=wd-{QID}` 상세로 간다. 형식이 틀리거나 확인되지 않은 ID는 이름으로 추측하지 않고 무링크다.
- 이름만 있을 때: 렛츠피플 정확 이름 색인(`data/search/exact/…`)에서 표시 이름과 원본 이름(작곡가는 한글·원문 모두)을 조회해, 서로 다른 인물이 정확히 1명이면 상세, 2명 이상(동명이인)이면 `people.html?q={이름}` 검색, 0명이면 무링크다.
- 판정은 비동기라 이름은 먼저 그대로 보이고, 확인된 경우에만 링크로 바뀐다. 색인을 못 읽으면 무링크다.
- 판정 규칙 테스트: `node --test tests/people_link.test.mjs`
