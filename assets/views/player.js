
(function () {
  const $ = LMS.$;
  const P = LM.player;
  const toast = LM.toast;
  let track = null, list = [];
  const viz = new LM.Visualizer($('#spectrum'), { bars: 64, color: getComputedStyle(document.documentElement).getPropertyValue('--teal').trim() });
  LMS.useViz(viz);
  LM.vizPicker($('#vizPick'));
  LM.volumeControl(P);

  function sameShelf(t) {
    // AI 음원은 같은 컬렉션(앨범) 안에서 다음 곡을 잇는다 — 장르 선반은 78회전·현대음악 중심이라
    if (t.source_type === 'ai') {
      const mine = (LM.tracks || []).filter((x) => x.source_type === 'ai' && x.album === t.album);
      const ids = mine.map((x) => x.id).filter((id) => id !== t.id);
      return [t.id].concat(ids);
    }
    const hits = (LM.tracks || []).filter((x) => x.genreKo === t.genreKo);
    hits.sort((a, b) => LM.quality(b) - LM.quality(a));
    const ids = hits.slice(0, 24).map((x) => x.id);
    if (!ids.includes(t.id)) ids.unshift(t.id);
    return ids;
  }

  let magPromise = null;
  function magazine() {
    if (!magPromise) magPromise = fetch('data/magazine.json?v=' + Date.now()).then((r) => r.json()).catch(() => null);
    return magPromise;
  }
  async function paintMagazine(t) {
    const d = await magazine();
    if (!d) return;
    const hits = (d.articles || []).filter((a) => (a.tracks || []).includes(t.id));
    const el = $('#magLinks');
    if (!hits.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="listen" style="margin-top:24px">
      <div class="lh"><b>이 곡이 실린 읽을거리</b><a href="magazine.html" style="font-size:12px;color:var(--faint)">전체</a></div>
      ${hits.map((a) => `<a href="magazine.html?id=${a.id}" style="display:flex;justify-content:space-between;gap:14px;padding:9px 0;border-top:1px solid var(--rule);font-size:13px"><span>${LM.esc(a.title)}</span><span style="font-size:12px;color:var(--faint);white-space:nowrap">${LM.esc(a.cat)} · ${a.minutes}분</span></a>`).join('')}
    </div>`;
  }

  function render(t) {
    track = t;
    document.title = `${t.titleKo || t.title} — 렛츠뮤직`;
    $('#bigcover').innerHTML = LM.cover(t);
    $('#bigcover').dataset.tid = t.id;
    /* 큰 표지는 선명하게(사진은 큰 크기), 그리고 표지 색감이 번지는 배경 */
    const bi = document.querySelector('#bigcover .cover-art-img');
    const hi = bi && bi.closest('.cover-art') && bi.closest('.cover-art').dataset.hi;
    if (hi && bi.src !== hi) { const im = new Image(); im.onload = () => { if (bi.isConnected) bi.src = hi; }; im.src = hi; }
    let amb = document.querySelector('#lm-view .pg-ambient');
    const asrc = (document.querySelector('#bigcover img') || {}).src;
    if (asrc) { if (!amb) { amb = document.createElement('div'); amb.className = 'pg-ambient'; amb.setAttribute('aria-hidden', 'true'); document.getElementById('lm-view').prepend(amb); } amb.style.backgroundImage = `url("${asrc}")`; }
    const cn = $('#coverNote');
    cn.textContent = [t.source, t.lic, t.year ? t.year + '년' : ''].filter(Boolean).join(' · ');
    /* 곡 고유 표지가 없어 입힌 그림이면 작품·출처를 밝히고, 앨범 표지가 아님을 알린다 */
    const cr = LM.artCredit && LM.artCredit(t);
    if (cr) {
      const br = document.createElement('span'); br.className = 'cover-credit';
      br.innerHTML = `표지 이미지 — 이 곡의 앨범 표지가 아니라 분위기에 맞춘 그림입니다 · <a href="${LM.esc(cr.url)}" target="_blank" rel="noopener">${LM.esc(cr.title)}</a>, ${LM.esc(cr.artist)}${cr.museum ? ' · ' + LM.esc(cr.museum) : ''} · ${LM.esc(cr.license)}`;
      cn.appendChild(br);
    }
    $('#topMeta').innerHTML = `${LM.esc(t.genreKo || '음악')} · ${LM.esc(t.era || '')} · ${LM.fmt(t.dur)}${LM.aiBadge(t, 'inline')}`;
    $('#title').textContent = t.titleKo || t.title;
    const sameName = t.artist && t.composer && t.artist.trim().toLowerCase() === t.composer.trim().toLowerCase();
    $('#byline').innerHTML = `<b>${LM.esc(t.composerKo || t.composer || t.artist || '연주자 미상')}</b>${t.composer ? ' · ' + LM.esc(t.composer) : ''}${t.artist && t.composer && !sameName ? '<br>' + LM.esc(t.artist) : ''}`;
    $('#note').textContent = t.note || '';
/* LDS §18 — 외부 출처 이름 앞에 그 서비스의 심볼(자산이 있는 곳만) */
const SRC_SYMBOL = [['Internet Archive', 'assets/brands/archive-org/symbol.png'], ['archive.org', 'assets/brands/archive-org/symbol.png']];
const srcName = (v) => { const name = v || 'Internet Archive'; const hit = SRC_SYMBOL.find(([k]) => name.startsWith(k)); return hit ? `<span class="srcbrand"><img src="${hit[1]}" alt="" width="14" height="14" loading="lazy" onerror="this.remove()"><span>${LM.esc(name)}</span></span>` : LM.esc(name); };
    const albumName = t.album || t.part || '';
    const albumCell = albumName
      ? `<a class="meta-link" href="explore.html?album=${encodeURIComponent(albumName)}">${LM.esc(albumName)}</a>`
        + LM.shareBtn({ url: 'explore.html?album=' + encodeURIComponent(albumName), title: albumName + ' — 렛츠뮤직 앨범', text: [t.composerKo || t.composer || t.artist, '앨범'].filter(Boolean).join(' · '), ariaLabel: '앨범 공유하기', iconOnly: true }, 'meta-share')
      : '—';
    $('#meta').innerHTML = [
      ['작곡', t.composer || '—'], ['연주', t.artist || '—'], ['수록', t.album || t.part || '—'],
      ['연대', t.year ? t.year + '년' : (t.era || '연도 미상')], ['장르', t.genreKo || '—'], ['무드', (t.moods || []).join(' · ') || '—'],
      ['출처', t.source || 'Internet Archive'], ['검증', '재생 가능 확인 (' + (t.added ? (window.LdsDate ? (window.LdsDate.dateOnly(t.added) || t.added) : t.added) : '—') + ')'],
    ].concat(t.source_type === 'ai' ? [['제작', 'AI 생성' + (t.ai_model ? ' · ' + t.ai_model : '') + ' · ' + (t.lic || 'CC0')]] : []).map(([k, v]) => `<div><dt>${k}</dt><dd>${k === '출처' ? srcName(v) : k === '수록' ? albumCell : LM.esc(v)}</dd></div>`).join('');
    const licText = `${LM.esc(t.lic || 'PD')} · ${LM.esc(t.licKo || '퍼블릭 도메인')}`;
    $('#lic').innerHTML = `<i></i>${t.licUrl ? `<a class="meta-link" href="${LM.esc(t.licUrl)}" target="_blank" rel="noopener">${licText}</a>` : licText}`;
    $('#srclink').href = t.page; $('#srcBtn').href = t.page;
    $('#reportBtn').dataset.lmReport = t.id; $('#reportBtn').hidden = false;
    $('#srclink').textContent = t.source_type === 'ai' ? '출처 · 원본 컬렉션 ↗' : '원본 아카이브 ↗';
    $('#srcBtn').textContent = t.source_type === 'ai' ? '출처 보기 ↗' : '원본 보기 ↗';
    $('#tDur').textContent = LM.fmt(t.dur);
    $('#lyrics').innerHTML = t.lyrics
      ? `<details class="lyrics" open><summary>가사 · ${LM.esc(t.lyrics.lang)}</summary><div class="lyric-body">
           <div class="orig">${t.lyrics.lines.map((l) => `<div>${LM.esc(l)}</div>`).join('')}</div>
           ${t.lyrics.ko ? `<div class="ko">${t.lyrics.ko.map((l) => `<div>${LM.esc(l)}</div>`).join('')}</div>` : ''}
           ${t.lyrics.credit ? `<p class="credit">${LM.esc(t.lyrics.credit)}</p>` : ''}</div></details>`
      : `<p class="no-lyric">기악곡 — 연결된 가사가 없습니다.</p>`;
    $('#frameBtn').href = LM.frameHref('track:' + t.id, { theme: 'lp', go: 1, start: t.id });
    $('#addBtn').textContent = LM.store.has(t.id) ? '✓ 담김' : '＋ 플레이리스트';
    if (window.LetsAuth) {
      paintTrackActs(t);
    }
    $('#footCounts').innerHTML = `카탈로그 <b class="num">${LM.nf(LM.meta.total || 0)}</b>곡 · 모두 즉시 재생`;
    $('#tickerText').innerHTML = `<b>${LM.esc(t.genreKo || '')}</b> · ${LM.nf(LM.meta.total)}곡 중 한 곡`;

    paintMagazine(t);
    list = sameShelf(t);
    const idx = list.indexOf(t.id);
    const upcoming = list.slice(idx + 1).concat(list.slice(0, Math.max(0, idx))).slice(0, 6);
    $('#nextCount').textContent = `${list.length}곡`;
    $('#nextList').innerHTML = upcoming.map((id, i) => {
      const x = LM.byId[id]; if (!x) return '';
      return `<div class="nx" data-goto="${x.id}"><span class="n">${String(i + 1).padStart(2, '0')}</span>
        <span class="th" data-tid="${x.id}">${LM.cover(x)}</span>
        <div><b>${LM.esc(x.titleKo || x.title)}</b><span>${LM.esc(x.composerKo || x.artist || '—')}</span></div>
        <span>${LM.fmt(x.dur)}</span></div>`;
    }).join('') || '<p class="no-lyric">다음 곡이 없습니다.</p>';
  }

  LMS.playerOn('time', (cur) => {
    const d = P.audio.duration || (P.current && P.current.dur) || 0;
    $('#tNow').textContent = LM.fmt(cur);
    $('#tDur').textContent = LM.fmt(d);
    const p = d ? (cur / d) * 100 : 0;
    $('#seek').value = Math.round(p * 10);
    $('#seek').style.setProperty('--p', p + '%');
  });
  LMS.playerOn('state', (s) => {
    const b = $('#playBtn');
    b.innerHTML = s === 'playing'
      ? '<svg viewBox="0 0 24 24"><path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
    b.setAttribute('aria-label', s === 'playing' ? '일시정지' : '재생');
    b.setAttribute('aria-pressed', String(s === 'playing'));
  });
  LMS.playerOn('track', (t) => { if (t && t.id !== (track && track.id)) { render(t); history.replaceState(null, '', '?id=' + encodeURIComponent(t.id)); } });
  // 'error'·'blocked'는 Player가 실제 실패(대체 경로 소진) / 자동재생 차단일 때만 내보낸다.
  // 버퍼링 중 play() 중단(AbortError)은 조용히 넘기므로, 느린 곡에서도 실패 토스트가 뜨지 않는다.
  LMS.playerOn('error', () => toast('이 음원을 불러오지 못했습니다.'));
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

  $('#playBtn').addEventListener('click', () => { if (!track) { toast('재생할 곡이 없습니다 — 목록을 불러온 뒤 다시 시도해 주세요.'); return; } P.toggle(track.id, list.length ? list : [track.id]); });
  $('#shareBtn').addEventListener('click', () => {
    if (!track) { toast('공유할 곡이 없습니다 — 목록을 불러온 뒤 다시 시도해 주세요.'); return; }
    LM.share(LM.trackShare(track));
  });
  $('#prevBtn').addEventListener('click', () => P.prev());
  $('#nextBtn').addEventListener('click', () => P.next());
  $('#seek').addEventListener('input', (e) => P.seek(e.target.value / 1000));
  if (LM.bindInlinePlaybar) LM.bindInlinePlaybar($('#pbar'));
  $('#addBtn').addEventListener('click', () => {
    if (!track) { toast('담을 곡이 없습니다 — 목록을 불러온 뒤 다시 시도해 주세요.'); return; }
    if (window.LetsAuth && LetsAuth.token) { window.LetsPlaylists && LetsPlaylists.picker(track.id); return; }
    if (LM.store.has(track.id)) { LM.store.remove(track.id); $('#addBtn').textContent = '＋ 플레이리스트'; toast('플레이리스트에서 뺐습니다'); }
    else { LM.store.add(track.id); $('#addBtn').textContent = '✓ 담김'; toast('플레이리스트에 담았습니다 (로그인하면 서버에 저장됩니다)'); }
  });
  LMS.onDoc('click', (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) { P.play(go.dataset.goto, list); }
  });
  /* 좋아요(♥)와 취향(👍/👎) — 가운데 컨트롤 좌우에 유튜브 뮤직처럼 배치한다.
     하트=마이페이지 모음, 따봉=취향 학습. 두 버튼은 서로 다른 표에 저장된다. */
  const THUMB_UP = '<svg class="lauth-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 21V9l4.2-6 1.3 1a3 3 0 0 1 1 2.3V9h4.2a2 2 0 0 1 2 2.4l-1.2 7A2.2 2.2 0 0 1 16.3 20H7Z"/><path d="M3 9h4v12H3z"/></svg>';
  const THUMB_DOWN = '<svg class="lauth-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3v12l-4.2 6-1.3-1a3 3 0 0 1-1-2.3V15H6.3a2 2 0 0 1-2-2.4l1.2-7A2.2 2.2 0 0 1 7.7 4H17Z"/><path d="M21 15h-4V3h4z"/></svg>';
  function thumbHTML(t, val) {
    const up = val === 1;
    return '<span class="lauth-re big" data-re="' + LM.esc(t.id) + '" data-lets-title="' + LM.esc(t.titleKo || t.title || '') + '" data-lets-tags="' + LM.esc(LM.trackTags(t).join(',')) + '" data-lets-url="' + LM.esc(location.origin + location.pathname + '?id=' + encodeURIComponent(t.id)) + '" role="group" aria-label="좋아요·싫어요">'
      + '<button type="button" class="lauth-re-b ' + (up ? 'up' : 'down') + '" data-re-val="' + val + '" aria-pressed="false" aria-label="' + (up ? '좋아요' : '싫어요') + '" title="' + (up ? '좋아요 — 곡을 저장하고 취향에 맞는 노래를 추천합니다' : '싫어요 — 취향 추천에서 제외하고 다음 곡으로 넘어갑니다') + '">' + (up ? THUMB_UP : THUMB_DOWN) + '</button></span>';
  }
  function paintTrackActs(t) {
    if (!window.LetsAuth || !t) return;
    const A2 = window.LetsAuth;
    LM._heroTrack = t;
    const td = LMS.byId('trackDown');
    const tu = LMS.byId('trackUp');
    if (td) td.innerHTML = thumbHTML(t, -1);
    if (tu) tu.innerHTML = thumbHTML(t, 1);
    A2.repaint(document);
  }
  LMS.onDoc('lets:prefs', () => { if (track) paintTrackActs(track); });
  LMS.onDoc('lets:likes', () => { if (track) paintTrackActs(track); });
  LMS.onDoc('keydown', (e) => {
    if (e.code === 'Space' && !/INPUT|BUTTON|SUMMARY|A|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); P.toggle(); }
  });

  /* 신고로 내린 곡 — 다른 곡을 대신 보여 주지 않고 내렸다고 알린다 */
  function showDown() {
    track = null;
    const root = $('#title').closest('.detail');
    root.innerHTML = '<div class="track-down"><h1>내린 곡입니다</h1><p>신고가 접수돼 이 곡의 재생을 멈췄습니다. 확인이 끝나면 다시 들을 수 있습니다.</p><a class="btn" href="explore.html">다른 음악 찾기</a></div>';
  }
  LMS.onWin('lm:blocked', (e) => { if (track && e.detail.id === track.id) showDown(); });

  (async function boot() {
    await LM.loadFeatured();
    await LM.loadAll();
    const id = LM.qs('id');
    if (id && LM.isBlocked(id)) { showDown(); return; }
    const t = (id && LM.byId[id]) || LM.tracks.find((x) => x.composer) || LM.tracks[0];
    if (!t) { $('#title').textContent = '카탈로그를 불러오지 못했습니다'; return; }
    render(t);
  })();
})();
