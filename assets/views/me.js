(function () {
  const $ = LMS.$;
  const L = window.LM;
  const toast = L.toast;
  let tab = 'prefs';
  let views = null;       // 최근 본은 탭을 열 때 받는다
  let viewsLoading = false;

  const esc = (s) => (window.LetsAuth && window.LetsAuth.esc ? window.LetsAuth.esc(s) : L.esc(s));
  const A = () => window.LetsAuth;

  function trackOf(id) { return (L.byId && L.byId[id]) || null; }
  function titleOf(id, meta) {
    const t = trackOf(id);
    return (t && (t.titleKo || t.title)) || (meta && (meta.title || meta.item_title)) || id;
  }
  function subOf(id, meta) {
    const t = trackOf(id);
    if (t) return [t.composerKo || t.composer || t.artist, t.genreKo, t.year || t.era].filter(Boolean).join(' · ');
    return (meta && (meta.subtitle || '')) || '';
  }
  function coverOf(id, meta) {
    const t = trackOf(id);
    if (t) return `<span class="me-art" data-tid="${esc(t.id)}">${L.cover(t)}</span>`;
    const img = meta && (meta.image_url || meta.image);
    return `<span class="me-art">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>`;
  }
  function hrefOf(id, meta) {
    const t = trackOf(id);
    if (t) return L.trackHref(t);
    return (meta && meta.target_url) || ('player.html?id=' + encodeURIComponent(id));
  }

  /* ---- 취향 내역(👍/👎) ---- */
  function prefList() {
    const a = A();
    const prefs = (a && a.prefs) || {};
    const out = [];
    Object.keys(prefs).forEach((k) => {
      if (k.indexOf('music:') !== 0) return;
      const r = prefs[k];
      const id = k.slice(6);
      const v = r && typeof r === 'object' ? r.value : r;
      if (v !== 1 && v !== -1) return;
      out.push({ id, value: v, tags: (r && r.tags) || [], meta: (r && r.meta) || {} });
    });
    out.sort((x, y) => {
      const ax = (x.meta && (x.meta.updated_at || x.meta.created_at)) || '';
      const ay = (y.meta && (y.meta.updated_at || y.meta.created_at)) || '';
      return ay.localeCompare(ax);
    });
    return out;
  }

  function tasteSummaryHtml() {
    const a = A();
    if (!a || !a.localTaste) return '';
    const t = a.localTaste('music');
    const pos = (t.tags || []).filter((x) => x.score > 0).slice(0, 10);
    const neg = (t.tags || []).filter((x) => x.score < 0).sort((x, y) => x.score - y.score).slice(0, 8);
    if (!pos.length && !neg.length) return '';
    const max = pos.length ? pos[0].score : 1;
    const bar = (x) => `<div class="me-tbar"><span class="k">${esc(x.tag)}</span><span class="track"><i style="width:${Math.max(6, Math.round((x.score / Math.max(0.001, Math.max(max, Math.abs(neg.length ? neg[0].score : 1)))) * 100))}%"></i></span><span class="v num">${x.score > 0 ? '+' : ''}${Math.round(x.score * 10) / 10}</span></div>`;
    return `<section class="me-taste">
      <div class="me-taste-h">
        <b>내 취향 프로필</b>
        <span>👍 ${t.up || 0}곡 · 👎 ${t.down || 0}곡의 장르·템포·보컬·BPM·시대·악기·키워드 가중치입니다.</span>
      </div>
      ${pos.length ? `<div class="me-tbars">${pos.map(bar).join('')}</div>` : ''}
      ${neg.length ? `<div class="me-tneg"><b>덜 보여 줄 결</b>${neg.map((x) => `<em>${esc(x.tag)}</em>`).join('')}</div>` : ''}
    </section>`;
  }

  function prefsPane() {
    const list = prefList();
    const cnt = $('[data-metab="prefs"] .num');
    if (cnt) cnt.textContent = list.length ? String(list.length) : '';
    if (!list.length) {
      return `<div class="me-empty"><b>아직 취향을 표시한 곡이 없습니다</b>
        <p>곡 카드나 플레이어에서 <b>👍 추천해요 · 👎 별로예요</b>를 누르면 여기에 모입니다. 곡의 장르·템포·보컬·BPM·시대 정보가 취향 프로필에 학습됩니다.</p>
        <a class="tbtn" href="explore.html">곡 둘러보기</a></div>`;
    }
    const rows = list.map((x) => {
      const val = x.value;
      const tags = (x.tags && x.tags.length ? x.tags : (trackOf(x.id) ? L.trackTags(trackOf(x.id)) : [])).slice(0, 8);
      return `<li class="me-row" data-pref-id="${esc(x.id)}">
        <a class="me-link" href="${esc(hrefOf(x.id, x.meta))}">${coverOf(x.id, x.meta)}
          <span class="me-tx">
            <span class="me-k ${val === 1 ? 'up' : 'down'}">${val === 1 ? '👍 추천해요' : '👎 별로예요'}</span>
            <b>${esc(titleOf(x.id, x.meta))}</b>
            <span class="me-sub">${esc(subOf(x.id, x.meta))}</span>
            <span class="me-tags">${tags.map((tg) => `<em>${esc(tg)}</em>`).join('')}</span>
          </span>
        </a>
        <div class="me-prefctl" role="group" aria-label="취향 변경">
          <button type="button" class="me-pb up ${val === 1 ? 'on' : ''}" data-mepref="${esc(x.id)}" data-meval="1" aria-pressed="${val === 1}" title="추천해요로 바꾸기">👍</button>
          <button type="button" class="me-pb down ${val === -1 ? 'on' : ''}" data-mepref="${esc(x.id)}" data-meval="-1" aria-pressed="${val === -1}" title="별로예요로 바꾸기">👎</button>
          <button type="button" class="me-pb clear" data-mepref="${esc(x.id)}" data-meval="0" title="취향 표시 해제">해제</button>
        </div>
      </li>`;
    }).join('');
    return tasteSummaryHtml() + `<ul class="me-list">${rows}</ul>`;
  }

  /* ---- 좋아요(♥) ---- */
  function likesList() {
    const a = A();
    const likes = (a && a.likes) || {};
    const out = [];
    Object.keys(likes).forEach((k) => {
      if (k.indexOf('music:') !== 0) return;
      const id = k.slice(6);
      if (!L.byId[id] && !(L.featured || []).some((t) => t.id === id)) { /* 메타만 있어도 보여 준다 */ }
      out.push({ id, meta: likes[k] || {} });
    });
    return out;
  }
  function likesPane() {
    const list = likesList();
    const cnt = $('[data-metab="likes"] .num');
    if (cnt) cnt.textContent = list.length ? String(list.length) : '';
    if (!list.length) {
      return `<div class="me-empty"><b>좋아요한 곡이 없습니다</b>
        <p>곡의 <b>♥ 하트</b>를 누르면 이 노래를 내 보관함(좋아요)에 저장합니다. 좋아요한 곡으로는 메인 화면의 <b>♥ 좋아요 믹스</b>가 만들어집니다.</p>
        <a class="tbtn" href="explore.html">곡 둘러보기</a></div>`;
    }
    const rows = list.map((x) => `<li class="me-row" data-like-id="${esc(x.id)}">
      <a class="me-link" href="${esc(hrefOf(x.id, x.meta))}">${coverOf(x.id, x.meta)}
        <span class="me-tx">
          <span class="me-k like">♥ 좋아요</span>
          <b>${esc(titleOf(x.id, x.meta))}</b>
          <span class="me-sub">${esc(subOf(x.id, x.meta))}</span>
        </span>
      </a>
      <div class="me-prefctl">
        <button type="button" class="me-pb clear" data-melike-off="${esc(x.id)}" title="좋아요 빼기">♥ 빼기</button>
      </div>
    </li>`).join('');
    return `<ul class="me-list">${rows}</ul>`;
  }

  async function viewsPane() {
    const a = A();
    if (!views && !viewsLoading) {
      viewsLoading = true;
      try { views = await a.myViews({ limit: 60 }); } catch (e) { views = []; }
      viewsLoading = false;
    }
    if (!views) return `<p class="tskel">최근 본 기록을 불러오는 중…</p>`;
    if (!views.length) return `<div class="me-empty"><b>최근 본 기록이 없습니다</b><p>곡 화면을 열면 여기에 자동으로 쌓입니다.</p></div>`;
    const rows = views.map((x) => `<li class="me-row">
      <a class="me-link" href="${esc(x.target_url || (x.item ? 'player.html?id=' + encodeURIComponent(x.item) : '#'))}">
        ${coverOf(x.item, x)}
        <span class="me-tx"><b>${esc(x.title || x.item_title || x.item || '곡')}</b><span class="me-sub">${esc(x.subtitle || '')}</span></span>
      </a></li>`).join('');
    return `<ul class="me-list">${rows}</ul>`;
  }

  function guestView() {
    return `<div class="me-empty me-guest">
      <b>로그인하면 마이페이지가 열립니다</b>
      <p>♥ 좋아요한 곡과 👍👎 취향 내역을 한눈에 보고, 여기서 바로 바꿀 수 있습니다.</p>
      <button type="button" class="tbtn" data-lauth="login">로그인 · 회원가입</button>
    </div>`;
  }

  function render() {
    const root = $('#meRoot');
    if (!root) return;
    const a = A();
    if (!a || !a.token) {
      $('[data-metab="prefs"] .num').textContent = '';
      $('[data-metab="likes"] .num').textContent = '';
      root.innerHTML = guestView();
      return;
    }
    let html;
    if (tab === 'likes') html = likesPane();
    else if (tab === 'views') html = viewsPane();
    else html = prefsPane();
    root.innerHTML = html;
  }

  function paintTabs() {
    LMS.$$('[data-metab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.metab === tab)));
  }

  async function changePref(id, value) {
    const a = A();
    if (!a || !a.token) return;
    const t = trackOf(id);
    const cur = a.prefValue(id);
    const prevMeta = a.prefFor(id) || {};
    const meta = {
      title: titleOf(id, prevMeta),
      subtitle: subOf(id, prevMeta),
      tags: t ? L.trackTags(t) : (prevMeta.tags || []),
      url: hrefOf(id, prevMeta),
      image: (t && t.img) || prevMeta.image_url || '',
      target_url: hrefOf(id, prevMeta),
      image_url: (t && t.img) || prevMeta.image_url || '',
    };
    let v;
    if (value === 0) {
      if (cur === 0) return;
      v = await a.setPref(id, cur, meta); // 같은 값 다시 누르면 해제(0)
    } else {
      if (cur === value) { render(); return; }
      v = await a.setPref(id, value, meta);
    }
    if (v === null) return;
    if (L.toast) L.toast(v === 1 ? '👍 추천해요로 바꿨습니다' : v === -1 ? '👎 별로예요로 바꿨습니다' : '취향 표시를 해제했습니다');
    render();
  }

  LMS.onDoc('click', (e) => {
    const tabBtn = e.target.closest && e.target.closest('[data-metab]');
    if (tabBtn) {
      tab = tabBtn.dataset.metab;
      paintTabs();
      render();
      if (tab === 'views' && !views && !viewsLoading) { viewsPane().then(() => { if (LMS.alive() && tab === 'views') render(); }); }
      return;
    }
    const pb = e.target.closest && e.target.closest('[data-mepref]');
    if (pb) {
      e.preventDefault();
      e.stopPropagation();
      changePref(pb.dataset.mepref, Number(pb.dataset.meval));
      return;
    }
    const lb = e.target.closest && e.target.closest('[data-melike-off]');
    if (lb) {
      e.preventDefault();
      e.stopPropagation();
      const a = A();
      if (!a) return;
      a.setLike(lb.dataset.melikeOff, false).then((on) => {
        if (on === false) { if (L.toast) L.toast('좋아요를 뺐습니다'); render(); }
      });
    }
  });

  /* 로그인·취향·좋아요가 바뀌면 다시 그린다 */
  LMS.onDoc('lets:prefs', () => render());
  LMS.onDoc('lets:likes', () => render());
  LMS.authOn('auth', () => { views = null; render(); });
  LMS.authOn('prefs', () => render());
  LMS.authOn('likes', () => render());

  render();
  /* 곡 정보(제목·표지)가 늦게 로드되는 경우를 위해 전체 카탈로그가 오면 다시 그린다 */
  L.loadAll().then(() => { if (LMS.alive()) render(); });
  L.loadFeatured().then(() => { if (LMS.alive()) render(); });
})();
