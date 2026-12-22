#!/usr/bin/env python3
"""표지로 쓸 그림 풀(data/cover_art_curated.json)을 렛츠아트 카탈로그에서 골라 만든다.

입력(렛츠아트 저장소 data/catalog/… 를 받아 둔 폴더, --src):
  media_home-imac.jsonl  (작품 id → R2에 올라간 썸네일 해시)
  works_imac.jsonl, works_ci1~3.jsonl  (작품 정보: 작가·연대·문화권·분류·제목)
고르는 기준:
  - 메트로폴리탄·클리블랜드 미술관의 퍼블릭 도메인(CC0) 회화·판화·두루마리만. R2 썸네일(r2.dev)이 있어야 하고,
    큰 그림은 각 미술관 공개 CDN(메트 web-large, 클리블랜드 web)을 쓴다. 시카고 미술관 IIIF는 다른 사이트 삽입이 막혀 있어 쓰지 않는다.
  - 지역(r): w=서양, e=동아시아(일본·중국·한국). 문화권을 알 수 없거나 인도·티베트 등 그 밖은 뺀다.
  - 종교화·누드는 제목으로 걸러낸다. 시대(50년 단위)마다 상한을 두고 곡 id 해시로 안정적으로 뽑는다.
결과는 입력이 같으면 항상 같다.
사용: python3 scripts/build_cover_art_pool.py --src /path/to/catalog_files
"""
import argparse, glob, hashlib, json, re, sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "cover_art_curated.json"
R2 = "https://pub-685f237e5a544431bee558c5b29f3291.r2.dev/att/v1/blobs/%s.webp"
MUSEUM = {"met": "메트로폴리탄 미술관", "cma": "클리블랜드 미술관"}
PAINT = re.compile(r"paint|oil on|scroll|screen|tempera|watercolor|woodblock|ukiyo|print", re.I)
NOPE_CLS = re.compile(r"photograph|sculpt|ceramic|porcelain|pottery|textile|metalwork|glass|jewel|coin|furniture|armor|costume|manuscript|book", re.I)
EAST = re.compile(r"japan|china|chinese|korea|edo|qing|ming|song dynasty|tang dynasty", re.I)
WEST = re.compile(r"america|united states|france|french|ital|netherland|dutch|flemish|british|england|english|german|spain|spanish|russia|norw|danish|denmark|swed|belg|austria|swiss|scot", re.I)
BAD = re.compile(r"virgin|christ|saint |st\. |crucifix|madonna|nativity|annunciation|judgment|susanna|venus|bather|nude|adam|lamentation|pieta|martyr|holy|apostle|magi|deposition|buddha|bodhisattva", re.I)
KW = {"night": ("night", "moon", "nocturne", "star"), "calm": ("lake", "river", "pond", "meadow", "stream", "canal", "bridge"),
      "dreamy": ("mist", "fog", "twilight", "dusk", "dream", "cloud", "evening"), "solitude": ("winter", "snow", "lone", "solitary", "interior", "empty", "reading", "alone"),
      "warm": ("sunset", "harvest", "golden", "lamp", "autumn", "sun", "summer"), "rain": ("rain", "storm", "wet", "shower"),
      "spring": ("spring", "blossom", "garden", "flower", "bouquet", "cherry", "orchard"), "sea": ("sea", "harbor", "harbour", "ship", "coast", "beach", "boat", "wave", "shore"),
      "music": ("music", "violin", "piano", "concert", "dance", "guitar", "flute", "singer", "lute", "cello", "opera")}
CAP = {"w": 200, "e": 70}   # 50년 단위 칸마다 가져올 최대 수


def year_of(y):
    m = re.search(r"(\d{3,4})", str(y or ""))
    if m:
        return int(m.group(1))
    m = re.search(r"(\d{1,2})(?:st|nd|rd|th) century", str(y or ""))
    return (int(m.group(1)) - 1) * 100 + 50 if m else None


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--src", required=True); a = ap.parse_args()
    src = Path(a.src)
    media = {}
    for l in open(src / "media_home-imac.jsonl", encoding="utf-8"):
        x = json.loads(l)
        if x["id"].split("_")[0] in MUSEUM and x.get("thumb_r2") and x.get("thumb_sha256"):
            media[x["id"]] = x
    works = {}
    for f in [src / "works_imac.jsonl"] + [Path(p) for p in sorted(glob.glob(str(src / "works_ci*.jsonl")))]:
        for l in open(f, encoding="utf-8"):
            try:
                w = json.loads(l)
            except ValueError:
                continue
            works.setdefault(w["id"], w)
    buckets = {}
    for i, m in media.items():
        w = works.get(i)
        if not w or not w.get("is_public_domain", True):
            continue
        cls = (w.get("classification") or "") + " " + (w.get("medium") or "")
        if not PAINT.search(cls) or NOPE_CLS.search(w.get("classification") or ""):
            continue
        cu = " ".join([w.get("culture") or "", w.get("style") or "", w.get("artist_bio") or ""])
        r = "e" if EAST.search(cu) else ("w" if WEST.search(cu) else None)
        if r is None or (r == "w" and not re.search(r"paint|oil", cls, re.I)):
            continue
        title = (w.get("title_en") or w.get("title") or "").strip()
        if not title or BAD.search(title):
            continue
        hi = w.get("remote_thumb_url") or ""
        if not (hi.startswith("https://images.metmuseum.org/") or hi.startswith("https://openaccess-cdn.clevelandart.org/")):
            continue
        if not m.get("w") or not m.get("h") or not (0.5 <= m["h"] / m["w"] <= 2.0):
            continue
        y = year_of(w.get("year"))
        txt = (title + " " + (w.get("alt_text") or "")).lower()
        th = [k for k, ws in KW.items() if any(x in txt for x in ws)] or ["highlights"]
        key = (r, (y or 0) // 50)
        buckets.setdefault(key, []).append((hashlib.sha1(i.encode()).hexdigest(), {
            "id": i, "t": title[:90], "a": (w.get("artist_en") or w.get("artist") or "").strip()[:60], "y": y, "r": r,
            "m": MUSEUM[i.split("_")[0]], "th": R2 % m["thumb_sha256"], "hi": hi, "k": "art", "lic": "퍼블릭 도메인 · 오픈 액세스(CC0)",
            "themes": sorted(th), "w": 480, "h": round(480 * m["h"] / m["w"]), "c": [0, 0, 100, 100], "u": w.get("source_url") or ""}))
    out = []
    for (r, b), lst in sorted(buckets.items()):
        lst.sort(key=lambda t: t[0])
        out += [x for _, x in lst[:CAP[r]]]
    out.sort(key=lambda v: v["id"])
    OUT.write_text(json.dumps({"source": "렛츠아트 카탈로그(메트·클리블랜드 오픈 액세스)", "items": out}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    import collections
    print(len(out), collections.Counter(v["r"] for v in out), sorted(collections.Counter((v["y"] or 0) // 50 * 50 for v in out if v["r"] == "w").items()))


if __name__ == "__main__":
    sys.exit(main())
