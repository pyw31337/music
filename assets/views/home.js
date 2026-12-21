
(function () {
  const $ = LMS.$;
  const P = LM.player;
  const toast = LM.toast;
  const byId = () => LM.byId;

  let heroTrack = null;
  let currentShelf = null;
  let daily = null;

  /* ---- 액자 테마 선택 기억 ---- */
  let frameTheme = localStorage.getItem('letsmusic.frameTheme') || 'lp';
  function paintThemePick() {
    LMS.$$('#themePick a').forEach((a) => a.classList.toggle('on', a.dataset.theme === frameTheme));
  }
  LMS.onDoc('click', (e) => {
    const a = e.target.closest('#themePick a');
    if (!a) return;
    e.preventDefault();
    frameTheme = a.dataset.theme;
    localStorage.setItem('letsmusic.frameTheme', frameTheme);
    paintThemePick(); updateFrameGo();
  });
  function updateFrameGo() {
    const list = currentShelf ? 'shelf:' + currentShelf : 'daily';
    $('#frameGo').href = LM.frameHref(list, { theme: frameTheme, go: 1, start: P.current ? P.current.id : undefined });
  }

  /* ---- 턴테이블 판 선택 — LP판 · CD판 · DJ판 (선택 상태 저장) ---- */
  const DECK_KEY = 'letsmusic.deckMode';
  const DJ_RATE_KEY = 'letsmusic.djRate';
  const DECK_MODES = ['lp', 'cd', 'dj'];
  const DECK_LABEL = { lp: 'LP판', cd: 'CD판', dj: 'DJ판' };
  let deckMode = localStorage.getItem(DECK_KEY) || 'lp';
  if (DECK_MODES.indexOf(deckMode) < 0) deckMode = 'lp';
  let lpNoise = true; try { lpNoise = localStorage.getItem('letsmusic.lpNoise') !== '0'; } catch (e) { /* 무시 */ }
  let djRate = parseFloat(localStorage.getItem(DJ_RATE_KEY) || '1');
  if (!(djRate >= 0.75 && djRate <= 1.5)) djRate = 1;
  let revTimer = null;
  let cuePoint = 0;

  function paintDeckRate(r) {
    const out = $('#djPitchOut'); if (out) out.textContent = r.toFixed(2) + 'x';
    const inp = $('#djPitch'); if (inp && Math.abs(parseFloat(inp.value) - r) > 0.001) inp.value = String(r);
    LMS.$$('.dj-pad[data-dj-rate]').forEach((b) => b.classList.toggle('on', Math.abs(parseFloat(b.dataset.djRate) - r) < 0.001));
    const now = $('#djRateNow'); if (now) now.textContent = r.toFixed(2) + 'x';
  }
  function setDeckRate(r, save) {
    r = Math.max(0.75, Math.min(1.5, Math.round(r * 100) / 100));
    if (isNaN(r)) r = 1;
    if (save !== false) djRate = r;
    const tt = $('#turntable');
    const active = deckMode === 'dj' ? r : 1;
    if (tt) {
      tt._lmRate = active;
      tt.style.setProperty('--spin', (5.4 / active).toFixed(3) + 's');
      tt.dataset.rate = active.toFixed(2);
    }
    LM.deckRate = active;
    if (P.audio) {
      try { P.audio.defaultPlaybackRate = active; } catch (e) { /* 무시 */ }
      if (!(tt && tt.classList.contains('scratching'))) {
        try { P.audio.playbackRate = active; } catch (e) { /* 무시 */ }
      }
    }
    paintDeckRate(r);
    if (save !== false) { try { localStorage.setItem(DJ_RATE_KEY, String(r)); } catch (e) { /* 무시 */ } }
  }
  function stopReverse() {
    if (revTimer) { clearInterval(revTimer); revTimer = null; }
    const b = $('#djRev'); if (b) { b.setAttribute('aria-pressed', 'false'); b.classList.remove('on'); }
  }
  function startReverse() {
    if (revTimer) return;
    if (!P.current) { toast('재생할 곡을 먼저 골라 주세요.'); return; }
    try { if (!P.audio.paused) P.audio.pause(); } catch (e) { /* 무시 */ }
    const b = $('#djRev'); if (b) { b.setAttribute('aria-pressed', 'true'); b.classList.add('on'); }
    revTimer = setInterval(() => {
      const a = P.audio;
      if (!isFinite(a.currentTime) || a.currentTime <= 0.001) { try { a.currentTime = 0; } catch (e) { /* 무시 */ } stopReverse(); return; }
      try { a.currentTime = Math.max(0, a.currentTime - 0.06 * (LM.deckRate || 1) * 1.5); } catch (e) { /* 무시 */ }
    }, 50);
    toast('역재생 — 되감는 중');
  }
  function applyDeckMode(mode, announce) {
    if (DECK_MODES.indexOf(mode) < 0) mode = 'lp';
    deckMode = mode;
    try { localStorage.setItem(DECK_KEY, deckMode); } catch (e) { /* 무시 */ }
    const tt = $('#turntable');
    if (!tt) return;
    DECK_MODES.forEach((m) => tt.classList.toggle('mode-' + m, m === deckMode));
    tt.dataset.mode = deckMode;
    LMS.$$('#deckModes .dm-btn[data-deck]').forEach((b) => {
      const on = b.dataset.deck === deckMode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    const dj = $('#djPanel'); if (dj) dj.hidden = deckMode !== 'dj';
    const nb = $('#lpNoise'); if (nb) nb.setAttribute('aria-checked', String(lpNoise));
    if (P.setVinylNoise) P.setVinylNoise(deckMode === 'lp' && lpNoise);
    if (deckMode !== 'dj') stopReverse();
    setDeckRate(djRate, false);
    if (announce) toast(DECK_LABEL[deckMode] + ' 모드' + (deckMode === 'dj' ? ' — 원반을 드래그해 스크래치' : deckMode === 'cd' ? ' — 은빛 CD가 돌아갑니다' : ' — 바이닐 LP가 돌아갑니다'));
  }
  function toggleLpNoise() {
    lpNoise = !lpNoise;
    try { localStorage.setItem('letsmusic.lpNoise', lpNoise ? '1' : '0'); } catch (err) { /* 무시 */ }
    applyDeckMode(deckMode, false);
    toast(lpNoise ? 'LP 노이즈 켬 — 은은한 바이닐 질감' : 'LP 노이즈 끔');
  }
  LMS.onDoc('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && e.target && e.target.id === 'lpNoise') { e.preventDefault(); e.stopImmediatePropagation(); toggleLpNoise(); }
  });
  LMS.onDoc('click', (e) => {
    if (e.target.closest && e.target.closest('#lpNoise')) { e.preventDefault(); e.stopPropagation(); toggleLpNoise(); return; }
    const m = e.target.closest && e.target.closest('#deckModes [data-deck]');
    if (m) { applyDeckMode(m.dataset.deck, true); return; }

    const pad = e.target.closest && e.target.closest('[data-dj-rate]');
    if (pad) { stopReverse(); setDeckRate(parseFloat(pad.dataset.djRate)); return; }
    if (e.target.closest && e.target.closest('#djRev')) { if (revTimer) stopReverse(); else startReverse(); return; }
    if (e.target.closest && e.target.closest('#djCue')) {
      const cur = P.audio && isFinite(P.audio.currentTime) ? P.audio.currentTime : 0;
      cuePoint = cur; toast('큐 포인트 저장 · ' + LM.fmt(cuePoint)); return;
    }
    if (e.target.closest && e.target.closest('#djCueGo')) {
      if (!P.current) { toast('재생할 곡을 먼저 골라 주세요.'); return; }
      try { P.audio.currentTime = Math.max(0, cuePoint); } catch (err) { /* 무시 */ }
      stopReverse(); toast('큐 포인트로 이동 · ' + LM.fmt(cuePoint)); return;
    }
  });
  LMS.onDoc('input', (e) => {
    if (e.target && e.target.id === 'djPitch') { stopReverse(); setDeckRate(parseFloat(e.target.value)); }
  });
  LMS.playerOn('track', () => { stopReverse(); cuePoint = 0; });

  /* ---- 헤더 ---- */
  /* ---- 시각화 ---- */
  const viz = new LM.Visualizer($('#spectrum'), { bars: 72, color: getComputedStyle(document.documentElement).getPropertyValue('--teal').trim() || '#2F5E5F' });
  LMS.useViz(viz);
  LM.vizPicker($('#vizPick'));

  /* ---- 패널 ---- */
  function panelHTML(t) {
    const idx = P.queue.indexOf(t.id);
    const nextIds = P.queue.slice(idx + 1).concat(P.queue.slice(0, Math.max(0, idx))).slice(0, 3);
    const nextItems = nextIds.map((id, i) => {
      const x = byId()[id]; if (!x) return '';
      return `<div class="nx" data-goto="${x.id}"><span class="n">${String(i + 1).padStart(2, '0')}</span>
        <span class="th" data-tid="${x.id}">${LM.cover(x)}</span>
        <div><b>${LM.esc(x.titleKo || x.title)}</b><span>${LM.esc(x.composerKo || x.artist || x.composer || '—')}</span></div>
        <span>${LM.fmt(x.dur)}</span></div>`;
    }).join('');
    const lyrics = t.lyrics ? `
      <details class="lyrics">
        <summary>가사 · ${LM.esc(t.lyrics.lang)}</summary>
        <div class="lyric-body">
          <div class="orig">${t.lyrics.lines.map((l) => `<div>${LM.esc(l)}</div>`).join('')}</div>
          ${t.lyrics.ko ? `<div class="ko">${t.lyrics.ko.map((l) => `<div>${LM.esc(l)}</div>`).join('')}</div>` : ''}
          ${t.lyrics.credit ? `<p class="credit">${LM.esc(t.lyrics.credit)}</p>` : ''}
        </div>
      </details>` : `<p class="no-lyric">기악곡 — 연결된 가사가 없습니다.</p>`;
    return `
      <div class="panel-h">
        <div class="sealbox">${LM.seal(t)}</div>
        <div class="who">
          <div class="role">작곡 · 연주</div>
          <div class="name">${LM.esc(t.composerKo || t.composer || t.artist || '연주자 미상')}</div>
          <div class="life">${LM.esc([t.life, t.composer].filter(Boolean).join(' · '))}</div>
        </div>
      </div>
      <p class="note">${LM.esc(t.note || '')}</p>
      <dl class="meta">
        <div><dt>연주</dt><dd>${LM.esc(t.artist || '—')}</dd></div>
        <div><dt>수록</dt><dd>${LM.esc(t.album || t.part || '—')}</dd></div>
        <div><dt>녹음</dt><dd>${LM.esc(t.year ? t.year + '년' : t.date || '연도 미상')}${t.era ? ' · ' + LM.esc(t.era) : ''}</dd></div>
        <div><dt>출처</dt><dd>${srcName(t.source)}</dd></div>
      </dl>
      <div class="lic">
        <span class="licbadge"><i></i>${LM.esc(t.lic || 'PD')} · ${LM.esc(t.licKo || '퍼블릭 도메인')}</span>
        <a class="srclink" href="${LM.esc(t.page)}" target="_blank" rel="noopener">원본 아카이브 ↗</a>
      </div>
      ${lyrics}
      <div class="panel-next">
        <div class="ph"><span>오늘의 순서</span><span>${LM.esc(t.id === (P.current && P.current.id) ? t.genreKo : '')}</span></div>
        ${nextItems || '<p class="no-lyric">큐가 여기서 끝납니다.</p>'}
        <a class="btn next-all" href="#today">오늘의 12곡 전체 보기 →</a>
      </div>`;
  }

  function renderHero(t) {
    if (!t) return;
    heroTrack = t;
    $('#heroTitle').innerHTML = `<a href="${LM.trackHref(t)}">${LM.esc(t.titleKo || t.title)}</a>`;
    $('#heroSub').innerHTML = `<span><b>${LM.esc(t.composerKo || t.composer || t.artist || '연주자 미상')}</b>${t.composer && t.artist ? ' · ' + LM.esc(t.artist) : ''}</span>
      <span>${LM.esc(t.genreKo || '')}</span><span>${LM.esc(t.era || '')}</span><span class="num">${LM.fmt(t.dur)}</span>`;
    $('#heroDate').textContent = `${daily ? daily.label : ''}${t.year ? ' · ' + t.year : ''} · ${t.lic || 'PD'} · 즉시 재생`;
    $('#tDur').textContent = LM.fmt(t.dur);
    $('#heroLabel').innerHTML = LM.cover(t) + `<span class="label-tag"><b>LET'S MUSIC</b>${LM.esc(t.lic || '')} · ${t.year || '—'}</span>`;
    $('#plinthNote').textContent = `${t.genreKo || '음악'} · ${LM.fmt(t.dur)} · 원본 아카이브 스트리밍`;
    $('#panel').innerHTML = panelHTML(t);
    document.title = `${t.titleKo || t.title} — 렛츠뮤직`;
    const hs = $('#heroShare');
    if (hs) { const sh = LM.trackShare(t); hs.dataset.shareUrl = sh.url; hs.dataset.shareTitle = sh.title; hs.dataset.shareText = sh.text; }
    paintHeroActs(t);
    updateFrameGo();
  }

  /* 히어로(오늘의 레코드) 곡에도 ♥ 좋아요 · 👍👎 취향 표시 — 카드·플레이어와 같은 표에 저장된다 */
  function paintHeroActs(t) {
    if (!window.LetsAuth || !t) return;
    const A = window.LetsAuth;
    const meta = { title: t.titleKo || t.title, subtitle: t.composerKo || t.composer || t.artist || '', url: location.origin + '/music/' + LM.trackHref(t) };
    const like = LMS.byId('heroLike');
    const down = LMS.byId('heroDown');
    const up = LMS.byId('heroUp');
    if (like) like.innerHTML = LM.likeBtn(t.id, Object.assign({ cls: 'big' }, meta));
    if (down) down.innerHTML = singleThumb(t, -1);
    if (up) up.innerHTML = singleThumb(t, 1);
    A.repaint(document);
  }
  function singleThumb(t, val) {
    const up = val === 1;
    return '<span class="lauth-re big" data-re="' + LM.esc(t.id) + '" data-lets-title="' + LM.esc(t.titleKo || t.title) + '" data-lets-tags="' + LM.esc(LM.trackTags(t).join(',')) + '" role="group" aria-label="취향 표시">'
      + '<button type="button" class="lauth-re-b ' + (up ? 'up' : 'down') + '" data-re-val="' + val + '" aria-pressed="false" aria-label="' + (up ? '추천해요' : '별로예요') + '" title="' + (up ? '추천해요 — 장르·템포·보컬·BPM·시대를 내 취향으로 학습합니다' : '별로예요 — 취향에서 덜어 내고 다음 곡으로 넘어갑니다') + '">'
      + (up ? '<svg class="lauth-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 21V9l4.2-6 1.3 1a3 3 0 0 1 1 2.3V9h4.2a2 2 0 0 1 2 2.4l-1.2 7A2.2 2.2 0 0 1 16.3 20H7Z"/><path d="M3 9h4v12H3z"/></svg>'
        : '<svg class="lauth-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3v12l-4.2 6-1.3-1a3 3 0 0 1-1-2.3V15H6.3a2 2 0 0 1-2-2.4l1.2-7A2.2 2.2 0 0 1 7.7 4H17Z"/><path d="M21 15h-4V3h4z"/></svg>')
      + '</button></span>';
  }
  LMS.onDoc('lets:prefs', () => { if (heroTrack) paintHeroActs(heroTrack); });
  LMS.onDoc('lets:likes', () => { if (heroTrack) paintHeroActs(heroTrack); });

  function setPlayingUI(on) {
    $('#disc').classList.toggle('on', on);
    $('#tonearm').classList.toggle('on', on);
    $('#playIcon').innerHTML = on ? '<path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z"/>' : '<path d="M8 5.5v13l11-6.5z"/>';
    LMS.$$('.card').forEach((c) => c.classList.toggle('playing', !!on && P.current && c.dataset.id === P.current.id));
  }

  LMS.playerOn('track', (t) => { renderHero(t); });
  LMS.playerOn('state', (s) => setPlayingUI(s === 'playing'));
  LMS.playerOn('time', (cur) => {
    const d = P.audio.duration || (P.current && P.current.dur) || 0;
    $('#tNow').textContent = LM.fmt(cur);
    $('#tDur').textContent = LM.fmt(d);
    const p = d ? (cur / d) * 100 : 0;
    $('#seek').value = Math.round(p * 10);
    $('#seek').style.setProperty('--p', p + '%');
  });
  // 'error'·'blocked'는 Player가 실제 실패(대체 경로 소진) / 자동재생 차단일 때만 내보낸다.
  // 버퍼링 중 play() 중단(AbortError)은 조용히 넘기므로, 느린 곡에서도 실패 토스트가 뜨지 않는다.
  LMS.playerOn('error', () => toast('이 음원을 불러오지 못했습니다 — 잠시 뒤 다시 시도해 주세요.'));
  LMS.playerOn('blocked', () => toast('재생 버튼을 한 번 더 눌러 주세요.'));
  // 곡을 바꾸면 실제 재생이 시작될 때까지(시간이 흐를 때까지) 로딩 표시를 띄운다.
  // 'loading'은 Player가 waiting/stalled/playing/timeupdate 등 오디오 이벤트로만
  // 켜고 끄는 실제 상태다 — 타이머로 흉내 내지 않는다.
  LMS.playerOn('loading', (on) => {
    const now = $('#tNow'), btn = $('#playBtn');
    btn.classList.toggle('is-loading', !!on);
    btn.setAttribute('aria-busy', on ? 'true' : 'false');
    now.classList.toggle('is-loading', !!on);
    now.textContent = on ? '불러오는 중…' : LM.fmt(P.audio.currentTime);
  });

  $('#playBtn').addEventListener('click', () => {
    stopReverse();
    const ids = daily && daily.tracks.length ? daily.tracks.map((t) => t.id) : (P.queue.length ? P.queue : null);
    const heroId = P.current ? P.current.id : heroTrack && heroTrack.id;
    if (!heroId) { toast('재생할 곡이 없습니다 — 목록을 불러온 뒤 다시 시도해 주세요.'); return; }
    P.toggle(heroId, ids);
  });
  $('#prevBtn').addEventListener('click', () => P.prev());
  $('#nextBtn').addEventListener('click', () => P.next());
  $('#seek').addEventListener('input', (e) => P.seek(e.target.value / 1000));
  /* 음량 — 유튜브 뮤직처럼: 마우스를 올리면 가로 슬라이더(수치 표시)가 열리고, 아이콘을 누르면 음소거. 터치 화면은 누르면 열린다 */
  (function () {
    const vol = $('#vol'), num = $('#volNum'), btn = $('#volBtn'), pop = $('#volPop'), ctl = $('#volCtl');
    if (!vol) return;
    let saved = 90, last = 90;
    try { const v = parseInt(localStorage.getItem('letsmusic.vol') || '90', 10); if (v >= 0 && v <= 100) saved = v; } catch (e) { /* 무시 */ }
    last = saved || 90;
    const paint = () => {
      const v = parseInt(vol.value, 10);
      num.textContent = String(v);
      vol.style.setProperty('--p', v + '%');
      btn.classList.toggle('muted', v === 0);
      btn.classList.toggle('low', v > 0 && v < 40);
      btn.setAttribute('aria-pressed', String(v === 0));
      btn.title = v === 0 ? '음소거 해제' : '음량 ' + v + ' (누르면 음소거)';
    };
    const set = (v) => { vol.value = String(v); P.setVolume(v / 100); try { localStorage.setItem('letsmusic.vol', String(v)); } catch (e) { /* 무시 */ } paint(); };
    const open = (on) => { pop.hidden = !on; btn.setAttribute('aria-expanded', String(on)); };
    vol.addEventListener('input', () => { const v = parseInt(vol.value, 10); if (v > 0) last = v; set(v); });
    const hoverUI = window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    let closeT = null;
    const toggleMute = () => set(parseInt(vol.value, 10) === 0 ? last : 0);
    btn.addEventListener('click', (e) => { e.stopPropagation(); if (hoverUI) toggleMute(); else open(pop.hidden); });
    if (hoverUI) {
      ctl.addEventListener('mouseenter', () => { clearTimeout(closeT); open(true); });
      ctl.addEventListener('mouseleave', () => { clearTimeout(closeT); closeT = setTimeout(() => open(false), 350); });
      ctl.addEventListener('focusin', () => open(true));
    }
    vol.addEventListener('wheel', (e) => { e.preventDefault(); set(Math.max(0, Math.min(100, parseInt(vol.value, 10) + (e.deltaY < 0 ? 5 : -5)))); }, { passive: false });
    document.addEventListener('click', (e) => { if (!pop.hidden && !ctl.contains(e.target)) open(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { open(false); btn.focus(); } });
    set(saved);
  })();
  LMS.onDoc('keydown', (e) => {
    if (e.code === 'Space' && !/INPUT|BUTTON|SUMMARY|A|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); P.toggle(); }
  });

  /* ---- 오늘의 추천 ---- */
  function card(t, shelfId, first) {
    return `<article class="card${t.id === (P.current && P.current.id) ? ' playing' : ''}" data-id="${t.id}"${shelfId ? ` data-shelf="${shelfId}"` : ''}>
      <div class="art" data-tid="${t.id}">${LM.cover(t)}${LM.aiBadge(t)}${first ? '<span class="pickmark">오늘의 한 장</span>' : ''}
        <button class="play" type="button" data-play="${t.id}" aria-label="${LM.esc(t.titleKo || t.title)} 재생">
          <svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>
        </button>
        <div class="card-acts">${LM.acts(t, { small: true })}</div>
      </div>
      <h4>${LM.esc(t.titleKo || t.title)}</h4>
      <p>${LM.esc(t.artist || t.composerKo || t.composer || '—')}</p>
      <span class="dur">${t.year || ''} ${t.year ? '· ' : ''}${LM.fmt(t.dur)}</span>
    </article>`;
  }

  function renderToday(d) {
    $('#todayLabel').textContent = `DAILY · ${d.label}`;
    $('#todayRail').innerHTML = d.tracks.map((t, i) => card(t, null, i === 0)).join('');

    const c = d.composer;
    $('#todayComposer').innerHTML = c ? `
      <div class="tcard-h"><span class="eyebrow">오늘의 작곡가</span><span class="tcard-n num">${c.count}곡</span></div>
      <h3>${LM.esc(c.nameKo)}</h3>
      <p class="tsub">${LM.esc([c.name !== c.nameKo ? c.name : '', c.life].filter(Boolean).join(' · '))}</p>
      <ul class="tlist">${c.tracks.map((t) => `
        <li data-goto="${t.id}"><span class="th" data-tid="${t.id}">${LM.cover(t)}</span>
          <span class="tt"><b>${LM.esc(t.titleKo || t.title)}</b><span>${LM.esc(t.genreKo || '')}</span></span>
          <span class="t num">${LM.fmt(t.dur)}</span></li>`).join('')}</ul>
      <button class="tbtn" type="button" data-composer-play="${LM.esc(c.name)}">${LM.esc(c.nameKo)} 곡 이어 듣기
        <svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></button>` : '<p class="tsub">작곡가 정보를 불러오는 중…</p>';

    const p = d.playlist;
    const secs = p ? p.items.reduce((a, t) => a + (t.dur || 0), 0) : 0;
    $('#todayPlaylist').innerHTML = p ? `
      <div class="tcard-h"><span class="eyebrow">오늘의 플레이리스트</span><span class="tcard-n num">${p.items.length}곡</span></div>
      <h3>${LM.esc(p.name)}</h3>
      <p class="tsub">${LM.esc(p.desc)}</p>
      <div class="tstack">${p.items.slice(0, 3).map((t) => `<span class="th" data-tid="${t.id}">${LM.cover(t)}</span>`).join('')}</div>
      <div class="tactions">
        <button class="tbtn" type="button" data-pl-play="${p.id}">재생
          <svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></button>
        <a class="tbtn ghost" href="${LM.frameHref('pl:' + p.id, { theme: frameTheme, go: 1 })}">액자로</a>
      </div>
      <span class="tmore">${LM.fmtLong(secs)} · <a href="playlists.html">플레이리스트 전체 →</a></span>` : '<p class="tsub">플레이리스트를 불러오는 중…</p>';

    const art = LM.dailyArt();
    const artUrl = art ? (LM.artUrls(art)[0] || '') : '';
    const shelfRef = d.shelves[0] ? 'shelf:' + d.shelves[0].id : 'daily';
    $('#todayArt').href = LM.frameHref(shelfRef, { theme: 'mood', go: 1 });
    $('#todayArt').innerHTML = `
      <div class="tcard-h"><span class="eyebrow">오늘의 그림 · 렛츠아트</span><span class="tcard-n">액자 모드</span></div>
      <div class="tart">${artUrl ? `<img src="${LM.esc(artUrl)}" alt="${LM.esc(art.t || '')}" loading="lazy" data-lds-blur data-fallback="${LM.esc(LM.artUrls(art)[1] || '')}">` : '<span class="tart-empty">렛츠아트 피드</span>'}</div>
      <h3>${LM.esc(art ? (art.t || '') : '그림과 함께')}</h3>
      <p class="tsub">${LM.esc(art ? [art.a, art.y, art.m].filter(Boolean).join(' · ') : '오늘의 그림을 불러오는 중')}</p>
      <span class="tmore">오늘의 선반을 그림과 함께 →</span>`;
  }

  /* ---- 선반 ---- */
  let shelfData = [];
  function shelfIds(id) { const s = shelfData.find((x) => x.id === id); return s ? s.ids : []; }

  function renderShelves(list) {
    shelfData = list || [];
    $('#shelfHolder').innerHTML = shelfData.map((s) => `
      <div class="shelf" id="shelf-${s.id}">
        <div class="shelf-h">
          <h3>${LM.esc(s.name)}</h3><span class="desc">${LM.esc(s.desc)}</span>
          <span class="count">${LM.nf(s.total)}곡 중 ${s.ids.length}곡</span>
        </div>
        <div class="rail">
          ${s.ids.map((id) => { const t = LM.byId[id]; return t ? card(t, s.id) : ''; }).join('')}
        </div>
      </div>`).join('');
    $('#shelfNote').textContent = '테마 선반 열 개 중 오늘은 세 개. 각 선반의 곡도 날마다 조금씩 달라집니다.';
  }

  /* ---- 상호작용 ---- */
  LMS.onDoc('click', (e) => {
    const play = e.target.closest('[data-play]');
    if (play) {
      const id = play.dataset.play;
      if (daily && daily.tracks.some((t) => t.id === id)) { P.play(id, daily.tracks.map((t) => t.id)); }
      else { const shelf = shelfData.find((s) => s.ids.includes(id)); P.play(id, shelf ? shelf.ids : (P.queue.length ? P.queue : daily.tracks.map((t) => t.id))); }
      return;
    }
    const add = e.target.closest('[data-add]');
    if (add) { LM.store.add(add.dataset.add); toast('내 플레이리스트에 담았습니다'); return; }
    const goto = e.target.closest('[data-goto]');
    if (goto) { P.play(goto.dataset.goto, (daily ? daily.tracks : []).map((t) => t.id)); return; }
    const comp = e.target.closest('[data-composer-play]');
    if (comp && daily && daily.composer) { P.play(daily.composer.tracks[0].id, daily.composer.tracks.map((t) => t.id)); return; }
    const pl = e.target.closest('[data-pl-play]');
    if (pl) {
      const p = daily && daily.playlist && daily.playlist.id === pl.dataset.plPlay ? daily.playlist : null;
      if (p && p.items.length) P.play(p.items[0].id, p.items.map((t) => t.id));
      return;
    }
    const c = e.target.closest('.card');
    if (c && !e.target.closest('button')) {
      const t = LM.byId[c.dataset.id];
      const shelf = shelfData.find((s) => s.id === c.dataset.shelf);
      if (!t) return;
      if (shelf) { currentShelf = shelf.id; P.play(t.id, shelf.ids); }
      else P.play(t.id, daily ? daily.tracks.map((x) => x.id) : P.queue);
      updateFrameGo();
    }
  });

  $('#playToday').addEventListener('click', () => {
    if (!daily || !daily.tracks.length) { toast('오늘의 목록을 불러오는 중입니다'); return; }
    P.play(daily.tracks[0].id, daily.tracks.map((t) => t.id));
  });

  /* ---- 시작 ---- */
  function paintWorlds() {
    const tr = LM.tracks || [];
    const kr = tr.filter((t) => t.region === 'KR');
    const md = tr.filter((t) => t.scene === '현대');
    { const el = $('#moreKr'); if (el) el.textContent = LM.nf(kr.length); }
    { const el = $('#moreMd'); if (el) el.textContent = LM.nf(md.length); }
  }

  function updateTicker() {
    const m = LM.meta || {};
    paintWorlds();
    const tk = $('#tickerText'), ft = $('#footCounts');
    if (tk) { tk.innerHTML = `카탈로그 <b class="num" data-roll="${LM.nf(m.total)}">0</b>곡 · 모두 즉시 재생`; LM.rollNumbers(tk); }
    if (ft) { ft.innerHTML = `카탈로그 <b class="num" data-roll="${LM.nf(m.total)}">0</b>곡 · 작곡가 <b class="num" data-roll="${LM.nf(m.composers || 0)}">0</b>명 · 재생 가능 <b class="num" data-roll="100">0</b>%`; LM.rollNumbers(ft); }
  }

  function paintDaily() {
    if (!LM.tracks.length) return;
    daily = LM.daily();
    window.__lmDaily = {
      key: daily.key, label: daily.label,
      hero: daily.hero && (daily.hero.titleKo || daily.hero.title),
      tracks: daily.tracks.map((t) => t.id),
      composer: daily.composer && daily.composer.name,
      playlist: daily.playlist && daily.playlist.id,
      shelves: daily.shelves.map((s) => ({ id: s.id, ids: s.ids })),
      taste: (function () { const p = LM.tasteProfile(); return { likes: p.likes, dislikes: p.dislikes }; })(),
    };
    renderToday(daily);
    renderShelves(daily.shelves);
    if (P.current) {
      /* 다른 화면에서 듣던 곡이 그대로 이어지면 히어로에도 그 곡을 보여 준다 */
      renderHero(P.current);
      setPlayingUI(P.playing);
    } else if (daily.hero) {
      P.setQueue(daily.tracks.map((t) => t.id), 0);
      renderHero(daily.hero);
      setPlayingUI(P.playing);
    }
    if (daily.hero && (!P.queue.length)) P.setQueue(daily.tracks.map((t) => t.id), 0);
    updateFrameGo();
  }

  /* ---- 유튜브 뮤직식 자동 믹스 — 👍 취향 · ♥ 좋아요 (전체 장르 + 장르별) ---- */
  let mixIds = {};
  function mixArt(t) {
    return `<span class="mix-face" data-tid="${LM.esc(t.id)}">${LM.cover(t)}</span>`;
  }
  function mixCardHtml(kind, mix, ids, sub) {
    const mid = kind + ':' + (mix.genre || 'all');
    mixIds[mid] = ids;
    const arts = ids.slice(0, 4).map((x) => LM.byId[x]).filter(Boolean).map(mixArt).join('') || '<span class="mix-face mix-face-empty">♪</span>';
    const kindLabel = kind === 'suggest' ? '✦ 제안 믹스' : kind === 'taste' ? LM.thumbSvg('up') + ' 취향 믹스' : '♥ 좋아요 믹스';
    const share = LM.shareBtn({ url: 'index.html?mix=' + encodeURIComponent(mid), title: mix.title + ' — 렛츠뮤직', text: kindLabel + ' · ' + (mix.sub || sub || (ids.length + '곡')) + ' · ' + (mix.genre || '전체 장르'), ariaLabel: mix.title + ' 공유하기', iconOnly: true }, 'mix-share');
    return `<article class="mixcard ${kind}" data-mix-kind="${kind}" data-mix-id="${LM.esc(mid)}">
      ${share}
      <button type="button" class="mix-art" data-mix-play="${LM.esc(mid)}" aria-label="${LM.esc(mix.title)} 재생">
        <span class="mix-collage">${arts}</span>
        <span class="mix-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></span>
      </button>
      <div class="mix-meta">
        <b class="mix-title">${LM.esc(mix.title)}</b>
        <span class="mix-sub">${LM.esc(mix.sub || sub || (ids.length + '곡'))}</span>
        <span class="mix-kind">${kind === 'suggest' ? '✦ 제안 믹스' : kind === 'taste' ? LM.thumbSvg('up') + ' 취향 믹스' : '♥ 좋아요 믹스'} · ${mix.genre ? LM.esc(mix.genre) : '전체 장르'} · ${ids.length}곡</span>
      </div>
    </article>`;
  }
  function suggestMixesHtml() {
    if (!LM.tracks || !LM.tracks.length) return LM.skel(3) + '<p class="mix-load">제안 믹스를 준비하는 중…</p>';
    const cards = [];
    try { const d = LM.daily(); const ids = (d.tracks || []).map((t) => t.id).filter((id) => LM.byId[id]); if (ids.length) cards.push(mixCardHtml('suggest', { key: 'today', title: '오늘의 믹스', sub: d.label || '오늘의 추천', genre: '오늘' }, ids, ids.length + '곡')); } catch (e) { /* 무시 */ }
    try { (LM.buildShelves(14) || []).slice(0, 7).forEach((s) => { if (s.ids && s.ids.length) cards.push(mixCardHtml('suggest', { key: s.id, title: s.name + ' 믹스', sub: s.desc, genre: s.name }, s.ids, s.ids.length + '곡')); }); } catch (e) { /* 무시 */ }
    if (!cards.length) return '';
    return '<div class="mix-axis suggest"><div class="mix-axis-h"><span class="mix-axis-t">✦ 제안 믹스</span><span class="mix-axis-s">취향이 쌓이기 전에도 바로 들을 수 있게 오늘의 곡과 테마 선반으로 채웠습니다</span></div><div class="mix-rail">' + cards.join('') + '</div></div>';
  }
  function paintMixes() {
    const root = $('#mixRoot');
    if (!root) return;
    const A = window.LetsAuth;
    if (!A || !A.token) {
      mixIds = {};
      root.innerHTML = suggestMixesHtml() + '<div class="mix-suggest-note"><b>로그인하면 나를 위한 믹스가 열립니다</b><span>' + LM.thumbSvg('up') + ' 추천해요·' + LM.thumbSvg('down') + ' 별로예요와 ♥ 좋아요로 취향을 알려 주면 전체 장르와 장르별 자동 믹스가 생깁니다.</span><button type="button" class="btn" data-lauth="login">로그인 · 회원가입</button></div>';
      applyMixDeepLink();
      return;
    }
    if (!LM.analysisReady || !LM.tracks.length) { root.innerHTML = LM.skel(3) + '<p class="mix-load">믹스를 준비하는 중…</p>'; return; }
    const M = LM.buildMixes();
    mixIds = {};
    const axis = (kind, label, ax, hint) => {
      const cards = [];
      if (ax && ax.overall && ax.overall.ids && ax.overall.ids.length) {
        cards.push(mixCardHtml(kind, ax.overall, ax.overall.ids, ax.overall.sub));
        (ax.genres || []).forEach((g) => { if (g.ids && g.ids.length) cards.push(mixCardHtml(kind, g, g.ids, (g.liked ? '좋아요 ' + g.liked + '곡 + ' : '') + g.ids.length + '곡')); });
      }
      return `<div class="mix-axis ${kind}">
        <div class="mix-axis-h">
          <span class="mix-axis-t">${kind === 'suggest' ? '✦ 제안 믹스' : kind === 'taste' ? LM.thumbSvg('up') + ' 취향 믹스' : '♥ 좋아요 믹스'}</span>
          <span class="mix-axis-s">${ax && ax.overall ? LM.esc(ax.overall.sub) : ''}</span>
        </div>
        ${cards.length ? `<div class="mix-rail">${cards.join('')}</div>` : `<p class="mix-hint">${LM.esc(hint)}</p>`}
      </div>`;
    };
    const hasTaste = !!(M.taste && M.taste.overall && M.taste.overall.ids && M.taste.overall.ids.length);
    const hasLikes = !!(M.likes && M.likes.overall && M.likes.overall.ids && M.likes.overall.ids.length);
    root.innerHTML =
      (hasTaste ? axis('taste', '', M.taste, '') : '') +
      (hasLikes ? axis('likes', '', M.likes, '') : '') +
      ((!hasTaste || !hasLikes) ? suggestMixesHtml() : '');
    applyMixDeepLink();
  }

  /* 공유 링크 index.html?mix=<kind>:<genre> 로 들어오면 그 믹스 카드를 강조하고 화면 가운데로 */
  let mixFocusDone = '';
  function applyMixDeepLink() {
    const want = LM.qs('mix', '');
    const cards = LMS.$$('#mixRoot .mixcard');
    cards.forEach((c) => c.classList.toggle('mix-focus', !!want && c.dataset.mixId === want));
    if (!want) return;
    const card = cards.find((c) => c.dataset.mixId === want);
    if (!card || mixFocusDone === want) return;
    mixFocusDone = want;
    setTimeout(() => {
      if (!LMS.alive()) return;
      try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { card.scrollIntoView(); }
    }, 80);
  }

  /* 1단계: 음악 목록을 하나도 받지 못하면 '원반을 올리는 중…'에 멈추지 않고 이유와 다시 시도를 보여 준다. */
  function showLoadError() {
    const note = $('#plinthNote');
    if (!note || LMS.byId('lmLoadError')) return;
    note.textContent = '음악 목록을 불러오지 못했습니다';
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    let last = '';
    try { const v = localStorage.getItem('lm.lastData'); const d = v ? new Date(v) : null; if (d && !isNaN(d)) last = ` <span class="lm-info" tabindex="0" role="button" aria-label="마지막으로 확인된 목록 날짜" data-tip="마지막으로 확인된 목록은 ${window.LdsDate ? window.LdsDate.dateOnly(d) : d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0')} 기준입니다."><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg></span>`; } catch (_) { /* ignore */ }
    const box = document.createElement('div');
    box.id = 'lmLoadError';
    box.className = 'lm-load-error';
    box.setAttribute('role', 'alert');
    box.innerHTML = `<p>${offline ? '인터넷 연결이 끊겨 있습니다. 연결을 확인한 뒤 다시 시도해 주세요.' : '일시적인 네트워크 문제일 수 있습니다. 잠시 후 다시 시도해 주세요.'}${last}</p><button type="button" onclick="location.reload()">다시 시도</button>`;
    note.after(box);
  }

  async function boot() {
    paintThemePick();
    applyDeckMode(deckMode, false);
    if (LM.bindTurntable) LM.bindTurntable($('#turntable'));
    paintMixes();
    if (window.LetsAuth) {
      LMS.authOn('prefs', () => { LM.dailyReset(); paintDaily(); paintMixes(); });
      LMS.authOn('likes', () => { paintMixes(); });
      LMS.authOn('auth', () => { LM.dailyReset(); paintDaily(); paintMixes(); });
    }
    LM.loadArt().then(() => {
      if (!daily) return;
      const art = LM.dailyArt();
      if (art) {
        const img = $('#todayArt .tart img');
        /* 배경 한 장에 위키미디어 원본(500KB+)을 쓰지 않는다 — 화면 폭에 맞는 썸네일 폭으로 */
        const pick = (u) => (u || '').replace(/(\/)(\d+)px-/, `$1${matchMedia('(max-width: 640px)').matches ? 960 : 1280}px-`);
        const url = pick(LM.artUrls(art)[0]);
        if (img && url) { img.src = url; img.dataset.fallback = pick(LM.artUrls(art)[1]) || ''; }
      }
    });
    let artT = null;
    LMS.onWin('lm:art', () => { clearTimeout(artT); artT = setTimeout(() => { if (daily) paintDaily(); }, 500); });
    await LM.loadFeatured();
    updateTicker();
    paintDaily();
    /* 전체 카탈로그(1.34MB gzip)는 첫 화면을 그린 뒤 유휴 시간에 받는다.
       받는 즉시 선반·오늘의 곡을 다시 고른다(지금도 그렇게 동작함). */
    const loadRest = async () => {
      const full = await LM.loadAll();
      if (!LM.tracks || !LM.tracks.length) { showLoadError(); return; }
      if (full.length) {
        updateTicker();
        LM.dailyReset();
        paintDaily();
      }
    };
    if ('requestIdleCallback' in window) requestIdleCallback(loadRest, { timeout: 2600 });
    else setTimeout(loadRest, 1200);
    LMS.onDoc('lets:prefs', () => paintMixes());
    LMS.onDoc('lets:likes', () => paintMixes());
    LMS.onWin('lm:analysis', () => paintMixes());
    /* 분석 메타데이터가 준비되면 믹스를 다시 그린다 */
    LM.loadAnalysis().then(() => { if (LMS.alive()) paintMixes(); });
    LM.loadAll().then(() => { if (LMS.alive()) paintMixes(); });
    LMS.onDoc('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-mix-play]');
      if (!b) return;
      const ids = (mixIds[b.dataset.mixPlay] || []).filter((x) => LM.byId[x]);
      if (!ids.length) return;
      P.play(ids[0], ids);
      const card = b.closest('.mixcard');
      if (card && LM.toast) LM.toast('믹스 재생 — ' + (card.querySelector('.mix-title') || {}).textContent);
    });
    window.__lm = { player: P, viz };
  }
  boot();
})();
