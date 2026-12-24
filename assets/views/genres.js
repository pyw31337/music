/* 장르 한 곳 (genres.html?g=재즈) — 장르를 고르지 않았으면 둘러보기로 */
(function () {
  const U = window.U6, L = LM, g = L.qs('g', '');
  if (!g) { L.router.go('explore', 'explore.html', false); history.replaceState(null, '', 'explore.html'); return; }
  if (g === '옛 노래') { history.replaceState(null, '', 'index.html?c=old'); L.router.go('home', 'index.html?c=old', false); return; }
  document.title = g + ' — 렛츠뮤직';
  const root = LMS.byId('v6'), c = U.GC[g] || '#374151';
  let k = '';
  const TABS = [['', '전체'], ['indie', '인디'], ['ai', 'AI 음악'], ['old', '옛 음악']];
  const paintTop = () => U.top(U.chips(TABS, k));
  paintTop(); root.innerHTML = `<div class="lds-skeleton gh6"></div>` + U.sk(12);
  const ok = (t) => U.inGenre(t, g) && (!k || (k === 'indie' ? !L.isAi(t) && !U.isOld(t) : U.KIND[k](t)));
  let ids = [];
  function draw() {
    const seed = U.cat('g:' + g).filter((x) => ok(U.album(x).first));
    const ks = seed.concat(U.findAlbums(ok, seed, 3).slice(0, Math.max(0, 14 - seed.length)));
    let ts = (L.ready ? L.tracks : L.home.tracks).filter(ok);
    ids = U.spread(ts).slice(0, 400).map((t) => t.id);
    const h = L.home.heroes['g:' + g] || {}, pr = (h.k || ks).filter((x) => U.album(x)).slice(0, 2);
    const best = L.ready ? L.daySelect(ts, 12, 'g:' + g + k, { perArtist: 1 }) : U.pick(ks, 12);
    const rest = ks.filter((x) => !pr.includes(x));
    root.innerHTML = `<section class="gh6" style="--c:${h.c || c};--cf:${h.c ? '#14171c' : '#fff'}"><h1>${L.esc(g)}</h1>
        ${pr.map((x, i) => `<a class="pr p${i + 1}" href="${U.alHref(x)}" aria-label="${L.esc(U.album(x).title)}">${U.lp(U.album(x).first)}${U.cv(U.album(x).first)}</a>`).join('')}
        <div class="act6">${U.pbtn('data-gp', 72, g + ' 재생')}${U.btn('data-gs', 'shuf', '섞어 듣기')}</div></section>`
      + (rest.length ? U.sec(L.esc(g) + ' 앨범', U.albums(rest.slice(0, 12))) : '')
      + (best.length ? U.sec(L.esc(g) + ' 추천 곡', U.songs(best, { name: g + ' 추천 곡' }), `explore.html?g=${encodeURIComponent(g)}${k ? '&amp;k=' + k : ''}`) : '')
      + (ts.length ? '' : (L.ready ? U.empty('여기에 해당하는 곡이 아직 없습니다', '다른 종류를 골라 보세요.') : ''));
    root.querySelector('[data-gp]').onclick = () => U.playIds(best.map((t) => t.id).concat(ids).filter((x, i, a) => i < 400 && a.indexOf(x) === i));
    root.querySelector('[data-gs]').onclick = () => U.playIds(U.shufSpread(ts, 300));
    U.sync(); U.repaint();
  }
  LMS.onDoc('click', (e) => { const b = e.target.closest && e.target.closest('#top6 [data-chip]'); if (b) { k = b.dataset.chip; paintTop(); draw(); } });
  L.loadHome().then(() => { if (!LMS.alive()) return; if (!L.home) { root.innerHTML = U.fail(); return; } if (!L.ready) draw(); return L.loadAll().then(() => { if (LMS.alive()) draw(); }); });
})();
