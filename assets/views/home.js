/* 홈 — 전체 / 인디 / AI 음악 / 클래식 / 옛 음악 (index.html?c=) */
(function () {
  const U = window.U6, L = LM, P = L.player;
  const kind = ['indie', 'ai', 'classic', 'old'].includes(L.qs('c', '')) ? L.qs('c', '') : '';
  const mix = L.qs('mix', '');
  let hero = null;
  U.top(U.chips(U.KINDS, kind));
  if (kind) document.title = U.KNAME[kind] + ' — 렛츠뮤직';
  const root = LMS.byId('v6');
  root.innerHTML = '<div class="lds-skeleton hy6"></div>' + U.sk(6);
  LMS.playerOn('track', () => { if (hero) hero.track(); });

  /* 옛 음반: 해마다 한 장씩 고른다 */
  function records(n, ok, from) {
    const ys = U.years(), out = [], seen = new Set(), at = Math.max(0, ys.indexOf(from || 1922)) + L.dayIndex() - 20811;
    for (let r = 0; r < 8 && out.length < n; r++) for (let i = 0; i < ys.length && out.length < n; i++) {
      const t = U.yearSongs(ys[(at + i) % ys.length])[r];
      if (t && L.covers[L.identOf(t)] && !seen.has(t.id) && (!ok || ok(t))) { seen.add(t.id); out.push(t); }
    }
    return out;
  }
  const recs = (ts) => U.row(ts.map(U.rec));
  const ALL = (k) => 'explore.html?k=' + k;

  function all() {
    root.innerHTML = '<div id="hero"></div>'
      + U.sec('인디 앨범', U.albums(U.turn(U.cat('indie'), 6).slice(0, 6)), 'index.html?c=indie')
      + U.sec('AI 음악', U.albums(U.turn(U.cat('ai'), 6).slice(0, 6)), 'index.html?c=ai')
      + '<div id="reco"></div>'
      + U.sec('옛 음반', recs(records(6)), 'index.html?c=old')
      + '<div id="again"></div>';
    hero = U.yearHero(LMS.byId('hero'), U.todayYear());
    const ids = U.recent();
    const reco = () => {
      const el = LMS.byId('reco'); if (!el) return;
      const m = U.likedIds(1).length && L.ready && L.analysisReady ? L.buildMixes().taste : null;
      const ts = m && m.overall ? m.overall.ids.map((id) => L.byId[id]).filter(Boolean).slice(0, 12)
        : U.pick(U.turn(U.cat('g:재즈').concat(U.cat('g:포크'), U.cat('g:힙합'), U.cat('g:로파이'), U.cat('g:인디')).filter((k, i, a) => a.indexOf(k) === i), 5).filter((k, i) => i % 3 === 0), 12);
      el.innerHTML = U.sec(m ? '좋아하실 만한 곡' : '오늘의 추천 곡', U.songs(ts, { name: '오늘의 추천 곡' }), m ? 'taste.html' : 'playlists.html');
    };
    reco();
    if (U.likedIds(1).length) Promise.all([L.loadAll(), L.loadAnalysis()]).then(() => { if (LMS.alive()) { reco(); U.repaint(); } });
    if (ids.length >= 3) L.loadAll().then(() => {
      if (!LMS.alive()) return;
      const ts = ids.map((id) => L.byId[id]).filter(Boolean).slice(0, 6);
      if (ts.length >= 3) LMS.byId('again').innerHTML = U.sec('최근 들은 곡', U.songs(ts, { name: '최근 들은 곡' }), 'me.html?t=recent');
    });
  }

  const heroOf = (name) => {
    const day = L.dayIndex() - 20811, h = L.home.heroes[name] || {};
    if (day % 5 === 0 && h.k && U.album(h.k)) return [h.k, { list: 1, color: h.c, ink: h.f }];
    const ks = U.cat(name).filter((k) => ntAi(k) && U.album(k).tracks.length >= 5); return [ks[((day * 3) % ks.length + ks.length) % ks.length], { list: 1 }];
  };
  const ntAi = (k) => { const a = U.album(k); return !(a && L.isAi(a.first)); };

  function indie() {
    const [k, o] = heroOf('indie'), ks = U.turn(U.cat('indie').filter((x) => x !== k), 4), gt = U.cat('g:포크').filter(ntAi).filter((x) => x !== k && !ks.slice(0, 12).includes(x));
    root.innerHTML = U.albumHero(k, o)
      + U.sec('인디 앨범', U.albums(ks.slice(0, 12)), ALL('indie'))
      + U.sec('인디 추천 곡', U.songs(U.pick(ks.slice(12).concat(ks.slice(0, 12)), 9), { name: '인디 추천 곡' }), ALL('indie'))
      + (gt.length > 2 ? U.sec('기타와 목소리', U.albums(gt.slice(0, 6)), 'genres.html?g=' + encodeURIComponent('포크')) : '');
  }
  function ai() {
    const ks = U.turn(U.cat('ai'), 5), top = ks.slice(0, 5), rest = ks.slice(5);
    root.innerHTML = `<section class="ai6">${top.map((k, i) => { const a = U.album(k); return `<div>${U.cv(a.first)}<div class="cp">${i ? '' : U.pbtn(`data-al-play="${L.esc(k)}"`, 68, a.title + ' 재생')}<a href="${U.alHref(k)}">${L.esc(a.title)}</a></div></div>`; }).join('')}</section>`
      + U.sec('장르별 AI 음악', U.albums(rest.slice(0, 12)), ALL('ai'))
      + `<div id="ais"></div>`;
    const ts = U.pick(rest.concat(top), 12);
    LMS.byId('ais').innerHTML = U.sec('AI 추천 곡', U.songs(ts, { name: 'AI 추천 곡' }), ALL('ai'));
    LMS.$$('#ais .tr6').forEach((e, i) => { const p = e.querySelector('p'); if (p) p.textContent = U.alName(ts[i]); });
  }
  function classic() {
    const [k, o] = heroOf('classic');
    const old = records(6, (t) => ['오페라', '성악', '클래식', '기악', '왈츠'].includes(t.genreKo), 1908);
    const own = U.cat('g:클래식').concat(U.cat('classic')).filter((x, i, a) => a.indexOf(x) === i && x !== k);
    root.innerHTML = U.albumHero(k, o)
      + U.sec('작곡가', `<div class="cp6">${U.COMPOSERS.map((c, i) => `<div style="--h:${c.h}"><a href="explore.html?q=${encodeURIComponent(c.ko)}">${c.ko}<small>${c.en}</small></a>${U.pbtn(`data-comp="${i}"`, 44, c.ko + ' 재생')}</div>`).join('')}</div>`)
      + U.sec('100년 전의 녹음', recs(old), 'explore.html?k=classic&amp;sort=old')
      + U.sec('피아노와 실내악', U.albums(own.filter(ntAi).slice(0, 6)), 'genres.html?g=' + encodeURIComponent('클래식'))
      + U.sec('AI로 만든 클래식', U.albums(own.filter((x) => !ntAi(x)).slice(0, 6)), 'index.html?c=ai');
    LMS.$$('[data-comp]').forEach((b) => b.addEventListener('click', async () => {
      b.classList.add('is-loading'); await L.loadAll(); b.classList.remove('is-loading');
      if (LMS.alive()) U.playIds(U.byComposer(U.COMPOSERS[+b.dataset.comp]).slice(0, 60).map((t) => t.id));
    }));
  }
  function old() {
    const KD = [['오페라', '#7f1d1d'], ['래그타임', '#92400e'], ['블루스', '#1e3a8a'], ['왈츠', '#6b21a8'], ['행진곡', '#166534'], ['춤곡', '#374151']];
    root.innerHTML = '<div id="hero"></div>' + U.sec('옛 음반', recs(records(6, null, 1920)), ALL('old')) + '<div id="ys"></div>'
      + U.sec('종류로 듣기', `<div class="kd6">${KD.map((x) => `<a style="--c:${x[1]}" href="explore.html?k=old&amp;g=${encodeURIComponent(x[0])}">${x[0]}</a>`).join('')}</div>`);
    const ys = (y) => { const ts = U.yearSongs(y); LMS.byId('ys').innerHTML = U.sec(y + '년의 노래', U.songs(ts, { name: y + '년의 노래' }), `explore.html?k=old&amp;year=${y}`); };
    const y0 = U.years().includes(+L.qs('y', '')) ? +L.qs('y', '') : 1923;
    hero = U.yearHero(LMS.byId('hero'), y0, { many: 1, on: ys });
  }

  L.loadHome().then(() => {
    if (!LMS.alive()) return;
    if (!L.home) { root.innerHTML = U.fail(); return; }
    ({ '': all, indie, ai, classic, old })[kind]();
    U.sync(); U.repaint();
    if (mix) L.router.go('me', 'me.html?mix=' + encodeURIComponent(mix));   // 예전 믹스 공유 주소
    if (location.hash === '#play' && P.toggle) history.replaceState(null, '', location.pathname + location.search);
    /* 전체 카탈로그(playable_catalog.json.gz, 12만 곡 10MB gzip)는 첫 화면에 필요하지 않다.
       좋아요·최근 들은 곡이 있는 방문자만 위 reco·again 갈래에서 L.loadAll() 을 부른다.
       탐색·장르·매거진·플레이리스트 등 전체 목록이 필요한 화면은 각 화면이 직접 불러온다. */
  });
})();
