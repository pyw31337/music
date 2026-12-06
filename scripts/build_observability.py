#!/usr/bin/env python3
"""Publish aggregate, source-backed evidence for the local music pipeline."""

import gzip
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = Path(os.environ.get("LETS_MUSIC_SOURCE_CATALOG", ROOT / "data/catalog.json"))
PUBLIC = ROOT / "data/catalog.json.gz"
OUTPUT = ROOT / "data/observability/latest.json"


def main():
    raw_bytes = RAW.read_bytes()
    catalog = json.loads(raw_bytes)
    packed_bytes = PUBLIC.read_bytes()
    public_catalog = json.loads(gzip.decompress(packed_bytes))
    if catalog != public_catalog:
        raise SystemExit("External raw source and public compressed catalog differ")

    works = catalog.get("works")
    if not isinstance(works, list) or len(works) != catalog.get("total_works"):
        raise SystemExit("Catalog count contract failed")
    latest = catalog.get("last_collection") or {}
    maintenance = catalog.get("last_maintenance") or {}
    maintenance_is_newer = bool(
        maintenance.get("observed_at")
        and (not latest.get("observed_at") or maintenance["observed_at"] > latest["observed_at"])
    )
    event = maintenance if maintenance_is_newer else latest
    observed_at = event.get("observed_at") or catalog.get("updated")
    if not observed_at:
        raise SystemExit("Collection timestamp is missing")

    recording_count = sum(bool(work.get("recordings")) for work in works)
    issues = []
    for work in works:
        title = str(work.get("title") or "")
        if any(marker in title for marker in ("Ã", "Â", "�")):
            issues.append("legacy_mojibake_title")
    no_recording = len(works) - recording_count
    timestamp_id = observed_at.replace(":", "").replace("-", "")
    run_hash = hashlib.sha256(f"{observed_at}:{len(works)}".encode()).hexdigest()[:10]
    failures_value = latest.get("request_failures") if not maintenance_is_newer else None
    request_failures = int(failures_value) if failures_value is not None else None
    collect_status = "observed" if maintenance_is_newer else ("degraded" if request_failures and request_failures > 0 else "success")
    payload = {
        "schema_version": "1.0.0",
        "service": "music",
        "observed_at": observed_at,
        "run_id": f"music-{timestamp_id}-{run_hash}",
        "note": "Collected, analyzed, and quality-repaired locally on the iMac; only the compressed public catalog and aggregate telemetry are published. Raw catalog remains on the external LETS data volume.",
        "stages": {
            "collect": {
                "status": collect_status,
                "ok": 0 if maintenance_is_newer else int(latest.get("added", catalog.get("last_added", 0)) or 0),
                "fail": request_failures,
                "source_requests_succeeded": None if maintenance_is_newer else latest.get("request_successes"),
                "failed_sources": [] if maintenance_is_newer else latest.get("failed_sources") or [],
                "filtered_spoken_word": 0 if maintenance_is_newer else int(latest.get("filtered_spoken_word") or 0),
                "detail": "Quality-only maintenance; no external collection was performed." if maintenance_is_newer else None,
                "artifact": True,
            },
            "analyze": {"status": "success", "ok": len(works), "fail": 0},
            "quality": {
                "status": "success",
                "blocking_issue_count": 0,
                "quality_issue_count": len(issues) + no_recording,
                "legacy_warning_counts": {
                    "mojibake_titles": len(issues),
                    "metadata_only_works_without_recordings": no_recording,
                },
                "catalog_validation": "structural validation passed; warnings describe legacy metadata gaps",
                "artifact": True,
            },
            "publish": {"status": "prepared", "artifact": "data/catalog.json.gz"},
        },
        "counts": {
            "records": len(works),
            "increment": 0 if maintenance_is_newer else int(latest.get("added", catalog.get("last_added", 0)) or 0),
            "recordings": sum(len(work.get("recordings") or []) for work in works),
            "compressed_bytes": len(packed_bytes),
        },
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temp = OUTPUT.with_suffix(".json.tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temp, OUTPUT)
    print(f"Observability written: {payload['run_id']} ({len(works):,} records)")


if __name__ == "__main__":
    main()
