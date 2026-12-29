"""홈 데이터·신곡 묶음·셸이 서로 맞는지 본다."""
import gzip, json, re, subprocess, sys, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
SHELLS = 'index explore genres playlists player taste stats magazine me prefs settings artist'.split()


def load(p):
    return json.loads((ROOT / p).read_text())


class HomeData(unittest.TestCase):
    def test_tracks_exist_and_covers_are_files(self):
        home = load('data/home.json')
        raw = json.loads(gzip.decompress((ROOT / 'data/playable_catalog.json.gz').read_bytes()))
        ids = {t['id'] for t in (raw['tracks'] if isinstance(raw, dict) else raw)}
        self.assertGreater(len(home['tracks']), 500)
        self.assertEqual([t['id'] for t in home['tracks'] if t['id'] not in ids], [])
        pool = {p.name for p in (ROOT / 'assets/covers/pool').glob('*.webp')}
        used = {Path(c).name if str(c).endswith('.webp') else f'{c}.webp' for c in home['covers'].values()}
        self.assertEqual(sorted(used - pool), [])

    def test_new_list_is_clean(self):
        import build_home as b
        new = load('data/new.json')
        self.assertRegex(new['date'], r'^\d{4}-\d\d-\d\d$')
        self.assertLessEqual(len(new['tracks']), 48)
        self.assertEqual([t['title'] for t in new['tracks'] if b.SLUR.search(t['title']) or b.LEWD.search(t['title'])], [])

    def test_home_tracks_carry_creators_for_artist_links(self):
        # 아티스트 페이지 링크(artist.html?a=)는 creators 로 슬러그를 만든다 — slim 하다가 빠지면 첫 화면 링크가 어긋난다
        import build_home as b
        self.assertIn('creators', b.KEEP)
        raw = json.loads(gzip.decompress((ROOT / 'data/playable_catalog.json.gz').read_bytes()))
        by = {t['id']: t for t in raw['tracks']}
        for name in ('data/home.json', 'data/new.json'):
            for t in load(name)['tracks']:
                self.assertEqual(t.get('creators'), by[t['id']].get('creators') or None, name + ' ' + t['id'])

    def test_build_new_keeps_old_news_when_nothing_added(self):
        import build_home as b
        t = {'id': 'a', 'title': 'A'}
        self.assertIsNone(b.build_new([t], [t], '2026-12-25'))
        self.assertIsNone(b.build_new([t], [], '2026-12-25'))


    def test_second_collection_of_the_day_adds_to_the_first(self):
        import build_home as b
        am = {'date': '2026-12-25', 'count': 3, 'genres': {'재즈': 3}, 'tracks': [{'id': 'a'}, {'id': 'b'}]}
        pm = {'date': '2026-12-25', 'count': 2, 'genres': {'포크': 1, '재즈': 1}, 'tracks': [{'id': 'c'}, {'id': 'a'}]}
        m = b.merge_new(am, pm)
        self.assertEqual((m['count'], m['genres'], [t['id'] for t in m['tracks']]), (5, {'재즈': 4, '포크': 1}, ['c', 'a', 'b']))
        self.assertIs(b.merge_new(dict(am, date='2026-12-24'), pm), pm)


class Shell(unittest.TestCase):
    def body(self, name):
        s = (ROOT / f'{name}.html').read_text()
        return re.sub(r'<script src="assets/views/magazine-plus[^\n]*\n', '', s[s.index('<body>'):])

    def test_all_shells_share_one_body(self):
        first = self.body('index')
        for n in SHELLS:
            self.assertEqual(self.body(n), first, n)
            self.assertIn('lm6Theme()', (ROOT / f'{n}.html').read_text(), n)

    def test_every_route_has_its_files(self):
        r = (ROOT / 'assets/router.js').read_text()
        for f in re.findall(r"(?:file|tpl|js): '([^']+)'", r):
            self.assertTrue((ROOT / f).exists(), f)


class Alert(unittest.TestCase):
    def test_one_alert_a_day_and_only_when_new(self):
        js = """require('./assets/alert.js');const A=globalThis.LMAlert||module.exports;
const d={date:'2026-12-25',count:5,genres:{'재즈':2},tracks:[{title:'A',artist:'B',genreKo:'재즈'},{title:'C',genreKo:'포크'}]};
const noon=new Date('2026-12-25T03:00:00Z'),night=new Date('2026-12-25T15:00:00Z');
console.log(JSON.stringify([A.digest({},d),A.digest({seen:'2026-12-25'},d),A.digest({genres:['재즈']},d),A.digest({genres:['블루스']},d),A.due({on:true},noon),A.due({on:true,last:'2026-12-25'},noon),A.due({on:true},night),A.due({},noon)]))"""
        js = js.replace("require('./assets/alert.js')", "globalThis.self=globalThis;(0,eval)(require('fs').readFileSync('assets/alert.js','utf8'))")
        out = json.loads(subprocess.run(['node', '-e', js], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
        self.assertIn('5곡', out[0]['title'])
        self.assertIsNone(out[1])
        self.assertIn('2곡', out[2]['title'])
        self.assertIsNone(out[3])
        self.assertEqual(out[4:], [True, False, False, False])


if __name__ == '__main__':
    unittest.main()
