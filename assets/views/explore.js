/* 둘러보기 · 검색(?q=) · 앨범(?album=) · 색(?color=) · 신곡(?new=1) · 곡 목록(?k= g= era= year= mood= region= scene= sort=) */
(function () {
  const U = window.U6, L = LM, P = L.player, esc = L.esc, root = LMS.byId('v6');
  const p = (k) => L.qs(k, '');
  const COL = [['빨강', '#e5322d'], ['주황', '#ff7a1a'], ['노랑', '#ffbe0b'], ['초록', '#5fae3e'], ['청록', '#1fa39a'], ['파랑', '#2f7de1'], ['보라', '#7a4fd0'], ['분홍', '#f0609e']];
  const colorBar = (on) => `<div class="col6">${COL.map((c, i) => `<a href="explore.html?color=${i}" style="background:${c[1]}" ${on === i ? 'class="on" aria-current="page"' : ''} aria-label="${c[0]}색 앨범"></a>`).join('')}</div>`;
  const back = U.back;

  /* ── 둘러보기 ── */
  function browse() {
    U.top(U.h1('둘러보기'));
    root.innerHTML = `<div class="lds-skeleton hy6" style="height:300px"></div>`;
    L.loadHome().then(() => {
      if (!LMS.alive()) return;
      if (!L.home) { root.innerHTML = U.fail(); return; }
      const G = ['팝', '록', '재즈', '힙합', '클래식', 'R&B·소울', '앰비언트', '인디', '일렉트로닉', '포크', '하우스·테크노', '라틴', '신스팝', '로파이', '시네마틱', '월드', '메탈·펑크', '레게', '블루스', '디스코', '실험', '국악', '오페라', '옛 노래'], used = new Set();
      const face = (g) => { if (g === '옛 노래') return U.yearSongs(1922)[0]; const k = U.cat('g:' + g).find((x) => !used.has(x)); if (!k) return L.home.tracks.find((t) => U.inGenre(t, g)); used.add(k); return U.album(k).first; };
      root.innerHTML = `<div class="tiles6">${G.map((g) => { const t = face(g); return `<a class="tile6" style="--c:${U.GC[g]}" href="genres.html?g=${encodeURIComponent(g)}"><b>${g}</b>${t ? U.cv(t) : ''}</a>`; }).join('')}</div>`
        + U.sec('시대로 듣기', '<div class="mini6" id="mini"></div>', 'index.html?c=old')
        + '<div id="tempo"></div>' + U.sec('색으로 듣기', colorBar(-1))
        + '<div id="themes">' + U.sec('테마 플레이리스트', '<div class="th6">' + '<div class="lds-skeleton thc"></div>'.repeat(6) + '</div>') + '</div><div id="reads"></div>';
      const h = U.yearHero(LMS.byId('mini'), 1923); LMS.playerOn('track', () => h.track());
      U.sync(); U.dragPick(root.querySelector('.col6'));
      L.loadAll().then(() => {
        if (!LMS.alive()) return;
        tempo(LMS.byId('tempo'));
        const ps = U.turn(L.playlists, 6).slice(0, 6);
        LMS.byId('themes').innerHTML = U.sec('테마 플레이리스트', `<div class="th6">${ps.map(U.theme).join('')}</div>`, 'playlists.html');
        U.sync();
      });
      fetch('data/magazine.json').then((r) => r.json()).then((d) => {
        if (!LMS.alive()) return;
        const a = d.articles.slice().sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 3);
        LMS.byId('reads').innerHTML = U.sec('읽을거리', `<div class="rd6">${a.map((x) => `<a href="magazine.html?id=${encodeURIComponent(x.id)}"><b>${esc(x.title)}</b><span>${esc(x.cat)}, ${x.minutes}분</span></a>`).join('')}</div>`, 'magazine.html');
      }).catch(() => {});
    });
  }

  /* ── 빠르기로 듣기 ── 실제로 잰 분당 박자(data/bpm_measured.json)만 쓴다 */
  const TEMPO = [[76, '잠들기 전'], [92, '느긋한 산책'], [108, '가벼운 걸음'], [124, '몸이 들썩이는'], [144, '달리는'], [999, '숨이 찬']];
  function tempo(el) {
    fetch('data/bpm_measured.json').then((r) => r.json()).then((d) => {
      if (!LMS.alive() || !el.isConnected) return;
      const by = {}; Object.keys(d.tracks || {}).forEach((id) => { const b = Math.round(d.tracks[id].bpm || 0), t = L.byId[id]; if (b && t && t.dur > 60) (by[b] = by[b] || []).push(t); });
      const near = (b) => [0, -1, 1, -2, 2].flatMap((x) => by[b + x] || []), ok = Object.keys(by).map(Number).filter((b) => b >= 60 && b <= 180 && near(b).length >= 6).sort((a, b) => a - b);
      if (ok.length < 20) return;
      const at = ok.reduce((a, b) => (Math.abs(b - 96) < Math.abs(a - 96) ? b : a));
      el.innerHTML = U.sec('빠르기로 듣기', `<section class="bp6"><div class="nb"><b></b><p><span></span><small>1분에 치는 박자</small></p>${U.pbtn('data-tp', 60, '이 빠르기로 듣기')}</div><div class="bl"></div>${U.dialHtml(ok, at, { from: 50, to: 190, px: 14, label: '빠르기 고르기' })}</section>`);
      const $ = (s) => el.querySelector(s); let cur = [];
      const show = (b, light) => {
        $('.nb b').textContent = b; $('.nb span').textContent = TEMPO.find((x) => b < x[0])[1]; if (light) return;
        cur = L.daySelect(near(b), 30, 'bpm' + b, { perArtist: 2 }); $('.bl').innerHTML = U.songs(cur.slice(0, 6), { name: b + '박 음악', ids: cur.map((t) => t.id), cls: 'grid6 g2' }); U.sync();
      };
      show(at); U.bindDial($('.dial6'), ok, at, show); $('[data-tp]').onclick = () => U.playIds(cur.map((t) => t.id));
    }).catch(() => {});
  }

  /* ── 앨범 ── */
  function album(q) {
    root.innerHTML = '<div class="lds-skeleton hy6"></div>';
    let done = false;
    const find = () => { const g = U.groups(); if (g.has(q)) return q; for (const [k, ts] of g) if (ts.some((t) => t.album === q)) return k; return ''; };
    const draw = (last) => {
      const k = find(), a = k && U.album(k);
      if (!a) { if (last) { back('둘러보기', 'explore.html'); root.innerHTML = U.empty('앨범을 찾지 못했습니다', '이름이 바뀌었거나 내려간 앨범입니다.', '<a class="bt6 solid" href="explore.html">다른 음악 찾기</a>'); } return; }
      const f = a.first, g = Object.keys(U.GN).find((n) => U.inGenre(f, n)) || '', saved = U.saved().includes(k);
      document.title = a.title + ' — 렛츠뮤직';
      back(g || '둘러보기', g ? 'genres.html?g=' + encodeURIComponent(g) : 'explore.html');
      const cut = Math.ceil(a.tracks.length / 2), ids = a.tracks.map((t) => t.id), many = a.artist === 'Various Artists', o = { num: 1, cover: false, who: many, ids, name: a.title, cls: 'line6' };
      const sim = U.cat(L.isAi(f) ? 'ai' : 'g:' + g).filter((x) => x !== k), more = sim.length > 2 ? sim : U.findAlbums((t) => U.inGenre(t, g) && L.isAi(t) === L.isAi(f), [k], 3);
      root.innerHTML = U.albumHero(k, { acts: `${U.btn('data-sv', 'heart', saved ? '보관됨' : '보관', saved ? 'on' : '')}${U.btn('data-ad', 'add', '담기')}${U.btn(`data-al-play="${esc(k)}" data-shuf`, 'shuf', '섞어 듣기')}${U.btn('data-sh', 'share', '공유')}` })
        + `<section class="sec6" style="margin-top:28px"><div class="two6">${U.songs(a.tracks.slice(0, cut), o)}${a.tracks.length > cut ? U.songs(a.tracks.slice(cut), Object.assign({}, o, { from: cut })) : ''}</div>
          <div class="lic6"><span>${f.licUrl ? `<a href="${esc(f.licUrl)}" target="_blank" rel="noopener">${esc(f.licKo || f.lic)}</a>` : esc(f.licKo || f.lic || '')} &nbsp; <a href="${esc(f.page)}" target="_blank" rel="noopener">원본 보기</a></span><button type="button" data-lm-report="${esc(f.id)}">${U.ic('flag', 20)}신고하기</button></div></section>`
        + (more.length ? U.sec('비슷한 앨범', U.albums(U.turn(more, 1).slice(0, 6))) : '');
      root.querySelector('[data-sv]').onclick = (e) => { const on = U.toggleAlbum(k), b = e.currentTarget; b.classList.toggle('on', on); b.querySelector('span').textContent = on ? '보관됨' : '보관'; L.toast(on ? '보관함에 넣었습니다' : '보관함에서 뺐습니다'); };
      root.querySelector('[data-ad]').onclick = () => U.saveList(a.title, ids);
      root.querySelector('[data-sh]').onclick = () => L.share({ url: new URL(U.alHref(k), location.href).href, title: a.title + ' — 렛츠뮤직', text: a.artist });
      done = true; U.sync(); U.repaint();
    };
    L.loadHome().then(() => { if (!LMS.alive()) return; draw(); if (L.ready) { if (!done) draw(true); return; } const was = done && U.album(find()).tracks.length; L.loadAll().then(() => { if (LMS.alive() && (!was || U.album(find()).tracks.length !== was)) draw(true); }); });
  }

  /* ── 신곡 ── */
  function fresh() {
    back('둘러보기', 'explore.html'); document.title = '새로 들어온 곡 — 렛츠뮤직'; root.innerHTML = U.sk(6);
    Promise.all([window.LMAlert.news(), L.loadHome()]).then(([d]) => {
      if (!LMS.alive()) return;
      if (!d || !d.tracks.length) { root.innerHTML = '<h1 class="t6 pt6">새로 들어온 곡</h1>' + U.empty('아직 새로 들어온 곡이 없습니다', '하루 한 번 수집할 때 새 곡이 있으면 여기에 모입니다.'); return; }
      const ts = d.tracks.filter((t) => !L.isBlocked(t.id)); ts.forEach((t) => { if (!L.byId[t.id]) L.byId[t.id] = t; });
      root.innerHTML = `<h1 class="t6 pt6">새로 들어온 곡</h1><p class="sub6">${U.date(d.date)}에 ${L.nf(d.count)}곡이 들어왔습니다. 그중 ${ts.length}곡입니다.</p>
        <div class="act6" style="margin:0 0 20px">${U.pbtn('data-np', 56, '모두 재생')}<a class="bt6" href="settings.html">${U.ic('bell', 20)}<span>알림 받기</span></a></div>${U.songs(ts, { name: '새로 들어온 곡' })}`;
      root.querySelector('[data-np]').onclick = () => U.playIds(ts.map((t) => t.id));
      window.LMAlert.markSeen(); U.sync();
    });
  }

  /* ── 색 ── */
  function color(i) {
    back('둘러보기', 'explore.html'); document.title = COL[i][0] + '색 앨범 — 렛츠뮤직'; root.innerHTML = U.sk(12);
    L.loadHome().then(() => { if (!LMS.alive()) return; if (!L.home) { root.innerHTML = U.fail(); return; } const ks = Object.keys(L.home.tones).filter((k) => L.home.tones[k][2] === i && U.groups().has(k)); root.innerHTML = `<h1 class="t6 pt6">${COL[i][0]}색 앨범</h1>` + colorBar(i) + `<section class="sec6" style="margin-top:28px">${ks.length ? U.albums(ks) : U.empty('이 색의 앨범이 아직 없습니다')}</section>`; U.dragPick(root.querySelector('.col6')); U.sync(); });
  }

  /* ── 검색 ── 초성 · 띄어쓰기 무시 · 상황어(밤·비·공부…) */
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const choOf = (str) => { let o = ''; for (const ch of String(str || '')) { const c = ch.charCodeAt(0); o += (c >= 0xAC00 && c <= 0xD7A3) ? CHO[Math.floor((c - 0xAC00) / 588)] : ch; } return o; };
  const squash = (str) => String(str || '').toLowerCase().replace(/[\s·\-_.,'"()]+/g, '');
  const SITUATION = [
    [/^(밤|야간|잠|수면)/, { mood: '밤' }], [/^(새벽)/, { mood: '새벽' }], [/^(저녁|퇴근|노을)/, { mood: '저녁' }],
    [/^(산책|걷기|드라이브)/, { mood: '산책' }], [/^(공부|집중|작업|독서)/, { mood: '집중' }], [/^(아침|주말|브런치)/, { mood: '주말 아침' }],
    [/^(비|빗소리|우중)$/, { mood: '밤', genre: /lofi|로파이|재즈|jazz|피아노|ambient|앰비언트/i }],
  ];
  const hayOf = (t) => t._hay || (Object.defineProperty(t, '_hay', { value: squash([t.title, t.titleKo, t.composer, t.composerKo, t.artist, t.album, t.genreKo, t.year].filter(Boolean).join(' ')), enumerable: false }), t._hay);
  const sit = (t, w) => SITUATION.some(([re, m]) => re.test(w) && (t.moods || []).includes(m.mood) && (!m.genre || m.genre.test((t.genreKo || '') + ' ' + (t.genre || ''))));
  function matcher(raw) {
    raw = raw.trim(); const words = [raw].concat(raw.split(/\s+/)).map((w) => ({ w, k: squash(w), cho: /^[ㄱ-ㅎ]+$/.test(squash(w)), en: U.enOf(w) }));
    const one = (t, x) => (x.k && hayOf(t).includes(x.k)) || (x.cho && choOf(hayOf(t)).includes(x.k)) || (x.en && x.en.test((t.composer || '') + ' ' + (t.artist || '') + ' ' + t.title)) || sit(t, x.w);
    return (t) => one(t, words[0]) || (words.length > 2 && words.slice(1).every((x) => one(t, x)));
  }
  let sTab = '';
  function search(q) {
    document.title = q + ' 검색 — 렛츠뮤직';
    const paintTop = () => U.top(U.chips([['', '전체'], ['s', '곡'], ['a', '앨범'], ['w', '아티스트'], ['p', '플레이리스트']], sTab));
    paintTop(); if (!L.ready) root.innerHTML = U.sk(12);
    let shown = 60;
    const run = () => {
      const m = matcher(q), k = squash(q), en = U.enOf(q);
      const score = (t) => { const n = squash(U.name(t)), a = squash(t.artist); return (n === k ? 60 : n.startsWith(k) ? 30 : n.includes(k) ? 20 : 0) + (a === k ? 40 : a.includes(k) ? 18 : 0) + (en && en.test(t.composer || '') ? 25 : 0) + L.quality(t) * .6 + (L.covers[L.identOf(t)] ? 3 : 0); };
      const hit = L.tracks.filter(m).map((t) => [t, score(t)]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
      const hs = new Set(hit), al = U.findAlbums((f, ts) => ts.some((t) => hs.has(t)) && (squash(U.alName(f) + f.artist).includes(k) || ts.filter((t) => hs.has(t)).length * 2 > ts.length), [], 3);
      const who = {}, whoHref = {}; hit.forEach((t) => { const w = U.who(t); if (w && squash(w).includes(k)) { who[w] = (who[w] || 0) + 1; if (!whoHref[w]) whoHref[w] = U.artistHrefOf(t); } });
      const ws = Object.keys(who).sort((a, b) => who[b] - who[a]);
      const pl = L.playlists.filter((x) => squash(x.name + x.desc).includes(k)), mine = L.localPl.list().filter((x) => x.items.length && squash(x.name).includes(k));
      const wsH = (n) => `<div class="art6">${ws.slice(0, n).map((w) => `<a class="bt6" href="${whoHref[w] || 'explore.html?q=' + encodeURIComponent(w)}">${esc(w)}</a>`).join('')}</div>`;
      const plH = `<div class="th6">${pl.map(U.theme).join('')}</div>${mine.length ? `<div class="row6 p4" style="margin-top:20px">${mine.map(U.mine).join('')}</div>` : ''}`;
      const none = (n) => U.empty(`‘${esc(q)}’에 맞는 ${n} 없습니다`, '다른 낱말이나 초성으로 찾아보세요.');
      if (sTab === 's') { root.innerHTML = hit.length ? `<p class="sub6">${L.nf(hit.length)}곡</p>` + U.songs(hit.slice(0, shown), { ids: hit.slice(0, 400).map((t) => t.id), name: q }) + more(hit.length) : none('곡이'); bindMore(); }
      else if (sTab === 'a') root.innerHTML = al.length ? U.albums(al.slice(0, 48)) : none('앨범이');
      else if (sTab === 'w') root.innerHTML = ws.length ? wsH(80) : none('아티스트가');
      else if (sTab === 'p') root.innerHTML = pl.length || mine.length ? plH : none('플레이리스트가');
      else if (!hit.length && !pl.length && !mine.length) root.innerHTML = none('결과가');
      else {
        const b = hit[0], six = hit.slice(1, 7), rest = hit.slice(7, 13);
        root.innerHTML = (b ? `<div class="sr6"><div><h2 class="hd6" style="margin-bottom:16px">가장 가까운 결과</h2><div class="best6">${U.keyOf(b) ? `<div class="sl">${U.cv(b)}</div>` : U.lp(b, 'main')}<div><a class="${U.name(b).length > 22 ? 'long' : ''}" href="${L.trackHref(b)}">${esc(U.name(b))}</a><p>${U.whoLink(b)}</p></div>${U.pbtn(`data-song="${esc(b.id)}"`, 68, U.name(b) + ' 재생')}</div></div>
          ${six.length ? `<div><div class="sh6" style="margin-bottom:12px"><h2>곡</h2><button type="button" class="lk" data-chip="s">전체 보기</button></div>${U.songs(six, { cls: 'ls6', name: q, ids: hit.slice(0, 400).map((t) => t.id) })}</div>` : ''}</div>` : '')
          + (ws.length > 1 ? U.sec('아티스트', wsH(8)) : '') + (al.length ? U.sec('앨범', U.albums(al.slice(0, 6))) : '') + (pl.length || mine.length ? U.sec('플레이리스트', plH) : '')
          + (rest.length > 2 ? U.sec('더 찾은 곡', U.songs(rest, { name: q })) : '');
      }
      U.sync(); U.repaint();
    };
    const more = (n) => (n > shown ? `<div class="more6"><button type="button" class="bt6" data-more><span>더 보기</span></button></div>` : '');
    const bindMore = () => { const b = root.querySelector('[data-more]'); if (b) b.onclick = () => { shown += 60; run(); }; };
    LMS.onDoc('click', (e) => { const b = e.target.closest && e.target.closest('[data-chip]'); if (b && L.ready) { sTab = b.dataset.chip; shown = 60; paintTop(); run(); window.scrollTo(0, 0); } });
    LMS.onWin('lm:q', (e) => { if (!e.detail || e.detail === q || !L.ready) return; q = e.detail; shown = 60; history.replaceState(history.state, '', 'explore.html?q=' + encodeURIComponent(q)); document.title = q + ' 검색 — 렛츠뮤직'; run(); });
    Promise.all([L.loadHome(), L.loadAll()]).then(() => { if (!LMS.alive()) return; if (!L.tracks.length) { root.innerHTML = U.fail(); return; } run(); });
  }

  /* ── 곡 목록 ── */
  function list() {
    const S = { k: p('k'), g: p('g'), era: p('era').replace('년대', ''), year: p('year'), mood: p('mood'), region: p('region'), scene: p('scene'), sort: p('sort') || 'reco' };
    let shown = 60;
    const title = () => (S.year ? S.year + '년의 노래' : S.g || (S.region ? '국내 음악' : '') || U.KNAME[S.k] || (S.era ? S.era + '년대' : '') || S.mood || '모든 곡');
    root.innerHTML = U.sk(12); back('둘러보기', 'explore.html');
    const hash = (id) => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
    const T = {
      k: (t) => !U.KIND[S.k] || U.KIND[S.k](t), g: (t) => U.inGenre(t, S.g), era: (t) => t.year && String(Math.floor(t.year / 10) * 10) === S.era, year: (t) => String(t.year) === S.year,
      mood: (t) => (t.moods || []).includes(S.mood), region: (t) => t.region === 'KR', scene: (t) => t.scene === '현대',
    };
    const ok = (t, skip) => Object.keys(T).every((k) => !S[k] || k === skip || T[k](t));
    const SORT = { reco: ['추천순'], new: ['최신 연도순', (a, b) => (b.year || 0) - (a.year || 0)], old: ['오래된 연도순', (a, b) => (a.year || 9999) - (b.year || 9999)], title: ['이름순', (a, b) => U.name(a).localeCompare(U.name(b), 'ko')], dur: ['짧은 순', (a, b) => (a.dur || 0) - (b.dur || 0)] };
    const count = (skip, f) => { const m = new Map(); L.tracks.forEach((t) => { if (ok(t, skip)) [].concat(f(t) || []).forEach((v) => m.set(v, (m.get(v) || 0) + 1)); }); return m; };
    const sel = (k, name, opts) => `<select data-f="${k}" class="${S[k] && k !== 'sort' ? 'set' : ''}" aria-label="${name}" data-lds-native>${k === 'sort' ? '' : `<option value="">${name}</option>`}${opts.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(S[k]) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    function draw(keep) {
      if (!keep) shown = 60;
      const h = L.tracks.filter((t) => ok(t));
      if (S.sort === 'reco') { const r = new Map(h.map((t) => [t, L.quality(t) - (U.isOld(t) && !S.k ? 1 : 0)])); h.sort((a, b) => r.get(b) - r.get(a) || hash(a.id) - hash(b.id)); h.splice(0, h.length, ...U.spread(h)); } else h.sort(SORT[S.sort][1]);
      const G = [...count('g', (t) => t.genreKo)].filter((x) => x[0]).sort((a, b) => b[1] - a[1]).slice(0, 40), E = [...count('era', (t) => (t.year ? Math.floor(t.year / 10) * 10 : 0))].filter((x) => x[0] >= 1890).sort((a, b) => a[0] - b[0]), M = [...count('mood', (t) => t.moods)].sort((a, b) => b[1] - a[1]);
      if (S.g && !G.some((x) => x[0] === S.g)) G.unshift([S.g, h.length]);
      back('둘러보기', 'explore.html');
      document.title = title() + ' — 렛츠뮤직';
      const ids = h.slice(0, 400).map((t) => t.id);
      root.innerHTML = `<h1 class="t6 pt6">${esc(title())}</h1><div class="ft6">${sel('k', '종류', Object.keys(U.KNAME).map((k) => [k, U.KNAME[k]]))}${sel('g', '장르', G.map((x) => [x[0], x[0]]))}${sel('era', '시대', E.map((x) => [x[0], x[0] + '년대']))}${sel('mood', '분위기', M.map((x) => [x[0], x[0]]))}${sel('region', '지역', [['KR', '국내']])}${sel('sort', '정렬', Object.keys(SORT).map((k) => [k, SORT[k][0]]))}<span class="n">${L.nf(h.length)}곡</span></div>`
        + (h.length ? `<div class="act6" style="margin:0 0 18px">${U.pbtn('data-lp', 52, '모두 재생')}${U.btn('data-ls', 'shuf', '섞어 듣기')}<a class="bt6" href="${L.frameHref('query:' + encodeURIComponent(JSON.stringify({ g: U.GN[S.g] ? U.GN[S.g][0] : S.g, era: S.era ? S.era + '년대' : '', mood: S.mood, region: S.region, scene: S.scene })), { theme: 'mood', go: 1 })}">${U.ic('frame', 20)}<span>액자로 보기</span></a></div>` + U.songs(h.slice(0, shown), { ids, name: title() }) + (h.length > shown ? '<div class="more6"><button type="button" class="bt6" data-more><span>더 보기</span></button></div>' : '') : U.empty('조건에 맞는 곡이 없습니다', '조건을 하나 풀어 보세요.'));
      root.querySelectorAll('[data-f]').forEach((s) => { s.onchange = () => { S[s.dataset.f] = s.value; if (s.dataset.f === 'era') S.year = ''; const u = new URLSearchParams(); Object.keys(S).forEach((k) => { if (S[k] && !(k === 'sort' && S[k] === 'reco')) u.set(k, S[k]); }); history.replaceState(history.state, '', 'explore.html?' + (u.toString() || 'list=all')); draw(); }; });
      const on = (q, f) => { const b = root.querySelector(q); if (b) b.onclick = f; };
      on('[data-more]', () => { const y = scrollY; shown += 60; draw(true); window.scrollTo(0, y); }); on('[data-lp]', () => U.playIds(ids)); on('[data-ls]', () => U.playIds(U.shufSpread(h, 400)));
      U.sync(); U.repaint();
    }
    Promise.all([L.loadHome(), L.loadAll()]).then(() => { if (!LMS.alive()) return; if (!L.tracks.length) { root.innerHTML = U.fail(); return; } draw(); });
  }

  if (p('q')) search(p('q'));
  else if (p('album')) album(p('album'));
  else if (p('new')) fresh();
  else if (/^[0-7]$/.test(p('color'))) color(+p('color'));
  else if (['k', 'g', 'era', 'year', 'mood', 'region', 'scene', 'sort', 'list'].some(p)) list();
  else browse();
})();
