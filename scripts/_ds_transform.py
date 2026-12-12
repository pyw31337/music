"""렛츠뮤직 디자인시스템 이행 변환 (2026-12-12).

저장소 루트에서 실행하면 변환한다.
순서: 진입 HTML 토큰 링크·캐시버스터 → site.css 루트 매핑 →
CSS 리터럴 치환 → lds-controls 의미 충돌 수정 → 인라인 style 블록.
각 치환은 횟수를 assert로 검증하고, 마지막에 치환 횟수를 출력한다.
"""
import collections
import pathlib
import re

E = pathlib.Path('.')
counts = collections.Counter()

TOKENS_LINK = '<link rel="stylesheet" href="https://pyw31337.github.io/lets/sdk/lds-tokens.css?v=1.0.0">'
BASE_LINK = '<link rel="stylesheet" href="https://pyw31337.github.io/lets/sdk/lds-base.css?v=1.0.0">'


def exact(path, pairs, label):
    s = path.read_text()
    for old, new, want in pairs:
        got = s.count(old)
        assert got == want, f'{path}: {old!r} count {got} != {want}'
        s = s.replace(old, new)
        counts[label] += got
    path.write_text(s)


HTML_PAGES = {
    'index.html': '20261208b',
    'ai.html': '20261207m',
    'explore.html': '20261208a',
    'frame.html': '20261208a',
    'genres.html': '20261208a',
    'magazine.html': '20261208a',
    'player.html': '20261208a',
    'playlists.html': '20261208a',
    'stats.html': '20261208a',
    'taste.html': '20261208a',
}
for name, base_v in HTML_PAGES.items():
    p = E / name
    s = p.read_text()
    old = f'<link rel="stylesheet" href="assets/base.css?v={base_v}">'
    assert s.count(old) == 1, name
    s = s.replace(old, TOKENS_LINK + '\n' + BASE_LINK + '\n'
                  '<link rel="stylesheet" href="assets/base.css?v=20261212a">')
    counts['html token links'] += 1
    for old, new in [
        ('assets/site.css?v=20261211c', 'assets/site.css?v=20261212a'),
    ]:
        assert s.count(old) == 1, (name, old)
        s = s.replace(old, new)
        counts['html cachebuster'] += 1
    if 'assets/lets-extras.css?v=sso2' in s:
        assert s.count('assets/lets-extras.css?v=sso2') == 1, name
        s = s.replace('assets/lets-extras.css?v=sso2',
                      'assets/lets-extras.css?v=20261212a')
        counts['html cachebuster'] += 1
    p.write_text(s)
exact(E / 'explore.html', [
    ('assets/lds-controls.css"', 'assets/lds-controls.css?v=20261212a"', 1),
], 'html cachebuster')
exact(E / 'taste.html', [
    ('assets/taste.css?v=20261210a', 'assets/taste.css?v=20261212a', 1),
], 'html cachebuster')

FS = {'12': 'fs-caption, 12', '12.5': 'fs-caption, 12',
      '13': 'fs-sm, 13', '13.5': 'fs-sm, 13', '13.6': 'fs-sm, 13',
      '14': 'fs-body, 15', '14.5': 'fs-body, 15', '15': 'fs-body, 15',
      '15.5': 'fs-body, 15',
      '16': 'fs-lg, 17', '17': 'fs-lg, 17',
      '19': 'fs-h3, 20', '20': 'fs-h3, 20', '21': 'fs-h3, 20',
      '22': 'fs-h2, 24', '23': 'fs-h2, 24', '24': 'fs-h2, 24',
      '26': 'fs-h2, 24', '27': 'fs-h2, 24',
      '30': 'fs-h1, 32'}
SP = {'4': 'sp-1, 4', '5': 'sp-1, 4',
      '6': 'sp-2, 8', '7': 'sp-2, 8', '8': 'sp-2, 8', '9': 'sp-2, 8',
      '10': 'sp-3, 12', '11': 'sp-3, 12', '12': 'sp-3, 12', '13': 'sp-3, 12',
      '14': 'sp-4, 16', '15': 'sp-4, 16', '16': 'sp-4, 16', '17': 'sp-4, 16',
      '18': 'sp-5, 20', '20': 'sp-5, 20',
      '22': 'sp-6, 24', '24': 'sp-6, 24', '26': 'sp-6, 24', '28': 'sp-6, 24',
      '30': 'sp-8, 32', '32': 'sp-8, 32', '34': 'sp-8, 32', '36': 'sp-8, 32',
      '38': 'sp-10, 40', '40': 'sp-10, 40',
      '44': 'sp-12, 48', '46': 'sp-12, 48', '48': 'sp-12, 48', '52': 'sp-12, 48',
      '56': 'sp-16, 64', '60': 'sp-16, 64', '64': 'sp-16, 64',
      '72': 'sp-16, 64', '80': 'sp-16, 64'}
RADIUS = {'3': 'r-sm, 6', '4': 'r-sm, 6', '5': 'r-sm, 6', '6': 'r-sm, 6',
          '7': 'r-md, 10', '8': 'r-md, 10', '9': 'r-md, 10', '10': 'r-md, 10',
          '12': 'r-lg, 16', '14': 'r-lg, 16', '16': 'r-lg, 16',
          '99': 'r-full, 999', '999': 'r-full, 999'}


def tok(spec):
    name, val = spec.split(', ')
    return f'var(--lds-{name}, {val}px)'


def decl_sub(s, props, mapping, label):
    def repl(m):
        if 'clamp(' in m.group(2) or 'var(' in m.group(2) or 'calc(' in m.group(2):
            return m.group(0)

        def one(mm):
            v = mm.group(1)
            if v in mapping:
                counts[f'{label} {v}'] += 1
                return tok(mapping[v])
            return mm.group(0)
        return m.group(1) + re.sub(r'(?<![0-9.\-])([0-9]+(?:\.[0-9]+)?)px\b', one, m.group(2))
    return re.sub(r'((?:' + props + r')\s*:\s*)([^;}]+)', repl, s)


def literal_rules(s):
    s = decl_sub(s, r'font-size', FS, 'font-size')
    s = decl_sub(s, r'(?:margin|padding)(?:-[a-z]+)?|gap|row-gap|column-gap', SP, 'spacing')
    s = decl_sub(s, r'border-radius', RADIUS, 'radius')
    s, n = re.subn(r'(font-weight\s*:\s*)650\b', r'\g<1>600', s)
    counts['font-weight 650'] += n
    s, n = re.subn(r'(min-height\s*:\s*)44px\b', r'\g<1>var(--lds-hit, 44px)', s)
    counts['min-height 44'] += n
    return s


CLAMPS = [
    ('font-size:clamp(30px,3.55vw,50px)',
     'font-size:var(--lds-fs-display, clamp(32px, 5vw, 48px))', 1),
    ('font-size:clamp(24px,3vw,34px)', 'font-size:clamp(24px,3vw,32px)', 3),
    ('font-size:clamp(28px,3.6vw,44px)', 'font-size:clamp(24px,3.6vw,48px)', 2),
    ('font-size:clamp(24px,3vw,36px)', 'font-size:clamp(24px,3vw,32px)', 1),
    ('font-size:clamp(30px,4vw,48px)', 'font-size:clamp(32px,4vw,48px)', 1),
    ('font-size:clamp(28px,3.4vw,42px)', 'font-size:clamp(24px,3.4vw,48px)', 1),
    ('font-size:clamp(22px,2.4vw,30px)', 'font-size:clamp(20px,2.4vw,32px)', 1),
    ('font-size:clamp(20px,2.1vw,26px)', 'font-size:clamp(20px,2.1vw,24px)', 1),
    ('font-size:clamp(20px,2.4vw,26px)', 'font-size:clamp(20px,2.4vw,24px)', 1),
    ('font-size:clamp(26px,3.2vw,40px)', 'font-size:clamp(24px,3.2vw,48px)', 1),
    ('font-size:clamp(32px,4.6vw,54px)', 'font-size:clamp(32px,4.6vw,48px)', 1),
    ('font-size: clamp(20px, 2.2vw, 26px)', 'font-size: clamp(20px, 2.2vw, 24px)', 1),
    ('font-size: clamp(28px, 3.2vw, 44px)', 'font-size: clamp(24px, 3.2vw, 48px)', 1),
    ('font-size: clamp(21px, 2.2vw, 28px)', 'font-size: clamp(20px, 2.2vw, 32px)', 1),
    ('font-size:clamp(32px,5.4vw,58px)', 'font-size:clamp(32px,5.4vw,48px)', 1),
    ('font-size:clamp(30px,4.5vw,68px)', 'font-size:clamp(32px,4.5vw,48px)', 1),
    ('font-size:clamp(28px,4.6vw,62px)', 'font-size:clamp(32px,4.6vw,48px)', 1),
    ('font-size:clamp(12.5px,1.1vw,16px)', 'font-size:clamp(12px,1.1vw,17px)', 1),
    ('font-size:clamp(26px,3.7vw,52px)', 'font-size:clamp(24px,3.7vw,48px)', 1),
    ('font-size:clamp(24px,7.4vw,34px)', 'font-size:clamp(24px,7.4vw,32px)', 1),
    ('font-size:clamp(26px,5vw,34px)', 'font-size:clamp(24px,5vw,32px)', 1),
]


def apply_clamps(s, where):
    for old, new, want in CLAMPS:
        if old in s:
            assert s.count(old) == want, (where, old)
            s = s.replace(old, new)
            counts['clamp bounds'] += want
    return s


p = E / 'assets/site.css'
exact(p, [
    ('  --accent:#9A4B2E; --teal:#2F5E5F;',
     '  --accent:#9A4B2E;\n'
     '  /* 디자인시스템 이행: 액센트 배리에이션(러스트)만 토큰으로 덮어쓴다.\n'
     '     종이색·잉크·선 색은 밝은 바탕 전용이라 리터럴로 유지한다\n'
     '     (다크에서 뒤집히는 토큰에 매핑하면 종이 바탕과 충돌). */\n'
     '  --lds-accent:#9A4B2E; --lds-accent-deep:#7d3b23;\n'
     '  --lds-accent-soft:rgba(154,75,46,.10); --lds-focus:#9A4B2E;', 1),
    ('  --sans:"Pretendard Variable",Pretendard,sans-serif;',
     '  --sans:var(--lds-font-sans,"Pretendard Variable",Pretendard,sans-serif);', 1),
    ('  --gutter:clamp(18px,4.6vw,68px);',
     '  --gutter:var(--lds-gutter,clamp(16px,4vw,32px));', 1),
    ('  --maxw:1280px;', '  --maxw:var(--lds-page-max,1320px);', 1),
    ('.article{max-width:820px;', '.article{max-width:var(--lds-page-max-narrow,880px);', 1),
    ('.searchfield input{border:0;background:none;outline:0;width:100%;font-size:13.5px}',
     '.searchfield input{border:0;background:none;outline:0;width:100%;'
     'font-size:var(--lds-input-fs,16px)}', 1),
    ('.searchfield input{font-size:16px}',
     '.searchfield input{font-size:var(--lds-input-fs,16px)}', 1),
], 'site root mapping')
s = p.read_text()
s, n = re.subn(r'var\(--teal\)', 'var(--accent-2)', s)
assert n == 5, f'teal rename: {n}'
counts['teal->accent-2'] += n
s = apply_clamps(s, 'site.css')
p.write_text(literal_rules(s))

for name in ['base.css', 'lets-extras.css', 'taste.css']:
    p = E / 'assets' / name
    s = apply_clamps(p.read_text(), name)
    p.write_text(literal_rules(s))

p = E / 'assets/lds-controls.css'
s = p.read_text()
s, n = re.subn(r'var\(--lds-muted, #f1f3f6\)', 'var(--lds-surface-2, #EFE8D8)', s)
assert n == 7, f'lds-controls muted semantics: {n}'
counts['lds-controls muted->surface-2'] += n
p.write_text(s)
exact(p, [
    ('/* ---- 렛츠뮤직 · 턴테이블 라운지 토큰 브리지 ---- */\n'
     ':root {\n'
     '  --lds-accent: var(--accent, #9A4B2E); --lds-accent-deep: #7d3b23;\n'
     '  --lds-ink: var(--ink, #191712); --lds-ink-2: var(--ink-2, #403A2C); --lds-ink-3: var(--muted, #6E6552);\n'
     '  --lds-line: var(--rule, #DCD3C2); --lds-line-strong: var(--rule-2, #C9BEA8);\n'
     '  --lds-surface: var(--paper-3, #FBF7EF); --lds-muted: var(--paper-2, #EFE8D8);\n'
     '  --lds-surface-inverse: var(--ink, #191712); --lds-ink-inverse: #FBF7EF;\n'
     '  --lds-negative: #a33a2a;\n'
     '}',
     '/* 토큰은 lets SDK 단일 원본(lds-tokens.css)이 정의하고,\n'
     '   site.css가 액센트 배리에이션만 덮는다. */\n'
     ':root {\n'
     '  --lds-negative: var(--lds-danger, #d33a3a);\n'
     '}', 1),
], 'lds-controls bridge')
s = p.read_text()
s = decl_sub(s, r'font-size', FS, 'controls font-size')
s = decl_sub(s, r'border-radius', RADIUS, 'controls radius')
s, n = re.subn(r'(font-weight\s*:\s*)650\b', r'\g<1>600', s)
counts['controls font-weight 650'] += n
p.write_text(s)

for name in ['frame.html', 'stats.html', '404.html']:
    p = E / name
    s = p.read_text()

    def style_repl(m):
        counts['inline style blocks'] += 1
        return m.group(1) + literal_rules(apply_clamps(m.group(2), name)) + m.group(3)
    s2 = re.sub(r'(<style[^>]*>)(.*?)(</style>)', style_repl, s, flags=re.S)
    assert s2 != s, name
    p.write_text(s2)

for k in sorted(counts):
    print(k, counts[k])
print('total', sum(counts.values()))
