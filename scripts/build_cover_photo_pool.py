#!/usr/bin/env python3
"""표지로 쓸 사진 풀(data/cover_photo_curated.json)을 렛츠아트 카탈로그의 사진 자료에서 고른다.

입력(--src): photos_imac.jsonl, photos_ci.jsonl (렛츠아트 data/catalog/…/photos.jsonl 을 받아 둔 것)
고르는 기준(이용 조건이 항목마다 적혀 있는 것만):
  - Pexels 라이선스(무료 이용): 자연·하늘·바다·우주·도시 풍경 위주. 사람·상표·제품이 제목에 보이면 뺀다.
  - NASA 공개 이미지(퍼블릭 도메인): 성운·은하·지구·달 등 천체 사진. 우주인·발사·장비 사진은 뺀다.
  - 위키미디어(CC BY-SA 등 저작자 표시 조건)는 쓰지 않는다.
분위기(themes)는 렛츠아트가 붙인 wp-* 분류를 그대로 쓴다. 결과는 입력이 같으면 항상 같다.
사용: python3 scripts/build_cover_photo_pool.py --src /path/to/files
"""
import argparse, io, json, re, sys, urllib.request
import concurrent.futures as cf
from pathlib import Path

D = Path(__file__).resolve().parent.parent / "data"
OUT = D / "cover_photo_curated.json"
DIMS = D / "cover_photo_dims.json"
PEOPLE = re.compile(r"사람|남자|여자|소녀|소년|아이|아기|모델|얼굴|초상|옷|드레스|브랜드|로고|자동차|차량|광고|간판|스포츠|음식|제품|패션|결혼|커플|손|신발|가방|시계|휴대폰|노트북|건축|건물|사무실|방 |침실|여성|남성|어린이|군중|파티|공연|콘서트|텍스트|글자", re.I)
NASA_OK = re.compile(r"nebula|galaxy|star|aurora|earth|moon|planet|sun\b|solar|comet|mars|jupiter|saturn|cloud|milky|supernova|cluster|eclipse|horizon", re.I)
NASA_BAD = re.compile(r"astronaut|crew|portrait|training|launch|rocket|shuttle|spacecraft|capsule|module|apollo|gemini|mercury|team|president|test|pad|artist|concept|illustration", re.I)


def dim(u):
    try:
        from PIL import Image
        req = urllib.request.Request(u, headers={"Range": "bytes=0-65535", "User-Agent": "Mozilla/5.0"})
        return u, list(Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=25).read())).size)
    except Exception:
        return u, None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--src", required=True); src = Path(ap.parse_args().src).resolve()
    rows = {}
    for f in ("photos_imac.jsonl", "photos_ci.jsonl"):
        for l in open(src / f, encoding="utf-8"):
            try:
                x = json.loads(l)
            except ValueError:
                continue
            rows.setdefault(x["id"], x)
    out, nasa = [], []
    for i, x in sorted(rows.items()):
        if i.startswith("px_") and x.get("license") == "Pexels License":
            title = x.get("title") or ""
            if PEOPLE.search(title) or not x.get("w") or not x.get("h") or not (0.5 <= x["h"] / x["w"] <= 2.0):
                continue
            th = re.sub(r"([?&])w=\d+", r"\1w=480", x["thumb"])
            hi = re.sub(r"([?&])w=\d+", r"\1w=1200", x["img"])
            out.append({"id": i, "t": title[:80], "a": x.get("creator", ""), "y": None, "m": "Pexels", "th": th, "hi": hi, "k": "photo",
                        "lic": "Pexels 라이선스", "themes": sorted(x.get("themes") or []), "w": 480, "h": round(480 * x["h"] / x["w"]), "c": [0, 0, 100, 100], "u": x.get("source_url", "")})
        elif i.startswith("nasa_") and x.get("license") == "Public Domain":
            t = x.get("title") or ""
            if NASA_OK.search(t) and not NASA_BAD.search(t):
                nasa.append(x)
    dims = json.loads(DIMS.read_text()) if DIMS.exists() else {}
    todo = [x["thumb"].replace("~medium", "~small") for x in nasa if x["thumb"].replace("~medium", "~small") not in dims]
    if todo:
        with cf.ThreadPoolExecutor(12) as ex:
            for u, d in ex.map(dim, todo):
                if d:
                    dims[u] = d
        DIMS.write_text(json.dumps(dims, separators=(",", ":"), sort_keys=True))
    for x in nasa:
        th = x["thumb"].replace("~medium", "~small")
        d = dims.get(th)
        if not d or not (0.5 <= d[1] / d[0] <= 2.0):
            continue
        out.append({"id": x["id"], "t": x["title"][:80], "a": "NASA", "y": None, "m": "NASA", "th": th, "hi": x["img"], "k": "photo",
                    "lic": "퍼블릭 도메인 (NASA)", "themes": ["wp-space"], "w": 480, "h": round(480 * d[1] / d[0]), "c": [0, 0, 100, 100], "u": x.get("source_url", "")})
    out.sort(key=lambda v: v["id"])
    OUT.write_text(json.dumps({"source": "렛츠아트 카탈로그(Pexels·NASA)", "items": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    import collections
    print(len(out), collections.Counter(v["m"] for v in out), collections.Counter(t for v in out for t in v["themes"]))


if __name__ == "__main__":
    sys.exit(main())
