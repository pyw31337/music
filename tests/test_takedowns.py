import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import build_playable as bp  # noqa: E402
import sync_takedowns as st  # noqa: E402


class Takedowns(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.path = Path(d.name) / "takedowns.json"
        m = mock.patch.object(bp, "TAKEDOWNS", self.path)
        m.start()
        self.addCleanup(m.stop)

    def ids(self):
        tracks = [{"id": i, "title": "Song " + i, "artist": "A", "genreKo": "인디"} for i in ("a", "b", "c")]
        return [t["id"] for t in bp.normalize_tracks(tracks)]

    def test_only_removed_leaves_catalog(self):
        self.assertEqual(self.ids(), ["a", "b", "c"])
        self.path.write_text(json.dumps({"hidden": ["a"], "removed": ["b"]}))
        self.assertEqual(self.ids(), ["a", "c"])
        self.assertEqual(bp.load_takedowns("hidden"), {"a"})

    def test_broken_file_removes_nothing(self):
        self.path.write_text("{")
        self.assertEqual(self.ids(), ["a", "b", "c"])

    def test_sync_keeps_last_list_on_failure(self):
        self.path.write_text("last")
        for raw in (b"<html>", b"{}", b'{"hidden":"ab","removed":[]}'):
            with mock.patch("urllib.request.urlopen") as u:
                u.return_value.__enter__.return_value.read.return_value = raw
                self.assertEqual(st.main("https://x.test", self.path), 1)
            self.assertEqual(self.path.read_text(), "last")

    def test_sync_writes_list(self):
        with mock.patch("urllib.request.urlopen") as u:
            u.return_value.__enter__.return_value.read.return_value = b'{"hidden":["b","a"],"removed":["c"]}'
            st.main("https://x.test", self.path)
        self.assertEqual(json.loads(self.path.read_text()), {"hidden": ["a", "b"], "removed": ["c"]})


if __name__ == "__main__":
    unittest.main()
