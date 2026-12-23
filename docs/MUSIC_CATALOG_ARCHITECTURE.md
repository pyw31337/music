# 렛츠뮤직 콘텐츠·권리·연동 운영 설계

## 서비스 목표와 현재 범위

렛츠뮤직은 곡 파일을 한데 복제하는 서비스가 아니라, 검증된 녹음에 작품·앨범·인물·권리 정보를 붙여 찾고 재생하는 음악 카탈로그로 운영한다. 사이트는 현재 권리가 확인된 원본 제공처에서 재생하고, 다른 상용 음악 서비스는 각 서비스의 검색 화면으로 연결한다. 대규모 상용 음원 스트리밍은 레이블·유통사·권리자와 별도의 계약이 생기기 전까지 이 범위에 포함되지 않는다.

## 원장 구조

- 외장 볼륨의 `LETS_DATA_VAULT/music/catalog.json`이 권위 원장이다. 번역 원문 백업, 자동 분류 내역, 권리 검토 대기열도 같은 볼륨의 `quality/`에 둔다.
- GitHub Pages에는 gzip 카탈로그만 올린다. 오디오를 내려받거나 외부 서비스에 다시 올리지 않는다.
- 작품 제목은 `title_original`, `title_ko`, `title_en`을 분리한다. 화면에서는 한국어가 있을 때 한국어를 우선 표시하고 원제를 작은 글씨로 함께 보여 준다.
- 사람·앨범·녹음은 작품과 분리된 근거가 있는 필드로 관리한다. `composer`, `lyricist`, `performer`, `conductor`, `ensemble`, `album`, `track_number`, `duration_ms`, `work_id`, `release_id`, `wikidata_qid`, `musicbrainz_id`를 사용한다. 원본 제공처의 `creator`는 작곡가가 확인되기 전 `source_creator`에 둔다.
- 번역은 `translation.status=machine_draft`로 기록한다. 원문·모델·시각·검수 여부를 보존하며, 기계 번역 초안은 검수된 표현으로 취급하지 않는다. 가사 원문이나 가사 번역은 권리와 출처가 별도로 확인되기 전 수집하지 않는다.
- 각 녹음에는 `rights.status`, `category`, `license_url`, `source_page`, `playback_mode`, `audio_mirrored`, `attribution_required`를 붙인다. 메타데이터에 선언된 라이선스는 권리자 확인을 대신하지 않는다.

## 음원 및 메타데이터 출처

| 출처 | 사용 목적 | 운영 조건 |
| --- | --- | --- |
| Internet Archive | 퍼블릭 도메인·명시적 CC 녹음 검색과 원본 스트리밍 | 신규 자동 수집은 PD, CC0, CC BY, CC BY-SA를 기본으로 하고, NC·ND는 비상업 전용 소스와 `data/license_policy.json` 스위치로만 받는다. 라이선스 누락은 원본 페이지 링크와 검토 대기 상태만 제공한다. 항목 메타데이터의 license URL도 제공자가 입력한 값이므로 상세 페이지를 확인한다. |
| Open Opus | 클래식 작품·작곡가 메타데이터 | API 프로젝트는 데이터를 public domain으로 안내한다. 현재 메타데이터 전용. 녹음 파일 제공자로 간주하지 않는다. |
| Wikidata | 작곡가·연주자 QID, 한국어 라벨, 작품 관계 | 구조화 데이터는 CC0다. 한국어 label을 쓰되 QID 이름 일치가 확인된 레코드만 자동 연결한다. Wikidata는 음원 공급원이 아니다. |
| MusicBrainz | 앨범·발매·트랙·인물 관계 식별 | core data는 CC0, supplementary data는 CC BY-NC-SA 3.0이다. core와 부가 필드를 분리할 수 있을 때만 검토한다. API는 초당 평균 1건 제한과 분산된 요청을 지킨다. |
| Open Music Archive | 오래된 녹음의 탐색 후보 | 사이트가 표시하는 Public Domain 또는 CC BY-SA 조건을 파일별로 읽고 출처 페이지를 보존한다. 초기에는 수동 큐레이션 후보로 둔다. |
| Free Music Archive | 독립 음악 발굴 후보 | 트랙·앨범마다 라이선스가 달라 파일별 조건과 크레딧을 확인한다. 현재 수집 파이프라인에 자동 연결하지 않으며 사이트 약관과 개발자 API 현황을 확인한 뒤 진행한다. |
| Spotify·YouTube Music·Melon·Bugs | 이용자의 외부 검색 및 재생 | 제목·인물 검색 링크만 만든다. 크롤링·음원 추출·다운로드·캐시는 하지 않는다. YouTube 콘텐츠는 API로 복사/저장하거나 오디오만 분리할 수 없다. |

근거 문서: [Wikidata CC0 라이선스](https://www.wikidata.org/wiki/Wikidata:Licensing), [MusicBrainz 데이터 라이선스](https://musicbrainz.org/doc/About/Data_License), [MusicBrainz 요청 제한](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting), [Internet Archive licenseurl 필드](https://internetarchive.readthedocs.io/en/stable/metadata.html), [Wikimedia Commons 파일별 재사용 조건](https://commons.wikimedia.org/wiki/Commons:Reuse), [YouTube 개발자 정책](https://developers.google.com/youtube/terms/developer-policies), [Free Music Archive 트랙별 라이선스 안내](https://freemusicarchive.org/terms_of_use), [Open Opus API 저장소의 데이터 라이선스 안내](https://github.com/openopus-org/openopus_api).

## 매일 실행 흐름

1. LaunchAgent가 외장 원본을 확인하고 단일 잠금으로 겹침을 막는다.
2. Internet Archive와 Open Opus에서 신규 항목을 제한된 양만 가져온다. 음원 파일은 받지 않는다.
3. 인터뷰·뉴스·강연 등 명백한 말소리 항목을 `spoken_word`로 표시한다. 원본은 삭제하지 않고 서비스 음악 목록에서만 숨긴다.
4. 과거 Internet Archive `creator`를 검증되지 않은 작곡가로 표시하고 `source_creator`로 이동한다. Open Opus처럼 별도 작품 크레딧이 확인된 작곡가 필드는 유지한다.
5. 녹음 라이선스를 구조화한다. 허용 목록에 없는 오디오는 자체 플레이어에서 막고 원본 상세 페이지로 연결한다.
6. 로컬 Ollama가 번역이 없는 제목을 하루 최대 15개씩 초안 번역한다. 네트워크 번역 API를 호출하지 않으며, 번역 전 원문은 외장 볼륨에 JSONL로 백업한다.
7. 원본 원장을 검증하고 gzip 배포본을 만든 뒤 해당 압축 파일과 집계 상태만 GitHub에 보낸다. GitHub Actions는 구조 검증·배포를 맡고 원본 수집은 하지 않는다.

## 브라우저 데이터와 상호 연동

- 사용자 플레이리스트는 현재 브라우저의 `localStorage`에 저장한다. 계정 동기화는 아직 없다. 저장되는 것은 곡 ID뿐이고 음원은 저장하지 않는다.
- 렛츠피플과는 작곡가·연주자 Wikidata QID를 공통 키로 연결한다. 자동 추정 이름은 직접 사람 페이지로 연결하지 않고 후보 검수 뒤 QID를 확정한다.
- 컬처플로우 공연과 연결할 때는 작곡가·연주자 QID와 문화 일정의 참여자 ID를 매칭한다. 렛츠아트 연계는 작품 테마·시대·인물 태그로만 연결하고, 권리 확인 전 커버 이미지를 복제하지 않는다.
- 앨범·트랙·인물은 렛츠뮤직의 음악 원장을 기준으로 제공한다. 다른 서비스는 식별자를 사용하고, 음악 원본을 복제하지 않는다.

## 아직 구현되지 않은 후속 단계

1. Wikidata QID 후보·한국어 라벨 수집 및 중복 이름 검수 큐.
2. 승인된 QID를 렛츠피플 `person.html?id=wd-{QID}` 페이지와 연결하고 누락 인물을 양방향 수집 큐로 전달.
3. MusicBrainz core 필드와 Open Music Archive의 라이선스 기반 수집기. API 호출 규칙과 필드별 라이선스 격리를 먼저 구현.
4. `duration_ms`, 개별 트랙 배열, 앨범 발매·레이블·녹음 세션·악기 데이터를 원본 근거와 함께 확장.
5. 여러 기기 동기화, 플레이리스트 계정, 추천은 인증과 저장소를 결정한 뒤 별도 단계로 진행.
6. 오래된 자동 분류·권리 검토 대기열을 순차 검수한다. 자동 분류는 곡을 삭제하지 않고 검수 상태를 노출한다.

독립 아티스트의 수록곡을 더 넓게 재생하려면 데이터 수집보다 권리자 동의와 명시적 라이선스가 먼저 필요하다. 퍼블릭 도메인 작곡물도 최신 음반의 연주·편곡·녹음은 별도의 저작물이므로 녹음별 권리를 분리해 관리한다.
