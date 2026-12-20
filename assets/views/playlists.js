
(function () {
  const $ = LMS.$;
  const P = LM.player;
  const toast = LM.toast;
  let data = [];

  function render() {
    $('#plDate').textContent = `오늘의 조합 · ${LM.dayLabel()}`;
    data = LM.playlists.map((p) => {
      const list = LM.playlistDay(p);
      return { ...p, list, secs: list.reduce((a, t) => a + (t.dur || 0), 0) };
    });
    $('#plgrid').innerHTML = data.map((p, i) => `
      <article class="plcard" data-pl="${p.id}">
      <div class="pl-thumb" aria-hidden="true">${p.list.slice(0, 4).map((t) => `<span class="pl-face">${LM.cover(t)}</span>`).join('')}</div>
        <span class="no">${String(i + 1).padStart(2, '0')} · ${p.list.length}곡 · ${LM.fmtLong(p.secs)}</span>
        <h2>${LM.esc(p.name)}</h2>
        <p>${LM.esc(p.desc)}</p>
        <div class="meta"><span>${LM.esc(p.list[0] ? (p.list[0].genreKo || '') : '')}</span><span>${LM.esc(p.list[0] ? (p.list[0].artist || p.list[0].composer || '') : '')}</span></div>
        <div class="acts">
          <button class="play" type="button" data-pl-play="${p.id}">
            <svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>재생
          </button>
          <button type="button" data-pl-add="${p.id}">
            <svg viewBox="0 0 24 24"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/></svg>내 목록에
          </button>
          <a href="${LM.frameHref('pl:' + p.id, { theme: 'lp', go: 1 })}">
            <svg viewBox="0 0 24 24"><path d="M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z"/></svg>액자
          </a>
          ${LM.shareBtn({ url: 'playlists.html?pl=' + encodeURIComponent(p.id), title: p.name + ' — 렛츠뮤직 플레이리스트', text: p.desc || '', label: '공유', ariaLabel: p.name + ' 공유하기' }, 'pl-share')}
        </div>
      </article>`).join('');
    const pg = $('#plgrid'); if (pg) pg.removeAttribute('aria-busy');
    applyPlaylistDeepLink();
  }

  /* 공유 링크 playlists.html?pl=<id> 로 들어오면 그 플레이리스트 카드를 강조하고 곡 목록을 펼쳐 보인다 */
  let plFocusDone = '';
  function applyPlaylistDeepLink() {
    const want = LM.qs('pl', '');
    if (!want) return;
    const p = data.find((x) => x.id === want);
    const card = LMS.$$('#plgrid .plcard').find((c) => c.dataset.pl === want);
    if (!p || !card) return;
    card.classList.add('is-focus');
    if (!card.querySelector('.pl-tracks')) {
      const box = document.createElement('div');
      box.className = 'pl-tracks';
      box.innerHTML = `<div class="pl-tracks-h"><b>공유된 플레이리스트</b><span>${p.list.length}곡 · ${LM.fmtLong(p.secs)}</span></div>
        <ol>${p.list.slice(0, 30).map((t) => `<li><a href="${LM.trackHref(t)}"><b>${LM.esc(t.titleKo || t.title)}</b><span>${LM.esc(t.composerKo || t.composer || t.artist || '—')}</span></a><em>${LM.fmt(t.dur)}</em></li>`).join('')}</ol>`;
      card.appendChild(box);
    }
    if (plFocusDone === want) return;
    plFocusDone = want;
    setTimeout(() => {
      if (!LMS.alive()) return;
      try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { card.scrollIntoView(); }
    }, 80);
  }

  LMS.onDoc('click', (e) => {
    const play = e.target.closest('[data-pl-play]');
    if (play) {
      const p = data.find((x) => x.id === play.dataset.plPlay);
      if (!p || !p.list.length) { toast('아직 곡이 없습니다'); return; }
      P.play(p.list[0].id, p.list.map((t) => t.id));
      return;
    }
    const add = e.target.closest('[data-pl-add]');
    if (add) {
      const p = data.find((x) => x.id === add.dataset.plAdd);
      if (!p) return;
      p.list.forEach((t) => LM.store.add(t.id));
      toast(`${p.list.length}곡을 내 플레이리스트에 담았습니다`);
    }
  });

  $('#shuffleAll').addEventListener('click', () => {
    const pool = data.flatMap((p) => p.list);
    const uniq = [...new Map(pool.map((t) => [t.id, t])).values()];
    if (!uniq.length) { toast('아직 곡이 없습니다'); return; }
    for (let i = uniq.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [uniq[i], uniq[j]] = [uniq[j], uniq[i]]; }
    P.play(uniq[0].id, uniq.map((t) => t.id));
    toast('플레이리스트를 섞어 재생합니다');
  });

  async function boot() {
    LM.miniPlayer();
    await LM.loadFeatured();
    render(); renderQueue();
    const full = await LM.loadAll();
    if (full.length) { render(); renderQueue(); }
    const tk = $('#tickerText'), ft = $('#footCounts');
    if (tk) { tk.innerHTML = `카탈로그 <b class="num" data-roll="${LM.nf(LM.meta.total)}">0</b>곡 · 테마 <b class="num" data-roll="${LM.playlists.length}">0</b>개`; LM.rollNumbers(tk); }
    if (ft) { ft.innerHTML = `플레이리스트 <b class="num" data-roll="${LM.playlists.length}">0</b>개 · 카탈로그 <b class="num" data-roll="${LM.nf(LM.meta.total)}">0</b>곡`; LM.rollNumbers(ft); }
    LMS.playerOn('track', renderQueue);
    LMS.playerOn('state', () => {
      LMS.$$('.qrow').forEach((r) => r.classList.toggle('playing', P.playing && P.current && r.dataset.id === P.current.id));
    });
  }

  /* ---- 지금 내 목록 (브라우저 저장 큐) ---- */
  function renderQueue() {
    const ids = P.queue.length ? P.queue : LM.store.read();
    const q = ids.map((id) => LM.byId[id]).filter(Boolean);
    /* 라우터로 페이지를 옮기면 재생 큐가 그대로 남는다 — 수천 곡 큐가 DOM을 채워 렌더러가 멈추지 않게 앞 120곡만 그린다 */
    const shown = q.slice(0, 120);
    $('#qlist').innerHTML = q.length ? shown.map((t, i) => `
      <li class="qrow ${P.current && P.current.id === t.id ? 'playing' : ''}" data-id="${t.id}" data-i="${i}" draggable="true">
        <span class="idx">${String(i + 1).padStart(2, '0')}</span>
        <span class="thumb" data-tid="${t.id}">${LM.cover(t)}</span>
        <span class="tt"><b>${LM.esc(t.titleKo || t.title)}</b><span>${LM.esc(t.composerKo || t.composer || t.artist || '—')}</span></span>
        <span class="t">${LM.fmt(t.dur)}</span>
        <span class="qmv"><button class="mv" type="button" data-mv="-1" data-id="${t.id}" aria-label="위로 이동">↑</button><button class="mv" type="button" data-mv="1" data-id="${t.id}" aria-label="아래로 이동">↓</button></span>
        <button class="rm" type="button" data-rm="${t.id}" aria-label="큐에서 빼기">✕</button>
      </li>`).join('') + (q.length > shown.length ? `<li class="empty" style="border:0">… 외 ${q.length - shown.length}곡 (이어서 재생됩니다)</li>` : '') : `<li class="empty" style="border:0">아직 담은 곡이 없습니다. 플레이리스트의 <b>내 목록에</b>나 곡 상세의 <b>＋</b>로 담아 보세요.</li>`;
    $('#queueMeta').textContent = q.length ? `${q.length}곡 · ${LM.fmtLong(q.reduce((a, t) => a + (t.dur || 0), 0))}` : '';
    $('#queue').classList.toggle('is-empty', !q.length);
    $('#stack').innerHTML = q.slice(0, 3).map((t) => `<div class="art" data-tid="${t.id}">${LM.cover(t)}</div>`).join('') || '<div class="art"></div>';
  }

  LMS.onDoc('click', (e) => {
    const mv = e.target.closest('[data-mv]');
    if (mv) {
      const list = P.queue.length ? P.queue : LM.store.read();
      const from = list.indexOf(mv.dataset.id);
      const to = from + Number(mv.dataset.mv);
      if (from > -1 && to >= 0 && to < list.length) {
        list.splice(to, 0, list.splice(from, 1)[0]);
        if (P.queue.length) { P.queue = list; P.index = Math.max(0, P.queue.indexOf(P.current && P.current.id)); }
        else LM.store.write(list);
        renderQueue();
      }
      return;
    }
    const rm = e.target.closest('[data-rm]');
    if (rm) {
      LM.store.remove(rm.dataset.rm);
      P.queue = P.queue.filter((id) => id !== rm.dataset.rm);
      if (P.index >= P.queue.length) P.index = P.queue.length - 1;
      renderQueue(); return;
    }
    const row = e.target.closest('.qrow');
    if (row && !e.target.closest('[data-rm]') && !e.target.closest('[data-mv]')) {
      const list = P.queue.length ? P.queue : LM.store.read();
      P.play(row.dataset.id, list); return;
    }
  });

  let dragId = null;
  LMS.onDoc('dragstart', (e) => {
    const r = e.target.closest('.qrow'); if (!r) return;
    dragId = r.dataset.id;
    r.classList.add('drag'); e.dataTransfer.effectAllowed = 'move';
  });
  LMS.onDoc('dragend', () => LMS.$$('.qrow').forEach((r) => r.classList.remove('drag', 'over')));
  LMS.onDoc('dragover', (e) => {
    const r = e.target.closest('.qrow'); if (!r) return;
    e.preventDefault();
    LMS.$$('.qrow').forEach((x) => x.classList.remove('over'));
    r.classList.add('over');
  });
  LMS.onDoc('drop', (e) => {
    const r = e.target.closest('.qrow'); if (!r || !dragId) return;
    e.preventDefault();
    const list = P.queue.length ? P.queue : LM.store.read();
    const from = list.indexOf(dragId), to = list.indexOf(r.dataset.id);
    if (from > -1 && to > -1) {
      list.splice(to, 0, list.splice(from, 1)[0]);
      if (P.queue.length) { P.queue = list; P.index = Math.max(0, P.queue.indexOf(P.current && P.current.id)); }
      else LM.store.write(list);
      renderQueue();
    }
    dragId = null;
  });

  $('#playAll').addEventListener('click', () => {
    const ids = LM.store.read().filter((id) => LM.byId[id]);
    if (!ids.length) { toast('담긴 곡이 없습니다'); return; }
    P.play(ids[0], ids);
  });
  $('#frameMine').addEventListener('click', () => {
    const ids = LM.store.read();
    if (!ids.length) { toast('먼저 담을 곡을 골라 주세요'); return; }
    location.href = LM.frameHref('mine', { theme: localStorage.getItem('letsmusic.frameTheme') || 'lp', go: 1 });
  });
  $('#clearAll').addEventListener('click', () => {
    LM.store.clear(); P.queue = []; P.index = -1; renderQueue(); toast('목록을 비웠습니다');
  });

  boot();
})();
