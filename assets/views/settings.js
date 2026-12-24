/* 설정 — 화면 모드 · 글자 크기 · 신곡 알림 · 듣기 · 계정 */
(function () {
  const U = window.U6, L = LM, N = window.LMAlert, esc = L.esc, root = LMS.byId('v6'), $ = LMS.$;
  U.top(U.h1('설정'));
  const A = () => window.LetsAuth;
  const cur = () => { if (A()) return A().settings || {}; try { return JSON.parse(localStorage.getItem('lets.auth.settings.v1') || '{}'); } catch (e) { return {}; } };
  const seg = (k, name, opts, v) => `<div class="seg6" role="radiogroup" aria-label="${name}" data-seg="${k}">${opts.map(([o, n]) => `<button type="button" role="radio" data-v="${o}" aria-checked="${o === v}" tabindex="${o === v ? 0 : -1}">${n}</button>`).join('')}</div>`;
  const sw = (k, on) => `<button type="button" role="switch" data-sw="${k}" aria-checked="${!!on}" aria-labelledby="l-${k}"></button>`;
  const MODE = {
    bg: '켜져 있습니다. 사이트를 닫아 두어도 이 기기가 하루 한 번 확인합니다.', open: '켜져 있습니다. 이 브라우저에서는 렛츠뮤직을 열어 둔 동안에만 확인합니다. 휴대전화 홈 화면에 앱으로 추가하면 닫아 둔 때에도 받을 수 있는 기기가 있습니다.',
    denied: '브라우저에서 알림이 막혀 있습니다. 주소창 옆의 사이트 설정에서 알림을 허용해 주세요.', off: '하루 한 번 수집할 때 새 곡이 있으면 하루에 한 건만 알려 드립니다.', none: '이 브라우저는 알림을 지원하지 않습니다. 새로 들어온 곡은 위쪽 종 모양에서 볼 수 있습니다.',
  };
  let mode = 'off', genres = [], news = null, noise = true; try { noise = localStorage.getItem('letsmusic.lpNoise') !== '0'; } catch (e) { /* 무시 */ }
  function draw() {
    const s = cur(), a = A(), on = mode === 'bg' || mode === 'open', gs = news ? Object.keys(news.genres || {}).sort((x, y) => news.genres[y] - news.genres[x]).slice(0, 14) : []; genres.forEach((g) => { if (!gs.includes(g)) gs.push(g); });
    root.innerHTML = `<div class="st6">
      <section><h2>화면 모드</h2><p>기본은 밝은 화면입니다.</p>${seg('theme', '화면 모드', [['light', '라이트'], ['dark', '다크'], ['system', '기기 설정']], s.theme || 'light')}</section>
      <section><h2>글자 크기</h2><p>메뉴와 곡 이름이 함께 바뀝니다.</p>${seg('font_scale', '글자 크기', [['sm', '작게'], ['md', '보통'], ['lg', '크게']], s.font_scale || 'md')}</section>
      <section><div class="sw6"><div><h2 id="l-new">신곡 알림</h2><p>${MODE[mode]}</p></div>${mode === 'none' ? '' : sw('new', on)}</div>
        ${on && gs.length ? `<p style="margin-top:18px">듣고 싶은 장르만 고를 수 있습니다. 고르지 않으면 모두 알려 드립니다.</p><div class="chips6">${gs.map((g) => `<button type="button" data-g="${esc(g)}" aria-pressed="${genres.includes(g)}" class="${genres.includes(g) ? 'on' : ''}">${esc(g)}</button>`).join('')}</div>` : ''}
        <div class="act6"><a class="bt6" href="explore.html?new=1"><span>새로 들어온 곡 보기</span></a></div></section>
      <section><div class="sw6"><div><h2 id="l-noise">판 잡음</h2><p>LP판으로 들을 때 은은한 바늘 소리를 넣습니다.</p></div>${sw('noise', noise)}</div></section>
      <section><h2>계정</h2><p>${a && a.token ? '로그인되어 있습니다. 좋아요와 플레이리스트가 다른 기기와 이어집니다.' : '로그인하면 좋아요와 화면 설정이 다른 기기에서도 이어집니다.'}</p><div class="act6">${a && a.token ? U.btn('data-ac="account"', 'user', '계정 관리') + U.btn('data-ac="out"', 'x', '로그아웃') : `<button type="button" class="bt6 solid" data-lauth="login">${U.ic('user', 20)}<span>로그인</span></button>`}</div></section>
      <section><h2>더 보기</h2><div class="lks"><a href="playlists.html">테마 플레이리스트</a><a href="magazine.html">읽을거리</a><a href="taste.html">내 취향</a><a href="prefs.html">좋아요·싫어요 정리</a><a href="frame.html">액자로 듣기</a><a href="stats.html">수집 현황</a></div></section></div>`;
  }
  const pick = async (b) => { const k = b.closest('[data-seg]').dataset.seg, v = b.dataset.v; if (A() && A().setSettings) await A().setSettings({ [k]: v }); else { const s = Object.assign(cur(), { [k]: v }); localStorage.setItem('lets.auth.settings.v1', JSON.stringify(s)); window.lm6Theme(); } if (LMS.alive()) { draw(); const n = $(`[data-seg="${k}"] [data-v="${v}"]`); if (n) n.focus(); } };
  LMS.onDoc('keydown', (e) => { const r = e.target.closest && e.target.closest('#v6 [role=radio]'); const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!r || !d) return; e.preventDefault(); const a = [...r.parentNode.children]; pick(a[(a.indexOf(r) + d + a.length) % a.length]); });
  LMS.onDoc('click', async (e) => {
    const q = (s) => e.target.closest && e.target.closest('#v6 ' + s); let b;
    if ((b = q('[data-seg] button'))) pick(b);
    else if ((b = q('[data-sw="new"]'))) { b.disabled = true; const on = b.getAttribute('aria-checked') === 'true'; mode = await (on ? N.disable() : N.enable()); if (LMS.alive()) { draw(); L.toast(mode === 'denied' ? '브라우저에서 알림이 막혀 있습니다' : on ? '신곡 알림을 껐습니다' : mode === 'off' ? '알림 허용이 필요합니다' : '신곡 알림을 켰습니다'); } }
    else if (q('[data-sw="noise"]')) { noise = !noise; localStorage.setItem('letsmusic.lpNoise', noise ? '1' : '0'); L.player.setVinylNoise(noise && (localStorage.getItem('letsmusic.deckMode') || 'lp') === 'lp'); draw(); }
    else if ((b = q('[data-g]'))) { const g = b.dataset.g; genres = genres.includes(g) ? genres.filter((x) => x !== g) : genres.concat(g); await N.genres(genres); if (LMS.alive()) draw(); }
    else if ((b = q('[data-ac]'))) { if (b.dataset.ac === 'out') A().logout(); else A().openPanel('account'); }
  });
  LMS.authOn('auth', draw); LMS.onDoc('lets:settings', () => draw());
  draw();
  Promise.all([N.mode(), N.genres(), N.news()]).then((r) => { if (LMS.alive()) { mode = r[0]; genres = r[1]; news = r[2]; draw(); } });
})();
