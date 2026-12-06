#!/usr/bin/env python3
"""Fail the publishing workflow on structurally invalid music catalog data."""

import json
import gzip
import argparse
import sys
from pathlib import Path

data_dir = Path(__file__).resolve().parents[1] / "data"
parser = argparse.ArgumentParser()
parser.add_argument("--compressed-only", action="store_true", help="validate the publish artifact without requiring the local raw catalog")
args = parser.parse_args()
catalog_path = Path(__import__("os").environ.get("LETS_MUSIC_SOURCE_CATALOG", data_dir / "catalog.json"))
compressed_path = data_dir / "catalog.json.gz"
try:
    if args.compressed_only:
        raw = gzip.decompress(compressed_path.read_bytes())
    else:
        raw = catalog_path.read_bytes()
    catalog = json.loads(raw)
except (OSError, json.JSONDecodeError, EOFError) as exc:
    print(f"Invalid catalog JSON: {exc}", file=sys.stderr)
    raise SystemExit(1)
except gzip.BadGzipFile as exc:
    print(f"Invalid compressed catalog: {exc}", file=sys.stderr)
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

if not args.compressed_only and compressed_path.exists():
    try:
        packed_catalog = json.loads(gzip.decompress(compressed_path.read_bytes()))
        if packed_catalog != catalog:
            raise SystemExit("Compressed public catalog does not match the local raw catalog")
    except (gzip.BadGzipFile, EOFError, json.JSONDecodeError) as exc:
        raise SystemExit(f"Invalid compressed public catalog: {exc}")
print(f"Catalog valid: {len(works):,} works, {len(raw) / 1024 / 1024:.2f} MiB JSON payload")
