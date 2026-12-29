"""아티스트 색인·슬러그·아티스트 페이지 연결이 카탈로그와 맞는지 본다.

- data/artists_index.json 이 현재 playable_catalog.json.gz 와 같은지 (build_artists.build_index)
- 상위 구간(≥10곡·≥3곡)이 실제 곡의 절반·대부분을 덮는지 (원장 실측: ≥10곡 2,879명 57.1% · ≥3곡 9,612명 83.0%)
- 묶음 이름(Various Artists·VA·AI Songs …)은 아티스트로 세지 않는지
- assets/ui6.js 의 U.artistSlug 가 scripts/build_artists.py 의 slugify 와 모든 이름에서 같은지 (node 가 있을 때)
"""
import gzip
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import build_artists as ba  # noqa: E402


def catalog():
    return json.loads(gzip.decompress((ROOT / 'data/playable_catalog.json.gz').read_bytes()))


class ArtistIndex(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc = json.loads((ROOT / 'data/artists_index.json').read_text(encoding='utf-8'))
        cls.cat = catalog()
        cls.tracks = cls.cat['tracks']

    def test_index_is_fresh_for_current_catalog(self):
        self.assertEqual(self.doc['schema'], ba.SCHEMA)
        self.assertEqual(self.doc['trackTotal'], len(self.tracks))
        self.assertEqual(self.doc['updated'], self.cat['meta']['updated'])
        self.assertEqual(self.doc['artistTotal'], len(self.doc['artists']))

    def test_entries_are_ordered_and_slugs_are_unique_valid(self):
        rows = self.doc['artists']
        slugs = [r[0] for r in rows]
        self.assertEqual(len(slugs), len(set(slugs)))
        self.assertTrue(all(s and ba.slugify(s) == s for s in slugs))
        self.assertTrue(all(r[1] and ba.slugify(r[1]) == r[0] and isinstance(r[2], int) and r[2] > 0 for r in rows))
        counts = [r[2] for r in rows]
        self.assertEqual(counts, sorted(counts, reverse=True))

    def test_tiers_cover_the_catalog(self):
        total = len(self.tracks)
        t10, t3 = self.doc['tiers']['10'], self.doc['tiers']['3']
        self.assertGreaterEqual(t10['artists'], 2800)              # 원장 실측 2,879(문자열) / 슬러그 병합 2,887
        self.assertGreaterEqual(t10['tracks'] / total, 0.55)       # 57.1% → 55.4% (병합·묶음 제외)
        self.assertGreaterEqual(t3['artists'], 9000)               # 원장 실측 9,612 / 9,453
        self.assertGreaterEqual(t3['tracks'] / total, 0.80)        # 83.0% → 80.8%
        self.assertEqual(t3['tracks'], ba.build_index(self.cat)['tiers']['3']['tracks'])

    def test_bundle_names_are_not_artists(self):
        names = {r[1] for r in self.doc['artists']}
        for b in ('Various Artists', 'various artists', 'Various', 'VA', 'V/A', 'V.A.', 'AI Songs', 'AI 음악'):
            self.assertNotIn(b, names)
        self.assertTrue(ba.is_bundle('Various Artists (Kazoomzoom)'))
        self.assertTrue(ba.is_bundle('Various Artist'))
        self.assertFalse(ba.is_bundle('Various Hamsters'))
        self.assertFalse(ba.is_bundle('Kevin MacLeod'))

    def test_top_artists_match_catalog(self):
        top = self.doc['artists'][:5]
        self.assertEqual(top[0][0], 'djeffersongs')
        self.assertEqual(top[0][2], 6671)
        self.assertIn('kevin-macleod', [r[0] for r in self.doc['artists'][:10]])
        # 색인의 곡 수가 실제 카탈로그에서 그 슬러그로 찾아지는 곡 수와 같다
        for slug, name, count, genre in top[:3]:
            n = sum(1 for t in self.tracks if any(ba.slugify(x) == slug for x in ba.artist_names(t)))
            self.assertEqual(n, count, slug)

    def test_index_check_cli(self):
        r = subprocess.run([sys.executable, str(ROOT / 'scripts/build_artists.py'), '--check'], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


class SlugParity(unittest.TestCase):
    """assets/ui6.js 의 순수 구간이 scripts/build_artists.py 와 같은 슬러그를 만드는지."""

    NAMES = ['DJefferSongs', 'La Machine de la Mort', 'léo472', "Mike Sain't Louis", '김일구, 김영자', '김일구 · 김영자',
             'Various Artists', 'V.A.', 'v/a', 'VA', 'AI 음악', 'Various Hamsters', 'Mystified', 'mystified', 'SCHUMANN',
             '(Schumann)', 'Bach, Johann Sebastian', 'rapid-fire---name  spaces', '  trim  me  ', '𝄞 music', '#', '🧫', 'K-POP!!',
             'Sigur Rós', 'Ελλάδα', 'モーツァルト', 'Ünïcödé', 'א דוד', '50% Off', 'a_b_c', 'ＡＢＣ']

    def test_js_pure_block_matches_python_over_catalog(self):
        node = shutil.which('node')
        if not node:
            self.skipTest('node 없음')
        lines = (ROOT / 'assets/ui6.js').read_text(encoding='utf-8').split('\n')
        a = next(i for i, l in enumerate(lines) if 'artist-slug-pure:start' in l)
        b = next(i for i, l in enumerate(lines) if 'artist-slug-pure:end' in l)
        pure = '\n'.join(lines[a + 1:b])
        cat = catalog()
        names = sorted({n for t in cat['tracks'] for n in ba.artist_names(t)} | set(self.NAMES))
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'names.json'
            p.write_text(json.dumps(names, ensure_ascii=False), encoding='utf-8')
            # ARTIST_BUNDLE 은 순수 구간 안의 상수라 노출이 없다 — 순수 구간을 그대로 평가해 artistSlug·artistNameOk 를 꺼낸다
            js = ("const fs=require('fs');const names=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));"
                  + pure +
                  ";const out={};for(const n of names){out[n]=[artistSlug(n),artistNameOk(n)];}"
                  "console.log(JSON.stringify(out));")
            r = subprocess.run([node, '-e', js, str(p)], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            got = json.loads(r.stdout)
        bad_slug = [n for n in names if got[n][0] != ba.slugify(n)]
        bad_bundle = [n for n in names if got[n][1] != (not ba.is_bundle(n))]
        self.assertEqual(bad_slug[:10], [])
        self.assertEqual(bad_bundle[:10], [])


if __name__ == '__main__':
    unittest.main()
