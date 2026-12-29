#!/bin/bash
# Run the authoritative collection on the iMac, keep the raw catalog on the external volume,
# and publish only the gzip payload used by the static site.

set -euo pipefail

REPO="${LETS_MUSIC_REPO:-$(cd "$(dirname "$0")/.." && pwd)}"
VAULT="${LETS_MUSIC_VAULT:-/Volumes/LETS-Developer/LETS_DATA_VAULT/music}"
RAW_CATALOG="${LETS_MUSIC_RAW_CATALOG:-$VAULT/catalog.json}"
OPS_RUNTIME="${LETS_OPS_RUNTIME:-${TMPDIR:-/tmp}/music-ops}"
LOCK_DIR="$OPS_RUNTIME/.music-collector.lock"

if [[ ! -d "$VAULT" || ! -f "$RAW_CATALOG" ]]; then
  echo "External LETS data volume or raw catalog is unavailable; skipping legacy steps, playable collection continues."
  : # do not stop playable collection when the external vault is missing
fi

mkdir -p "$OPS_RUNTIME"
if [[ "${LETS_MUSIC_REEXEC:-}" == "1" ]]; then
  # pull 로 이 스크립트가 바뀌어 새 파일로 exec 한 경우 — 같은 PID 가 락을 그대로 잡고 있다.
  printf '%s\n' "$$" > "$LOCK_DIR/pid"
else
  if ! mkdir "$LOCK_DIR" 2>/dev/null; then
    old_pid=""
    [[ -f "$LOCK_DIR/pid" ]] && old_pid="$(cat "$LOCK_DIR/pid")"
    if [[ "$old_pid" =~ ^[0-9]+$ ]] && kill -0 "$old_pid" 2>/dev/null; then
      echo "Another music collection is already running; skipping."
      exit 0
    fi
    rm -f "$LOCK_DIR/pid"
    rmdir "$LOCK_DIR" 2>/dev/null || exit 0
    mkdir "$LOCK_DIR"
  fi
  printf '%s\n' "$$" > "$LOCK_DIR/pid"
fi
trap 'rm -f "$LOCK_DIR/pid"; rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT
trap 'exit 130' INT TERM

cd "$REPO"
if [[ "$(git branch --show-current)" != "main" ]]; then
  echo "Expected the music checkout to be on main; refusing to publish from another branch."
  exit 1
fi
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Music checkout has local changes; refusing to overwrite or publish them."
  exit 1
fi

HEAD_BEFORE_PULL="$(git rev-parse HEAD)"
git pull --rebase origin main
# bash 는 실행 중인 스크립트 파일을 조금씩 읽어 나간다. pull 이 이 파일 자체를 바꾸면 읽는 위치가 어긋나
# 새로 들어온 단계를 통째로 건너뛴다(2026-12-19: collect_lyrics·build_search_index 단계를 건너뛰어 수집 커밋에
# search-index.json 이 빠지고 25,813곡 색인이 27,307곡 카탈로그와 어긋났다). 바뀌었으면 새 파일로 다시 실행한다.
if [[ "${LETS_MUSIC_REEXEC:-}" != "1" && "$(git rev-parse HEAD)" != "$HEAD_BEFORE_PULL" ]]; then
  echo "auto_collect.sh: pull 로 수집 스크립트가 갱신되어 새 파일로 다시 시작합니다 ($HEAD_BEFORE_PULL -> $(git rev-parse HEAD))"
  export LETS_MUSIC_REEXEC=1
  exec bash "$0" "$@"
fi

# ---- 안전장치
# 곁가지 단계는 실패해도 나머지를 계속하되, 이름을 적어 두었다가 끝에서 실행을 '실패'로 남긴다(조용히 넘어가지 않게).
FAILED=""
step() {
  local name="$1"; shift
  "$@" && return 0
  local code=$?
  echo "::error::$name 단계가 실패했습니다 (종료 코드 $code)"
  FAILED="${FAILED:+$FAILED, }$name"
  return 0
}
report() {   # Actions 실행 화면 맨 위에 보이는 요약
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then printf '%s\n\n' "$1" >> "$GITHUB_STEP_SUMMARY"; fi
}
# 올리지 못한 결과는 살펴볼 수 있게 옆에 두고, 수집이 쓰는 파일만 직전 공개본으로 되돌린다.
# 되돌리지 않으면 아이맥 작업 폴더가 지저분한 채로 남아 다음 날부터 수집이 아예 시작되지 않는다.
OUTPUTS="data search-index.json assets/covers/pool"
roll_back() {
  rm -rf "$OPS_RUNTIME/blocked"; mkdir -p "$OPS_RUNTIME/blocked"
  cp data/playable_catalog.json.gz data/home.json "$OPS_RUNTIME/blocked/" 2>/dev/null || true
  git reset -q HEAD -- $OUTPUTS
  git checkout -q HEAD -- $OUTPUTS
  git clean -fdq -- $OUTPUTS
}
PUBLISHING=0
on_exit() {
  local code=$?
  if [[ "$code" != "0" && "$PUBLISHING" == "0" ]]; then
    echo "::error::수집을 올리지 않았습니다. 사이트는 직전 상태를 그대로 보여 줍니다."
    report "### 수집을 올리지 않았습니다. 사이트는 직전 상태 그대로입니다. 까닭은 아래 오류 표시와 실행 기록에 있습니다."
    roll_back || true
  fi
  rm -f "$LOCK_DIR/pid"; rmdir "$LOCK_DIR" 2>/dev/null || true
}
trap on_exit EXIT

if [[ -f "$RAW_CATALOG" ]]; then export LETS_MUSIC_SOURCE_CATALOG="$RAW_CATALOG"; fi

# 1) 기존 원장(legacy) 쪽 유지보수
if [[ -f "$RAW_CATALOG" ]]; then python3 scripts/collect_large.py; python3 scripts/classify_legacy_content.py; python3 scripts/translate_titles_local.py; fi
: # legacy classify runs below only when the raw catalog exists
: # legacy translate runs below only when the raw catalog exists

# 1-1) 신고로 내린 곡 목록 — 완전히 내린 곡은 아래 단계에서 카탈로그에서 빠진다(실패하면 직전 목록 유지)
step "신고 목록" python3 scripts/sync_takedowns.py

# 2) 본서비스 카탈로그 — 재생 검증된 곡만 (초기 백필 이후에는 신규분만)
#    LETS_MUSIC_BACKFILL_PAGES 를 주면 그만큼 깊게(백필), 없으면 기본 증분 페이지 수
if [[ -n "${LETS_MUSIC_BACKFILL_PAGES:-}" ]]; then
  python3 scripts/build_playable.py --pages "$LETS_MUSIC_BACKFILL_PAGES"
else
  python3 scripts/build_playable.py
fi

# 2-1) 현대음악·국내 앨범 — 로열티프리 라이브러리와 한국 아티스트(CC0/CC BY)
step "현대음악 수집" python3 scripts/collect_modern.py

# 2-2) 국내 전통음악 — 국립국악원 국악디지털음원(공공누리 제1유형)
#      목록은 주 1회만 새로 받고, 매일은 저장된 목록에서 재생 확인만 다시 한다
step "국악 수집" python3 scripts/collect_gugak.py

# 2-3) 외부 CC0 AI 음원 — 새 컬렉션·새 파일만 확인하고 재생을 검증한다
#      (Open Lo-Fi 166곡 + Internet Archive의 CC0 AI 컬렉션, 기존 장르·취향에 그대로 합침)
step "AI 음원 수집" python3 scripts/collect_ai_music.py

# 2-3a) 더 넓은 장르 — Jamendo·넷레이블·Free Music Archive 보관본과 음악가 공식 사이트에서 장르마다 조금씩 늘린다
#       (적게 모인 장르부터, 새 곡은 data/open_batch.json.gz 에 쌓였다가 다음 단계에서 합쳐진다)
step "넓은 장르 수집" python3 scripts/collect_open_music.py --per "${LETS_MUSIC_OPEN_PER:-24}" --budget "${LETS_MUSIC_OPEN_BUDGET:-1500}"

# 2-4) 보조 카탈로그를 본 카탈로그에 합치고 메타·featured 재계산 (수집 없이)
python3 scripts/build_playable.py --skip-collect \
        --merge data/modern_catalog.json.gz,data/gugak_catalog.json.gz,data/ai_catalog.json.gz,data/open_batch.json.gz

# 3) 오래된 곡 순환 점검 — 링크가 죽었으면 복구하고 크레딧을 다시 계산
step "오래된 곡 점검" python3 scripts/recredit.py --limit 400

# 4) 그림은 렛츠아트가 SSOT — 공개 피드만 동기화한다
step "그림 목록" python3 scripts/sync_art_feed.py
# 곡 표지로 쓸 그림·사진 풀(이용 조건을 알 수 있는 항목만) — 실패해도 이전 풀이 남는다
step "표지 풀" python3 scripts/build_cover_pool.py

# 5) 해설이 붙은 곡 유지·갱신
step "해설 곡" python3 scripts/make_curation.py

# 5-1) 읽을거리: 원고 30편의 곡 링크를 현재 카탈로그 기준으로 다시 연결하고,
#      하루 한 편 카탈로그 실측 기반 자동 글을 data/magazine_auto.json 에 쌓는다(scripts/magazine_auto.py)
step "읽을거리" python3 scripts/author_magazine.py

# 5-2) 곡마다 장르·국가·언어·보컬·비트·음색·악기·키워드 분석 (취향 분석·추천의 바탕)
#      새로 들어온 곡도 이 단계에서 자동으로 분석된다. 결과는 data/analysis.json.gz data/lyrics.json.gz data/lyrics-state.json.
# 5-2a) 비트 실측: 하루 400곡씩 쌓는다(실패해도 수집은 계속). 실측 못 한 곡은 BPM 을 비운다.
step "비트 실측" python3 scripts/measure_bpm.py --limit 400 --budget 1200
python3 scripts/analyze_tracks.py

step "가사" python3 scripts/collect_lyrics.py
python3 scripts/validate_catalog.py --compressed-only
python3 scripts/build_observability.py

# 6) 공용 헤더 검색 색인 — 오늘 날짜(KST)와 실제 곡 수(meta.total)로 재생성
#    (iMac 수집에서 외부 lets 경로 없이 돈다. 실패해도 그날 수집·커밋은 계속)
step "검색 색인" python3 scripts/build_search_index.py

# 7) 홈 화면 데이터(앨범·연도·표지)와 새로 들어온 곡 묶음(data/new.json, 신곡 알림이 읽는다)
#    직전 커밋의 카탈로그와 비교하므로 반드시 커밋 전에 돌린다. 실패하면 직전 결과가 남는다.
step "홈 화면" python3 scripts/build_home.py
mkdir -p assets/covers/pool

# 7-1) 아티스트 색인 — artist.html?a=<slug> 가 이름·곡 수를 먼저 보여 주는 데 쓴다
#      (곡 목록은 화면이 카탈로그에서 바로 찾으므로 색인에는 이름·곡 수·대표 장르만)
step "아티스트 색인" python3 scripts/build_artists.py

# 8) 올리기 전 확인 — 곡이 뭉텅이로 사라졌거나 파일이 깨졌으면 여기서 멈춘다(위 on_exit 가 되돌린다)
python3 scripts/collect_guard.py

git add data/home.json data/home_covers.json data/new.json assets/covers/pool || true
git add data/catalog.json.gz data/observability/latest.json search-index.json \
        data/playable_catalog.json.gz data/featured.json data/curation.json \
        data/playable_state.json data/recredit_state.json data/art_feed.json data/cover_pool.json data/cover_pool_dims.json data/cover_pool_boxes.json \
        data/modern_catalog.json.gz data/gugak_catalog.json.gz data/magazine.json data/magazine_auto.json \
        data/analysis.json.gz data/lyrics.json.gz data/lyrics-state.json data/analysis_summary.json \
        data/ai_catalog.json.gz data/ai_sources.json data/ai_state.json data/bpm_measured.json data/takedowns.json \
        data/open_batch.json.gz data/open_state.json data/artists_index.json
if ! git diff --cached --quiet; then
  git -c user.name="pyw31337 iMac collector" \
      -c user.email="pyw31337@users.noreply.github.com" \
      commit -m "Auto-collect: $(date +%Y-%m-%d)"
  PUBLISHING=1
  # 수집이 한 시간 넘게 걸리는 사이 main 이 앞서 나가면 push 가 'fetch first' 로 거부되어
  # 그날 수집분이 통째로 버려진다(2026-12-14: 수집 중 PR #26 이 들어와 같은 위험이 생김).
  # 재기반 후 최대 5회까지 다시 밀고, 끝까지 안 되면 그날 실행을 실패로 남긴다.
  # 러너에는 git 사용자 정보가 없어 `pull --rebase` 가 'empty ident name' 으로 죽어 재시도가 전부 헛돌았다(2026-12-22).
  export GIT_COMMITTER_NAME="pyw31337 iMac collector" GIT_COMMITTER_EMAIL="pyw31337@users.noreply.github.com"
  export GIT_AUTHOR_NAME="$GIT_COMMITTER_NAME" GIT_AUTHOR_EMAIL="$GIT_COMMITTER_EMAIL"
  pushed=0
  for i in 1 2 3 4 5; do
    if git push origin main; then pushed=1; break; fi
    echo "push 거부 ($i/5) — 원격이 앞서 있어 재기반 후 재시도"
    if ! git pull --rebase origin main; then
      git rebase --abort 2>/dev/null || true
      git pull --rebase -X theirs origin main || { git rebase --abort 2>/dev/null || true; }
    fi
    sleep $((i * 4))
  done
  if [ "$pushed" != "1" ]; then
    echo "::error::push 5회 모두 실패 — 수집 결과가 반영되지 않았습니다"
    report "### 수집은 했지만 저장소에 올리지 못했습니다. 다음 실행에서 다시 받습니다."
    exit 1
  fi
else
  PUBLISHING=1
  echo "No catalog changes to publish."
fi

if [[ -n "$FAILED" ]]; then
  echo "::error::수집 결과는 올렸지만 실패한 단계가 있습니다: $FAILED"
  report "### 수집 결과는 올렸습니다. 다만 실패한 단계가 있습니다: $FAILED"
  exit 1
fi
report "### 수집을 정상으로 마쳤습니다."
