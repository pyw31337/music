/* 재생 화면 (player.html?id=) — 큰 표지와 돌아가는 레코드, 다음 곡·앨범·가사, 판 바꾸기 */
(function () {
  const U = window.U6, L = LM, P = L.player, esc = L.esc, root = LMS.byId('v6'), $ = LMS.$;
  let track = null, list = [], tab = 'next', viz = null, mag = null, cue = 0, rev = 0;
  U.top('');
  const get = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 무시 */ } };
  let deck = ['lp', 'cd', 'dj'].includes(get('letsmusic.deckMode', 'lp')) ? get('letsmusic.deckMode', 'lp') : 'lp';
  let noise = get('letsmusic.lpNoise', '1') !== '0';
  let rate = Math.min(1.5, Math.max(.75, parseFloat(get('letsmusic.djRate', '1')) || 1));

  root.innerHTML = `<div class="np6" id="np" style="--h:220;--s:6%">
    <header class="hd"><a class="logo6" href="index.html" aria-label="Let's Music 홈"><img src="favicon-64.png?v=20261217cd" alt="" width="28" height="28"><b>Let's Music</b></a><a href="explore.html" id="npAl"></a>
      <div><a class="bt6" id="npFrame" href="#" aria-label="액자로 보기">${U.ic('frame', 20)}<span>액자로 보기</span></a><button type="button" class="bt6" id="npRep" aria-label="신고하기">${U.ic('flag', 20)}<span>신고</span></button><button type="button" class="ib6" data-back aria-label="재생 화면 닫기" title="닫기">${U.ic('down')}</button></div></header>
    <div class="bd"><div class="dk6" id="deck"><div class="lp6 main disc"><span class="lb cv6"></span></div><div class="sl" id="bigcover"></div></div>
      <div class="sd"><h1 id="npT">불러오는 중</h1><p class="who" id="npW"></p><div class="act6" id="npA"></div>
        <div class="tbs" role="tablist" id="npTabs"></div><div class="pn" id="npP" role="tabpanel"></div></div></div>
    <div class="pc6"><div class="wv6"><canvas id="spectrum" aria-hidden="true"></canvas><div id="scrub" hidden><b></b></div></div>
      <div class="sk"><span id="tNow">0:00</span><input class="r6" id="seek" data-lds-native type="range" min="0" max="1000" step="any" value="0" aria-label="재생 위치"><span id="tDur">0:00</span></div>
      <div class="ct6"><div class="s"><button type="button" class="bt6" id="deckBtn" aria-haspopup="menu">${U.ic('album', 20)}<span></span></button><div id="vizPick"></div></div>
        <div class="c"><button type="button" class="ic" data-c="shuf" aria-label="섞어 듣기">${U.ic('shuf')}</button><button type="button" class="ic" data-c="prev" aria-label="이전 곡">${U.ic('prev')}</button>
          <button type="button" class="pl6" style="--z:68px" id="playBtn" aria-label="재생">${U.PLAY}</button><button type="button" class="ic" data-c="next" aria-label="다음 곡">${U.ic('skip')}</button><button type="button" class="ic" data-c="rep"></button></div>
        <div class="e"><button type="button" class="ic" data-c="queue" aria-label="재생목록" title="재생목록">${U.ic('queue')}</button><button type="button" class="ic" data-c="vol" aria-label="음소거">${U.ic('vol')}</button><input class="r6" id="npVol" data-lds-native type="range" min="0" max="100" style="max-width:110px;--rc:currentColor" aria-label="음량"></div></div>
      <div id="dj" class="act6" style="margin-top:12px;justify-content:center" hidden><label style="display:flex;align-items:center;gap:10px;font-size:14px;width:260px">빠르기<input class="r6" id="djPitch" data-lds-native type="range" min="0.75" max="1.5" step="0.01" aria-label="재생 빠르기"><output id="djOut" style="min-width:44px"></output></label><button type="button" class="bt6" data-dj="1"><span>제 속도</span></button><button type="button" class="bt6" data-dj="rev" aria-pressed="false"><span>거꾸로</span></button><button type="button" class="bt6" data-dj="cue"><span>여기 기억</span></button><button type="button" class="bt6" data-dj="go"><span>기억한 곳으로</span></button></div>
    </div><div class="nf6" id="npI"></div></div>`;
  const np = $('#np'), dk = $('#deck'), seek = $('#seek');

  /* ── 판 ── */
  const NAME = { lp: 'LP', cd: 'CD', dj: 'DJ' };
  function setRate(r, save) {
    r = Math.round(Math.min(1.5, Math.max(.75, r)) * 100) / 100; if (save) { rate = r; put('letsmusic.djRate', String(r)); }
    const on = deck === 'dj' ? rate : 1; dk._lmRate = on; L.deckRate = on;
    try { P.audio.defaultPlaybackRate = on; P.audio.playbackRate = on; } catch (e) { /* 무시 */ }
    $('#djPitch').value = rate; $('#djPitch').style.setProperty('--p', (rate - .75) / .75 * 100 + '%'); $('#djOut').textContent = rate.toFixed(2) + '배';
  }
  function stopRev() { clearInterval(rev); rev = 0; const b = $('[data-dj="rev"]'); if (b) { b.setAttribute('aria-pressed', 'false'); b.classList.remove('on'); } }
  function setDeck(m) {
    deck = m; put('letsmusic.deckMode', m); dk.classList.toggle('cd', m === 'cd'); $('#dj').hidden = m !== 'dj';
    $('#deckBtn span').textContent = NAME[m] + '판'; P.setVinylNoise(m === 'lp' && noise); if (m !== 'dj') stopRev(); setRate(rate);
  }
  $('#deckBtn').onclick = (e) => U.pop(e.currentTarget, [
    ...['lp', 'cd', 'dj'].filter((m) => m !== deck).map((m) => ({ icon: 'album', text: NAME[m] + '판으로 바꾸기', run: () => setDeck(m) })),
    deck === 'lp' && { icon: 'set', text: noise ? '판 잡음 끄기' : '판 잡음 켜기', run: () => { noise = !noise; put('letsmusic.lpNoise', noise ? '1' : '0'); setDeck('lp'); L.toast(noise ? '판 잡음을 켰습니다' : '판 잡음을 껐습니다'); } },
  ]);
  $('#djPitch').oninput = (e) => { stopRev(); setRate(+e.target.value, true); };
  $('#dj').addEventListener('click', (e) => {
    const b = e.target.closest('[data-dj]'); if (!b || !P.current) return; const k = b.dataset.dj, a = P.audio;
    if (k === '1') { stopRev(); setRate(1, true); }
    else if (k === 'cue') { cue = a.currentTime || 0; L.toast(L.fmt(cue) + ' 자리를 기억했습니다'); }
    else if (k === 'go') { stopRev(); a.currentTime = cue; }
    else if (rev) stopRev();
    else { a.pause(); b.setAttribute('aria-pressed', 'true'); b.classList.add('on'); rev = setInterval(() => { if (!(a.currentTime > .01)) { stopRev(); return; } a.currentTime = Math.max(0, a.currentTime - .09 * rate); }, 50); }
  });
  L.bindTurntable(dk);
  /* 표지를 좌우로 끌면 이전·다음 곡 */
  const step = (d) => { if (P.current && mine()) { if (d > 0) P.next(); else P.prev(); return; } const i = track ? list.indexOf(track.id) : -1, id = i < 0 ? '' : list[(i + d + list.length) % list.length]; if (id && L.byId[id] && id !== track.id) P.play(id, list); };
  U.swipe($('#bigcover'), step);
  /* 파형 위를 끌면 그 자리로 */
  (function (c) {
    let on = false, tip = $('#scrub'); const at = (e) => { const r = c.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
    const show = (e) => { const f = at(e), d = (mine() && P.len) || track.dur || 0; tip.hidden = false; tip.style.left = f * 100 + '%'; tip.querySelector('b').textContent = L.fmt(f * d); return f; };
    c.addEventListener('pointerdown', (e) => { if (e.button || !mine()) return; on = true; try { c.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ } show(e); });
    c.addEventListener('pointermove', (e) => { if (on) show(e); });
    c.addEventListener('pointerup', (e) => { if (!on) return; on = false; P.seek(show(e)); tip.hidden = true; }); c.addEventListener('pointercancel', () => { on = false; tip.hidden = true; });
  })($('#spectrum'));
  LMS.scope.cleanups.push(stopRev);

  /* ── 다음 곡 ── */
  function shelf(t) {
    if (P.current && P.current.id === t.id && P.queue.length > 1) return P.queue.slice();
    const k = U.keyOf(t), al = k ? (U.groups().get(k) || []).map((x) => x.id) : [];
    if (al.length > 1) return al.slice(al.indexOf(t.id)).concat(al.slice(0, al.indexOf(t.id)));
    const same = L.tracks.filter((x) => x.genreKo === t.genreKo && x.id !== t.id && U.isOld(x) === U.isOld(t)).sort((a, b) => L.quality(b) - L.quality(a)).slice(0, 80);
    return [t.id].concat(L.daySelect(same, 24, 'next:' + t.genreKo, { perArtist: 2 }).map((x) => x.id));
  }
  function panel() {
    const t = track, k = U.keyOf(t), al = k ? U.groups().get(k) || [] : [], tabs = [['next', '다음 곡']];
    if (al.length > 1) tabs.push(['album', '앨범']); if (t.lyrics) tabs.push(['lyric', '가사']);
    if (!tabs.some((x) => x[0] === tab)) tab = 'next';
    $('#npTabs').innerHTML = tabs.map(([v, n]) => `<button type="button" role="tab" data-tab="${v}" aria-selected="${v === tab}">${n}</button>`).join('');
    const i = list.indexOf(t.id), nx = list.slice(i + 1).concat(list.slice(0, Math.max(0, i))).map((id) => L.byId[id]).filter(Boolean).slice(0, 20);
    const ly = t.lyrics;
    $('#npP').innerHTML = tab === 'album' ? U.songs(al, { num: 1, cover: false, who: false, cls: 'ls6' })
      : tab === 'lyric' ? `<div class="ly" style="padding:6px 10px;font-size:16px">${ly.lines.map((l, j) => `<div style="line-height:1.6;margin-bottom:${ly.ko ? 8 : 0}px">${esc(l) || '&nbsp;'}${ly.ko && ly.ko[j] ? `<small style="display:block;font-size:14px;opacity:.7">${esc(ly.ko[j])}</small>` : ''}</div>`).join('')}${ly.credit ? `<p style="font-size:13px;opacity:.7">${esc(ly.credit)}</p>` : ''}</div>`
        : nx.length ? U.songs(nx, { cls: 'ls6', ids: list }) : '<p style="padding:10px;opacity:.75">이어질 곡이 없습니다.</p>';
    U.sync();
  }
  $('#npTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b && track) { tab = b.dataset.tab; panel(); } });

  function info(t) {
    const cr = L.artCredit && L.artCredit(t), rows = [['작곡', U.composerLink(t, t.composer)], ['연주', U.artistLink(t, t.artist)], ['앨범', t.album && !U.is78(t) ? U.alName(t) : ''], ['카탈로그', U.catalog(t)], ['녹음', t.year ? t.year + '년' : ''], ['장르', t.genreKo], ['분위기', (t.moods || []).join(', ')], ['만든 방법', L.isAi(t) ? 'AI 생성' + (t.ai_model ? ', ' + t.ai_model : '') : ''], ['재생 확인', t.added ? U.date(String(t.added).slice(0, 10)) : '']].filter((r) => r[1]);
    $('#npI').innerHTML = `<section><h2>곡 정보</h2>${t.note ? `<p>${esc(t.note)}</p>` : ''}<dl>${rows.map((r) => `<div><dt>${r[0]}</dt><dd>${(r[0] === '작곡' || r[0] === '연주') ? r[1] : esc(r[1])}</dd></div>`).join('')}</dl></section>
      <section><h2>이용 조건과 출처</h2><p>${t.licUrl ? `<a href="${esc(t.licUrl)}" target="_blank" rel="noopener">${esc(t.licKo || t.lic)}</a>` : esc(t.licKo || t.lic || '퍼블릭 도메인')}</p><p><a href="${esc(t.page)}" target="_blank" rel="noopener">원본 보기</a> (${esc(t.source || 'Internet Archive')})</p>${cr ? `<p style="font-size:13px;opacity:.75">표지는 앨범 표지가 아니라 분위기에 맞춘 그림입니다. <a href="${esc(cr.url)}" target="_blank" rel="noopener">${esc(cr.title)}</a>, ${esc(cr.artist)}${cr.museum ? ', ' + esc(cr.museum) : ''}, ${esc(cr.license)}</p>` : ''}<div id="npMag"></div></section>`;
    (mag = mag || fetch('data/magazine.json').then((r) => r.json()).catch(() => null)).then((d) => {
      const el = $('#npMag'); if (!d || !el || track !== t) return;
      const h = d.articles.filter((a) => (a.tracks || []).includes(t.id));
      if (h.length) el.innerHTML = '<h2 style="margin-top:24px">이 곡이 실린 읽을거리</h2>' + h.map((a) => `<a class="rd" href="magazine.html?id=${encodeURIComponent(a.id)}">${esc(a.title)}</a>`).join('');
    });
  }
  function render(t, keep) {
    track = t; const n = U.name(t), k = U.keyOf(t), a = k && U.album(k), tone = L.home && L.home.tones[L.identOf(t)];
    document.title = n + ' — 렛츠뮤직';
    np.style.setProperty('--h', tone ? tone[0] : [...String(L.identOf(t) || t.id)].reduce((x, c) => (x * 31 + c.charCodeAt(0)) % 360, 7)); np.style.setProperty('--s', (tone ? Math.max(12, tone[1]) : 18) + '%');
    const lp = $('.dk6 .lp6'), lb = $('.dk6 .lb'); lp.classList.toggle('b', U.is78(t)); lb.dataset.tid = t.id; lb.innerHTML = L.cover(t);
    $('#bigcover').innerHTML = U.cv(t); const im = $('#bigcover img'), box = $('#bigcover .cover-art'); if (im && box && box.dataset.hi && im.src !== box.dataset.hi) { const x = new Image(); x.onload = () => { if (im.isConnected) im.src = x.src; }; x.src = box.dataset.hi; }
    const al = $('#npAl'); al.textContent = a ? a.title : t.genreKo || ''; al.href = a ? U.alHref(k) : 'explore.html?g=' + encodeURIComponent(t.genreKo || '');
    $('#npT').textContent = n; $('#npT').classList.toggle('long', n.length > 22);
    const co = t.composerKo || t.composer, wHtml = U.whoLink(t) + (co && t.artist && co !== t.artist ? `<small>${U.composerLink(t, co)} 작곡</small>` : ''), wEl = $('#npW');
    wEl.innerHTML = wHtml; wEl.hidden = !wHtml.replace(/<[^>]*>/g, '').trim();   // 아티스트가 비면 빈 슬롯 숨김
    $('#npA').innerHTML = U.heart(t, true) + U.btn('data-c="add"', 'add', '담기') + `<button type="button" class="bt6 ico" data-c="share" aria-label="공유하기">${U.ic('share', 20)}</button>`;
    $('#npFrame').href = P.current && P.current.id === t.id ? L.frameHref('now', { go: 1, start: t.id }) : L.frameHref('track:' + t.id, { go: 1, start: t.id }); $('#npRep').dataset.lmReport = t.id;
    $('#tDur').textContent = L.fmt(t.dur);
    if (!keep || !list.includes(t.id)) list = shelf(t);
    panel(); info(t); U.repaint();
  }
  function down() { track = null; root.innerHTML = `<div style="padding:24px">${U.empty('내린 곡입니다', '신고가 접수돼 이 곡의 재생을 멈췄습니다. 확인이 끝나면 다시 들을 수 있습니다.', '<a class="bt6 solid" href="explore.html">다른 음악 찾기</a>')}</div>`; }

  /* ── 조작 ── */
  $('#playBtn').onclick = () => { if (!track) return; stopRev(); P.toggle(track.id, list.length ? list : [track.id]); };
  const paintRep = () => { const b = $('[data-c="rep"]'); if (!b) return; const m = P.repeat; b.innerHTML = m === 'one' ? L.PBI.rep1 : L.PBI.rep; b.classList.toggle('on', m !== 'off'); b.setAttribute('aria-label', m === 'one' ? '한 곡 반복' : m === 'all' ? '전체 반복' : '반복 꺼짐'); };
  const paintShuf = () => { const b = $('[data-c="shuf"]'); if (b) { b.classList.toggle('on', P.shuffle); b.setAttribute('aria-pressed', String(P.shuffle)); } };
  const vol = $('#npVol'), paintVol = () => { const v = Math.round(P.audio.volume * 100); if (P._fadeVol != null) return; vol.value = v; vol.style.setProperty('--p', v + '%'); $('[data-c="vol"]').style.opacity = v ? 1 : .45; };
  const setVol = (v) => { P.setVolume(v / 100); put('letsmusic.vol', String(v)); paintVol(); }; let last = 90;
  vol.oninput = () => setVol(+vol.value);
  np.addEventListener('click', (e) => {
    if (e.target.closest('[data-back]')) { if (history.length > 1 && history.state) history.back(); else L.router.go('home', 'index.html', true); return; }
    const b = e.target.closest('[data-c]'); if (!b) return; const c = b.dataset.c;
    if (c === 'prev') P.prev(); else if (c === 'next') { if (P.current) P.next(); else if (list[1]) P.play(list[1], list); }
    else if (c === 'shuf') { P.setShuffle(!P.shuffle); L.toast(P.shuffle ? '섞어 듣기를 켰습니다' : '섞어 듣기를 껐습니다'); }
    else if (c === 'rep') { const m = P.cycleRepeat(); L.toast(m === 'one' ? '한 곡만 반복합니다' : m === 'all' ? '목록을 반복합니다' : '반복을 껐습니다'); }
    else if (c === 'queue') { e.stopPropagation(); if (document.body.classList.contains('qp-open')) L.closeQueueDrawer(); else L.openQueueDrawer('q'); }
    else if (c === 'vol') { const v = Math.round(P.audio.volume * 100); if (v) { last = v; setVol(0); } else setVol(last); }
    else if (c === 'add' && track) L.openAddToPlaylist(track.id); else if (c === 'share' && track) L.share(L.trackShare(track));
  });
  const mine = () => track && P.current && P.current.id === track.id;
  seek.oninput = () => { if (mine()) P.seek(seek.value / 1000); };
  const paintTime = () => { if (mine()) L.paintSeek(seek, $('#tNow'), $('#tDur')); };
  LMS.playerOn('time', paintTime); LMS.playerOn('frame', paintTime);
  const state = () => { const b = $('#playBtn'); if (!b) return; const on = !!P.playing && mine(); b.innerHTML = on ? U.PAUSE : U.PLAY; b.setAttribute('aria-label', on ? '일시정지' : '재생'); U.sync(); };
  LMS.playerOn('state', state);
  LMS.playerOn('track', (t) => { if (!t || !track || t.id === track.id) { state(); return; } stopRev(); cue = 0; list = P.queue.slice(); render(t, true); history.replaceState(history.state, '', 'player.html?id=' + encodeURIComponent(t.id)); setRate(rate); state(); });
  LMS.playerOn('queue', () => { if (track && P.queue.includes(track.id)) { list = P.queue.slice(); if (tab === 'next') panel(); } });
  LMS.playerOn('shuffle', paintShuf); LMS.playerOn('repeat', paintRep); LMS.playerOn('volume', paintVol);
  LMS.playerOn('error', () => L.toast('이 음원을 불러오지 못했습니다'));
  LMS.playerOn('blocked', () => L.toast('재생 버튼을 한 번 더 눌러 주세요'));
  LMS.playerOn('loading', (on) => { const b = $('#playBtn'); if (b) { b.classList.toggle('is-loading', !!on); b.setAttribute('aria-busy', String(!!on)); } });
  LMS.onWin('lm:blocked', (e) => { if (track && e.detail.id === track.id) down(); });
  paintRep(); paintShuf(); paintVol(); setDeck(deck);
  if (matchMedia('(min-width:861px)').matches) { viz = new L.Visualizer($('#spectrum'), { bars: 96, color: getComputedStyle(np).color }); LMS.useViz(viz); L.vizPicker($('#vizPick')); viz.playing = P.playing; LMS.onDoc('lets:settings', () => { viz.color = getComputedStyle(np).color; }); }

  (async function () {
    const id = L.qs('id', '') || (P.current && P.current.id) || '';
    await L.loadHome(); let t = L.byId[id]; if (t && LMS.alive()) { render(t); paintTime(); state(); }
    /* 전체 카탈로그(playable_catalog.json.gz, 12만 곡 10MB gzip)는 첫 화면을 그린 뒤 유휴 시간에 받는다.
       곡이 home.json 에 없을 때만 바로 받아 찾는다. 받는 즉시 다음 곡 목록·같은 장르를 다시 그린다. */
    const finish = async () => {
      await L.loadAll(); if (!LMS.alive()) return;
      if (id && L.isBlocked(id)) { down(); return; }
      t = L.byId[id] || (id ? null : L.daily().hero);
      if (!t) { root.innerHTML = `<div style="padding:24px">${id && L.tracks.length ? U.empty('곡을 찾지 못했습니다', '주소가 바뀌었거나 내려간 곡입니다.', '<a class="bt6 solid" href="explore.html">다른 음악 찾기</a>') : U.fail()}</div>`; return; }
      if (!track || track.id === t.id) { list = []; render(t); }
      paintTime();
      state();
    };
    if (t) {
      if ('requestIdleCallback' in window) requestIdleCallback(finish, { timeout: 4000 });
      else setTimeout(finish, 2500);
    } else {
      finish();
    }
  })();
})();
