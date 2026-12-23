
(function () {
  const $ = LMS.$;
  const P = LM.player;
  const toast = LM.toast;
  const PAGE = 60;

  const state = {
    q: LM.qs('q', ''), genre: LM.qs('g', ''), era: LM.qs('era', ''), mood: LM.qs('mood', ''),
    region: LM.qs('region', ''), scene: LM.qs('scene', ''), album: LM.qs('album', ''), sort: LM.qs('sort', 'reco'), shown: PAGE,
  };
  let filtered = [];

  const viz = new LM.Visualizer($('#spectrum') || document.createElement('canvas'), { bars: 48 });
  LMS.useViz(viz);
  function chips(el, items, key) {
    el.querySelectorAll('.chip').forEach((c) => c.remove());
    const all = document.createElement('button');
    all.className = 'chip'; all.type = 'button'; all.textContent = '전체';
    all.setAttribute('aria-pressed', String(!state[key]));
    all.addEventListener('click', () => { state[key] = ''; state.shown = PAGE; sync(); });
    el.appendChild(all);
    items.forEach(([name, count]) => {
      const b = document.createElement('button');
      b.className = 'chip'; b.type = 'button';
      b.innerHTML = LM.esc(name) + ' <span class="chip-count">' + count + '</span>';
      b.setAttribute('aria-pressed', String(state[key] === name));
      b.addEventListener('click', () => { state[key] = state[key] === name ? '' : name; state.shown = PAGE; sync(); });
      el.appendChild(b);
    });
  }

  /* ---- 모바일: 분류를 한 줄에 하나씩 보이고, 누르면 아래에서 올라오는 시트(백드롭)에서 하나씩 고른다 ---- */
  const groups = {};
  let mfOpen = false;
  function paintMobile() {
    let box = $('#mfilters');
    if (!box) { box = document.createElement('div'); box.id = 'mfilters'; box.className = 'mfilters'; $('#filters').before(box); }
    const scopeVal = [state.region ? '국내' : '', state.scene ? '현대' : ''].filter(Boolean).join(' · ');
    const cur = { genre: state.genre, scope: scopeVal, era: state.era, mood: state.mood };
    const names = { genre: '장르', scope: '범위', era: '시대', mood: '무드' };
    const rows = Object.keys(names).map((k) => `<button type="button" class="mf-row${cur[k] ? ' set' : ''}" data-mf="${k}" aria-haspopup="dialog">
      <span class="mf-l">${names[k]}</span><span class="mf-v">${LM.esc(cur[k] || '전체')}</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>`).join('');
    const setList = Object.keys(names).map((k) => cur[k]).filter(Boolean);
    /* 한 줄로 접어 두고(조건이 있으면 요약을 보인다), 누르면 4줄이 펼쳐진다 */
    box.classList.toggle('open', mfOpen);
    box.innerHTML = `<button type="button" class="mf-toggle${setList.length ? ' set' : ''}" data-mf-toggle aria-expanded="${mfOpen}">
      <span class="mf-l">필터</span><span class="mf-v">${LM.esc(setList.length ? setList.join(' · ') : '전체')}</span>
      <svg class="mf-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><div class="mf-rows">${rows}</div>`;
  }
  function openSheet(k, src) {
    const names = { genre: '장르', scope: '범위', era: '시대', mood: '무드' };
    const items = k === 'scope' ? [['국내',(LM.tracks||[]).filter((t)=>t.region==='KR').length],['현대',(LM.tracks||[]).filter((t)=>t.scene==='현대').length]] : (groups[k] || []);
    const isOn = (n) => k === 'scope' ? (n === '국내' ? !!state.region && !state.scene : !!state.scene && !state.region) : state[k] === n;
    const none = k === 'scope' ? !state.region && !state.scene : !state[k];
    const totalAll = (LM.tracks || []).length;
    const sh = document.createElement('div');
    sh.className = 'fsheet';
    sh.innerHTML = `<div class="fs-scrim" data-fs="x"></div><div class="fs-card" role="dialog" aria-modal="true" aria-label="${names[k]} 선택">
      <div class="fs-grab"></div><div class="fs-head"><b>${names[k]}</b><button type="button" class="fs-close" data-fs="x" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <ul class="fs-list"><li><button type="button" data-v="" class="${none ? 'on' : ''}"><span>전체</span><em>${LM.nf(totalAll)}곡</em>${none ? '<i>✓</i>' : ''}</button></li>
      ${items.map(([n, c]) => `<li><button type="button" data-v="${LM.esc(n)}" class="${isOn(n) ? 'on' : ''}"><span>${LM.esc(n)}</span><em>${LM.nf(c || 0)}곡</em>${isOn(n) ? '<i>✓</i>' : ''}</button></li>`).join('')}</ul></div>`;
    /* LDS §32-2 필터 버튼 자리에서 고르기 시트가 이어서 펼쳐진다 */
    LM.motionOpen(src, () => {
      document.body.appendChild(sh);
      document.body.classList.add('fs-open');
      requestAnimationFrame(() => sh.classList.add('on'));
      return sh.querySelector('.fs-card');
    });
    const close = () => { sh.classList.remove('on'); document.body.classList.remove('fs-open'); setTimeout(() => sh.remove(), 200); document.removeEventListener('keydown', esc); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    sh.addEventListener('click', (e) => {
      if (e.target.closest('[data-fs="x"]')) { close(); return; }
      const b = e.target.closest('[data-v]'); if (!b) return;
      const v = b.dataset.v;
      if (k === 'scope') { state.region = v === '국내' ? 'KR' : ''; state.scene = v === '현대' ? '현대' : ''; }
      else state[k] = v;
      state.shown = PAGE; sync(); close();
    });
  }
  LMS.onDoc('click', (e) => { const tg = e.target.closest && e.target.closest('[data-mf-toggle]'); if (tg) { mfOpen = !mfOpen; paintMobile(); return; } const r = e.target.closest && e.target.closest('[data-mf]'); if (r) openSheet(r.dataset.mf, r); });

  function buildFilters() {
    const m = LM.meta || {};
    const base=(except)=>{const s={...state};s[except]='';const keep={...state};Object.assign(state,s);const list=(LM.tracks||[]).filter(matches);Object.assign(state,keep);return list;};     const countBy=(list,fn)=>{const map=new Map();list.forEach((t)=>{const v=fn(t);(Array.isArray(v)?v:[v]).forEach((x)=>{if(x!=null&&x!=='')map.set(x,(map.get(x)||0)+1);});});return [...map.entries()].sort((a,b)=>b[1]-a[1]);};     groups.genre = countBy(base('genre'),(t)=>t.genreKo).filter(([,c])=>c>2).slice(0,10);
    groups.era = countBy(base('era'),(t)=>t.year?Math.floor(t.year/10)*10:null).filter(([d])=>d>=1900).sort((a,b)=>a[0]-b[0]).map(([d,c])=>[d+'년대',c]);
    groups.mood = countBy(base('mood'),(t)=>t.moods||[]).slice(0,6);

    paintMobile();
    chips($('#genreGroup'), groups.genre, 'genre');
    const decades = (m.decades || []).filter(([d]) => d >= 1900);
    chips($('#eraGroup'), groups.era, 'era');
    chips($('#moodGroup'), groups.mood, 'mood');
    const lic = (m.licenses || []).map(([name, c]) => [name, c]);
    const licEl=$('#licGroup'); if(licEl){licEl.innerHTML=''; const sec=licEl.closest('section'); if(sec)sec.hidden=true;}
  }

  function matches(t) {
    if (state.genre && t.genreKo !== state.genre) return false;
    if (state.era) {
      const dec = t.year ? Math.floor(t.year / 10) * 10 : null;
      if (String(dec) !== String(state.era).replace('년대', '')) return false;
    }
    if (state.mood && !(t.moods || []).includes(state.mood)) return false;

    if (state.region && t.region !== 'KR') return false;
    if (state.scene && t.scene !== '현대') return false;
    if (state.q && !qMatch(t)) return false;
    if (state.album && t.album !== state.album) return false;
    return true;
  }

  /* ---- 검색: 초성 · 띄어쓰기 무시 · 상황어(밤·비·공부…) ---- */
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const choOf = (str) => { let o = ''; for (const ch of String(str || '')) { const c = ch.charCodeAt(0); o += (c >= 0xAC00 && c <= 0xD7A3) ? CHO[Math.floor((c - 0xAC00) / 588)] : ch; } return o; };
  const squash = (str) => String(str || '').toLowerCase().replace(/[\s·\-_.,'"()]+/g, '');
  /* 상황어 → 무드(분석 moods) 또는 장르 단어. 해당 낱말을 찾으면 그 무드의 곡도 함께 맞춘다. */
  const SITUATION = [
    [/^(밤|야간|잠|수면)/, { mood: '밤' }], [/^(새벽)/, { mood: '새벽' }], [/^(저녁|퇴근|노을)/, { mood: '저녁' }],
    [/^(산책|걷기|드라이브)/, { mood: '산책' }], [/^(공부|집중|작업|독서)/, { mood: '집중' }], [/^(아침|주말|브런치)/, { mood: '주말 아침' }],
    [/^(비|빗소리|우중)/, { mood: '밤', genre: /lofi|로파이|재즈|jazz|피아노|ambient|앰비언트/i }],
  ];
  function qMatch(t) {
    const raw = state.q.trim();
    if (!raw) return true;
    const q = squash(raw);
    const hayParts = [t.title, t.titleKo, t.composer, t.composerKo, t.artist, t.album, t.genreKo, t.year].filter(Boolean);
    const hay = squash(hayParts.join(' '));
    if (hay.includes(q)) return true;
    /* 초성만 입력한 경우(ㅂㅏ… 조합 중인 글자는 제외) */
    if (/^[ㄱ-ㅎ]+$/.test(q) && squash(choOf(hayParts.join(' '))).includes(q)) return true;
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length > 1) {   // 낱말마다 각각 일치(순서 무관)
      const one = (w) => { const k = squash(w); return hay.includes(k) || ((/^[ㄱ-ㅎ]+$/.test(k)) && squash(choOf(hayParts.join(' '))).includes(k)) || sit(t, w); };
      return words.every(one);
    }
    return sit(t, raw);
  }
  function sit(t, w) {
    for (const [re, m] of SITUATION) {
      if (!re.test(w.trim())) continue;
      if (m.mood && (t.moods || []).includes(m.mood)) return !m.genre || m.genre.test((t.genreKo || '') + ' ' + (t.genre || ''));
    }
    return false;
  }

  /* 기본 추천 순서: 1920년대 78rpm "옛 노래"가 동점을 독점하지 않게 한다(분류는 그대로, 순서만) */
  const oldRec = (t) => (t.year && t.year < 1950 ? 1 : 0);
  const hashId = (id) => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

  function sortTracks(list) {
    const l = list.slice();
    const reco = (t) => -LM.quality(t) + oldRec(t);
    if (state.sort === 'old') l.sort((a, b) => (a.year || 9999) - (b.year || 9999));
    else if (state.sort === 'new') l.sort((a, b) => (b.year || 0) - (a.year || 0));
    else if (state.sort === 'title') l.sort((a, b) => String(a.titleKo || a.title).localeCompare(String(b.titleKo || b.title), 'ko'));
    else if (state.sort === 'dur') l.sort((a, b) => (a.dur || 0) - (b.dur || 0));
    else l.sort((a, b) => reco(a) - reco(b) || hashId(a.id) - hashId(b.id));
    return l;
  }

  function sync() {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: state.q, g: state.genre, era: state.era, mood: state.mood, region: state.region, scene: state.scene, album: state.album, sort: state.sort })) {
      if (v && !(k === 'sort' && v === 'reco')) u.set(k, v);
    }
    history.replaceState(null, '', location.pathname + (u.toString() ? '?' + u.toString() : ''));
    const m = LM.meta || {};
    buildFilters();
    filtered = sortTracks((LM.tracks || []).filter(matches));
    render();
    const tk = $('#tickerText'), ft = $('#footCounts');
    if (tk) { tk.innerHTML = `카탈로그 <b class="num" data-roll="${LM.nf(m.total)}">0</b>곡 · 모두 즉시 재생`; LM.rollNumbers(tk); }
    if (ft) { ft.innerHTML = `전체 <b class="num" data-roll="${LM.nf(m.total)}">0</b>곡 · 지금 조건 <b class="num" data-roll="${LM.nf(filtered.length)}">0</b>곡`; LM.rollNumbers(ft); }
    $('#frameFiltered').href = LM.frameHref('query:' + encodeURIComponent(JSON.stringify({ g: state.genre, era: state.era, mood: state.mood, q: state.q, region: state.region, scene: state.scene })), { theme: 'mood', go: 1 });
    LMS.$$('[data-scope]').forEach((b) => {
      const k = b.dataset.scope;
      b.setAttribute('aria-pressed', String(!!state[k]));
    });
  }

  function card(t) {
    const sh = LM.trackShare(t);
    return `<article class="card" data-id="${t.id}">
      <div class="art" data-tid="${t.id}">${LM.cover(t)}${LM.aiBadge(t)}
        ${LM.shareBtn({ url: sh.url, title: sh.title, text: sh.text, ariaLabel: (t.titleKo || t.title) + ' 공유하기', iconOnly: true }, 'card-share')}
        <button class="play" type="button" data-play="${t.id}" aria-label="${LM.esc(t.titleKo || t.title)} 재생">
          <svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>
        </button>
        <div class="card-acts">${LM.acts(t, { small: true })}</div>
      </div>
      <h4><a href="${LM.trackHref(t)}">${LM.esc(t.titleKo || t.title)}</a></h4>
      <p>${LM.esc(t.artist || t.composerKo || t.composer || '—')}</p>
      <span class="dur">${t.region === 'KR' ? '국내 · ' : (t.scene === '현대' ? '현대 · ' : '')}${t.genreKo || ''}${t.year ? ' · ' + t.year : ''}${t.dur ? ' · ' + LM.fmt(t.dur) : ''}</span>
    </article>`;
  }

  function paintAlbumHead() {
    const el = $('#albumHead');
    if (!el) return;
    if (!state.album) { el.hidden = true; el.innerHTML = ''; return; }
    const all = (LM.tracks || []).filter((t) => t.album === state.album);
    const first = all[0] || filtered[0];
    const secs = all.reduce((a, t) => a + (t.dur || 0), 0);
    const who = first ? (first.composerKo || first.composer || first.artist || '') : '';
    el.hidden = false;
    el.innerHTML = `<div class="album-cover">${first ? LM.cover(first) : ''}</div>
      <div class="album-info">
        <div class="eyebrow">ALBUM · 앨범</div>
        <h2>${LM.esc(state.album)}</h2>
        <p>${LM.esc(who)}${who ? ' · ' : ''}${all.length}곡${secs ? ' · ' + LM.fmtLong(secs) : ''}${filtered.length !== all.length ? ' · 지금 조건 ' + filtered.length + '곡' : ''}</p>
        <div class="album-acts">
          <button class="btn" type="button" id="albumPlay"${filtered.length ? '' : ' disabled'}><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>전체 재생</button>
          ${LM.shareBtn({ url: 'explore.html?album=' + encodeURIComponent(state.album), title: state.album + ' — 렛츠뮤직 앨범', text: [who, all.length + '곡'].filter(Boolean).join(' · '), ariaLabel: '앨범 공유하기', label: '공유하기' }, 'album-share')}
          <button class="btn ghost" type="button" id="albumClear">앨범 닫기</button>
        </div>
      </div>`;
  }

  function render() {
    const list = filtered.slice(0, state.shown);
    paintAlbumHead();
    $('#grid').innerHTML = list.map(card).join('');
    const cl = $('#countLine');
    cl.innerHTML = `<b class="num" data-roll="${LM.nf(filtered.length)}">0</b>곡${filtered.length > state.shown ? ` · ${LM.nf(state.shown)}곡 표시 중` : ''}`;
    LM.rollNumbers(cl);
    const g = $('#grid'); if (g) g.removeAttribute('aria-busy');
    $('#more').hidden = filtered.length <= state.shown;
    $('#empty').hidden = filtered.length > 0;
  }

  LMS.onDoc('click', (e) => {
    const play = e.target.closest('[data-play]');
    if (play) { P.play(play.dataset.play, filtered.map((t) => t.id)); return; }
    const add = e.target.closest('[data-add]');
    if (add) { LM.store.add(add.dataset.add); toast('내 플레이리스트에 담았습니다'); return; }
    const ap = e.target.closest('#albumPlay');
    if (ap) { if (filtered.length) P.play(filtered[0].id, filtered.map((t) => t.id)); return; }
    const ac = e.target.closest('#albumClear');
    if (ac) { state.album = ''; state.shown = PAGE; sync(); return; }
    const c = e.target.closest('.card');
    if (c && !e.target.closest('button') && !e.target.closest('a')) { P.play(c.dataset.id, filtered.map((t) => t.id)); }
  });

  let qt = null;
  $('#q').addEventListener('input', (e) => {
    state.q = e.target.value.trim();
    state.shown = PAGE;
    clearTimeout(qt); qt = setTimeout(sync, 180);
  });
  $('#sort').addEventListener('change', (e) => { state.sort = e.target.value; state.shown = PAGE; sync(); });
  LMS.$$('[data-scope]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.scope;
    state[k] = state[k] ? '' : (k === 'region' ? 'KR' : '현대');
    state.shown = PAGE;
    sync();
  }));
  $('#more').addEventListener('click', () => { state.shown += PAGE; render(); });
  $('#playFiltered').addEventListener('click', (e) => {
    e.preventDefault();
    if (!filtered.length) return;
    P.play(filtered[0].id, filtered.map((t) => t.id));
  });

  LMS.playerOn('state', (s) => {
    LMS.$$('.card').forEach((c) => c.classList.toggle('playing', s === 'playing' && P.current && c.dataset.id === P.current.id));
  });

  async function paintMagazine() {
    const mt = $('#magTease');
    if (mt) mt.innerHTML = LM.skel(3);
    try {
      const r = await fetch('data/magazine.json?v=' + Date.now());
      const d = await r.json();
      const picks = ['arirang', 'ambient', 'jazz78', 'korean-now'].map((id) => d.articles.find((a) => a.id === id)).filter(Boolean);
      $('#magTease').innerHTML = picks.map((a) => `
        <a class="magcard" href="magazine.html?id=${a.id}">
          <span class="letter">${LM.esc(a.letter)}</span>
          <span class="cat">${LM.esc(a.cat)}</span>
          <h3>${LM.esc(a.title)}</h3>
          <p>${LM.esc(a.dek)}</p>
          <div class="bottom"><span>약 ${a.minutes}분 · 곡 ${a.tracks.length}개</span><span class="playmini">읽기 →</span></div>
        </a>`).join('');
    } catch (e) { if (mt) mt.innerHTML = ''; /* 매거진이 없으면 밴드를 비워 둔다 */ }
  }

  (async function boot() {
    LM.miniPlayer();
    paintMagazine();
    $('#q').value = state.q;
    if (LM.fr) {}
    const f = await LM.loadFeatured();
    if (f.length) sync();
    const all = await LM.loadAll();
    if (all.length) { buildFilters(); sync(); }
  })();
})();
