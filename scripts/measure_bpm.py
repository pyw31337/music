#!/usr/bin/env python3
"""렛츠뮤직 — 실제 오디오로 BPM 재기.

analyze_tracks.py 의 예전 BPM 은 장르별 기본값에 곡 id 해시로 만든 잡음을 더한 값이라 실측이 아니었다.
이 스크립트는 곡의 중간 40초를 내려받아 온셋(소리가 세게 시작하는 지점) 간격의 주기를 찾아 BPM 을 잰다.

- 박이 분명한 장르(전자·로파이·재즈·록 등)만 잰다. 오페라·성악·드론·앰비언트·클래식처럼 박이 없거나 흔들리는 곡은
  BPM 이 뜻이 없어서 재지 않고 비워 둔다(지어내지 않는다).
- 신뢰도가 낮으면(주기가 뚜렷하지 않으면) 값을 저장하지 않고 '재 봤으나 불명'으로만 기록해 다시 재지 않는다.
- 결과는 data/bpm_measured.json 에 쌓이고, 매일 limit 곡씩 이어서 잰다(증분·체크포인트).

사용: python3 scripts/measure_bpm.py --limit 400 [--workers 6]
필요: ffmpeg, numpy
"""
import argparse
import concurrent.futures as cf
import gzip
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "data" / "playable_catalog.json.gz"
OUT = ROOT / "data" / "bpm_measured.json"

SR = 11025
N_FFT = 1024
HOP = 256
BPM_LO, BPM_HI = 60.0, 180.0
MIN_CONF = 5.0          # 주기 봉우리가 중앙값 자기상관의 몇 배인가(잡음 2.5, 또렷한 박 6 이상)
CLIP_SECONDS = 40

# 박이 분명한 장르 → 우선순위(작을수록 먼저). 여기에 없는 장르는 재지 않는다.
BEAT_GENRES = {
    "전자": 0, "일렉트로닉": 0, "IDM": 0, "로파이": 0, "글리치": 1, "칠아웃": 0, "다운템포": 0, "트립합": 0,
    "힙합": 0, "한국 힙합": 0, "록": 1, "한국 록": 1, "포스트록": 1, "슈게이즈": 1, "디스코": 0, "신스팝": 0,
    "재즈": 1, "래그타임": 1, "블루스": 2, "춤곡": 1, "행진곡": 2, "왈츠": 2, "탱고": 2, "팝": 1,
    "포크": 2, "컨트리": 2, "어쿠스틱": 2, "인디": 1, "사물놀이": 1, "월드": 2, "대중음악": 1, "드림팝": 1,
    "소울": 1, "R&B": 1, "펑크(Funk)": 0, "레게": 0, "덥": 0, "스카": 1, "라틴": 1, "보사노바": 1, "살사": 1, "켈틱": 2, "아프리카": 1,
    "메탈": 1, "펑크 록": 1, "하우스": 0, "테크노": 0, "트랜스": 0, "드럼앤베이스": 0, "덥스텝": 0, "칩튠": 0, "베이퍼웨이브": 1, "라운지": 1,
    "싱어송라이터": 2, "발칸·집시": 1, "인도·중동": 2,
    "옛 노래": 3,
}


def tempo_from_samples(x: np.ndarray, sr: int = SR):
    """모노 샘플에서 (bpm, 신뢰도) 를 구한다. 못 구하면 (None, 0)."""
    if x.size < sr * 8:
        return None, 0.0
    x = x.astype(np.float32)
    x -= x.mean()
    win = np.hanning(N_FFT).astype(np.float32)
    n = 1 + (x.size - N_FFT) // HOP
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(n)[:, None]
    spec = np.abs(np.fft.rfft(x[idx] * win, axis=1))
    # 대역을 몇 덩어리로 묶어 로그 크기의 증가분(스펙트럴 플럭스)을 더한다
    edges = [1, 6, 16, 40, 90, 180, spec.shape[1] - 1]
    env = np.zeros(n - 1, dtype=np.float32)
    for a, b in zip(edges[:-1], edges[1:]):
        band = np.log1p(spec[:, a:b].sum(axis=1) * 20.0)
        env += np.maximum(0.0, np.diff(band))
    if env.std() < 1e-6:
        return None, 0.0
    env = env - np.convolve(env, np.ones(43) / 43, mode="same")  # 느린 변화 제거
    env = np.maximum(env, 0)
    env -= env.mean()
    fps = sr / HOP
    max_lag = int(fps * 60.0 / BPM_LO * 2) + 2
    f = np.fft.rfft(env, 2 * env.size)
    ac = np.fft.irfft(f * np.conj(f))[:max_lag]
    if ac[0] <= 0:
        return None, 0.0
    ac = ac / ac[0]
    lags = np.arange(max_lag)
    bpm_of = np.where(lags > 0, 60.0 * fps / np.maximum(lags, 1), 0)
    ok = (bpm_of >= BPM_LO / 2) & (bpm_of <= BPM_HI * 1.0)
    # 박(비트)·마디 배수 보강: 같은 템포의 2배·3배 지연에서도 봉우리가 있으면 점수를 보탠다
    score = np.full(max_lag, -1.0)
    for lag in range(int(fps * 60.0 / BPM_HI), int(fps * 60.0 / BPM_LO) + 1):
        s = ac[lag]
        for k in (2, 3, 4):
            if lag * k < max_lag:
                s += 0.5 * ac[lag * k] / k
        # 100 BPM 근처를 선호하는 약한 사전분포(옥타브 혼동 완화)
        b = 60.0 * fps / lag
        s *= np.exp(-0.5 * (np.log2(b / 112.0) / 0.75) ** 2)
        score[lag] = s
    best = int(np.argmax(score))
    if score[best] <= 0:
        return None, 0.0
    lo = max(1, best - 1)
    hi = min(max_lag - 2, best + 1)
    # 포물선 보간으로 봉우리 위치를 소수 단위까지
    y0, y1, y2 = ac[lo], ac[best], ac[hi]
    denom = y0 - 2 * y1 + y2
    off = 0.5 * (y0 - y2) / denom if abs(denom) > 1e-9 else 0.0
    lag = best + max(-1.0, min(1.0, off))
    bpm = 60.0 * fps / lag
    valid = score[int(fps * 60.0 / BPM_HI):int(fps * 60.0 / BPM_LO) + 1]
    conf = float(score[best] / (np.median(np.abs(valid)) + 1e-6))
    return float(bpm), conf


def find_ffmpeg() -> str:
    """launchd·러너의 PATH 에는 Homebrew 경로가 없을 수 있다."""
    return shutil.which("ffmpeg") or next((p for p in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") if Path(p).exists()), "")


FFMPEG = find_ffmpeg()


def decode(url: str, start: float, seconds: int = CLIP_SECONDS, timeout: int = 45):
    cmd = [FFMPEG, "-v", "error", "-nostdin", "-ss", f"{start:.1f}", "-t", str(seconds), "-i", url,
           "-vn", "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"]
    try:
        r = subprocess.run(cmd, capture_output=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return None
    if not r.stdout:
        return None
    return np.frombuffer(r.stdout, dtype=np.int16).astype(np.float32) / 32768.0


def measure(t: dict):
    start = 0.0
    dur = float(t.get("dur") or 0)
    if dur > 100:
        start = min(30.0, dur / 4)
    for url in (t.get("stream"), t.get("streamAlt")):
        if not url:
            continue
        x = decode(url, start)
        if x is None or x.size < SR * 8:
            continue
        bpm, conf = tempo_from_samples(x)
        return {"bpm": round(bpm, 1) if bpm and conf >= MIN_CONF else None, "conf": round(conf, 2)}
    return None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=400, help="이번 실행에서 새로 잴 곡 수")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--budget", type=int, default=1500, help="실행 시간 상한(초)")
    args = ap.parse_args()
    if not CATALOG.exists():
        print("카탈로그가 없어 건너뜁니다.")
        return 0
    with gzip.open(CATALOG, "rt", encoding="utf-8") as fh:
        tracks = json.load(fh)["tracks"]
    done = json.loads(OUT.read_text()) if OUT.exists() else {"updated": "", "tracks": {}}
    got = done["tracks"]
    live = {t["id"] for t in tracks}
    for k in [k for k in got if k not in live]:
        got.pop(k)  # 카탈로그에서 사라진 곡은 정리
    todo = [t for t in tracks if t["id"] not in got and t.get("genreKo") in BEAT_GENRES and t.get("stream")]
    todo.sort(key=lambda t: (BEAT_GENRES[t["genreKo"]], -(t.get("pop") or 0), t["id"]))
    todo = todo[:args.limit]
    print(f"측정 대상 {len(todo)}곡 (이미 잰 곡 {len(got)}, 후보 풀 {sum(1 for t in tracks if t.get('genreKo') in BEAT_GENRES)})")
    if not FFMPEG:                      # 도구가 없는 것을 '내려받기 실패'로 적으면 원인이 가려진다
        print("::warning::ffmpeg 가 없어 BPM 을 재지 못했습니다")
        return 1
    t0 = time.time()
    n_ok = n_unknown = n_fail = 0

    def save():
        done["updated"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        tmp = OUT.with_suffix(".tmp")
        tmp.write_text(json.dumps(done, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        tmp.replace(OUT)

    with cf.ThreadPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(measure, t): t for t in todo}
        for fut in cf.as_completed(futs):
            t = futs[fut]
            try:
                r = fut.result()
            except Exception:  # noqa: BLE001
                r = None
            if r is None:
                n_fail += 1  # 내려받기 실패 — 기록하지 않아 다음에 다시 시도
            else:
                got[t["id"]] = r
                if r["bpm"]:
                    n_ok += 1
                else:
                    n_unknown += 1
            if (n_ok + n_unknown) % 200 == 0 and (n_ok + n_unknown):
                save()  # 중간 저장 — 중단돼도 잰 곡은 남는다
            if time.time() - t0 > args.budget:
                for f in futs:
                    f.cancel()
                break
    save()
    print(f"BPM 실측 {n_ok}곡 · 주기 불명 {n_unknown}곡 · 내려받기 실패 {n_fail}곡 · 누적 {len(got)}곡 ({time.time() - t0:.0f}초)")
    if n_fail >= 20 and not n_ok + n_unknown:
        print("::warning::한 곡도 재지 못했습니다")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
