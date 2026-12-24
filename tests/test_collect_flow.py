"""매일 수집에서 곡이 사라지거나 멈추지 않는지 본다."""
import sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import build_playable as bp  # noqa: E402


class Flow(unittest.TestCase):
    def test_purge_keeps_tracks_of_other_collectors(self):
        t = {'a': {'source': 'Kevin MacLeod · 로열티프리 (CC BY)', 'collector': 'modern'}, 'b': {'source': 'Kevin MacLeod · 로열티프리 (CC0)'},
             'c': {'source': 'Kevin MacLeod 공식 사이트', 'collector': 'site'}, 'gugak-1': {'source': 'x'}, 'd': {'source': 'Jamendo · y', 'collector': 'open'}}
        bp.purge_owned(t, {'owner': 'modern', 'purge': ['Kevin MacLeod']})
        self.assertEqual(sorted(t), ['c', 'd', 'gugak-1'])
        bp.purge_owned(t, {'owner': 'gugak', 'purge_ids': 'gugak-'})
        self.assertEqual(sorted(t), ['c', 'd'])

    def test_pages_past_ten_thousand_continue_in_the_next_order(self):
        self.assertEqual(bp.page_of(100, 100), ('downloads desc', 100))
        self.assertEqual(bp.page_of(100, 101), ('downloads asc', 1))
        self.assertEqual(bp.page_of(50, 200), ('downloads desc', 200))
        self.assertIsNone(bp.page_of(100, 401))


if __name__ == '__main__':
    unittest.main()
