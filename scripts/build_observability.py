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
PLAYABLE = ROOT / "data/playable_catalog.json.gz"
PLAYABLE_STATE = ROOT / "data/playable_state.json"
OUTPUT = ROOT / "data/observability/latest.json"


def _legacy_stream_allowed(value):
    license_url = str(value or "").lower()
    return (
        "creativecommons.org/publicdomain/zero/" in license_url
        or "creativecommons.org/publicdomain/mark/" in license_url
        or "creativecommons.org/licenses/publicdomain/" in license_url
        or "creativecommons.org/licenses/by/" in license_url
        or "creativecommons.org/licenses/by-sa/" in license_url
    )


def _needs_rights_review(recording):
    rights = recording.get("rights") or {}
    if rights:
        return rights.get("status") == "needs_review" or rights.get("playback_mode") != "source_stream"
    return not _legacy_stream_allowed(recording.get("license", ""))


def main():
    packed_bytes = PUBLIC.read_bytes()
    public_catalog = json.loads(gzip.decompress(packed_bytes))
    if RAW.exists():
        raw_bytes = RAW.read_bytes()
        catalog = json.loads(raw_bytes)
        if catalog != public_catalog:
            raise SystemExit("External raw source and public compressed catalog differ")
    else:
        # 공개 압축본만 있는 환경(로컬 검증)에서는 공개본을 그대로 쓴다. iMac 수집은 RAW 가 있어 대조한다.
        catalog = public_catalog

    works = catalog.get("works")
    if not isinstance(works, list) or len(works) != catalog.get("total_works"):
        raise SystemExit("Catalog count contract failed")
    latest = catalog.get("last_collection") or {}
    maintenance_events = [catalog.get(key) or {} for key in (
        "last_maintenance", "last_content_audit", "last_rights_audit",
        "last_composer_credit_audit", "last_title_translation", "last_theme_analysis",
    )]
    maintenance_events = [item for item in maintenance_events if item.get("observed_at") or item.get("at")]
    maintenance = max(maintenance_events, key=lambda item: item.get("observed_at") or item.get("at"), default={})
    maintenance_at = maintenance.get("observed_at") or maintenance.get("at")
    maintenance_is_newer = bool(
        maintenance_at
        and (not latest.get("observed_at") or maintenance_at > latest["observed_at"])
    )
    event = maintenance if maintenance_is_newer else latest
    observed_at = event.get("observed_at") or event.get("at") or catalog.get("updated")
    if not observed_at:
        raise SystemExit("Collection timestamp is missing")

    recording_count = sum(bool(work.get("recordings")) for work in works)
    spoken_word_count = sum(work.get("content_type") == "spoken_word" for work in works)
    rights_review_count = sum(_needs_rights_review(recording)
                              for work in works for recording in (work.get("recordings") or []))
    unverified_creator_count = sum(bool(work.get("source_creator")) and not work.get("composer_verified", False) for work in works)
    translation_draft_count = sum((work.get("translation") or {}).get("status") == "machine_draft" for work in works)
    issues = []
    for work in works:
        title = str(work.get("title") or "")
        if any(marker in title for marker in ("Ã", "Â", "�")):
            issues.append("legacy_mojibake_title")
    no_recording = len(works) - recording_count

    # 본서비스(재생 카탈로그) 수치 — 헤더·허브가 실제 곡 수와 매일 증분을 보도록 이 값을 기록한다.
    playable = json.loads(gzip.decompress(PLAYABLE.read_bytes()))
    pmeta = playable.get("meta") or {}
    tracks = playable.get("tracks") or []
    playable_total = int(pmeta.get("total") or len(tracks))
    if pmeta.get("total") is not None and int(pmeta["total"]) != len(tracks):
        raise SystemExit("Playable catalog count contract failed")
    state_runs = []
    if PLAYABLE_STATE.exists():
        state_runs = json.loads(PLAYABLE_STATE.read_text(encoding="utf-8")).get("runs") or []
    # 수집 직후 합치기(--skip-collect) 회차가 added 0 으로 한 번 더 기록되므로 신규가 있는 마지막 수집 회차를 쓴다.
    last_added_run = next((r for r in reversed(state_runs) if int(r.get("added") or 0) > 0),
                          state_runs[-1] if state_runs else {})
    playable_increment = int(last_added_run.get("added") or 0)
    playable_updated = pmeta.get("updated")
    try:
        _p, _o = (datetime.fromisoformat(str(playable_updated).replace("Z", "+00:00")) if playable_updated else None,
                  datetime.fromisoformat(str(observed_at).replace("Z", "+00:00")) if observed_at else None)
        if _p and (_o is None or _p > _o):
            observed_at = playable_updated
    except ValueError:
        if playable_updated and (not observed_at or playable_updated > observed_at):
            observed_at = playable_updated
    timestamp_id = observed_at.replace(":", "").replace("-", "")
    run_hash = hashlib.sha256(f"{observed_at}:{playable_total}".encode()).hexdigest()[:10]
    failures_value = latest.get("request_failures") if not maintenance_is_newer else None
    request_failures = int(failures_value) if failures_value is not None else None
    collect_status = "observed" if maintenance_is_newer else ("degraded" if request_failures and request_failures > 0 else "success")
    if playable_increment > 0:
        collect_status = "success"
    quality_issue_count = len(issues) + no_recording + rights_review_count + spoken_word_count + unverified_creator_count
    payload = {
        "schema_version": "1.0.0",
        "service": "music",
        "observed_at": observed_at,
        "run_id": f"music-{timestamp_id}-{run_hash}",
        "note": "Collected and quality-reviewed locally on the iMac; only the compressed public catalog and aggregate telemetry are published. Raw catalog remains on the external LETS data volume.",
        "stages": {
            "collect": {
                "status": collect_status,
                "ok": playable_increment,
                "fail": request_failures,
                "source_requests_succeeded": None if maintenance_is_newer else latest.get("request_successes"),
                "failed_sources": [] if maintenance_is_newer else latest.get("failed_sources") or [],
                "filtered_spoken_word": 0 if maintenance_is_newer else int(latest.get("filtered_spoken_word") or 0),
                "detail": f"재생 카탈로그 수집 — 신규 {playable_increment:,}곡 (총 {playable_total:,}곡)"
                          + (" · 콘텐츠·권리 품질 유지보수" if maintenance_is_newer else ""),
                "artifact": True,
            },
            "analyze": {"status": "success", "ok": playable_total, "fail": 0},
            "quality": {
                "blocking_issue_count": 0,
                "quality_issue_count": quality_issue_count,
                "status": "degraded" if quality_issue_count else "success",
                "legacy_warning_counts": {
                    "mojibake_titles": len(issues),
                    "metadata_only_works_without_recordings": no_recording,
                    "recordings_needing_rights_review": rights_review_count,
                    "spoken_word_hidden_from_music_shelves": spoken_word_count,
                    "unverified_creator_credits": unverified_creator_count,
                    "machine_translation_drafts": translation_draft_count,
                },
                "catalog_validation": "structural validation passed; quality warnings describe rights and metadata review queues",
                "artifact": True,
            },
            "publish": {"status": "prepared", "artifact": "data/catalog.json.gz"},
        },
        "counts": {
            "records": playable_total,
            "increment": playable_increment,
            "recordings": sum(len(work.get("recordings") or []) for work in works),
            "compressed_bytes": len(packed_bytes),
            "playable_tracks": len(tracks),
            "playable_catalog_bytes": PLAYABLE.stat().st_size,
            "legacy_records": len(works),
        },
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temp = OUTPUT.with_suffix(".json.tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temp, OUTPUT)
    print(f"Observability written: {payload['run_id']} ({playable_total:,} playable tracks)")


if __name__ == "__main__":
    main()
