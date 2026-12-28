import pathlib, re
ROOT = pathlib.Path(__file__).resolve().parents[1]
SHELL = ['index.html','explore.html','genres.html','magazine.html','playlists.html','me.html','prefs.html','settings.html','stats.html','taste.html','player.html']
MENU = [('explore.html','탐색'),('genres.html','장르'),('magazine.html','매거진'),('playlists.html','플레이리스트'),('frame.html','액자')]
def test_main_menu_is_canonical_and_settings_lives_in_mypage():
    for name in SHELL:
        html = (ROOT / name).read_text(encoding='utf-8')
        side = re.search(r'<nav class="side6".*?</nav>', html, re.S).group(0)
        tab = re.search(r'<nav class="tab6".*?</nav>', html, re.S).group(0)
        for href, label in MENU:
            assert f'href="{href}"' in side and label in side, (name, label)
            assert f'<a href="{href}">{label}</a>' in tab, (name, label)
        assert 'settings.html' not in side and 'settings.html' not in tab, name
        assert 'data-acct' in side, name
def test_report_posts_to_server_and_never_fakes_success():
    core = (ROOT / 'assets/core.js').read_text(encoding='utf-8')
    assert "fetch(L.REPORT_API + '/music/reports'" in core
    assert "method: 'POST'" in core
    assert 'if (!r.ok) throw' in core
    assert '신고를 보내지 못했습니다' in core
def test_bell_is_new_tracks_link_not_notification_center():
    for name in SHELL:
        html = (ROOT / name).read_text(encoding='utf-8')
        assert 'aria-label="새로 들어온 곡 보기"' in html, name
        assert 'data-lets-nobell' in html, name
