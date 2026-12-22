import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import track_cleanup as tc  # noqa: E402

FULL = {"giuseppe verdi": "Giuseppe Verdi", "richard wagner": "Richard Wagner", "victor herbert": "Victor Herbert"}
SUR = {"verdi": "Giuseppe Verdi", "wagner": "Richard Wagner"}
AMB = {"wagner"}
BIRTH = {"Giuseppe Verdi": 1813, "Victor Herbert": 1859}


def anach(name, year):
    b = BIRTH.get(name)
    return bool(b and year and b > year - 12)


def run(t):
    tc.clean_track(t, FULL, SUR, AMB, set(), anach)
    return t


class TitleRepair(unittest.TestCase):
    def test_single_layer(self):
        self.assertEqual(tc.repair_mojibake("Hej PÃ¥ Dig"), "Hej På Dig")

    def test_many_layers(self):
        v = "Fj" + "ä"
        for _ in range(12):
            v = v.encode("utf-8").decode("latin-1")
        self.assertEqual(tc.repair_mojibake_runs(v), "Fjä")

    def test_legit_accents_untouched(self):
        for v in ("Mon Âme", "RÉSURRECTION-DIEU DE GRÂCE", "Ännu en gång"):
            self.assertEqual(tc.repair_mojibake_runs(v), v)

    def test_unrecoverable_kept(self):
        self.assertEqual(tc.repair_mojibake_runs("Emilia (Kering\ufffd)"), "Emilia (Kering\ufffd)")


class GenericTitle(unittest.TestCase):
    def test_track_number_labelled_with_album(self):
        t = run({"title": "Track 3", "artist": "A", "album": "[X01] A - Great Album", "track": 3})
        self.assertEqual(t["title"], "Great Album · 3")
        self.assertEqual(t["titleRaw"], "Track 3")

    def test_date_title_keeps_raw(self):
        t = run({"title": "2025-10-06", "artist": "A", "album": "looptober", "track": 2})
        self.assertEqual(t["title"], "looptober · 2025-10-06")

    def test_real_title_untouched(self):
        t = run({"title": "Nocturne", "artist": "A", "album": "B"})
        self.assertEqual(t["title"], "Nocturne")
        self.assertNotIn("titleRaw", t)


class ComposerFill(unittest.TestCase):
    base = {"genreKo": "성악", "year": 1915}

    def test_performer_dot_composer(self):
        t = run({**self.base, "title": "La donna è mobile", "artist": "Tito Schipa · Verdi", "composer": ""})
        self.assertEqual(t["composer"], "Giuseppe Verdi")
        self.assertEqual(t["artist"], "Tito Schipa")
        self.assertEqual(t["artistRaw"], "Tito Schipa · Verdi")

    def test_two_candidates_skipped(self):
        t = run({**self.base, "title": "Liebestod", "composer": "",
                 "creators": ["wagner, richard ; victor herbert's orchestra ; herbert, victor"],
                 "artist": "wagner, richard ; victor herbert's orchestra ; herbert, victor"})
        self.assertEqual(t["composer"], "")

    def test_ambiguous_surname_skipped(self):
        t = run({**self.base, "title": "x", "artist": "Someone · Wagner", "composer": ""})
        self.assertEqual(t["composer"], "")

    def test_anachronism_skipped(self):
        t = run({**self.base, "year": 1820, "title": "x", "artist": "Someone · Herbert", "composer": ""})
        self.assertEqual(t["composer"], "")

    def test_non_classical_genre_skipped(self):
        t = run({"genreKo": "재즈", "year": 1915, "title": "x", "artist": "Someone · Verdi", "composer": ""})
        self.assertEqual(t["composer"], "")

    def test_idempotent(self):
        t = run({**self.base, "title": "01", "album": "Alb", "artist": "Tito Schipa · Verdi", "composer": ""})
        snap = dict(t)
        run(t)
        self.assertEqual(t, snap)


if __name__ == "__main__":
    unittest.main()
