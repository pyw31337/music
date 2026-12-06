#!/bin/bash
# Run the authoritative collection on the iMac, keep the raw catalog on the external volume,
# and publish only the gzip payload used by the static site.

set -euo pipefail

REPO="/Users/pyw31337/Developer/music"
VAULT="/Volumes/LETS-Developer/LETS_DATA_VAULT/music"
RAW_CATALOG="$VAULT/catalog.json"
OPS_RUNTIME="/Users/pyw31337/Developer/ops/runtime"
LOCK_DIR="$OPS_RUNTIME/.music-collector.lock"

if [[ ! -d "$VAULT" || ! -f "$RAW_CATALOG" ]]; then
  echo "External LETS data volume or raw catalog is unavailable; skipping collection."
  exit 0
fi

mkdir -p "$OPS_RUNTIME"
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
trap 'rm -f "$LOCK_DIR/pid"; rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT INT TERM

cd "$REPO"
if [[ "$(git branch --show-current)" != "main" ]]; then
  echo "Expected the music checkout to be on main; refusing to publish from another branch."
  exit 1
fi
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Music checkout has local changes; refusing to overwrite or publish them."
  exit 1
fi

git pull --rebase origin main
export LETS_MUSIC_SOURCE_CATALOG="$RAW_CATALOG"

# 1) 기존 원장(legacy) 쪽 유지보수
python3 scripts/collect_large.py
python3 scripts/classify_legacy_content.py
python3 scripts/translate_titles_local.py

# 2) 본서비스 카탈로그 — 재생 검증된 곡만 (초기 백필 이후에는 신규분만)
#    LETS_MUSIC_BACKFILL_PAGES 를 주면 그만큼 깊게(백필), 없으면 기본 증분 페이지 수
if [[ -n "${LETS_MUSIC_BACKFILL_PAGES:-}" ]]; then
  python3 scripts/build_playable.py --pages "$LETS_MUSIC_BACKFILL_PAGES"
else
  python3 scripts/build_playable.py
fi

# 3) 오래된 곡 순환 점검 — 링크가 죽었으면 복구하고 크레딧을 다시 계산
python3 scripts/recredit.py --limit 400 || true

# 4) 그림은 렛츠아트가 SSOT — 공개 피드만 동기화한다
python3 scripts/sync_art_feed.py || true

# 5) 해설이 붙은 곡 유지·갱신
python3 scripts/make_curation.py || true

python3 scripts/validate_catalog.py
python3 scripts/build_observability.py

git add data/catalog.json.gz data/observability/latest.json \
        data/playable_catalog.json.gz data/featured.json data/curation.json \
        data/playable_state.json data/recredit_state.json data/art_feed.json
if ! git diff --cached --quiet; then
  git -c user.name="pyw31337 iMac collector" \
      -c user.email="pyw31337@users.noreply.github.com" \
      commit -m "Auto-collect: $(date +%Y-%m-%d)"
  git push origin main
else
  echo "No catalog changes to publish."
fi
