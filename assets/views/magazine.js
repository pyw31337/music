/* 읽을거리 — 목록(magazine.html) · 글 한 편(?id=) */
(function () {
  const U = window.U6, L = LM, esc = L.esc, root = LMS.byId('v6'), id = L.qs('id', '');
  let cat = L.qs('cat', '') === '전체' ? '' : L.qs('cat', ''), shown = 24, arts = [], cats = [];
  if (id) U.back('읽을거리', 'magazine.html'); else U.back('둘러보기', 'explore.html');
  root.innerHTML = U.sk(6);
  const topics = () => (window.LMTopics ? Promise.resolve() : new Promise((r) => { const s = document.createElement('script'); s.src = 'assets/views/magazine-plus.js?v=20261224v'; s.onload = s.onerror = r; document.head.appendChild(s); }));
  const songs = (a) => a.tracks.map((x) => L.byId[x]).filter(Boolean);
  const face = (a, n) => { const s = new Set(); return songs(a).filter((t) => { const k = t.img || t.id; if (s.has(k)) return false; s.add(k); return true; }).slice(0, n); };
  const href = (a) => 'magazine.html?id=' + encodeURIComponent(a.id), meta = (a) => `${esc(a.cat)}, ${a.minutes}분`;
  function index() {
    const list = arts.filter((a) => !cat || a.cat === cat), h = list[0], rest = list.slice(1);
    document.title = (cat ? cat + ' ' : '') + '읽을거리 — 렛츠뮤직';
    root.innerHTML = `<h1 class="t6 pt6">읽을거리</h1>${U.chips([['', '전체']].concat(cats.map((c) => [c, c])), cat)}`
      + (h ? `<a class="mh6" href="${href(h)}"><div><b>${esc(h.title)}</b><p>${esc(h.dek)}</p><span>${meta(h)}</span></div><div class="fs">${face(h, 3).map((t) => U.cv(t)).join('')}</div></a>` : '')
      + `<div class="rd6 pic">${rest.slice(0, shown).map((a) => { const t = face(a, 1)[0]; return `<a href="${href(a)}">${t ? U.cv(t) : ''}<div><b>${esc(a.title)}</b><p>${esc(a.dek)}</p><span>${meta(a)}</span></div></a>`; }).join('')}</div>`
      + (rest.length > shown ? '<div class="more6"><button type="button" class="bt6" data-more><span>더 보기</span></button></div>' : '');
  }
  function article(a) {
    const ts = songs(a), rel = (a.related || []).map((x) => arts.find((y) => y.id === x)).filter(Boolean).concat(arts.filter((x) => x.cat === a.cat && x !== a && !(a.related || []).includes(x.id))).slice(0, 3);
    document.title = a.title + ' — 렛츠뮤직';
    root.innerHTML = `<article class="ar6"><header><h1>${esc(a.title)}</h1><p>${esc(a.dek)}</p><span>${meta(a)}${a.date ? ', ' + U.date(a.date) : ''}${a.auto ? ', 수집한 곡에서 자동으로 정리한 글' : ''}</span></header>
      <div class="bd">${a.body.map((b) => (b.t === 'h2' ? `<h2>${esc(b.v)}</h2>` : b.t === 'q' ? `<blockquote>${esc(b.v)}${b.by ? `<footer>${esc(b.by)}</footer>` : ''}</blockquote>` : `<p>${esc(b.v)}</p>`)).join('')}</div>
      ${ts.length ? `<aside><div class="hd"><h2>이 글의 음악</h2>${U.pbtn('data-pa', 48, '이 글의 음악 재생')}</div>${U.songs(ts, { cls: 'ls6', name: a.title })}</aside>` : ''}</article>`
      + (rel.length ? U.sec('이어서 읽기', `<div class="rd6">${rel.map((x) => `<a href="${href(x)}"><b>${esc(x.title)}</b><span>${meta(x)}</span></a>`).join('')}</div>`) : '');
    const b = root.querySelector('[data-pa]'); if (b) b.onclick = () => U.playIds(ts.map((t) => t.id)); U.sync();
  }
  root.addEventListener('click', (e) => { const c = e.target.closest('[data-chip]'); if (c) { cat = c.dataset.chip; shown = 24; history.replaceState(history.state, '', 'magazine.html' + (cat ? '?cat=' + encodeURIComponent(cat) : '')); index(); } else if (e.target.closest('[data-more]')) { shown += 24; const y = scrollY; index(); window.scrollTo(0, y); } });
  Promise.all([fetch('data/magazine.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => null), topics(), L.loadHome(), L.loadAll()]).then(([d]) => {
    if (!LMS.alive()) return; if (!d) { root.innerHTML = U.fail(); return; }
    const more = (window.LMTopics || []).map((x) => ({ id: x.id, cat: '감상 가이드', title: x.title, dek: x.dek, minutes: 1, body: [{ t: 'p', v: x.body }], tracks: L.daySelect(L.tracks.filter(x.pick), 8, 'mag:' + x.id, { perArtist: 2 }).map((t) => t.id) })).filter((x) => x.tracks.length > 2);
    arts = d.articles.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).concat(more); cats = d.categories.filter((c) => c !== '전체');
    const a = id && arts.find((x) => x.id === id);
    if (a) article(a); else if (id) root.innerHTML = U.empty('글을 찾지 못했습니다', '주소가 바뀌었거나 내려간 글입니다.', '<a class="bt6 solid" href="magazine.html">읽을거리 보기</a>'); else index();
  });
})();
