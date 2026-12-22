#!/usr/bin/env python3
"""곡 표지로 쓸 그림·사진 풀(data/cover_pool.json)을 만든다.

- 출처: data/art_feed.json(렛츠아트 공개 피드). 이용 조건을 항목별로 알 수 있는 것만 쓴다.
    · 오픈액세스 미술관(met·cma·aic·nga·si·us) → 퍼블릭 도메인/CC0
    · Pexels(px) → Pexels 라이선스(무료 이용, 출처 표기 불필요하나 작가 표기)
  위키미디어(wc·wd) 등 항목별 라이선스가 피드에 없는 것은 넣지 않는다.
- repeatImgs: 카탈로그에서 여러 곡이 같이 쓰는 앨범 이미지(표지 중복)의 주소. 이런 곡은 곡마다 다른 그림으로 바꾼다.
결과는 입력이 같으면 항상 같다(멱등).
"""
import gzip, io, json, re, sys, collections, urllib.request
import concurrent.futures as cf
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data"
OPEN = {"met", "cma", "aic", "nga", "si", "us"}
LIC = {"open": "퍼블릭 도메인 · 오픈 액세스(CC0)", "px": "Pexels 라이선스"}
REPEAT_MIN = 25
MIN_SIDE = 220   # 표지는 정사각으로 잘라 쓰므로 짧은 변이 이보다 작은 그림은 흐려 보여 뺀다
BOXES = D / "cover_pool_boxes.json"   # id → 내용이 있는 범위 [x0,y0,x1,y1](%)
DIMS = D / "cover_pool_dims.json"   # id → [가로, 세로] 캐시(이미 잰 것은 다시 받지 않는다)


def fetch_dim(x):
    try:
        from PIL import Image
        req = urllib.request.Request(x["th"], headers={"Range": "bytes=0-65535", "User-Agent": "Mozilla/5.0"})
        im = Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=20).read()))
        return x["id"], list(im.size)
    except Exception:
        return x["id"], None


def year_of(y):
    m = re.search(r"(\d{3,4})", str(y or ""))
    if m:
        return int(m.group(1))
    m = re.search(r"(\d{1,2})(?:st|nd|rd|th) century", str(y or ""))
    return (int(m.group(1)) - 1) * 100 + 50 if m else None


def content_box(x):
    """썸네일에서 배경(가장자리 색)과 다른 부분의 범위를 %(x0,y0,x1,y1)로 낸다 — 여백이 넓은 유물 사진을 잘못 자르지 않게."""
    try:
        import numpy as np
        from PIL import Image
        req = urllib.request.Request(x["th"], headers={"User-Agent": "Mozilla/5.0"})
        im = Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=25).read())).convert("RGB")
        a = np.asarray(im).astype(int)
        h, w = a.shape[:2]
        edge = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
        bg = np.median(edge, axis=0)
        mask = (np.abs(a - bg).max(axis=2) > 30)
        rows = mask.mean(axis=1) > 0.03
        cols = mask.mean(axis=0) > 0.03
        if rows.sum() < 3 or cols.sum() < 3:
            return x["id"], [0, 0, 100, 100]
        ys = np.where(rows)[0]; xs = np.where(cols)[0]
        return x["id"], [int(xs[0] * 100 / w), int(ys[0] * 100 / h), int((xs[-1] + 1) * 100 / w), int((ys[-1] + 1) * 100 / h)]
    except Exception:
        return x["id"], None


def i_ok(d):
    return bool(d) and min(d) >= MIN_SIDE


def main():
    feed = json.loads((D / "art_feed.json").read_text(encoding="utf-8"))["lists"]
    items = {}
    for key, lst in feed.items():
        photo = key == "wallpapers" or key.startswith("wp_")
        for x in lst:
            i = x.get("i") or ""
            pre = i.split("_")[0]
            if photo:
                if pre != "px":
                    continue
            elif pre not in OPEN:
                continue
            if not x.get("th"):
                continue
            it = items.setdefault(i, {
                "id": i, "t": x.get("t", ""), "a": x.get("a", ""), "y": year_of(x.get("y")),
                "m": x.get("m", ""), "th": x["th"], "k": "photo" if photo else "art",
                "lic": LIC["px" if photo else "open"], "themes": [],
            })
            if not photo and key not in it["themes"]:
                it["themes"].append(key)
    # 그림(art)은 지역(r)·연도·큰 그림 주소가 있는 data/cover_art_curated.json 만 쓴다(피드의 그림은 지역을 알 수 없어 뺀다).
    items = {i: v for i, v in items.items() if v["k"] != "art"}
    dims = json.loads(DIMS.read_text()) if DIMS.exists() else {}
    todo = [v for i, v in items.items() if i not in dims]
    if todo:
        with cf.ThreadPoolExecutor(12) as ex:
            for i, d in ex.map(fetch_dim, todo):
                if d:
                    dims[i] = d
        DIMS.write_text(json.dumps(dims, separators=(",", ":"), sort_keys=True))
    boxes = json.loads(BOXES.read_text()) if BOXES.exists() else {}
    cand = [v for v in items.values() if i_ok(dims.get(v["id"]))]
    todo = [v for v in cand if v["id"] not in boxes]
    if todo:
        with cf.ThreadPoolExecutor(12) as ex:
            for i, b in ex.map(content_box, todo):
                if b:
                    boxes[i] = b
        BOXES.write_text(json.dumps(boxes, separators=(",", ":"), sort_keys=True))
    pool = sorted((v for v in cand if v["id"] in boxes), key=lambda v: v["id"])
    curp = D / "cover_photo_curated.json"   # 사진은 렛츠아트 사진 자료에서 고른 것(Pexels·NASA)을 쓴다 — build_cover_photo_pool.py
    if curp.exists():
        pool = [v for v in pool if v["k"] != "photo"] + json.loads(curp.read_text(encoding="utf-8"))["items"]
    cur = D / "cover_art_curated.json"   # 렛츠아트 카탈로그에서 골라 둔 그림(지역·연도·큰 그림 주소 포함) — build_cover_art_pool.py
    if cur.exists():
        pool.extend(json.loads(cur.read_text(encoding="utf-8"))["items"])
    pool.sort(key=lambda v: v["id"])
    for v in pool:
        if "r" in v or "hi" in v:
            continue
        v["w"], v["h"] = dims[v["id"]]
        v["c"] = boxes[v["id"]]
    for v in pool:
        v["themes"].sort()
    cat = json.load(gzip.open(D / "playable_catalog.json.gz"))["tracks"]
    cnt = collections.Counter(t["img"] for t in cat if t.get("img"))
    repeat = sorted(u for u, n in cnt.items() if n >= REPEAT_MIN)
    for v in pool:   # 파일 크기를 줄이려고 곧 되살릴 수 있는 값은 뺀다(assets/core.js loadCoverPool 이 되돌린다)
        if v.get("c") == [0, 0, 100, 100]:
            v.pop("c")
        pre = v["id"].split("_")[0]
        if pre == "px" and "hi" in v:
            for k in ("hi", "u", "lic", "m"):
                v.pop(k, None)
            n = v["id"][3:]
            if v["th"] == "https://images.pexels.com/photos/%s/pexels-photo-%s.jpeg?auto=compress&cs=tinysrgb&w=480" % (n, n):
                v.pop("th")
        elif v["k"] == "art" and v.get("lic") == LIC["open"]:
            v.pop("lic")
            if pre in ("met", "cma"):
                v.pop("m", None)
    out = {"version": 1, "counts": {"art": sum(v["k"] == "art" for v in pool), "photo": sum(v["k"] == "photo" for v in pool)},
           "repeatImgs": repeat, "items": pool}
    (D / "cover_pool.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("cover_pool.json:", out["counts"], "repeatImgs", len(repeat))


if __name__ == "__main__":
    sys.exit(main())
