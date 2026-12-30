"""음원 표시 포맷 정제 회귀 검사(2026-12-31) — 렛츠뮤직 P2.

`assets/ui6.js` 의 `data-format-pure` 블록(repairMojibake·catalogCode·splitCatalog)을 node 로 실행해 검사한다.
- 깨진 인코딩(UTF-8→latin1/cp1252, CP1251→latin1) 복구와, 못 되돌리면 숨김
- 제목 끝 카탈로그 번호 대괄호([RACC013MP3] 등) 분리, 버전 표기([V2])는 제외
- 빈 아티스트·앨범 슬롯이 <p> 빈 줄로 남지 않는 템플릿 조건
원본 데이터(data/playable_catalog.json.gz)는 바꾸지 않는다.
"""
import json
import os
import shutil
import subprocess
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UI = open(os.path.join(ROOT, "assets", "ui6.js"), encoding="utf-8").read()
PLAYER = open(os.path.join(ROOT, "assets", "views", "player.js"), encoding="utf-8").read()
NODE = shutil.which("node")


def _pure():
    a = UI.rindex("/*", 0, UI.index("data-format-pure:start"))
    b = UI.index("*/", UI.index("data-format-pure:end")) + 2
    return UI[a:b]


def run_js(expr):
    if not NODE:
        raise unittest.SkipTest("node 없음")
    src = _pure() + "\nconsole.log(JSON.stringify(%s))" % expr
    out = subprocess.run([NODE, "-e", src], capture_output=True, text=True, timeout=30)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


class MusicDisplayFormatTest(unittest.TestCase):
    def test_repairs_utf8_read_as_latin1(self):
        self.assertEqual(run_js("repairMojibake('Audrius VaitekÅ«nas')"), "Audrius Vaitekūnas")

    def test_repairs_cp1251_read_as_latin1(self):
        self.assertEqual(run_js("repairMojibake('Áåññîííàÿ íî÷ü')"), "Бессонная ночь")
        self.assertEqual(run_js("repairMojibake('Â ÷¸ðíîì íåáå')"), "В чёрном небе")

    def test_unrecoverable_mojibake_is_hidden(self):
        self.assertEqual(run_js("repairMojibake('Emilia (Kering\\ufffd)')"), "")
        self.assertEqual(run_js("repairMojibake('Slovensk\\ufffd tanec')"), "")

    def test_valid_accented_text_is_left_alone(self):
        for s in ("Eu Fui Mar, Você Foi Âncora", "Nérini Les Ânes Du Caire Odéon", "Chock Pi My - Ra [RACC013MP3]"):
            self.assertEqual(run_js("repairMojibake(%s)" % json.dumps(s)), s, s)

    def test_catalog_bracket_is_split_from_title(self):
        self.assertEqual(run_js("splitCatalog('Chock Pi My - Ra [RACC013MP3]')"),
                         {"title": "Chock Pi My - Ra", "catalog": "RACC013MP3"})
        self.assertEqual(run_js("splitCatalog('A Bridge Burnt, Another Built [MDSQ002]')"),
                         {"title": "A Bridge Burnt, Another Built", "catalog": "MDSQ002"})
        self.assertEqual(run_js("splitCatalog('T-Rex Cyborg - Chemical Burn [USC-WM-2001.0004]')")["catalog"],
                         "USC-WM-2001.0004")
        self.assertEqual(run_js("splitCatalog('A Bad Feeling About This [CC0]')")["catalog"], "CC0")

    def test_version_and_remix_brackets_are_not_catalog(self):
        for t in ("Mefrac [V2]", "Constellation [Album Version]", "Depth Charge [Hydrostatic Mix]", "Live [Remix]"):
            self.assertEqual(run_js("catalogCode(%s)" % json.dumps(t)), "", t)

    def test_display_layer_wiring(self):
        # U.name 은 카탈로그 번호를 떼고, 복구 불가 제목은 대체 표기로 숨긴다
        self.assertIn("splitCatalog(s).title", UI)
        self.assertIn("return s || '제목 확인 필요'", UI)
        self.assertIn("U.catalog = function", UI)
        # 빈 아티스트·앨범 슬롯은 <p> 자체를 렌더하지 않는다
        self.assertIn("${wh ? `<p>${wh}</p>` : ''}", UI)
        self.assertIn("${al ? `<p>${al}</p>` : ''}", UI)
        self.assertIn("U.catBadge(t)", UI)
        # 플레이어: 카탈로그 행 + 빈 아티스트 슬롯 숨김
        self.assertIn("['카탈로그', U.catalog(t)]", PLAYER)
        self.assertIn("wEl.hidden = !wHtml", PLAYER)


if __name__ == "__main__":
    unittest.main()
