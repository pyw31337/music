"""비상업(NC·ND) 곡 상한 — 곡 단위로 지키고, 상한에 닿아도 검색·실패 보고·무료 곡 수집은 계속한다.

2026-12-30: 카탈로그 비상업 곡이 60,101곡(대기 74곡 포함 60,175곡)으로 상한 60,000을 넘자
collect_open_music 의 queue 가 검색도 하지 않고 돌아갔고, main() 이 0(성공)을 돌려줘
SearchDown 테스트가 깨졌다. 상한은 곡 단위로 강제하고(queue 를 통째로 멈추지 않는다)."""
import sys
import time
import unittest
from collections import Counter
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import build_playable as bp  # noqa: E402
import collect_open_music as c  # noqa: E402

POLICY = {'allow_nc': True, 'allow_nd': True, 'max_restricted_tracks': 2}


def track(i, **kw):
    t = {'id': i, 'title': 'Song ' + i, 'artist': 'Artist ' + i, 'genreKo': '재즈', 'genre': 'jazz',
         'collector': 'open', 'dur': 180, 'stream': 'https://example.test/' + i + '.mp3',
         'lic': 'CC BY', 'page': 'https://archive.org/details/' + i, 'pop': 0}
    t.update(kw)
    return t


def bare_run(cap=2):
    """카탈로그·상태 파일을 읽지 않는 Run — 상한 동작만 본다."""
    run = c.Run.__new__(c.Run)
    run.policy = {**POLICY, 'max_restricted_tracks': cap}
    run.t0, run.budget = time.time(), 600
    run.asked = run.missed = 0
    run.state = {'cursors': {}}
    run.seen, run.idents, run.keys = set(), set(), set()
    run.artists, run.count, run.added = Counter(), Counter(), Counter()
    run.batch = []
    run.limited = cap
    run.skipped_restricted = 0
    run.save = lambda: None
    return run


class TrackCap(unittest.TestCase):
    def test_restricted_stops_exactly_at_cap_free_always_goes_in(self):
        tracks, now = {'a': track('a')}, 0
        for i in range(5):
            r = track(f'r{i}', nc=True)
            why, now = bp.add_track_within_cap(tracks, r, now, cap=2)
            self.assertEqual((why, now), ('added' if i < 2 else 'capped', min(i + 1, 2)))
        why, now = bp.add_track_within_cap(tracks, track('free'), now, cap=2)
        self.assertEqual((why, now), ('added', 2))
        self.assertEqual(sorted(tracks), ['a', 'free', 'r0', 'r1'])
        why, now = bp.add_track_within_cap(tracks, track('r0', nc=True), now, cap=2)
        self.assertEqual((why, now), ('duplicate', 2))      # 이미 있는 곡은 상한 건너뜀으로 세지 않는다

    def test_take_skips_only_restricted_when_capped(self):
        run = bare_run(cap=2)
        run.take([track('nc1', nc=True), track('free1'), track('nd1', nd=True), track('free2')], 10 ** 9)
        self.assertEqual([t['id'] for t in run.batch], ['free1', 'free2'])
        self.assertEqual((run.limited, run.skipped_restricted), (2, 2))

    def test_take_allows_restricted_below_cap(self):
        run = bare_run(cap=3)
        run.limited = 1
        run.take([track('nc1', nc=True), track('nc2', nc=True)], 10 ** 9)
        self.assertEqual([t['id'] for t in run.batch], ['nc1', 'nc2'])
        self.assertEqual((run.limited, run.skipped_restricted), (3, 0))


class QueueStillSearches(unittest.TestCase):
    def test_queue_reports_search_down_even_when_capped(self):
        run = bare_run()
        with mock.patch.object(c.bp, 'search', return_value=None) as s:
            run.queue('재즈', 'q', ('재즈', 'jazz'), 20)
        self.assertEqual(s.call_count, 1)
        self.assertEqual((run.asked, run.missed), (1, 1))

    def test_queue_keeps_collecting_free_tracks_when_capped(self):
        run = bare_run()
        doc = {'identifier': 'item1', 'title': 'Album', 'creator': 'Artist A', 'subject': ['jazz']}
        with mock.patch.object(c.bp, 'search', return_value=[doc]), \
                mock.patch.object(c, 'read_item', return_value=[track('free1')]):
            run.queue('재즈', 'q', ('재즈', 'jazz'), 20)
        self.assertEqual([t['id'] for t in run.batch], ['free1'])
        self.assertEqual(run.added['재즈'], 1)

    def test_queue_skips_restricted_when_capped(self):
        run = bare_run()
        doc = {'identifier': 'item2', 'title': 'Album', 'creator': 'Artist B', 'subject': ['jazz']}
        with mock.patch.object(c.bp, 'search', return_value=[doc]), \
                mock.patch.object(c, 'read_item', return_value=[track('nc1', nc=True)]):
            run.queue('재즈', 'q', ('재즈', 'jazz'), 20)
        self.assertEqual(run.batch, [])
        self.assertEqual((run.limited, run.skipped_restricted), (2, 1))


if __name__ == '__main__':
    unittest.main()
