/* 보관함 — 좋아요한 곡 · 내 취향 믹스 · 앨범 · 플레이리스트 · 최근 들은 곡 */
(function () {
  const U = window.U6, L = LM, P = L.player, esc = L.esc, root = LMS.byId('v6'), $ = LMS.$;
  const T = [['', '곡'], ['album', '앨범'], ['pl', '플레이리스트'], ['recent', '최근 들은 곡']];
  let tab = /pls|mypl/.test(location.hash) ? 'pl' : (T.some((x) => x[0] === L.qs('t', '')) ? L.qs('t', '') : ''), mixes = null, shown = 60;
  U.top(U.h1('보관함')); root.innerHTML = '<div class="lds-skeleton" style="height:220px;border-radius:20px"></div>' + U.sk(6);
  const have = (ids) => ids.map((id) => L.byId[id]).filter(Boolean);
  let ids = [];
  function head() {
    const liked = have(U.likedIds(1)), A = window.LetsAuth, m = mixes && mixes.overall, f = m && have(m.ids)[0];
    const tiles = []; const seen = new Set(); liked.forEach((t) => { const k = t.img || t.id; if (tiles.length < 4 && !seen.has(k)) { seen.add(k); tiles.push(t); } });
    return (A && A.token ? '' : `<div class="gst6"><span>지금은 이 기기에만 저장됩니다. 로그인하면 다른 기기에서도 이어집니다.</span><button type="button" class="bt6 solid" data-lauth="login"><span>로그인</span></button></div>`)
      + `<div class="lb6"><section class="lk6"><h2>좋아요한 곡</h2>${liked.length ? U.pbtn('data-lk', 64, '좋아요한 곡 재생') : `<p style="position:absolute;left:32px;bottom:26px;margin:0;font-size:15px;max-width:60%">마음에 드는 곡의 하트를 누르면 여기에 모입니다.</p>`}${tiles.map((t, i) => `<div style="--n:${i};display:contents">${U.cv(t)}</div>`).join('')}</section>
        <section class="mx6"><h2>내 취향 믹스</h2>${m ? U.lp(f, '') + U.pbtn('data-mx="-1"', 56, '내 취향 믹스 재생') : '<p>좋아요를 누르면 비슷한 곡을 골라 드립니다.</p>'}</section></div>`
      + (mixes && mixes.genres && mixes.genres.length ? `<div class="act6" style="margin-top:16px">${mixes.genres.map((g, i) => U.btn(`data-mx="${i}"`, 'shuf', esc(g.title))).join('')}<a class="bt6" href="taste.html"><span>내 취향 보기</span></a></div>` : '');
  }
  function body() {
    if (tab === 'album') { ids = []; const ks = U.saved().filter((k) => U.groups().has(k)); return ks.length ? U.albums(ks) : U.empty('보관한 앨범이 없습니다', '앨범 화면에서 보관을 누르면 여기에 모입니다.'); }
    if (tab === 'pl') { ids = []; return mine(100) + '<section class="mypl-sec sec6" id="mypl"></section>'; }
    const all = have(tab ? U.recent() : U.likedIds(1)); ids = all.map((t) => t.id);
    if (!all.length) return tab ? U.empty('최근 들은 곡이 없습니다', '곡을 재생하면 이 기기에 기록됩니다.') : U.empty('좋아요한 곡이 없습니다', '곡 옆의 하트를 눌러 보세요.', '<a class="bt6 solid" href="explore.html">음악 둘러보기</a>');
    return U.songs(all.slice(0, shown), { num: 1, cls: 'line6', ids, name: tab ? '최근 들은 곡' : '좋아요한 곡', mid: (t) => `<span class="mid">${esc(U.is78(t) ? (t.year ? t.year + '년 녹음' : '') : U.alName(t))}</span>${U.heart(t)}` })
      + (all.length > shown ? '<div class="more6"><button type="button" class="bt6" data-more><span>더 보기</span></button></div>' : '')
      + `<div class="act6">${tab ? U.btn('data-clr', 'x', '기록 지우기') : '<a class="bt6" href="prefs.html"><span>좋아요·싫어요 정리</span></a>'}</div>`;
  }
  const mine = (n) => { const m = L.localPl.list().filter((x) => x.items.length || x.id !== 'local:default').slice(0, n); return `<div class="row6 p4">${m.map(U.mine).join('')}<div class="ab6"><button type="button" class="pic" data-newpl aria-label="새 플레이리스트 만들기"><div class="mo6 none">${U.ic('add')}</div></button><span class="n">새 플레이리스트</span></div></div>`; };
  function draw() {
    if (!LMS.alive()) return;
    const b = body();
    root.innerHTML = head() + `<div class="lt6">${U.chips(T, tab)}${ids.length ? U.btn('data-sh', 'shuf', '섞어 듣기') : ''}</div>${b}` + (tab === 'pl' ? '' : U.sec('내 플레이리스트', mine(3), 'me.html?t=pl'));
    if (tab === 'pl' && window.LetsAuth && window.LetsAuth.token && window.LetsPlaylists) window.LetsPlaylists.render(); else { const e = $('#mypl'); if (e) e.remove(); }
    U.sync(); U.repaint();
  }
  LMS.onDoc('click', (e) => {
    const q = (s) => e.target.closest && e.target.closest('#v6 ' + s); let b;
    if ((b = q('[data-chip]'))) { tab = b.dataset.chip; shown = 60; history.replaceState(history.state, '', 'me.html' + (tab ? '?t=' + tab : '')); draw(); }
    else if (q('[data-lk]')) U.playIds(U.likedIds(1)); else if (q('[data-sh]')) U.playIds(U.shuffled(ids));
    else if ((b = q('[data-mx]'))) { const i = +b.dataset.mx; U.playIds((i < 0 ? mixes.overall : mixes.genres[i]).ids); }
    else if (q('[data-more]')) { shown += 60; const y = scrollY; draw(); scrollTo(0, y); }
    else if (q('[data-clr]')) { U.setRecent([]); draw(); L.toast('들은 기록을 지웠습니다'); }
    else if (q('[data-newpl]')) { const n = prompt('새 플레이리스트 이름을 적어 주세요', ''); if (n && n.trim()) { const m = L.localPl.create(n.trim(), []); L.router.go('playlists', 'playlists.html?my=' + encodeURIComponent(m.id), true); } }
  });
  const mk = () => { mixes = L.analysisReady ? L.buildMixes().taste : null; };
  const re = () => { if (L.ready) { mk(); draw(); } };
  LMS.onDoc('lets:prefs', re); LMS.onDoc('lets:local-playlists', () => { if (L.ready) draw(); }); LMS.authOn('auth', re);
  Promise.all([L.loadHome(), L.loadAll()]).then(() => { draw(); if (U.likedIds(1).length) L.loadAnalysis().then(() => {
    if (!LMS.alive()) return; re(); const w = L.qs('mix', ''), g = w && mixes && (w.includes(':') ? mixes.genres.find((x) => w.endsWith(':' + x.genre)) : mixes.overall); if (g) L.toast(g.title + '를 준비했습니다');
  }); });
})();
