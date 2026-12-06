#!/usr/bin/env python3
"""Flag obvious legacy spoken-word items without deleting or rewriting their source metadata."""

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from package_catalog import package_catalog

CATALOG = Path(os.environ.get("LETS_MUSIC_SOURCE_CATALOG", Path(__file__).resolve().parents[1] / "data/catalog.json"))
PATTERN = re.compile(
    r"\b(interviews?|podcasts?|talk\s+shows?|newscasts?|news\s+programs?|lectures?|speeches?|sermons?|"
    r"audiobooks?|audio\s+books?|documentaries|debates?|conferences?|storytelling|spoken\s+word|radio\s+programs?|"
    r"entrevistas?|podcast|conferencias?|discursos?|sermones?|audiolibros?|noticias|discours|interview|vortrag|predigt)\b",
    re.IGNORECASE,
)
THEME_RULES = {
    "밤의 음악": re.compile(r"\b(nocturne|night|moonlight|evening)\b", re.I),
    "자장가와 휴식": re.compile(r"\b(lullaby|berceuse|cradle song)\b", re.I),
    "춤곡": re.compile(r"\b(waltz|mazurka|polonaise|minuet|gavotte|tango|dance)\b", re.I),
    "행진곡": re.compile(r"\b(march|military band)\b", re.I),
    "연습곡": re.compile(r"\b(etude|étude|study|exercise)\b", re.I),
    "피아노": re.compile(r"\b(piano|pianoforte|keyboard)\b", re.I),
    "관현악": re.compile(r"\b(orchestral|orchestra|symphony|symphonic)\b", re.I),
    "실내악": re.compile(r"\b(chamber|quartet|quintet|trio)\b", re.I),
}


def main():
    if not CATALOG.is_file():
        print(f"Catalog unavailable: {CATALOG}; content audit skipped")
        return 0
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    flagged = []
    rights_changes = []
    composer_changes = []
    theme_changes = 0
    for work in catalog.get("works", []):
        if not work.get("theme_provenance"):
            title_source = " ".join(str(work.get(key) or "") for key in ("title", "title_original"))
            themes = [name for name, matcher in THEME_RULES.items() if matcher.search(title_source)]
            genre = str(work.get("genre") or "").lower()
            if genre in {"keyboard", "piano"} and "피아노" not in themes:
                themes.append("피아노")
            if genre in {"orchestral", "chamber"}:
                tag = "관현악" if genre == "orchestral" else "실내악"
                if tag not in themes:
                    themes.append(tag)
            work["themes"] = themes
            work["theme_provenance"] = "explicit_genre_or_title_keyword_v1"
            theme_changes += 1
        if work.get("content_type") == "spoken_word":
            continue
        recordings = work.get("recordings") or []
        recording_titles = [r.get("title", "") for r in recordings if isinstance(r, dict)]
        searchable = " ".join(str(v) for v in [work.get("title", ""), *recording_titles])
        if PATTERN.search(searchable):
            work["content_type"] = "spoken_word"
            work["content_quality"] = {"status": "auto_flagged", "rule": "multilingual_spoken_word_title_v1",
                                        "reviewed": False}
            flagged.append({"id": work.get("id"), "title": work.get("title"), "recording_titles": recording_titles})
        for index, recording in enumerate(recordings):
            if not isinstance(recording, dict) or isinstance(recording.get("rights"), dict):
                continue
            license_url = str(recording.get("license") or "").strip()
            path = license_url.lower().split("?", 1)[0]
            if "creativecommons.org/publicdomain/zero/" in path:
                category = "cc0"
            elif "creativecommons.org/publicdomain/mark/" in path:
                category = "public_domain_mark"
            elif "creativecommons.org/licenses/publicdomain/" in path:
                category = "public_domain"
            elif "creativecommons.org/licenses/by-sa/" in path:
                category = "cc_by_sa"
            elif "creativecommons.org/licenses/by/" in path:
                category = "cc_by"
            elif "creativecommons.org/licenses/by-nc-nd/" in path:
                category = "cc_by_nc_nd"
            elif "creativecommons.org/licenses/by-nc-sa/" in path:
                category = "cc_by_nc_sa"
            elif "creativecommons.org/licenses/by-nc/" in path:
                category = "cc_by_nc"
            elif "creativecommons.org/licenses/by-nd/" in path:
                category = "cc_by_nd"
            else:
                category = "unknown"
            can_stream = category in {"cc0", "public_domain_mark", "public_domain", "cc_by", "cc_by_sa"}
            rights = {
                "status": "source_declared" if can_stream else "needs_review",
                "category": category,
                "license_url": license_url,
                "source_page": recording.get("details", ""),
                "playback_mode": "source_stream" if can_stream else "source_page",
                "audio_mirrored": False,
                "attribution_required": category in {"cc_by", "cc_by_sa", "cc_by_nc", "cc_by_nc_sa", "cc_by_nc_nd", "cc_by_nd"},
                "commercial_allowed_by_license": can_stream,
                "verified_by": "Internet Archive catalog license field; item page review may still be required",
            }
            rights_changes.append({"id": work.get("id"), "recording_index": index,
                                   "license": license_url, "rights": rights})
            recording["rights"] = rights
        if any(r.get("source") == "Internet Archive" for r in recordings if isinstance(r, dict)) and work.get("composer") and work.get("composer_verified") is not True:
            composer_changes.append({"id": work.get("id"), "composer": work.get("composer")})
            work["source_creator"] = work.get("composer")
            work["composer"] = ""
            work["composer_verified"] = False
    if not flagged and not rights_changes and not composer_changes and not theme_changes:
        print("No new obvious spoken-word entries to flag")
        return 0
    stamped = datetime.now(timezone.utc).isoformat()
    audit = CATALOG.parent / "quality/legacy-spoken-word-flags.jsonl"
    audit.parent.mkdir(parents=True, exist_ok=True)
    with audit.open("a", encoding="utf-8") as stream:
        for item in flagged:
            stream.write(json.dumps({"created_at": stamped, **item}, ensure_ascii=False) + "\n")
    rights_audit = CATALOG.parent / "quality/rights-review-queue.jsonl"
    rights_audit.parent.mkdir(parents=True, exist_ok=True)
    with rights_audit.open("a", encoding="utf-8") as stream:
        for item in rights_changes:
            stream.write(json.dumps({"created_at": stamped, **item}, ensure_ascii=False) + "\n")
    composer_audit = CATALOG.parent / "quality/unverified-composer-credits.jsonl"
    composer_audit.parent.mkdir(parents=True, exist_ok=True)
    with composer_audit.open("a", encoding="utf-8") as stream:
        for item in composer_changes:
            stream.write(json.dumps({"created_at": stamped, **item}, ensure_ascii=False) + "\n")
    catalog["last_content_audit"] = {"at": stamped, "rule": "multilingual_spoken_word_title_v1",
                                     "new_flags": len(flagged), "reviewed": False}
    catalog["last_rights_audit"] = {"at": stamped, "newly_classified_recordings": len(rights_changes),
                                    "needs_review": sum(item["rights"]["status"] == "needs_review" for item in rights_changes)}
    catalog["last_composer_credit_audit"] = {"at": stamped, "unverified_credits_moved": len(composer_changes)}
    catalog["last_theme_analysis"] = {"at": stamped, "records_analyzed": theme_changes,
                                       "source": "explicit_genre_or_title_keyword_v1"}
    composers = {}
    for work in catalog.get("works", []):
        name = work.get("composer")
        if name and work.get("composer_verified", True):
            composers[name] = composers.get(name, 0) + 1
    catalog["composers"] = [{"name": name, "count": count, "epoch": "Various", "portrait": ""}
                            for name, count in sorted(composers.items(), key=lambda item: (-item[1], item[0]))[:60]]
    catalog["total_composers"] = len(composers)
    temporary = CATALOG.with_suffix(CATALOG.suffix + ".audit-tmp")
    temporary.write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    temporary.replace(CATALOG)
    package_catalog(CATALOG)
    print(f"Flagged {len(flagged)} likely spoken-word works; classified {len(rights_changes)} recording rights; moved {len(composer_changes)} unverified creator credits; analyzed themes for {theme_changes} records; source records kept")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
