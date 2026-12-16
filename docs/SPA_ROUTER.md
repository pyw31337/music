# 렛츠뮤직 SPA 라우터 · 자동 믹스 · 마이페이지 (2026-12-17)

## 끊기지 않는 재생 (assets/router.js)
- index·explore·genres·playlists·player·taste·stats·magazine·me 페이지는 같은 셸 HTML을 쓴다.
- 셸은 `<header>` + `<main id="lm-view">` + `<footer>` + `assets/core.js`(플레이어 싱글턴) + `assets/router.js`만 두고,
  화면 조각은 `views/<key>.html`, 화면 스크립트는 `assets/views/<key>.js`를 불러와 `<main>` 안만 바꾼다.
- 그래서 페이지를 옮겨도 `<audio>`(LM.player)와 하단 미니플레이어(`.miniplayer`)가 그대로 살아 있다.
- 각 화면 스크립트는 `new Function('LMS', code)`로 화면 전용 스코프로 실행한다.
  `LMS.onDoc/onWin/playerOn/authOn/useViz`로 등록한 이벤트·플레이어 리스너·시각화는 화면을 떠날 때 모두 해제되고,
  늦게 도착한 응답은 죽은 스코프(무해 프록시)라 옛 화면을 건드리지 않는다.
- 액자 모드(frame.html)는 전용 전체화면 화면이라 별도 문서로 남아 있다.

## 취향 메타데이터 (assets/core.js)
- `LM.loadAnalysis()`가 `data/analysis.json.gz`(장르 g·국가 co·언어 la·보컬 vo·BPM·음색 ti·악기 in·무드 mo·키워드 kw)를 읽는다.
- `LM.trackTags(t)`가 장르·시대·보컬·템포·비트(BPM)·언어·국가·음색·무드·악기·키워드·작곡가 태그를 만든다.
- 👍/👎 버튼을 누르는 순간(windows 캡처) 최신 태그로 `data-lets-tags`를 갱신하므로, lets-auth가 `/me/preferences`에
  세부 메타데이터 태그를 함께 저장한다. ♥ 좋아요(`/me/likes`)는 곡 자체를 보관하는 별도 기록이다.
- 👍/👎 새로 설정 → 지금 듣는 곡이면 바로 다음 곡(`LM.player.next()`), 이미 👎인 곡을 다시 눌러 해제할 때는 넘기지 않는다.
  대상 UI는 `[data-lm-skip]`로 표시된 플레이어 표면(메인 히어로·player.html·미니플레이어·ai.html now-playing).

## 자동 믹스 (메인 화면)
- `LM.buildMixes()`: 👍 취향 믹스(선호·비선호 분석 메타데이터 가중치)와 ♥ 좋아요 믹스(좋아요한 곡의 결) 각각
  전체 장르 통합 카드 + 최대 4개 장르별 카드를 만든다. 홈 `#mixRoot`에 렌더하고 카드 클릭 시 해당 ids로 재생한다.

## 마이페이지 (views/me.html · assets/views/me.js)
- 기존 lets-mypage.js 의존(빈 화면 원인: defer 순서)을 버리고 렛츠뮤직 전용 페이지로 대체.
- 탭: 👍👎 취향 내역(곡·태그·취향 프로필 가중치, 👍/👎/해제 즉시 수정) · ♥ 좋아요(빼기) · 최근 본.

## DJ LP 턴테이블 (LM.bindTurntable)
- 홈의 `.disc`에 포인터 캡처(터치 `touch-action:none`)로 atan2 각도 회전.
- 시계방향: 회전 속도 비례 `playbackRate` 가속 + 앞으로 탐색 / 반시계방향: `currentTime` 뒤로 되감기 스크럽 /
  누르고 있으면 일시정지, 놓으면 1.0x로 이어 재생.
