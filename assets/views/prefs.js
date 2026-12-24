/* 좋아요 정리 (보관함 › 좋아요 정리) — 여러 곡을 골라 한꺼번에 뺀다. 뺀 뒤에는 되돌릴 수 있다 */
(function () {
  const U = window.U6, L = LM, esc = L.esc, root = LMS.byId('v6'), $ = LMS.$;
  if (/pls|mypl/.test(location.hash)) { L.router.go('me', 'me.html?t=pl', false); return; }   // 예전 주소
  const sel = new Set(); let q = '', sort = 'new', shown = 100, undo = [], busy = false;
  const SORT = { new: '최근에 누른 순', name: '이름순', who: '아티스트순' };
  U.back('보관함', 'me.html');
  root.innerHTML = `<h1 class="t6 pt6">좋아요 정리</h1><p class="sub6">빼고 싶은 곡을 골라 한꺼번에 정리합니다.</p>
    <div class="ft6"><label class="s6 q6f">${U.ic('search', 20)}<input type="search" placeholder="좋아요한 곡에서 찾기" aria-label="좋아요한 곡에서 찾기" data-lds-native></label>
      <select data-lds-native aria-label="정렬">${Object.keys(SORT).map((k) => `<option value="${k}">${SORT[k]}</option>`).join('')}</select><span class="n"></span></div>
    <div id="lkb"></div><div class="pk6" hidden><b></b><button type="button" class="bt6" data-none><span>선택 풀기</span></button><button type="button" class="bt6 solid" data-rm><span>빼기</span></button></div>`;
  const box = $('#lkb');
  const all = () => U.likedIds(1).map((id) => L.byId[id]).filter(Boolean);
  function rows() {
    const k = q.toLowerCase().replace(/\s/g, ''); let a = all();
    if (k) a = a.filter((t) => (U.name(t) + U.who(t) + (t.album || '')).toLowerCase().replace(/\s/g, '').includes(k));
    if (sort !== 'new') { const f = sort === 'name' ? U.name : U.who; a.sort((x, y) => f(x).localeCompare(f(y), 'ko')); }
    return a;
  }
  function bar() {
    const p = $('.pk6'); if (!p) return; p.hidden = !sel.size; p.querySelector('b').textContent = sel.size + '곡 고름';
    const a = $('[data-all]'), r = rows(); if (a) { const on = r.length > 0 && r.every((t) => sel.has(t.id)); a.setAttribute('aria-pressed', String(on)); a.querySelector('span').textContent = on ? '모두 풀기' : '모두 고르기'; }
  }
  function draw() {
    if (!LMS.alive()) return;
    const a = rows(), n = all().length; [...sel].forEach((id) => { if (!a.some((t) => t.id === id)) sel.delete(id); });
    $('.ft6').hidden = !n; $('.ft6 .n').textContent = n ? L.nf(a.length) + '곡' : '';
    box.innerHTML = (undo.length ? `<div class="gst6"><span>${undo.length}곡을 좋아요에서 뺐습니다.</span><button type="button" class="bt6" data-undo><span>되돌리기</span></button></div>` : '')
      + (!n ? U.empty('좋아요한 곡이 없습니다', '곡 옆의 하트를 누르면 여기에 모입니다.', '<a class="bt6 solid" href="explore.html">음악 둘러보기</a>')
        : !a.length ? U.empty('맞는 곡이 없습니다', '다른 낱말로 찾아보세요.')
          : `<div class="act6" style="margin:0 0 10px">${U.btn('data-all', 'check', '모두 고르기')}</div><div class="ck6 line6">${a.slice(0, shown).map((t) => `<label class="tr6"><input type="checkbox" data-lds-native value="${esc(t.id)}" ${sel.has(t.id) ? 'checked' : ''} aria-label="${esc(U.name(t))} 고르기">${U.cv(t)}<div class="tx"><b class="t">${esc(U.name(t))}</b><p>${esc(U.who(t))}</p></div><em>${t.dur ? L.fmt(t.dur) : ''}</em></label>`).join('')}</div>`
            + (a.length > shown ? '<div class="more6"><button type="button" class="bt6" data-more><span>더 보기</span></button></div>' : ''));
    bar();
  }
  async function flip(ids) {                        // 좋아요는 누를 때마다 켜짐/꺼짐이 바뀐다
    busy = true; let bad = 0;
    for (let i = 0; i < ids.length; i += 6) await Promise.all(ids.slice(i, i + 6).map(async (id) => { const t = L.byId[id]; if (t && (await U.setPref(t, 1)) == null) bad++; }));
    busy = false; if (bad) L.toast(bad + '곡은 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요'); return !bad;
  }
  root.addEventListener('change', (e) => {
    if (e.target.matches('.ck6 input')) { if (e.target.checked) sel.add(e.target.value); else sel.delete(e.target.value); bar(); } else if (e.target.matches('select')) { sort = e.target.value; draw(); }
  });
  root.addEventListener('input', (e) => { if (e.target.matches('.q6f input')) { q = e.target.value; shown = 100; draw(); } });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || busy) return;
    if (b.hasAttribute('data-all')) { const r = rows(), on = r.every((t) => sel.has(t.id)); r.forEach((t) => (on ? sel.delete(t.id) : sel.add(t.id))); draw(); }
    else if (b.hasAttribute('data-none')) { sel.clear(); draw(); } else if (b.hasAttribute('data-more')) { shown += 100; draw(); }
    else if (b.hasAttribute('data-rm')) { const ids = [...sel]; b.disabled = true; await flip(ids); sel.clear(); const left = new Set(U.likedIds(1)); undo = ids.filter((id) => !left.has(id)); if (LMS.alive()) { b.disabled = false; draw(); window.scrollTo(0, 0); } }
    else if (b.hasAttribute('data-undo')) { const ids = undo; undo = []; b.disabled = true; await flip(ids); draw(); }
  });
  const re = () => { if (!busy && L.ready) draw(); };
  LMS.onDoc('lets:prefs', re); LMS.authOn('auth', re);
  box.innerHTML = U.sk(6); L.loadAll().then(draw);
})();
