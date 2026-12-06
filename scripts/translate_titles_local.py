#!/usr/bin/env python3
"""Create local Korean title drafts with Ollama; never sends catalog data remotely."""

import json
import os
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from package_catalog import package_catalog

CATALOG = Path(os.environ.get("LETS_MUSIC_SOURCE_CATALOG", Path(__file__).resolve().parents[1] / "data/catalog.json"))
BACKUP = CATALOG.parent / "quality/title-translation-originals.jsonl"
MODEL = os.environ.get("LETS_MUSIC_TRANSLATION_MODEL", "gemma3:12b")
LIMIT = max(1, int(os.environ.get("LETS_MUSIC_TRANSLATION_LIMIT", "15")))
ENDPOINT = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/") + "/api/generate"


def translate(title, language):
    prompt = (
        "Translate this music-work title into natural Korean. Preserve composer/person names,"
        " opus/catalog numbers, key signatures, and movement numbers. Do not add explanations."
        " Return only the Korean title. If the title is already Korean, return it unchanged.\n"
        f"Source language: {language or 'unknown'}\nTitle: {title}"
    )
    request = urllib.request.Request(
        ENDPOINT,
        data=json.dumps({"model": MODEL, "prompt": prompt, "stream": False,
                         "options": {"temperature": 0, "num_predict": 120}}).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=90) as response:
        answer = json.loads(response.read().decode("utf-8")).get("response", "").strip()
    return answer.strip('"“”` ').splitlines()[0].strip()


def main():
    if not CATALOG.is_file():
        print(f"Catalog unavailable: {CATALOG}; translation skipped")
        return 0
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    try:
        ping = urllib.request.urlopen(ENDPOINT.rsplit("/api/generate", 1)[0] + "/api/tags", timeout=2)
        tags = json.loads(ping.read().decode("utf-8"))
        installed = {m.get("name") for m in tags.get("models", [])}
        if not any(name == MODEL or name.startswith(MODEL + ":") for name in installed):
            print(f"Local model {MODEL} is not installed; translation skipped")
            return 0
    except Exception:
        print("Local Ollama is unavailable; translation skipped without contacting an external service")
        return 0
    works = catalog.get("works", [])
    pending = [w for w in works if w.get("title") and not w.get("title_ko")
               and (w.get("translation") or {}).get("status") not in {"unchanged", "not_applicable"}
               and w.get("content_type") != "spoken_word"
               and (w.get("language") or "").lower() not in {"ko", "korean"}]
    if not pending:
        print("No untranslated music titles")
        return 0

    stamped = datetime.now(timezone.utc).isoformat()
    drafts = []
    unchanged = []
    BACKUP.parent.mkdir(parents=True, exist_ok=True)
    for work in pending[:LIMIT]:
        original = work.get("title_original") or work["title"]
        try:
            translated = translate(original, work.get("language", ""))
        except Exception as exc:
            print(f"Local translation unavailable for {work.get('id')}: {exc}")
            break
        if not translated or translated.casefold() == original.casefold():
            unchanged.append({"id": work.get("id"), "title_original": original,
                              "language": work.get("language", "")})
            continue
        drafts.append({"id": work.get("id"), "title_original": original,
                       "title_ko": translated, "language": work.get("language", "")})

    if not drafts and not unchanged:
        print("No title drafts produced; catalog left unchanged")
        return 0

    with BACKUP.open("a", encoding="utf-8") as backup:
        for draft in drafts:
            backup.write(json.dumps({"created_at": stamped, **draft}, ensure_ascii=False) + "\n")
    by_id = {d["id"]: d for d in drafts}
    unchanged_ids = {item["id"]: item for item in unchanged}
    for work in works:
        draft = by_id.get(work.get("id"))
        no_change = unchanged_ids.get(work.get("id"))
        if no_change:
            work["title_original"] = no_change["title_original"]
            work["translation"] = {"status": "unchanged", "source": "local Ollama " + MODEL,
                                    "language": no_change["language"], "translated_at": stamped,
                                    "reviewed": False}
            continue
        if not draft:
            continue
        work["title_original"] = draft["title_original"]
        work["title_ko"] = draft["title_ko"]
        work["translation"] = {"status": "machine_draft", "source": "local Ollama " + MODEL,
                                "language": draft["language"], "translated_at": stamped,
                                "reviewed": False}
    catalog["last_title_translation"] = {"at": stamped, "model": MODEL,
                                         "drafts": len(drafts), "unchanged": len(unchanged), "reviewed": False}
    temp = CATALOG.with_suffix(CATALOG.suffix + ".translation-tmp")
    temp.write_text(json.dumps(catalog, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    temp.replace(CATALOG)
    package_catalog(CATALOG)
    print(f"Saved {len(drafts)} Korean title drafts and {len(unchanged)} no-change outcomes; originals backed up to {BACKUP}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
