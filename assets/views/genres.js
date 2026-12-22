
(function () {
  const $ = LMS.$;
  const P = LM.player;
  const toast = LM.toast;
  const KR_GENRES = [
    ['민요', '지역마다 다른 사설과 선율', '국립국악원'],
    ['판소리', '소리와 북의 대화', '국립국악원'],
    ['산조', '느린 장단에서 몰아침까지', '국립국악원'],
    ['정가', '가곡·가사·시조', '국립국악원'],
    ['정악', '궁중과 풍류의 기악', '국립국악원'],
    ['사물놀이', '꽹과리·장구·북·징', '국립국악원'],
    ['무악', '굿과 의례의 장단', '국립국악원'],
    ['잡가', '긴 노래와 재담', '국립국악원'],
    ['한국 힙합', '한국어 리듬의 현재', '가리온'],
    ['한국 록', '1999년의 기타', '거리의 시인들'],
    ['슈게이즈', '기타 노이즈와 한국어', '파란노을'],
    ['실험', '국악기와 노이즈', 'Huremic'],
  ];
  const MD_GENRES = [
    ['앰비언트', '소리가 배경이 되는 순간', '넷레이블·Kevin MacLeod'],
    ['시네마틱', '장면을 그리는 스코어', 'Kevin MacLeod'],
    ['실험', '질감 자체를 듣는 음악', '넷레이블'],
    ['일렉트로닉', '신시사이저와 리듬', '넷레이블·Kevin MacLeod'],
    ['로파이', '낮은 음질의 집중', '넷레이블'],
    ['포스트록', '기타가 지형이 될 때', '넷레이블'],
    ['미니멀', '적은 음이 만드는 공간', '넷레이블'],
    ['IDM', '지능형 전자 리듬', '넷레이블'],
  ];

  let shelves = [];
  const counts = {};

  function genreTile(g, desc, src, tone) {
    const n = counts[g] || 0;
    const trad = tone === '국내' && KR_GENRES.findIndex((x) => x[0] === g) < 8;
    const photo = !trad;
    const art = LM.artBlock && LM.artBlock('genre:' + g, { photo, region: trad ? 'KR' : '', moods: photo ? [] : ['저녁', '산책', '집중', '밤'].slice(g.length % 4, g.length % 4 + 1), cls: 'wide' });
    return `<a class="genre-tile${art ? ' has-art' : ''}" href="explore.html?g=${encodeURIComponent(g)}">
      ${art ? `<span class="gt-art">${art}</span>` : ''}
      <span class="k">${tone} · ${LM.esc(src)}</span>
      <h3>${LM.esc(g)}</h3>
      <p>${LM.esc(desc)}</p>
      <span class="n"><b>${LM.nf(n)}</b>곡</span>
    </a>`;
  }

  function render() {
    const all = LM.tracks || [];
    const kr = all.filter((t) => t.region === 'KR');
    const md = all.filter((t) => t.scene === '현대');
    counts.clean = 0;
    all.forEach((t) => { counts[t.genreKo] = (counts[t.genreKo] || 0) + 1; });
    $('#krCount').textContent = LM.nf(kr.length);
    $('#krGenres').textContent = new Set(kr.map((t) => t.genreKo)).size;
    $('#krHours').textContent = Math.round(kr.reduce((a, t) => a + (t.dur || 0), 0) / 3600) + 'h';
    $('#mdCount').textContent = LM.nf(md.length);
    $('#mdGenres').textContent = new Set(md.map((t) => t.genreKo)).size;
    $('#mdHours').textContent = Math.round(md.reduce((a, t) => a + (t.dur || 0), 0) / 3600) + 'h';
    const heroArt = (sel, key, photo, moods, region) => { const el = document.querySelector(sel); if (!el || el.querySelector('.gh-art') || !LM.artBlock) return; const a = LM.artBlock(key, { photo, moods, region, cls: 'wide hero' }); if (a) el.insertAdjacentHTML('afterbegin', '<span class="gh-art" aria-hidden="true">' + a + '</span>'); };
    heroArt('.genre-hero.kr', 'hero:kr', false, ['저녁'], 'KR');
    heroArt('.genre-hero.modern', 'hero:modern', true, []);
    $('#krGrid').innerHTML = KR_GENRES.map(([g, d, s]) => genreTile(g, d, s, '국내')).join('');
    $('#mdGrid').innerHTML = MD_GENRES.map(([g, d, s]) => genreTile(g, d, s, '현대')).join('');
    $('#allGenres').innerHTML = (LM.meta.genres || []).filter(([g]) => g !== '기타')
      .map(([g, n]) => `<a class="chip" href="explore.html?g=${encodeURIComponent(g)}">${LM.esc(g)} <span style="color:var(--faint)">${LM.nf(n)}</span></a>`).join('');
    renderShelves();
  }

  function renderShelves() {
    // 테마 선반 열 개 전부 — 메인에 오늘 올라온 세 선반도 여기서 함께 본다
    const all = LM.shelves.map((s) => s.id);
    shelves = LM.dailyShelves(all.length).sort((a, b) => all.indexOf(a.id) - all.indexOf(b.id));
    const onHome = new Set(LM.dayShuffle(LM.buildShelves(60), 'shelves').slice(0, 3).map((s) => s.id));
    $('#shelfHolder').innerHTML = shelves.map((s) => `
      <div class="shelf" id="shelf-${s.id}">
        <div class="shelf-h">
          <h3>${LM.esc(s.name)}</h3><span class="desc">${LM.esc(s.desc)}</span>
          ${onHome.has(s.id) ? '<span class="homepick">오늘 메인에</span>' : ''}
          <span class="count">${LM.nf(s.total)}곡 중 ${s.ids.length}곡</span>
          <a class="all" href="${LM.frameHref('shelf:' + s.id, { theme: 'lp', go: 1 })}" style="margin-left:12px;font-size:12px;border-bottom:1px solid var(--rule-2)">액자로</a>
        </div>
        <div class="rail">
          ${s.ids.map((id) => { const t = LM.byId[id]; if (!t) return ''; return `
            <article class="card" data-id="${t.id}" data-shelf="${s.id}">
              <div class="art" data-tid="${t.id}">${LM.cover(t)}${LM.aiBadge(t)}
                <button class="play" type="button" data-play="${t.id}" aria-label="${LM.esc(t.titleKo || t.title)} 재생">
                  <svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>
                </button>
                <div class="card-acts">${LM.acts(t, { small: true })}</div>
              </div>
              <h4>${LM.esc(t.titleKo || t.title)}</h4>
              <p>${LM.esc(t.artist || t.composerKo || t.composer || '—')}</p>
              <span class="dur">${t.year || ''} ${t.year ? '· ' : ''}${LM.fmt(t.dur)}</span>
            </article>`; }).join('')}
        </div>
      </div>`).join('') || '<p class="empty">카탈로그를 불러오는 중입니다.</p>';
  }

  LMS.onDoc('click', (e) => {
    const play = e.target.closest('[data-play]');
    if (play) {
      const id = play.dataset.play;
      const s = shelves.find((x) => x.ids.includes(id));
      P.play(id, s ? s.ids : null);
      return;
    }
    const add = e.target.closest('[data-add]');
    if (add) { LM.store.add(add.dataset.add); toast('내 플레이리스트에 담았습니다'); return; }
    const card = e.target.closest('.card');
    if (card && !e.target.closest('button')) {
      const t = LM.byId[card.dataset.id];
      const s = shelves.find((x) => x.id === card.dataset.shelf);
      if (t) P.play(t.id, s ? s.ids : null);
    }
  });

  async function boot() {
    LM.miniPlayer();
    await LM.loadFeatured();
    render();
    const full = await LM.loadAll();
    if (full.length) render();
    const tk = $('#tickerText'), ft = $('#footCounts');
    if (tk) { tk.innerHTML = `카탈로그 <b class="num" data-roll="${LM.nf(LM.meta.total)}">0</b>곡 · 모두 즉시 재생`; LM.rollNumbers(tk); }
    if (ft) { ft.innerHTML = `카탈로그 <b class="num" data-roll="${LM.nf(LM.meta.total)}">0</b>곡 · 국내 <b class="num" data-roll="${LM.nf((LM.tracks || []).filter((t) => t.region === 'KR').length)}">0</b>곡`; LM.rollNumbers(ft); }
  }
  boot();
})();
