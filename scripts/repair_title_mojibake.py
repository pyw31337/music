#!/usr/bin/env python3
"""Repair only reversible title-encoding damage in the external raw catalog."""

import argparse
import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from collect_large import CATALOG, PUBLIC_CATALOG, repair_mojibake_text
from package_catalog import package_catalog

DEFAULT_BACKUP = Path("/Volumes/LETS-Developer/LETS_DATA_VAULT/music/quality/title-encoding-originals.json")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="write changes to the external authoritative catalog")
    parser.add_argument("--backup", type=Path, default=DEFAULT_BACKUP)
    args = parser.parse_args()
    if not os.environ.get("LETS_MUSIC_SOURCE_CATALOG"):
        raise SystemExit("Set LETS_MUSIC_SOURCE_CATALOG to the external raw catalog; refusing to edit the repository copy")
    if not CATALOG.is_file():
        raise SystemExit(f"External raw catalog is missing: {CATALOG}")

    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    fixes = []
    for work in catalog.get("works", []):
        for field in ("title",):
            old = work.get(field)
            new = repair_mojibake_text(old)
            if new != old:
                fixes.append({"id": work.get("id"), "field": field, "original": old, "repaired": new})
                work[field] = new
        for index, recording in enumerate(work.get("recordings") or []):
            if not isinstance(recording, dict):
                continue
            old = recording.get("title")
            new = repair_mojibake_text(old)
            if new != old:
                fixes.append({"id": work.get("id"), "field": f"recordings[{index}].title", "original": old, "repaired": new})
                recording["title"] = new

    unrepaired = [
        {"id": work.get("id"), "title": work.get("title")}
        for work in catalog.get("works", [])
        if any(marker in str(work.get("title") or "") for marker in ("Ã", "Â", "�"))
    ]
    print(f"Lossless title-field repairs: {len(fixes)}; unresolved work titles: {len(unrepaired)}")
    if not args.apply:
        return
    if not fixes:
        print("No title repairs needed.")
        return

    args.backup.parent.mkdir(parents=True, exist_ok=True)
    if args.backup.exists():
        backup = json.loads(args.backup.read_text(encoding="utf-8"))
        known = {(entry.get("id"), entry.get("field")) for entry in backup.get("repairs", [])}
    else:
        backup = {"schema": "lets_music_title_repair_backup_v1", "created_at": datetime.now(timezone.utc).isoformat(), "repairs": []}
        known = set()
    backup["repairs"].extend(entry for entry in fixes if (entry.get("id"), entry.get("field")) not in known)
    backup["unresolved"] = unrepaired
    backup["sha256_before"] = hashlib.sha256(CATALOG.read_bytes()).hexdigest()
    backup["updated_at"] = datetime.now(timezone.utc).isoformat()
    backup_tmp = args.backup.with_suffix(".json.tmp")
    backup_tmp.write_text(json.dumps(backup, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(backup_tmp, args.backup)

    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    catalog["updated"] = now
    catalog["last_maintenance"] = {"kind": "lossless_title_encoding_repair", "observed_at": now, "title_fields_repaired": len(fixes), "unresolved_work_titles": len(unrepaired)}
    temp_path = CATALOG.with_suffix(".json.tmp")
    temp_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temp_path, CATALOG)
    packed_size = package_catalog(CATALOG, PUBLIC_CATALOG)
    print(f"Updated external raw catalog and compressed public catalog: {packed_size:,} bytes")


if __name__ == "__main__":
    main()
