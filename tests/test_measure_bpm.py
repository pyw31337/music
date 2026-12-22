import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import measure_bpm as mb  # noqa: E402


def clicks(bpm, seconds=30, seed=0):
    rng = np.random.default_rng(seed)
    sr = mb.SR
    x = np.concatenate([rng.normal(0, 0.03, sr * seconds), np.zeros(sr)])
    step, t = 60.0 / bpm, 0.0
    n = int(0.05 * sr)
    env = np.exp(-np.arange(n) / (0.01 * sr))
    while t < seconds - 0.2:
        i = int(t * sr)
        x[i:i + n] += env * rng.normal(0, 1, n)
        t += step
    return x[:sr * seconds]


class Tempo(unittest.TestCase):
    def test_recovers_steady_tempos(self):
        for bpm in (70, 85, 100, 120, 128, 160):
            est, conf = mb.tempo_from_samples(clicks(bpm))
            self.assertAlmostEqual(est, bpm, delta=2.0, msg=f"{bpm} -> {est}")
            self.assertGreaterEqual(conf, mb.MIN_CONF)

    def test_noise_is_not_accepted(self):
        x = np.random.default_rng(1).normal(0, 0.1, mb.SR * 30)
        est, conf = mb.tempo_from_samples(x)
        self.assertLess(conf, mb.MIN_CONF)

    def test_too_short_returns_none(self):
        self.assertEqual(mb.tempo_from_samples(np.zeros(mb.SR * 2)), (None, 0.0))


if __name__ == "__main__":
    unittest.main()
