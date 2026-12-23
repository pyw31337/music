import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_playable as bp  # noqa: E402

CC = "http://creativecommons.org/licenses/"


def track(i, title="Song", artist="Artist", pop=1, **kw):
    return {"id": i, "title": title, "artist": artist, "pop": pop, "genreKo": "일렉트로닉", "genre": "modern", **kw}


class RestrictedLicense(unittest.TestCase):
    def policy(self, text):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        p = Path(d.name) / "p.json"
        p.write_text(text, encoding="utf-8")
        m = mock.patch.object(bp, "LICENSE_POLICY", p)
        m.start()
        self.addCleanup(m.stop)

    def test_names(self):
        name = lambda u: (bp.restricted_license(CC + u) or [None])[0]
        self.assertEqual(name("by-nc/3.0/"), "CC BY-NC")
        self.assertEqual(name("by-nc-sa/3.0/de/"), "CC BY-NC-SA")
        self.assertEqual(name("by-nc-nd/4.0/"), "CC BY-NC-ND")
        self.assertEqual(name("by-nd-nc/1.0/"), "CC BY-NC-ND")
        self.assertEqual(name("by-nd/4.0/"), "CC BY-ND")
        for u in ("by/4.0/", "by-sa/4.0/", "sampling+/1.0/", "nc-sampling+/1.0/"):
            self.assertIsNone(name(u))
        self.assertIsNone(bp.restricted_license(""))

    def test_regular_sources_still_reject(self):
        self.assertIsNone(bp.license_of({"licenseurl": CC + "by-nc/3.0/"}, "license-field", 2010))

    def test_switch_removes_only_restricted(self):
        ts = lambda: [track("a", "One"), track("b", "Two", nc=True), track("c", "Three", nd=True)]
        self.policy(json.dumps({"allow_nc": True, "allow_nd": True}))
        self.assertEqual({t["id"] for t in bp.normalize_tracks(ts())}, {"a", "b", "c"})
        self.policy(json.dumps({"allow_nc": False, "allow_nd": True}))
        self.assertEqual({t["id"] for t in bp.normalize_tracks(ts())}, {"a", "c"})
        self.policy("broken")
        self.assertEqual({t["id"] for t in bp.normalize_tracks(ts())}, {"a"})

    def test_duplicate_keeps_freer_license(self):
        self.policy(json.dumps({"allow_nc": True, "allow_nd": True}))
        free, nc = track("free", pop=1), track("nc", pop=999, nc=True)
        for order in ([free, nc], [nc, free]):
            self.assertEqual([t["id"] for t in bp.normalize_tracks([dict(t) for t in order])], ["free"])


if __name__ == "__main__":
    unittest.main()
