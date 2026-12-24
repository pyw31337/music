"""여러 플랫폼 수집기(collect_open_music.py): 라이선스·권리·음악가 이름·장르 규칙."""
import json, re, sys, unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import build_home  # noqa: E402
import collect_open_music as c  # noqa: E402

POLICY = {'allow_nc': True, 'allow_nd': True, 'max_restricted_tracks': 9}


def item(title='밴드 - 앨범', creator='밴드', lic='http://creativecommons.org/licenses/by-nc-nd/3.0/', subject=('rock',), files=None, coll='jamendo-albums'):
    files = files or [{'title': '첫 곡', 'artist': creator}]
    return json.dumps({'d1': 'ia1.example', 'dir': '/1/x', 'metadata': {'identifier': 'x', 'title': title, 'creator': creator, 'licenseurl': lic,
                       'subject': list(subject), 'date': '2012-01-01', 'collection': coll},
                       'files': [{'name': f'{i}.mp3', 'format': 'VBR MP3', 'length': '200', 'source': 'original', **f} for i, f in enumerate(files)]}).encode()


class Rules(unittest.TestCase):
    def read(self, raw, genre=('록', 'rock'), policy=POLICY):
        with mock.patch.object(c.bp, 'http_get', return_value=raw), mock.patch.object(c.bp, 'http_ok', return_value=(True, 206, 'audio/mpeg')):
            return c.read_item('x', genre, policy)

    def test_license_is_required_and_policy_is_followed(self):
        t = self.read(item())[0]
        self.assertEqual((t['lic'], t['nc'], t['nd'], t['licUrl']), ('CC BY-NC-ND', True, True, 'https://creativecommons.org/licenses/by-nc-nd/3.0/'))
        self.assertEqual(self.read(item(lic='')), [])
        self.assertEqual(self.read(item(), policy={**POLICY, 'allow_nc': False}), [])
        self.assertNotIn('nc', self.read(item(lic='http://creativecommons.org/licenses/by/3.0/'))[0])

    def test_unclear_rights_are_skipped(self):
        for bad in ('밴드 - Beatles Tribute', '밴드 - Summer DJ Mix', '밴드 - Karaoke Hits', '밴드 - Type Beat 3'):
            self.assertEqual(self.read(item(title=bad)), [], bad)
        self.assertEqual(self.read(item(subject=('rock', 'loop'))), [])
        self.assertTrue(c.blocked('dÃ©ductions', []))

    def test_artist_is_the_real_one(self):
        self.assertEqual(self.read(item(title='V/A - Netlabel Day', creator='Some Netlabel')), [])
        got = self.read(item(title='V/A - Day', creator='Some Netlabel', files=[{'title': 'Fross - Night', 'artist': 'Some Netlabel'},
                             {'title': 'A', 'artist': 'Kim'}, {'title': 'B', 'artist': 'Lee'}]))
        self.assertEqual([(t['artist'], t['title']) for t in got][0], ('Fross', 'Night'))

    def test_album_with_too_many_genres_is_skipped(self):
        self.assertTrue(c.scattered(['flamenco', 'country', 'folk', 'rock']))
        self.assertFalse(c.scattered(['bossanova', 'latin', 'happy']))

    def test_free_music_archive_uses_file_genre(self):
        t = self.read(item(coll='freemusicarchive', subject=(), files=[{'title': 'Aa', 'artist': '밴드', 'genre': 'Hip-Hop'}, {'title': 'Bb', 'artist': '밴드', 'genre': '?'}]), genre=None)
        self.assertEqual([(x['title'], x['genreKo']) for x in t], [('Aa', '힙합')])


class Genres(unittest.TestCase):
    def test_screen_and_build_share_the_same_groups(self):
        js = re.search(r'U\.GN = (\{.*?\});', (ROOT / 'assets/ui6.js').read_text()).group(1)
        js = re.sub(r'([{,]\s*)([가-힣]+):', r"\1'\2':", js).replace("'", '"')
        self.assertEqual(json.loads(js), build_home.GENRES)

    def test_every_collected_genre_has_a_screen_and_moods(self):
        shown = {g for v in build_home.GENRES.values() for g in v}
        ours = {q[0] for q in c.Q} | {g[0] for g in c.FMA.values()} | {g[0] for g in c.INC.values()}
        self.assertEqual(ours - shown, {'동요', '크리스마스'})
        self.assertEqual([g for g in ours if not c.bp.mood_of(g, '', 2010) and g != '크리스마스'], [])



class SearchDown(unittest.TestCase):
    def test_run_reports_failure_when_search_is_down(self):
        with mock.patch.object(c.bp, 'search', return_value=None), mock.patch.object(c.Run, 'save'), mock.patch.object(sys, 'argv', ['x', '--no-sites', '--only', '재즈']):
            self.assertEqual(c.main(), 1)
        with mock.patch.object(c.bp, 'search', return_value=[]), mock.patch.object(c.Run, 'save'), mock.patch.object(sys, 'argv', ['x', '--no-sites', '--only', '재즈']):
            self.assertEqual(c.main(), 0)


if __name__ == '__main__':
    unittest.main()
