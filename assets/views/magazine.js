
(function () {
  const $ = LMS.$;
  const P = LM.player;
  const toast = LM.toast;
  const app = $('#app');
  const params = new URLSearchParams(location.search);
  let MAG = null;
  let currentListen = [];
  function playAll(list, id) {
    if (!list.length) { toast('이 글에 연결된 곡이 없습니다'); return; }
    const start = id && list.includes(id) ? id : list[0];
    P.play(start, list);
  }

  /* ---------------- 목록 ---------------- */
  const PAGE = 24;
  function renderIndex(cat, shown) {
    shown = shown || PAGE;
    const arts = MAG.articles;
    const hero = arts.find((a) => a.id === (params.get('hero') || 'arirang')) || arts[0];
    const all = arts.filter((a) => a.id !== hero.id && (cat === '전체' || a.cat === cat)).sort((x, y) => (y.date > x.date ? 1 : y.date < x.date ? -1 : 0));
    const rest = all.slice(0, shown);
    const cats = MAG.categories;
    app.innerHTML = `
      <div class="pagehead split">
        <div>
          <a class="crumb" href="explore.html">← 둘러보기</a><div class="eyebrow">MAGAZINE · ${MAG.count}편</div>
          <h1>읽을거리</h1>
        </div>
        <div class="magcats" id="cats">${cats.map((c) => `<button type="button" data-cat="${LM.esc(c)}" aria-pressed="${c === cat}">${LM.esc(c)}</button>`).join('')}</div>
      </div>
      <div class="mfilters mag-mfilter" id="magMobileFilter">
        <button type="button" class="mf-row${cat !== '전체' ? ' set' : ''}" id="magCatTrigger" aria-haspopup="dialog" aria-label="읽을거리 분류 선택">
          <span class="mf-l">분류</span>
          <span class="mf-v">${LM.esc(cat)}</span>
          <svg class="mf-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
      </div>
      <a class="mag-hero" href="magazine.html?id=${hero.id}" style="display:grid">
        <div class="cover">
          <span class="cat">${LM.esc(hero.cat)} · FEATURED</span>
          <span class="big">${LM.esc(hero.letter)}</span>
          <h2>${LM.esc(hero.title)}</h2>
        </div>
        <div class="copy">
          <span class="meta">${LM.esc(hero.kicker)} · 약 ${hero.minutes}분 · 곡 ${hero.tracks.length}개</span>
          <p>${LM.esc(hero.dek)}</p>
          <span class="read">읽고 듣기 →</span>
        </div>
      </a>
      <div class="maggrid">${rest.map((a) => `
        <a class="magcard" href="magazine.html?id=${a.id}">
          <span class="letter">${LM.esc(a.letter)}</span>
          <span class="cat">${LM.esc(a.cat)}</span>
          <h3>${LM.esc(a.title)}</h3>
          <p>${LM.esc(a.dek)}</p>
          <div class="bottom"><span>약 ${a.minutes}분 · 곡 ${a.tracks.length}개</span><span class="playmini">${LM.esc(a.kicker.split(' · ')[0])} →</span></div>
        </a>`).join('') || '<p class="empty" style="grid-column:1/-1">이 분류의 글이 아직 없습니다.</p>'}
      </div>
      ${all.length > shown ? `<div style="text-align:center;margin:28px 0 8px"><button type="button" id="moreMag" style="font-size:13px;font-weight:700;border:1px solid var(--ink);border-radius:999px;height:36px;padding:0 24px">더 보기 · ${all.length - shown}편 남음</button></div>` : ''}
    `;
    document.title = cat === '전체' ? '읽을거리 — 렛츠뮤직 매거진' : cat + ' — 렛츠뮤직 읽을거리';
    LMS.$$('#cats button').forEach((b) => b.addEventListener('click', () => renderIndex(b.dataset.cat)));
    const magTrigger = $('#magCatTrigger');
    if (magTrigger) {
      magTrigger.addEventListener('click', () => {
        const counts = new Map();
        arts.forEach((a) => counts.set(a.cat, (counts.get(a.cat) || 0) + 1));
        const prev = document.getElementById('magCatSheet');
        if (prev) prev.remove();
        const sheet = document.createElement('div');
        sheet.id = 'magCatSheet';
        sheet.className = 'fsheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-label', '읽을거리 분류 선택');
        const listHtml = cats.map((c) => {
          const n = c === '전체' ? arts.length : (counts.get(c) || 0);
          const on = c === cat;
          return `<li><button type="button" data-cat="${LM.esc(c)}" class="${on ? 'on' : ''}"><span>${LM.esc(c)}</span><em>${n}편</em>${on ? '<i>✓</i>' : ''}</button></li>`;
        }).join('');
        sheet.innerHTML = `<div class="fs-scrim"></div><div class="fs-card"><div class="fs-grab"></div><div class="fs-head"><b>분류</b><button type="button" class="fs-close" aria-label="닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><ul class="fs-list">${listHtml}</ul></div>`;
        document.body.appendChild(sheet);
        document.body.classList.add('fs-open');
        const close = () => {
          sheet.classList.remove('on');
          document.body.classList.remove('fs-open');
          document.removeEventListener('keydown', onKey);
          setTimeout(() => sheet.remove(), 220);
        };
        const onKey = (e) => { if (e.key === 'Escape') close(); };
        document.addEventListener('keydown', onKey);
        sheet.querySelector('.fs-scrim').addEventListener('click', close);
        sheet.querySelector('.fs-close').addEventListener('click', close);
        sheet.querySelectorAll('.fs-list button').forEach((btn) => {
          btn.addEventListener('click', () => {
            const nextCat = btn.dataset.cat;
            close();
            renderIndex(nextCat);
          });
        });
        requestAnimationFrame(() => sheet.classList.add('on'));
      });
    }
    const more = $('#moreMag');
    if (more) more.addEventListener('click', () => renderIndex(cat, shown + PAGE));
    $('#footCounts').innerHTML = `읽을거리 <b class="num">${MAG.count}</b>편 · 카탈로그 <b class="num">${LM.nf(LM.meta.total)}</b>곡`;
  }

  /* ---------------- 기사 ---------------- */
  function renderArticle(a) {
    const list = a.tracks.filter((id) => LM.byId[id]);
    currentListen = list;
    const body = a.body.map((b) => {
      if (b.t === 'h2') return `<h2>${LM.esc(b.v)}</h2>`;
      if (b.t === 'q') return `<blockquote>${LM.esc(b.v)}${b.by ? `<footer>— ${LM.esc(b.by)}</footer>` : ''}</blockquote>`;
      return `<p>${LM.esc(b.v)}</p>`;
    }).join('');
    const rows = list.map((id) => {
      const t = LM.byId[id];
      return `<div class="lrow" data-track="${t.id}">
        <span class="th" data-tid="${t.id}">${LM.cover(t)}</span>
        <span><b>${LM.esc(t.titleKo || t.title)}</b><span>${LM.esc(t.composerKo || t.composer || t.artist || '—')} · ${LM.esc(t.genreKo || '')}</span></span>
        <span class="t">${LM.fmt(t.dur)}</span>
        <button class="pb" type="button" data-track-play="${t.id}" aria-label="재생"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></button>
      </div>`;
    }).join('');
    const related = (a.related || []).map((id) => MAG.articles.find((x) => x.id === id)).filter(Boolean);
    app.innerHTML = `
      <article class="article">
        <a href="magazine.html" style="font-size:12px;color:var(--muted);border-bottom:1px solid var(--rule-2)">← 읽을거리 전체</a>
        <div class="kicker" style="margin-top:22px">${LM.esc(a.cat)} · ${LM.esc(a.kicker)}</div>
        <h1>${LM.esc(a.title)}</h1>
        <p class="dek">${LM.esc(a.dek)}</p>
        <div class="byline">
          <span>${a.auto ? '렛츠뮤직 자동 집계' : '렛츠뮤직 편집'}</span><span>${LM.esc(a.date)}</span><span>약 ${a.minutes}분</span><span>곡 ${list.length}개</span>
          <button type="button" id="topPlay" style="margin-left:auto;font-size:12px;font-weight:700;border:1px solid var(--ink);border-radius:999px;padding:5px 12px">선반 재생</button>
        </div>
        <div class="body">${body}</div>
        <div class="listen">
          <div class="lh"><b>이 글의 선반 · ${list.length}곡</b><button type="button" id="listenPlay">전체 재생</button></div>
          ${rows || '<p class="no-lyric">연결된 곡이 없습니다.</p>'}
        </div>
        <details class="fineprint endnote"><summary>이 글의 곡과 라이선스</summary><div class="body"><p>이 글의 곡은 모두 렛츠뮤직 카탈로그에서 바로 재생됩니다. 곡을 누르면 상세 화면에서 출처·라이선스·원본 아카이브를 확인할 수 있습니다. 라이선스: PD · CC0 · CC BY · 공공누리 제1유형.</p></div></details>
        ${related.length ? `<div class="related"><h2>이어 읽기</h2>${related.map((r) => `<a href="magazine.html?id=${r.id}">${LM.esc(r.title)}<span>${LM.esc(r.cat)} · ${r.minutes}분</span></a>`).join('')}</div>` : ''}
      </article>`;
    document.title = a.title + ' — 렛츠뮤직';
    const md = LMS.$('meta[name="description"]');
    if (md) md.setAttribute('content', a.dek);
    $('#topPlay').addEventListener('click', () => playAll(list));
    $('#listenPlay').addEventListener('click', () => playAll(list));
    LMS.$$('[data-track-play]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); playAll(list, b.dataset.trackPlay); }));
    LMS.$$('.lrow').forEach((r) => r.addEventListener('click', (e) => { if (!e.target.closest('button')) playAll(list, r.dataset.track); }));
    $('#footCounts').innerHTML = `읽을거리 <b class="num">${MAG.count}</b>편 · 카탈로그 <b class="num">${LM.nf(LM.meta.total)}</b>곡`;
    window.scrollTo({ top: 0 });
  }

  async function boot() {
    LM.miniPlayer();
    await LM.loadFeatured();
    try {
      const r = await fetch('data/magazine.json?v=' + Date.now());
      MAG = await r.json();
    } catch (e) { app.innerHTML = '<p class="empty">읽을거리를 불러오지 못했습니다.</p>'; return; }
    const full = await LM.loadAll();
    $('#tickerText').innerHTML = `읽을거리 <b class="num">${MAG.count}</b>편 · 카탈로그 <b class="num">${LM.nf(LM.meta.total)}</b>곡`;
    const id = params.get('id');
    if (id) {
      const a = MAG.articles.find((x) => x.id === id);
      if (a) { renderArticle(a); return; }
    }
    renderIndex(params.get('cat') || '전체');
  }
  boot();
})();
