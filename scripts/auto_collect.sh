#!/bin/bash
# 렛츠뮤직 누적 수집 자동화 스크립트
# 사용법: ./scripts/auto_collect.sh

set -e
cd "$(dirname "$0")/.."

echo "=== 미커밋 변경사항 임시 저장 ==="
git stash push -u -m "auto-collect-temp" || true

echo "=== git pull (rebase) ==="
git pull --rebase || git pull

echo "=== stash 복원 ==="
git stash pop || true

echo "=== 수집 실행 ==="
python3 scripts/collect_large.py

echo "=== 변경사항 확인 ==="
if git diff --quiet data/catalog.json; then
  echo "새로운 데이터가 없습니다."
  exit 0
fi

echo "=== 커밋 & 푸시 ==="
git add data/catalog.json
git commit -m "Auto-collect: $(date +%Y-%m-%d\ %H:%M)"
git push

echo "=== 완료 ==="
