#!/usr/bin/env python3
"""Fail the publishing workflow on structurally invalid music catalog data."""

import json
import sys
from pathlib import Path

catalog_path = Path(__file__).resolve().parents[1] / "data" / "catalog.json"
try:
    raw = catalog_path.read_bytes()
    catalog = json.loads(raw)
except (OSError, json.JSONDecodeError) as exc:
    print(f"Invalid catalog JSON: {exc}", file=sys.stderr)
    raise SystemExit(1)

works = catalog.get("works")
if not isinstance(works, list) or not works:
    raise SystemExit("Catalog must contain a non-empty works array")

ids = [work.get("id") for work in works if isinstance(work, dict)]
if len(ids) != len(works) or any(not item for item in ids):
    raise SystemExit("Every work must be an object with a non-empty id")
if len(ids) != len(set(ids)):
    raise SystemExit("Catalog contains duplicate work IDs")

for index, work in enumerate(works):
    if not isinstance(work.get("title"), str) or not work["title"].strip():
        raise SystemExit(f"Work {index} ({work['id']}) has no title")
    recordings = work.get("recordings", [])
    if not isinstance(recordings, list):
        raise SystemExit(f"Work {work['id']} recordings must be an array")
    for recording in recordings:
        if not isinstance(recording, dict) or not recording.get("identifier"):
            raise SystemExit(f"Work {work['id']} has a malformed recording")

if catalog.get("total_works") != len(works):
    raise SystemExit("total_works does not match works array length")

print(f"Catalog valid: {len(works):,} works, {len(raw) / 1024 / 1024:.2f} MiB")
