/* 아티스트 (artist.html?a=<slug>) — 아티스트별 곡·앨범·비슷한 아티스트.
   data/artists_index.json 으로 이름·곡 수를 먼저 보여 주고, 이미 받아 둔 전체 카탈로그(L.loadAll)에서 같은 슬러그의 곡을 모은다(100% 라이브).
   아티스트 한 명의 기준은 assets/ui6.js 의 U.artistSlug·U.artistNames — scripts/build_artists.py 와 같은 규칙이다. */
(function () {
  const U = window.U6, L = LM, P = L.player, esc = L.esc, root = LMS.byId('v6');
  const raw = L.qs('a', '').trim();
  const slug = raw ? (U.artistSlug(raw) || raw) : '';
  const PAGE = 80;
  U.top('');
  if (!slug) { notFound(); return; }
  root.innerHTML = '<div class="lds-skeleton hy6" style="height:300px"></div>' + U.sk(6);

  function notFound() {
    U.back('둘러보기', 'explore.html');
    document.title = '아티스트 — 렛츠뮤직';
    root.innerHTML = U.empty('아티스트를 찾지 못했습니다', '이름이 바뀌었거나 아직 수록되지 않은 아티스트입니다.', '<a class="bt6 solid" href="explore.html">다른 음악 찾기</a>');
  }
  const hueOf = (s) => [...String(s || '')].reduce((x, c) => (x * 31 + c.codePointAt(0)) % 360, 7);
  const hcls = (name) => (name.length > 34 ? 'long xlong' : name.length > 16 ? 'long' : '');

  /* 색인에서 먼저 이름만 보여 준다(카탈로그 10MB 를 기다리는 동안) */
  function peek(entry) {
    const name = entry[1];
    root.innerHTML = `<section class="ah6" style="--h:${hueOf(slug)};--s:20%"><div class="sl"><span class="lds-skeleton cv6" aria-hidden="true"></span></div>
      <div class="in"><p class="meta" style="margin:0 0 10px">아티스트</p><h1 class="${hcls(name)}">${esc(name)}</h1>
      <p class="meta">${L.nf(entry[2])}곡${entry[3] ? ' · ' + esc(entry[3]) : ''}</p></div></section><div class="lds-skeleton-group" aria-busy="true" aria-label="불러오는 중"><span class="lds-skeleton lds-skeleton--text" aria-hidden="true"></span><span class="lds-skeleton lds-skeleton--text" aria-hidden="true"></span><span class="lds-skeleton lds-skeleton--block" aria-hidden="true"></span></div>`;
  }

  function bestName(ts) {
    const c = new Map();
    for (const t of ts) for (const n of U.artistNames(t)) if (U.artistSlug(n) === slug) c.set(n, (c.get(n) || 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] || '';
  }

  /* 같은 장르에서 곡이 많은 다른 아티스트 — 목록은 전체 카탈로그 한 번 훑는다 */
  function similar(genre, self) {
    if (!genre) return [];
    const map = new Map();
    for (const t of L.tracks) {
      if (t.genreKo !== genre) continue;
      for (const n of U.artistNames(t)) {
        if (!U.artistNameOk(n)) continue;
        const s = U.artistSlug(n);
        if (!s || s === self) continue;
        let e = map.get(s);
        if (!e) map.set(s, e = { s, v: new Map(), c: 0, cover: t });
        e.v.set(n, (e.v.get(n) || 0) + 1); e.c++;
      }
    }
    return [...map.values()].sort((a, b) => b.c - a.c || (a.s < b.s ? -1 : 1)).slice(0, 8).map((e) => {
      const name = [...e.v.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
      return { slug: e.s, name, count: e.c, cover: e.cover };
    });
  }

  function draw(entry) {
    const ts = (L.tracks || []).filter((t) => U.artistNames(t).some((n) => U.artistSlug(n) === slug));
    if (!ts.length) { notFound(); return; }
    const name = (entry && entry[1] && U.artistSlug(entry[1]) === slug ? entry[1] : '') || bestName(ts) || (raw !== slug ? raw : slug);
    U.back('둘러보기', 'explore.html');
    document.title = name + ' — 렛츠뮤직';
    if (raw !== slug) history.replaceState(history.state, '', 'artist.html?a=' + encodeURIComponent(slug));

    ts.sort((a, b) => L.quality(b) - L.quality(a) || (b.pop || 0) - (a.pop || 0) || (a.year || 9999) - (b.year || 9999) || (String(a.title) < String(b.title) ? -1 : 1));
    const allIds = ts.map((t) => t.id);
    const dur = ts.reduce((s, t) => s + (t.dur || 0), 0);
    const gc = new Map();
    let y0 = 0, y1 = 0;
    for (const t of ts) {
      if (t.genreKo) gc.set(t.genreKo, (gc.get(t.genreKo) || 0) + 1);
      if (t.year) { if (!y0 || t.year < y0) y0 = t.year; if (t.year > y1) y1 = t.year; }
    }
    const genres = [...gc.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    const years = y0 && y1 ? (y0 === y1 ? y0 + '년' : y0 + '–' + y1 + '년') : '';

    /* 앨범 — 이 아티스트의 곡이 담긴 앨범 묶음(U.keyOf) */
    const groups = U.groups();
    const kc = new Map();
    for (const t of ts) { const k = U.keyOf(t); if (k && groups.has(k)) kc.set(k, (kc.get(k) || 0) + 1); }
    const albums = [...kc.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]).slice(0, 12);

    const sim = similar(genres[0] || '', slug);
    let shown = Math.min(PAGE, ts.length);
    const mid = (t) => { const m = U.is78(t) || !t.album ? (t.year ? t.year + '년' : '') : U.alName(t); return m ? `<span class="mid">${esc(m)}</span>` : ''; };
    const listHtml = () => U.songs(ts.slice(0, shown), { ids: allIds, who: false, name: name + '의 곡', mid });

    root.innerHTML = `<section class="ah6" style="--h:${hueOf(slug)};--s:20%">
        <div class="sl">${U.mosaic(ts.slice(0, 4))}</div>
        <div class="in"><p class="meta" style="margin:0 0 10px">아티스트</p>
          <h1 class="${hcls(name)}">${esc(name)}</h1>
          <p class="meta">${L.nf(ts.length)}곡 · ${esc(L.fmtLong(dur))}${years ? ' · ' + years : ''}</p>
          ${genres.length ? `<p class="meta">${genres.slice(0, 3).map(esc).join(' · ')}</p>` : ''}
          <div class="act6">${U.pbtn('data-ap', 68, name + ' 재생')}${U.btn('data-as', 'shuf', '섞어 듣기')}${U.btn('data-sh', 'share', '공유')}</div></div>
      </section>`
      + (albums.length ? U.sec('앨범', U.albums(albums)) : '')
      + U.sec('곡', '<div id="arList"></div><div class="more6" id="arMoreBox"></div>')
      + (sim.length >= 2 ? U.sec('비슷한 아티스트', `<div class="tiles6">${sim.map((a) => `<a class="tile6 at6" style="--c:hsl(${hueOf(a.slug)} 28% 30%)" href="artist.html?a=${encodeURIComponent(a.slug)}"><b>${esc(a.name)}</b>${a.cover ? U.cv(a.cover) : ''}</a>`).join('')}</div>`) : '')
      + `<p class="lic6" style="margin-top:26px"><a href="https://pyw31337.github.io/people/people.html?q=${encodeURIComponent(name)}" target="_blank" rel="noopener">렛츠피플에서 ‘${esc(name)}’ 찾기 ↗</a></p>`;

    function paintList() {
      const box = LMS.byId('arList'), mb = LMS.byId('arMoreBox');
      if (!box || !LMS.alive()) return;
      box.innerHTML = listHtml();
      mb.innerHTML = shown < ts.length ? `<button type="button" class="bt6" id="arMore"><span>더 보기 (${L.nf(ts.length - shown)}곡 남음)</span></button>` : '';
      U.sync();
    }
    paintList();

    LMS.onDoc('click', (e) => {
      const T = e.target; if (!T || !T.closest || !root.contains(T)) return;
      if (T.closest('#arMore')) { shown = Math.min(ts.length, shown + PAGE); paintList(); return; }
      if (T.closest('[data-ap]')) { e.preventDefault(); U.playIds(allIds); return; }
      if (T.closest('[data-as]')) { e.preventDefault(); U.playIds(U.shuffled(allIds)); return; }
      if (T.closest('[data-sh]')) {
        e.preventDefault();
        L.share({ url: new URL('artist.html?a=' + encodeURIComponent(slug), location.href).href, title: name + ' — 렛츠뮤직', text: name + ' · ' + ts.length + '곡' });
      }
    });
    U.sync(); U.repaint();
  }

  const idxP = fetch('data/artists_index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  Promise.all([idxP, L.loadHome()]).then(([idx]) => {
    if (!LMS.alive()) return;
    let entry = null;
    if (idx && Array.isArray(idx.artists)) for (const a of idx.artists) if (a[0] === slug) { entry = a; break; }
    if (entry) { U.back('둘러보기', 'explore.html'); document.title = entry[1] + ' — 렛츠뮤직'; if (!LMS.alive()) return; peek(entry); }
    L.loadAll().then(() => { if (LMS.alive()) draw(entry); });
  }).catch(() => { if (LMS.alive()) root.innerHTML = U.fail(); });
})();
