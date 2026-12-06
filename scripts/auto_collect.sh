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
python3 scripts/collect_large.py
# Keep historical mismatches out of music shelves without deleting source records.
python3 scripts/classify_legacy_content.py
# Draft only a small batch of Korean titles on-device. No audio or catalog is sent to a translation API.
python3 scripts/translate_titles_local.py
python3 scripts/validate_catalog.py
python3 scripts/build_observability.py

git add data/catalog.json.gz data/observability/latest.json
if ! git diff --cached --quiet; then
  git -c user.name="pyw31337 iMac collector" \
      -c user.email="pyw31337@users.noreply.github.com" \
      commit -m "Auto-collect: $(date +%Y-%m-%d)"
  git push origin main
else
  echo "No catalog changes to publish."
fi
