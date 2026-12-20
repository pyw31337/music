(function () {
  const $ = LMS.$;
  const L = window.LM;
  const toast = L.toast;
  let tab = /pls|mypl/.test(location.hash) ? 'pls' : 'prefs';
  let prefTab = 'up'; /* 선호/비선호 2단 탭 */
  const selectedPrefs = new Set();
  let undoTimer = null;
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
    return `<span class="me-art">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-lds-blur>` : ''}</span>`;
  }
  function hrefOf(id, meta) {
    const t = trackOf(id);
    if (t) return L.trackHref(t);
    return (meta && meta.target_url) || ('player.html?id=' + encodeURIComponent(id));
  }

  const THUMB = (d) => '<svg class="lauth-i me-th" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const TUP = THUMB('<path d="M7 21V9l4.2-6 1.3 1a3 3 0 0 1 1 2.3V9h4.2a2 2 0 0 1 2 2.4l-1.2 7A2.2 2.2 0 0 1 16.3 20H7Z"/><path d="M3 9h4v12H3z"/>');
  const TDN = THUMB('<path d="M17 3v12l-4.2 6-1.3-1a3 3 0 0 1-1-2.3V15H6.3a2 2 0 0 1-2-2.4l1.2-7A2.2 2.2 0 0 1 7.7 4H17Z"/><path d="M21 15h-4V3h4z"/>');
  /* ---- 취향 내역(따봉 아이콘 — 메인 화면과 같은 SVG) ---- */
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
        <span>${TUP} ${t.up || 0}곡 · ${TDN} ${t.down || 0}곡의 장르·템포·보컬·BPM·시대·악기·키워드 가중치입니다.</span>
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
      return '<div class="me-empty"><b>아직 취향을 표시한 곡이 없습니다</b><p>곡 카드나 플레이어에서 <b> ' + TUP + '  추천해요 ·  ' + TDN + '  별로예요</b>를 누르면 여기에 모입니다. 곡의 장르·템포·보컬·BPM·시대 정보가 취향 프로필에 학습됩니다.</p><a class="tbtn" href="explore.html">곡 둘러보기</a></div>';
    }
    const upList = list.filter((x) => x.value === 1);
    const downList = list.filter((x) => x.value === -1);
    const shown = prefTab === 'down' ? downList : upList;
    Array.from(selectedPrefs).forEach((id) => { if (!shown.some((x) => x.id === id)) selectedPrefs.delete(id); });
    const tabs = '<div class="me-preftabs" role="tablist" aria-label="선호 구분">' +
      '<button type="button" role="tab" data-me-preftab="up" aria-selected="' + (prefTab === 'up') + '"> ' + TUP + '  선호 ' + upList.length + '곡</button>' +
      '<button type="button" role="tab" data-me-preftab="down" aria-selected="' + (prefTab === 'down') + '"> ' + TDN + '  비선호 ' + downList.length + '곡</button></div>';
    const allOn = shown.length > 0 && shown.every((x) => selectedPrefs.has(x.id));
    const bulk = '<div class="me-bulkbar"><label><input type="checkbox" class="me-check" data-me-check-all ' + (allOn ? 'checked' : '') + ' aria-label="현재 탭 전체 선택"> 전체 선택</label><span data-me-selcount>' + selectedPrefs.size + '곡 선택</span><span class="sp"></span>' +
      '<button type="button" data-me-bulk="1" ' + (selectedPrefs.size ? '' : 'disabled') + '> ' + TUP + '  선호로</button>' +
      '<button type="button" data-me-bulk="-1" ' + (selectedPrefs.size ? '' : 'disabled') + '> ' + TDN + '  비선호로</button>' +
      '<button type="button" data-me-bulk="0" ' + (selectedPrefs.size ? '' : 'disabled') + '>해제</button></div>';
    if (!shown.length) return tasteSummaryHtml() + tabs + bulk + '<div class="me-empty"><b>' + (prefTab === 'down' ? '비선호로 표시한 곡이 없습니다' : '선호로 표시한 곡이 없습니다') + '</b><p>다른 탭에서 곡을 골라 일괄로 옮길 수 있습니다.</p></div>';
    const rows = shown.map((x) => {
      const val = x.value;
      const tags = (x.tags && x.tags.length ? x.tags : (trackOf(x.id) ? L.trackTags(trackOf(x.id)) : [])).slice(0, 8);
      return '<li class="me-row" data-pref-id="' + esc(x.id) + '">' +
        '<input type="checkbox" class="me-check" data-me-check="' + esc(x.id) + '" ' + (selectedPrefs.has(x.id) ? 'checked' : '') + ' aria-label="' + esc(titleOf(x.id, x.meta)) + ' 선택">' +
        '<a class="me-link" href="' + esc(hrefOf(x.id, x.meta)) + '">' + coverOf(x.id, x.meta) +
          '<span class="me-tx">' +
            '<span class="me-k ' + (val === 1 ? 'up' : 'down') + '">' + (val === 1 ? '' + TUP + ' 추천해요' : ' ' + TDN + '  별로예요') + '</span>' +
            '<b>' + esc(titleOf(x.id, x.meta)) + '</b>' +
            '<span class="me-sub">' + esc(subOf(x.id, x.meta)) + '</span>' +
            '<span class="me-tags">' + tags.map((tg) => '<em>' + esc(tg) + '</em>').join('') + '</span>' +
          '</span></a>' +
        '<div class="me-prefctl" role="group" aria-label="취향 변경">' +
          '<button type="button" class="me-pb up ' + (val === 1 ? 'on' : '') + '" data-mepref="' + esc(x.id) + '" data-meval="1" aria-pressed="' + (val === 1) + '" title="추천해요로 바꾸기"> ' + TUP + ' </button>' +
          '<button type="button" class="me-pb down ' + (val === -1 ? 'on' : '') + '" data-mepref="' + esc(x.id) + '" data-meval="-1" aria-pressed="' + (val === -1) + '" title="별로예요로 바꾸기"> ' + TDN + ' </button>' +
          '<button type="button" class="me-pb clear" data-mepref="' + esc(x.id) + '" data-meval="0" title="취향 표시 해제">해제</button>' +
        '</div></li>';
    }).join('');
    return tasteSummaryHtml() + tabs + bulk + '<ul class="me-list">' + rows + '</ul>';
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
      <p>♥ 좋아요한 곡과 ${TUP}${TDN} 취향 내역을 한눈에 보고, 여기서 바로 바꿀 수 있습니다.</p>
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
      if (tab === 'pls') { if (!document.getElementById('mypl')) root.innerHTML = '<section class="mypl-sec" id="mypl"></section>'; if (window.LetsPlaylists) window.LetsPlaylists.render(); return; }
      root.innerHTML = guestView();
      return;
    }
    let html;
    if (tab === 'pls') {
      if (!document.getElementById('mypl')) { root.innerHTML = '<section class="mypl-sec" id="mypl"></section>'; if (window.LetsPlaylists) window.LetsPlaylists.render(); }
      return;
    }
    if (tab === 'likes') html = likesPane();
    else if (tab === 'views') html = viewsPane();
    else html = prefsPane();
    root.innerHTML = html;
  }

  function paintTabs() {
    LMS.$$('[data-metab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.metab === tab)));
  }

  function metaFor(id) {
    const a = A(); const t = trackOf(id); const prevMeta = (a && a.prefFor(id)) || {};
    return { title: titleOf(id, prevMeta), subtitle: subOf(id, prevMeta), tags: t ? L.trackTags(t) : (prevMeta.tags || []), url: hrefOf(id, prevMeta), image: (t && t.img) || prevMeta.image_url || '', target_url: hrefOf(id, prevMeta), image_url: (t && t.img) || prevMeta.image_url || '' };
  }
  async function setAbsolute(id, target) {
    const a = A(); if (!a || !a.token) return null;
    const cur = a.prefValue(id); if (cur === target) return cur;
    return target === 0 ? a.setPref(id, cur, metaFor(id)) : a.setPref(id, target, metaFor(id));
  }
  function showUndoToast(msg, prev) {
    const old = document.querySelector('.me-undo-toast'); if (old) old.remove();
    if (undoTimer) { clearInterval(undoTimer); undoTimer = null; }
    const el = document.createElement('div'); el.className = 'me-undo-toast'; el.setAttribute('role', 'status');
    el.innerHTML = '<span class="msg"></span><span class="cnt">10초</span><button type="button">되돌리기</button><span class="bar"><i style="width:100%"></i></span>';
    el.querySelector('.msg').textContent = msg;
    document.body.appendChild(el);
    let left = 10;
    const cnt = el.querySelector('.cnt'); const bar = el.querySelector('.bar i');
    undoTimer = setInterval(() => { left -= 1; if (left <= 0) { clearInterval(undoTimer); undoTimer = null; el.remove(); return; } cnt.textContent = left + '초'; bar.style.width = (left * 10) + '%'; }, 1000);
    el.querySelector('button').addEventListener('click', async () => {
      if (undoTimer) { clearInterval(undoTimer); undoTimer = null; } el.remove();
      for (const p of prev) await setAbsolute(p.id, p.from);
      selectedPrefs.clear(); render(); if (L.toast) L.toast('되돌렸습니다');
    });
  }
  async function applyPrefs(ids, target, label) {
    const a = A(); if (!a || !a.token || !ids.length) return;
    const prev = ids.map((id) => ({ id, from: a.prefValue(id) })).filter((p) => p.from !== target);
    if (!prev.length) { if (L.toast) L.toast('이미 그 상태입니다'); return; }
    for (const p of prev) await setAbsolute(p.id, target);
    selectedPrefs.clear(); render();
    showUndoToast(label + ' · ' + prev.length + '곡', prev);
  }
  function paintBulk() {
    const c = document.querySelector('[data-me-selcount]'); if (c) c.textContent = selectedPrefs.size + '곡 선택';
    document.querySelectorAll('[data-me-bulk]').forEach((b) => { b.disabled = !selectedPrefs.size; });
    const boxes = Array.from(document.querySelectorAll('[data-me-check]'));
    const all = document.querySelector('[data-me-check-all]'); if (all) all.checked = boxes.length > 0 && boxes.every((b) => b.checked);
  }
  async function changePref(id, value) {
    await applyPrefs([id], value, value === 1 ? '추천해요로 바꿨습니다' : value === -1 ? '별로예요로 바꿨습니다' : '취향 표시를 해제했습니다');
  }

  LMS.onDoc('change', (e) => {
    const all = e.target.closest && e.target.closest('[data-me-check-all]');
    if (all) { document.querySelectorAll('[data-me-check]').forEach((b) => { b.checked = all.checked; if (all.checked) selectedPrefs.add(b.dataset.meCheck); else selectedPrefs.delete(b.dataset.meCheck); }); paintBulk(); return; }
    const box = e.target.closest && e.target.closest('[data-me-check]');
    if (box) { if (box.checked) selectedPrefs.add(box.dataset.meCheck); else selectedPrefs.delete(box.dataset.meCheck); paintBulk(); }
  });
  LMS.onDoc('click', (e) => {
    const tabBtn = e.target.closest && e.target.closest('[data-metab]');
    if (tabBtn) {
      tab = tabBtn.dataset.metab;
      paintTabs();
      render();
      if (tab === 'views' && !views && !viewsLoading) { viewsPane().then(() => { if (LMS.alive() && tab === 'views') render(); }); }
      return;
    }
    const preftabBtn = e.target.closest && e.target.closest('[data-me-preftab]');
    if (preftabBtn) { prefTab = preftabBtn.dataset.mePreftab; selectedPrefs.clear(); render(); return; }
    const bulkBtn = e.target.closest && e.target.closest('[data-me-bulk]');
    if (bulkBtn) { const v = Number(bulkBtn.dataset.meBulk); applyPrefs(Array.from(selectedPrefs), v, v === 1 ? '선호로 바꿨습니다' : v === -1 ? '비선호로 바꿨습니다' : '취향 표시를 해제했습니다'); return; }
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

  paintTabs();
  render();
  /* 곡 정보(제목·표지)가 늦게 로드되는 경우를 위해 전체 카탈로그가 오면 다시 그린다 */
  L.loadAll().then(() => { if (LMS.alive()) render(); });
  L.loadFeatured().then(() => { if (LMS.alive()) render(); });
})();
