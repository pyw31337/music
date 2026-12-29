"""국악 수집 — 국악원 API 타임아웃(2026-12-29)에 수집 전체가 실패하지 않고 기존 곡을 지키는지 본다."""
import gzip, json, tempfile, time, unittest
from pathlib import Path
from unittest import mock

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import collect_gugak as cg  # noqa: E402


def track(i):
    return {'id': f'gugak-p{i}', 'title': f'곡 {i}', 'artist': '국립국악원', 'dur': 60.0,
            'genreKo': '민요', 'stream': f'https://x/{i}', 'lic': 'KOGL 1', 'collector': 'gugak'}


def cached_sources(phrases=100, age_days=8):
    groups = [{'instr': '가야금', 'genre': '민요',
               'items': [{'phraseCd': f'P{i}', 'cmpstnNmKor': f'작품{i}', 'phrsNmKor': '악구', '_instr': '가야금', '_genre': '민요'}
                         for i in range(phrases)]}]
    return {'_fetched': time.time() - age_days * 86400, 'groups': groups}


class FakeClient:
    """국악원 API 장애 흉내 — warm·post 가 모두 타임아웃."""
    def __init__(self, *a, **k):
        pass

    def warm(self, *a, **k):
        raise cg.SourceError('TimeoutError: timed out')

    def post(self, *a, **k):
        raise cg.SourceError('TimeoutError: timed out')


class PartialClient(FakeClient):
    """악기 목록·장르는 받지만 악구 목록 일부가 실패하는 경우."""
    def __init__(self, *a, **k):
        pass

    def warm(self, *a, **k):
        return None

    def post(self, path, data, deadline=None):
        if path.endswith('getInstrumentList.do'):
            return {'instrList': [{'instrCd': '1', 'instrName': '가야금'}, {'instrCd': '2', 'instrName': '대금'}]}
        if path.endswith('getGenreList.do'):
            return {'list': [{'genreCd': 'g1', 'genreName': '민요'}]}
        if data.get('instrCd') == '2':
            raise cg.SourceError('TimeoutError: timed out')
        return {'list': [{'phraseCd': 'P1', 'cmpstnNmKor': '작품', 'phrsNmKor': '악구'}]}


class Gugak(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = Path(self.tmp.name)
        self.cache = d / 'gugak_sources.json'
        self.out = d / 'gugak_catalog.json.gz'
        self.p1 = mock.patch.object(cg, 'CACHE', self.cache)
        self.p2 = mock.patch.object(cg, 'OUT', self.out)
        self.p1.start(); self.p2.start()

    def tearDown(self):
        self.p1.stop(); self.p2.stop(); self.tmp.cleanup()

    def write_out(self, tracks):
        with gzip.open(self.out, 'wt', encoding='utf-8') as fh:
            json.dump({'meta': {'total': len(tracks), 'owner': 'gugak', 'purge_ids': 'gugak-'}, 'tracks': tracks}, fh)

    def read_out(self):
        with gzip.open(self.out, 'rt', encoding='utf-8') as fh:
            return json.load(fh)

    def test_client_retries_then_raises_source_error(self):
        c = cg.Client(timeout=0.05, tries=3)
        c.op = mock.Mock()
        c.op.open.side_effect = TimeoutError('timed out')
        with mock.patch.object(cg.time, 'sleep', lambda *_: None):
            with self.assertRaises(cg.SourceError):
                c.warm('phrase', time.monotonic() + 60)
        self.assertEqual(c.op.open.call_count, 3)

    def test_stale_cache_is_used_when_list_api_is_down(self):
        self.cache.write_text(json.dumps(cached_sources(phrases=100, age_days=8)), encoding='utf-8')
        with mock.patch.object(cg, 'Client', FakeClient), mock.patch.object(cg.time, 'sleep', lambda *_: None):
            d = cg.load_sources(force=False, budget=5)
        self.assertEqual(len(d['groups'][0]['items']), 100)

    def test_partial_list_falls_back_to_cache(self):
        self.cache.write_text(json.dumps(cached_sources(phrases=100, age_days=8)), encoding='utf-8')
        with mock.patch.object(cg, 'Client', PartialClient):
            d = cg.load_sources(force=False, budget=30)
        self.assertEqual(len(d['groups'][0]['items']), 100)   # 새로 받은 1개가 아니라 저장된 100개로

    def test_main_keeps_existing_catalog_when_list_unavailable(self):
        self.write_out([track(1), track(2)])
        with mock.patch.object(cg, 'Client', FakeClient), mock.patch.object(cg.time, 'sleep', lambda *_: None):
            rc = cg.main()
        self.assertEqual(rc, 0)
        self.assertEqual(self.read_out()['meta']['total'], 2)
        self.assertEqual([t['id'] for t in self.read_out()['tracks']], ['gugak-p1', 'gugak-p2'])
        self.assertFalse(self.cache.exists())                 # 못 받은 목록을 캐시로 남기지 않는다

    def test_main_keeps_existing_catalog_when_nothing_verified(self):
        self.write_out([track(1), track(2)])
        self.cache.write_text(json.dumps({**cached_sources(phrases=5, age_days=0)}), encoding='utf-8')
        with mock.patch.object(cg, 'probe', lambda item, deadline=None: None):
            rc = cg.main()
        self.assertEqual(rc, 0)
        self.assertEqual(self.read_out()['meta']['total'], 2)

    def test_main_merges_previous_tracks_when_probes_partially_fail(self):
        self.write_out([track(1), track(2), track(3)])
        self.cache.write_text(json.dumps(cached_sources(phrases=5, age_days=0)), encoding='utf-8')
        ok = {'dur': 120.0, 'size': 4800000, 'url': 'https://x/play'}

        def fake_probe(item, deadline=None):
            return ok if item['phraseCd'] == 'P0' else None

        with mock.patch.object(cg, 'probe', fake_probe):
            rc = cg.main()
        self.assertEqual(rc, 0)
        d = self.read_out()
        ids = [t['id'] for t in d['tracks']]
        self.assertEqual(ids[0], 'gugak-p0')                  # 이번에 확인된 새 곡
        self.assertEqual(sorted(ids), ['gugak-p0', 'gugak-p1', 'gugak-p2', 'gugak-p3'])   # 이미 모은 곡도 유지
        self.assertTrue(d['meta']['partial'])

    def test_merge_previous_respects_cap(self):
        out = [track(1)]
        prev = [track(i) for i in range(1, 101)]
        merged = cg.merge_previous(out, prev)
        self.assertEqual(len(merged), 100)                     # 직전 100곡은 그대로 유지
        self.assertEqual(merged[0]['id'], 'gugak-p1')
        cap_prev = [track(i) for i in range(1, 191)]
        self.assertEqual(len(cg.merge_previous([track(999)], cap_prev)), cg.TARGET)   # 상한(TARGET)을 넘지 않는다


if __name__ == '__main__':
    unittest.main()
