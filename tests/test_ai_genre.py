"""AI 음악의 장르·분위기 분류와 거르기 — 실제로 수집한 제목·태그 표본으로 본다."""
import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import ai_genre as a  # noqa: E402
import build_home  # noqa: E402
import collect_open_music as c  # noqa: E402
from test_open_music import POLICY, item  # noqa: E402
from unittest import mock  # noqa: E402


class Classify(unittest.TestCase):
    def g(self, title, *tags, desc=''):
        r = a.classify(title, list(tags), desc)
        return r and r[0]

    def test_real_titles(self):
        for title, want in {'Dark Italo Disco - Dark Eletro Disco': '디스코', 'Sertanejo Raiz Moda de Viola': '라틴', 'Lambada': '라틴',
                            'Risk & Uncertainty - 01a (Atmospheric Rock × Ambient Electronic)': '록', 'Synth Ballads V2': '팝',
                            'Cybernetic Lo- Fi Hip - Hop': '로파이', 'Symphonic Metal Night': '메탈', 'Folk Punk Anthem': '펑크 록'}.items():
            self.assertEqual(self.g(title), want, title)

    def test_tags_then_description(self):
        self.assertEqual(self.g('Radiance', 'ai music', 'contemporary classical', 'orchestral'), '네오클래시컬')
        self.assertEqual(self.g('Second Chance', desc='an emotional pop ballad'), '팝')
        self.assertIsNone(self.g('Seguimi 1', 'AI music', '2026'))

    def test_lyrics_subject_is_not_the_genre(self):
        self.assertEqual(self.g('Khomar', 'Jazz', 'Persian poetry', 'Rumi'), '재즈')

    def test_every_genre_has_a_place_on_screen(self):
        shown = {x for v in build_home.GENRES.values() for x in v}
        self.assertEqual({r[0] for r in a.RULES} - shown, {'동요', '크리스마스'})

    def test_moods_follow_the_words(self):
        self.assertEqual(a.moods(['저녁'], 'calm sleep', 'peaceful')[0], '새벽')
        self.assertEqual(a.moods(['저녁'], 'happy upbeat summer')[0], '주말 아침')
        self.assertEqual(a.moods(['저녁'], ''), ['저녁'])


class Collect(unittest.TestCase):
    def read(self, raw):
        with mock.patch.object(c.bp, 'http_get', return_value=raw), mock.patch.object(c.bp, 'http_ok', return_value=(True, 206, 'audio/mpeg')):
            return c.read_item('x', None, POLICY, True)

    def test_ai_track_is_marked_and_named(self):
        t = self.read(item(title='Aeon - Track 205: Reverie', creator='Aeon (AI Music Performer)', subject=('AI music', 'contemporary classical', 'ambient')))[0]
        self.assertEqual((t['title'], t['artist'], t['genreKo'], t['source_type'], t['collector']), ('Reverie', 'Aeon', '네오클래시컬', 'ai', 'ai'))
        self.assertEqual(c.ai_title('Motion Test - 01a (Drum and Bass × Art Rock)', 'AI Songs'), 'Motion Test 01a')

    def test_one_take_per_song_and_no_waveform_cover(self):
        k = lambda x: c.key_of({'title': x, 'artist': 'a', 'collector': 'ai'})
        self.assertEqual(k('Lambada - 2 Versao'), k('Lambada'))
        self.assertNotEqual(k('Techno Wave 004'), k('Techno Wave 005'))
        self.assertFalse(c.own_cover({'files': [{'name': 'a.png', 'source': 'derivative'}, {'name': '__ia_thumb.jpg', 'source': 'original'}]}))
        self.assertTrue(c.own_cover({'files': [{'name': 'cover.jpg', 'source': 'original'}]}))

    def test_not_music_or_not_theirs_is_skipped(self):
        self.assertEqual(self.read(item(title='The Show #41', subject=('podcast', 'AI-generated audio'))), [])
        self.assertEqual(self.read(item(title='Duet', subject=('Ai Cover', 'Ai Songs', 'pop'))), [])
        self.assertEqual(self.read(item(title='Suno re bhai', subject=('hindi pop',))), [])      # AI 라는 말이 없다


if __name__ == '__main__':
    unittest.main()
