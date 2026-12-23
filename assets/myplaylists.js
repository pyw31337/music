/* 렛츠뮤직 — 나만의 플레이리스트 (서버 저장, myplaylists.js) */
(function () {
  let A = window.LetsAuth;
  let L = window.LM;                       // core.js 가 나중에 로드될 수 있어 DOMContentLoaded 때 다시 잡는다
  document.addEventListener('DOMContentLoaded', () => { L = window.LM || L; A = window.LetsAuth || A; });
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => (A && A.esc ? A.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const MAX = 500;                         // 플레이리스트 한 개에 담을 수 있는 곡 수
  let current = null;
  const GRIP = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>';
  const SHUF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h3.5c2 0 3.2 1 4.3 2.8l2.4 4.4c1.1 1.8 2.3 2.8 4.3 2.8H21M3 17h3.5c1.4 0 2.4-.5 3.2-1.4M13.5 8.6C14.3 7.6 15.4 7 17 7h4"/><path d="m18.5 4.5 2.5 2.5-2.5 2.5M18.5 14.5l2.5 2.5-2.5 2.5"/></svg>';
  const room = async (id) => { const l = await A.myPlaylists(true); const p = l.find((x) => x.id === id); return MAX - (p ? p.count : 0); };

  function sec() { return $('#mypl'); }

  function guestBox() {
    return `<div class="mpl-guest">
      <p><b>로그인하면 나만의 플레이리스트</b>를 서버에 저장합니다. 기기를 바꿔도 그대로 이어지고, 액자 모드에서도 열 수 있습니다.</p>
      <button type="button" class="mpl-b1" data-lauth="login">로그인 · 회원가입</button>
    </div>`;
  }

  async function render() {
    const el = sec();
    if (!el) return;
    if (!A || !A.token) { el.innerHTML = guestBox(); return; }
    el.innerHTML = `<div class="mpl-load">내 플레이리스트 불러오는 중…</div>`;
    let list = [];
    try { list = await A.myPlaylists(true); } catch (e) { el.innerHTML = '<p class="mpl-mut">목록을 불러오지 못했습니다.</p>'; return; }
    el.innerHTML = `
      <div class="mpl-head">
        <h2>나만의 플레이리스트 <span class="mpl-n num">${list.length}</span></h2>
        <button type="button" class="mpl-b1" data-new>＋ 새 플레이리스트</button>
      </div>
      ${list.length ? `<div class="mpl-grid">${list.map(card).join('')}</div>` : '<p class="mpl-mut">아직 없습니다. 곡 상세의 <b>＋ 플레이리스트</b>에서 만들거나 위 버튼으로 시작하세요.</p>'}
      <div class="mpl-detail" id="mplDetail"></div>`;
    el.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => open(b.dataset.open)));
    el.querySelectorAll('[data-play-pl]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const pl = await A.playlistItems(b.dataset.playPl);
      if (!pl.items.length) return L.toast('아직 곡이 없습니다');
      L.player.play(pl.items[0], pl.items, { id: b.dataset.playPl, name: pl.playlist && pl.playlist.name });
    }));
    el.querySelectorAll('[data-shuf-pl]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const pl = await A.playlistItems(b.dataset.shufPl);
      if (!pl.items.length) return L.toast('아직 곡이 없습니다');
      L.player.setShuffle(true);
      L.player.play(pl.items[Math.floor(Math.random() * pl.items.length)], pl.items, { id: b.dataset.shufPl, name: pl.playlist && pl.playlist.name });
    }));
    el.querySelectorAll('[data-ren]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); rename(b.dataset.ren); }));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const ok = await A.confirm('이 플레이리스트를 지울까요? 담긴 곡 목록도 함께 사라집니다.', { title: '플레이리스트 삭제', ok: '삭제', danger: true });
      if (!ok) return;
      await A.deletePlaylist(b.dataset.del);
      render();
    }));
    el.querySelector('[data-new]').addEventListener('click', () => createFlow());
    if (A && A.repaint) A.repaint(el);
  }

  function card(p) {
    return `<article class="mpl-card" data-open="${p.id}" data-drop-pl="${p.id}" title="곡을 끌어다 놓으면 담깁니다" tabindex="0" role="button" aria-label="${esc(p.name)} 열기">
      <div class="mpl-cname">${esc(p.name)}</div>
      <div class="mpl-cmeta">${p.count} / ${MAX}곡${p.desc ? ' · ' + esc(p.desc) : ''}</div>
      <div class="mpl-cact">
        <button type="button" class="mpl-mini" data-play-pl="${p.id}" aria-label="재생">▶</button>
        <button type="button" class="mpl-mini" data-shuf-pl="${p.id}" aria-label="셔플 재생" title="셔플 재생">${SHUF}</button>
        <button type="button" class="mpl-mini" data-ren="${p.id}" aria-label="이름 바꾸기">이름</button>
        <button type="button" class="mpl-mini danger" data-del="${p.id}" aria-label="삭제">삭제</button>
      </div>
    </article>`;
  }

  function createFlow() {
    const el = sec();
    const box = document.createElement('div');
    box.className = 'mpl-inline';
    box.innerHTML = `<form><input class="lauth-in" name="name" maxlength="60" placeholder="플레이리스트 이름" required><button type="submit" class="mpl-b1">만들기</button><button type="button" class="mpl-b2" data-cancel>취소</button></form>`;
    el.querySelector('.mpl-head').after(box);
    box.querySelector('input').focus();
    box.querySelector('[data-cancel]').addEventListener('click', () => box.remove());
    box.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = box.querySelector('input'), btn = box.querySelector('button[type="submit"]');
      const name = inp.value.trim();
      if (!name) { if (L && L.whenMotion) L.whenMotion((m) => m.shake && m.shake(inp)); inp.focus(); return; }
      if (L && L.whenMotion) L.whenMotion((m) => m.setButtonLoading && m.setButtonLoading(btn, true));
      try {
        await A.createPlaylist(name);
        if (L && L.whenMotion) L.whenMotion((m) => { m.setButtonLoading && m.setButtonLoading(btn, false); m.setButtonDone && m.setButtonDone(btn, { resetAfter: 1000 }); });
        L.toast('플레이리스트를 만들었습니다');
        setTimeout(render, 450);
      } catch (err) {
        if (L && L.whenMotion) L.whenMotion((m) => { m.setButtonLoading && m.setButtonLoading(btn, false); m.shake && m.shake(inp); });
        L.toast('플레이리스트를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.');
      }
    });
  }

  async function rename(id) {
    const el = sec();
    const box = document.createElement('div');
    box.className = 'mpl-inline';
    box.innerHTML = `<form><input class="lauth-in" name="name" maxlength="60" placeholder="새 이름" required><button type="submit" class="mpl-b1">저장</button><button type="button" class="mpl-b2" data-cancel>취소</button></form>`;
    el.querySelector('.mpl-head').after(box);
    box.querySelector('input').focus();
    box.querySelector('[data-cancel]').addEventListener('click', () => box.remove());
    box.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = box.querySelector('input'), btn = box.querySelector('button[type="submit"]');
      const name = inp.value.trim();
      if (!name) { if (L && L.whenMotion) L.whenMotion((m) => m.shake && m.shake(inp)); inp.focus(); return; }
      if (L && L.whenMotion) L.whenMotion((m) => m.setButtonLoading && m.setButtonLoading(btn, true));
      try {
        await A.renamePlaylist(id, name);
        if (L && L.whenMotion) L.whenMotion((m) => { m.setButtonLoading && m.setButtonLoading(btn, false); m.setButtonDone && m.setButtonDone(btn, { resetAfter: 1000 }); });
        L.toast('이름을 바꿨습니다');
        setTimeout(render, 450);
      } catch (err) {
        if (L && L.whenMotion) L.whenMotion((m) => { m.setButtonLoading && m.setButtonLoading(btn, false); m.shake && m.shake(inp); });
        L.toast('이름을 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.');
      }
    });
  }

  async function open(id) {
    const detail = $('#mplDetail');
    if (!detail) return;
    if (current === id) { detail.innerHTML = ''; current = null; return; }
    current = id;
    detail.innerHTML = (L && L.skel ? L.skel(3) : '') + '<p class="mpl-mut">불러오는 중…</p>';
    let pl;
    try { pl = await A.playlistItems(id); } catch (e) { detail.innerHTML = '<p class="mpl-mut">목록을 불러오지 못했습니다.</p>'; return; }
    const tracks = pl.items.map((x) => L.byId[x]).filter(Boolean);
    detail.innerHTML = `<div class="mpl-dhead">
        <b>${esc(pl.playlist.name)}</b>
        <span>${tracks.length} / ${MAX}곡 · ${L.fmtLong(tracks.reduce((a, t) => a + (t.dur || 0), 0))}</span>
        <span class="grow"></span>
        <button type="button" class="mpl-b1" data-all ${tracks.length ? '' : 'disabled'}>전체 재생</button>
        <button type="button" class="mpl-b2 mpl-shuf" data-shuf ${tracks.length ? '' : 'disabled'}>${SHUF}셔플</button>
        <button type="button" class="mpl-b2" data-enq ${tracks.length ? '' : 'disabled'}>재생 목록에 추가</button>
        <button type="button" class="mpl-b2" data-dup ${tracks.length ? '' : 'disabled'}>복제</button>
        <a class="mpl-b2" href="${L.frameHref('mypl:' + id, { theme: 'lp', go: 1 })}">액자로 열기</a>
      </div>
      ${tracks.length ? '<div class="mpl-rows">' + tracks.map((t, i) => `<div class="mpl-row" draggable="true" data-drag-track="${t.id}" data-from-pl="${id}" data-id="${t.id}" title="끌어다 빼거나 다른 플레이리스트에 넣기">
          <span class="mpl-grip" role="button" tabindex="-1" aria-label="끌어서 순서 바꾸기" title="끌어서 순서 바꾸기">${GRIP}</span>
          <span class="n num">${String(i + 1).padStart(2, '0')}</span>
          <span class="th" data-tid="${t.id}">${L.cover(t)}</span>
          <div class="meta"><a href="${L.trackHref(t)}">${esc(t.titleKo || t.title)}</a><span>${esc(t.composerKo || t.composer || t.artist || '—')} · ${esc(t.genreKo || '')}</span></div>
          <button type="button" class="mpl-mini pl" data-p="${t.id}" aria-label="재생">▶</button>
          <button type="button" class="mpl-mini danger" data-rm="${t.id}" aria-label="빼기">빼기</button>
        </div>`).join('') + '</div>' : '<p class="mpl-mut">아직 곡이 없습니다. 곡 상세에서 ＋ 플레이리스트로 담아 보세요.</p>'}`;
    const ids = tracks.map((t) => t.id), meta = { id, name: pl.playlist.name };
    const shuf = detail.querySelector('[data-shuf]');
    if (shuf) shuf.addEventListener('click', () => { L.player.setShuffle(true); L.player.play(ids[Math.floor(Math.random() * ids.length)], ids, meta); });
    const enq = detail.querySelector('[data-enq]');
    if (enq) enq.addEventListener('click', () => { const n = L.player.addMany(ids); L.toast(n ? n + '곡을 재생 목록 뒤에 추가했습니다' : '이미 모두 담겨 있거나 500곡 한도에 도달했습니다'); });
    const dup = detail.querySelector('[data-dup]');
    if (dup) dup.addEventListener('click', async () => {
      try { const np = await A.createPlaylist((pl.playlist.name + ' 복사본').slice(0, 60)); await A.setPlaylistItems(np.id, ids.slice(0, MAX)); L.toast('플레이리스트를 복제했습니다'); current = null; render(); }
      catch (e) { L.toast('복제하지 못했습니다. 잠시 후 다시 시도해 주세요.'); }
    });
    const rowsBox = detail.querySelector('.mpl-rows');
    if (rowsBox) L.dragSort(rowsBox, { rowSel: '.mpl-row', handleSel: '.mpl-grip', async onDrop(from, to) {
      const [x] = ids.splice(from, 1); ids.splice(to, 0, x);
      try { await A.setPlaylistItems(id, ids.slice()); L.toast('순서를 바꿨습니다'); } catch (e) { L.toast('순서를 저장하지 못했습니다'); }
      current = null; open(id);
    } });
    const all = detail.querySelector('[data-all]');
    if (all) all.addEventListener('click', () => { if (tracks.length) L.player.play(tracks[0].id, tracks.map((t) => t.id), { id, name: pl.playlist.name }); });
    detail.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => L.player.play(b.dataset.p, tracks.map((t) => t.id), { id, name: pl.playlist.name })));
    detail.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', async () => {
      await A.removeFromPlaylist(id, b.dataset.rm);
      L.toast('플레이리스트에서 뺐습니다');
      current = null; open(id);
      A.myPlaylists(true);
    }));
  }

  /* 곡 상세·목록에서 부르는 담기 상자 */
  async function picker(item) {
    if (!A || !A.token) { if (A && A.openPanel) A.openPanel('login'); return; }
    const m = document.createElement('div');
    m.className = 'lauth-modal on mpl-picker';
    m.innerHTML = `<div class="lauth-scrim" data-close></div><div class="lauth-sheet"><div class="lauth-head"><div><h2 class="lauth-h2">플레이리스트에 담기</h2><p class="lauth-sub">${esc((L.byId[item] && (L.byId[item].titleKo || L.byId[item].title)) || '')}</p></div><button type="button" class="lauth-x" data-close aria-label="닫기">${A.icon('close')}</button></div><div class="lauth-pad" data-body><p class="mpl-mut">불러오는 중…</p></div></div>`;
    document.body.appendChild(m);
    const close = () => { m.classList.remove('on'); setTimeout(() => m.remove(), 200); };
    m.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
    const body = m.querySelector('[data-body]');
    const list = await A.myPlaylists(true).catch(() => []);
    body.innerHTML = `
      <div class="mpl-pick">${list.map((p) => `<button type="button" class="mpl-prow" data-addto="${p.id}" data-drop-pl="${p.id}" title="클릭하면 담기·열기, 곡을 끌어다 놓아도 담깁니다"><span>${esc(p.name)}</span><span class="mpl-mut">${p.count} / ${MAX}곡</span></button>`).join('') || '<p class="mpl-mut">아직 플레이리스트가 없습니다.</p>'}</div>
      <form class="mpl-newform"><input class="lauth-in" name="name" maxlength="60" placeholder="새 플레이리스트 이름"><button type="submit" class="lauth-b1">만들고 담기</button></form>`;
    body.querySelectorAll('[data-addto]').forEach((b) => b.addEventListener('click', async () => {
      if(item){ if (await room(b.dataset.addto) <= 0) { L.toast('플레이리스트는 최대 ' + MAX + '곡까지 담을 수 있습니다'); return; } await A.addToPlaylist(b.dataset.addto, item);}else{location.href='me.html#mypl';return;}
      L.toast('담았습니다');
      close();
    }));
    body.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = e.target.querySelector('input'), btn = e.target.querySelector('button[type="submit"]');
      const name = inp.value.trim();
      if (!name) { if (L && L.whenMotion) L.whenMotion((m) => m.shake && m.shake(inp)); inp.focus(); return; }
      if (L && L.whenMotion) L.whenMotion((m) => m.setButtonLoading && m.setButtonLoading(btn, true));
      try {
        const pl = await A.createPlaylist(name);
        if (item) await A.addToPlaylist(pl.id, item);
        if (L && L.whenMotion) L.whenMotion((m) => { m.setButtonLoading && m.setButtonLoading(btn, false); m.setButtonDone && m.setButtonDone(btn, { resetAfter: 900 }); });
        L.toast('새 플레이리스트에 담았습니다');
        setTimeout(close, 450);
      } catch (err) {
        if (L && L.whenMotion) L.whenMotion((m) => { m.setButtonLoading && m.setButtonLoading(btn, false); m.shake && m.shake(inp); });
        L.toast('새 플레이리스트에 담지 못했습니다. 잠시 후 다시 시도해 주세요.');
      }
    });
  }

  // 목록의 '＋ 담기' — 로그인 상태면 서버 플레이리스트를 고르게 한다
  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]'); if(add&&add.closest('.mpl-picker'))return;
    if (!add || !A || !A.token) return;
    e.preventDefault(); e.stopPropagation();
    picker(add.dataset.add);
  }, true);

  document.addEventListener('lets:open-playlists',(e)=>{ const tid=e.detail&&e.detail.id; if(window.LM&&LM.openAddToPlaylist) LM.openAddToPlaylist(tid); else picker(tid); });document.addEventListener('mouseover',(e)=>{const b=e.target.closest&&e.target.closest('.roll-add');if(b)b.draggable=true;});let dragData=null,trash=null;document.addEventListener('dragstart',(e)=>{const row=e.target.closest&&e.target.closest('[data-drag-track]');const add=e.target.closest&&e.target.closest('.roll-add');if(!row&&!add)return;dragData={id:row?row.dataset.dragTrack:add.dataset.add,from:row?row.dataset.fromPl:null};try{e.dataTransfer.setData('text/plain',dragData.id);e.dataTransfer.effectAllowed='copyMove';}catch(_){}if(dragData.from){trash=document.createElement('div');trash.className='mpl-trash';trash.textContent='여기에 놓으면 플레이리스트에서 빼기';document.body.appendChild(trash);}});document.addEventListener('dragend',()=>{dragData=null;if(trash)trash.remove();trash=null;document.querySelectorAll('.mpl-drop-on').forEach((x)=>x.classList.remove('mpl-drop-on'));});document.addEventListener('dragover',(e)=>{const t=e.target.closest&&e.target.closest('[data-drop-pl],.mpl-trash');if(!t||!dragData)return;e.preventDefault();t.classList.add('mpl-drop-on');});document.addEventListener('dragleave',(e)=>{const t=e.target.closest&&e.target.closest('[data-drop-pl],.mpl-trash');if(t)t.classList.remove('mpl-drop-on');});document.addEventListener('drop',async(e)=>{const t=e.target.closest&&e.target.closest('[data-drop-pl],.mpl-trash');if(!t||!dragData||!A||!A.token)return;e.preventDefault();const d=dragData;dragData=null;if(trash)trash.remove();trash=null;if(t.classList.contains('mpl-trash')){if(d.from){await A.removeFromPlaylist(d.from,d.id);L.toast('플레이리스트에서 뺐습니다');if(sec()){current=null;render();}}return;}const target=t.dataset.dropPl;if(d.from&&d.from!==target)await A.removeFromPlaylist(d.from,d.id);if(d.from!==target){if(await room(target)<=0){L.toast('플레이리스트는 최대 '+MAX+'곡까지 담을 수 있습니다');return;}await A.addToPlaylist(target,d.id);L.toast(d.from?'다른 플레이리스트로 옮겼습니다':'플레이리스트에 담았습니다');}if(sec())render();const pick=t.closest('.mpl-picker');if(pick)pick.remove();});window.LetsPlaylists = { render, picker };
  document.addEventListener('DOMContentLoaded', () => {
    if (sec()) render();
    A && A.on && A.on('auth', () => { if (sec()) { current = null; render(); } });
  });
})();
