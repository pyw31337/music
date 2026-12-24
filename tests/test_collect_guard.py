"""수집 안전장치 — 곡이 뭉텅이로 빠지면 막고, 곁가지 단계가 실패하면 올리되 '실패'로 남긴다."""
import os, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import collect_guard as g  # noqa: E402

POLICY = {'allow_nc': True, 'allow_nd': True, 'max_restricted_tracks': 0}


def T(i, artist='여럿', source='IA', **k):
    return {'id': f'{artist}-{i}', 'artist': artist, 'source': source, 'title': 't', 'stream': 's', 'lic': 'CC0', **k}


class Losses(unittest.TestCase):
    old = [T(i, f'a{i % 3000}') for i in range(60000)] + [T(i, 'Kevin MacLeod', '공식 사이트') for i in range(914)]

    def test_normal_day_passes(self):
        self.assertEqual(g.losses(self.old, self.old[19:] + [T(1, '새 음악가')], set(), POLICY), [])

    def test_one_artist_wiped_is_blocked_even_when_total_grows(self):      # 12-24 실제 사고
        why = g.losses(self.old, self.old[:60000] + [T(i, 'n') for i in range(3600)], set(), POLICY)
        self.assertTrue(any('Kevin MacLeod' in w and '914' in w for w in why), why)

    def test_small_artist_wiped_is_blocked(self):
        old = self.old[:60000] + [T(i, 'S') for i in range(60)]
        self.assertEqual(len(g.losses(old, self.old[:60000], set(), POLICY)), 1)

    def test_many_scattered_losses_are_blocked(self):
        self.assertTrue(g.losses(self.old, self.old[400:], set(), POLICY))

    def test_deliberate_removals_do_not_count(self):
        gone = {t['id'] for t in self.old[60000:]}
        self.assertEqual(g.losses(self.old, self.old[:60000], gone, POLICY), [])
        nc = self.old + [T(i, 'nc', nc=True) for i in range(900)]
        self.assertEqual(g.losses(nc, self.old, set(), {**POLICY, 'allow_nc': False}), [])


FAKE = '''#!/bin/bash
n="$(basename "$1" .py)"
case "$n" in
  build_playable) echo new > data/playable_catalog.json.gz; echo x > assets/covers/pool/n.webp;;
  collect_guard) exit "${GUARD:-0}";;
esac
[ "$n" = "${BAD:-}" ] && exit 1
exit 0
'''


class Flow(unittest.TestCase):
    """실제 auto_collect.sh 를 작은 저장소에서 돌린다(수집 스크립트만 흉내)."""

    def setUp(self):
        self.d = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.d, True)
        self.w = self.d / 'w'
        names = subprocess.run(['grep', '-oE', r'(data|assets)/[A-Za-z_/-]+(\.[a-z]+)+|search-index\.json', str(ROOT / 'scripts/auto_collect.sh')], capture_output=True, text=True).stdout.split()
        for n in {*names, 'assets/covers/pool/old.webp'}:
            (self.w / n).parent.mkdir(parents=True, exist_ok=True)
            (self.w / n).write_text('old\n')
        (self.w / 'scripts').mkdir()
        shutil.copy(ROOT / 'scripts/auto_collect.sh', self.w / 'scripts')
        (self.d / 'bin').mkdir()
        (self.d / 'bin/python3').write_text(FAKE)
        (self.d / 'bin/python3').chmod(0o755)
        self.git('init', '-q', '-b', 'main')
        self.git('add', '-A')
        self.git('commit', '-qm', 'start')
        subprocess.run(['git', 'init', '-q', '--bare', '-b', 'main', str(self.d / 'o')], check=True)
        self.git('remote', 'add', 'origin', str(self.d / 'o'))
        self.git('push', '-q', 'origin', 'main')

    def git(self, *a):
        return subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t.test', *a], cwd=self.w, check=True, capture_output=True, text=True).stdout.strip()

    def go(self, **env):
        r = subprocess.run(['bash', 'scripts/auto_collect.sh'], cwd=self.w, capture_output=True, text=True, env={
            **os.environ, 'PATH': f"{self.d / 'bin'}:{os.environ['PATH']}", 'LETS_MUSIC_VAULT': '/none', 'LETS_OPS_RUNTIME': str(self.d / 'ops'),
            'LETS_MUSIC_REPO': str(self.w), 'GITHUB_STEP_SUMMARY': str(self.d / 'sum'), 'LETS_MUSIC_REEXEC': '', **env})
        self.git('fetch', '-q', 'origin')
        live = self.git('show', 'origin/main:data/playable_catalog.json.gz')
        self.assertEqual(self.git('status', '--porcelain'), '', r.stdout + r.stderr)      # 다음 날 수집이 시작되려면 깨끗해야 한다
        self.assertFalse((self.d / 'ops/.music-collector.lock').exists())
        return r.returncode, live, (self.d / 'sum').read_text(), r.stdout + r.stderr

    def test_good_run_publishes(self):
        code, live, note, log = self.go()
        self.assertEqual((code, live), (0, 'new'), log)
        self.assertIn('정상으로', note)

    def test_blocked_run_keeps_the_site_and_cleans_up(self):
        code, live, note, log = self.go(GUARD='1')
        self.assertEqual((code, live), (1, 'old'), log)
        self.assertIn('올리지 않았습니다', note)
        self.assertEqual((self.d / 'ops/blocked/playable_catalog.json.gz').read_text(), 'new\n')
        self.assertEqual(self.go()[:2], (0, 'new'))      # 다음 실행은 다시 된다

    def test_failed_side_step_publishes_but_is_reported(self):
        code, live, note, log = self.go(BAD='measure_bpm')
        self.assertEqual((code, live), (1, 'new'), log)
        self.assertIn('비트 실측', note)

    def test_broken_core_step_publishes_nothing(self):
        self.assertEqual(self.go(BAD='analyze_tracks')[:2], (1, 'old'))


if __name__ == '__main__':
    unittest.main()
