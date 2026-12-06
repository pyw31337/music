#!/usr/bin/env python3
"""Build the compact public Pages payload from the local authoritative catalog."""

import gzip
import json
import os
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
SOURCE = Path(os.environ.get("LETS_MUSIC_SOURCE_CATALOG", REPO / "data" / "catalog.json"))
OUTPUT = REPO / "data" / "catalog.json.gz"

def package_catalog(source: Path = SOURCE, output: Path = OUTPUT) -> int:
    catalog = json.loads(source.read_text(encoding="utf-8"))
    payload = gzip.compress(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).encode("utf-8"), mtime=0)
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(".gz.tmp")
    temporary.write_bytes(payload)
    os.replace(temporary, output)
    print(f"Packed {source} ({source.stat().st_size:,} bytes) -> {output} ({len(payload):,} bytes)")
    return len(payload)


if __name__ == "__main__":
    package_catalog()
