/* 렛츠뮤직 — 나만의 플레이리스트 (서버 저장, myplaylists.js) */
(function () {
  let A = window.LetsAuth;
  let L = window.LM;                       // core.js 가 나중에 로드될 수 있어 DOMContentLoaded 때 다시 잡는다
  document.addEventListener('DOMContentLoaded', () => { L = window.LM || L; A = window.LetsAuth || A; });
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => (A && A.esc ? A.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  let current = null;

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
      <div class="mpl-cmeta">${p.count}곡${p.desc ? ' · ' + esc(p.desc) : ''}</div>
      <div class="mpl-cact">
        <button type="button" class="mpl-mini" data-play-pl="${p.id}" aria-label="재생">▶</button>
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
      const name = box.querySelector('input').value.trim();
      if (!name) return;
      await A.createPlaylist(name);
      render();
      L.toast('플레이리스트를 만들었습니다');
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
      const name = box.querySelector('input').value.trim();
      if (!name) return;
      await A.renamePlaylist(id, name);
      render();
      L.toast('이름을 바꿨습니다');
    });
  }

  async function open(id) {
    const detail = $('#mplDetail');
    if (!detail) return;
    if (current === id) { detail.innerHTML = ''; current = null; return; }
    current = id;
    detail.innerHTML = '<p class="mpl-mut">불러오는 중…</p>';
    let pl;
    try { pl = await A.playlistItems(id); } catch (e) { detail.innerHTML = '<p class="mpl-mut">목록을 불러오지 못했습니다.</p>'; return; }
    const tracks = pl.items.map((x) => L.byId[x]).filter(Boolean);
    detail.innerHTML = `<div class="mpl-dhead">
        <b>${esc(pl.playlist.name)}</b>
        <span>${tracks.length}곡 · ${L.fmtLong(tracks.reduce((a, t) => a + (t.dur || 0), 0))}</span>
        <span class="grow"></span>
        <button type="button" class="mpl-b1" data-all ${tracks.length ? '' : 'disabled'}>전체 재생</button>
        <a class="mpl-b2" href="${L.frameHref('mypl:' + id, { theme: 'lp', go: 1 })}">액자로 열기</a>
      </div>
      ${tracks.length ? tracks.map((t, i) => `<div class="mpl-row" draggable="true" data-drag-track="${t.id}" data-from-pl="${id}" title="끌어다 빼거나 다른 플레이리스트에 넣기">
          <span class="n num">${String(i + 1).padStart(2, '0')}</span>
          <span class="th" data-tid="${t.id}">${L.cover(t)}</span>
          <div class="meta"><a href="${L.trackHref(t)}">${esc(t.titleKo || t.title)}</a><span>${esc(t.composerKo || t.composer || t.artist || '—')} · ${esc(t.genreKo || '')}</span></div>
          <button type="button" class="mpl-mini pl" data-p="${t.id}" aria-label="재생">▶</button>
          <button type="button" class="mpl-mini danger" data-rm="${t.id}" aria-label="빼기">빼기</button>
        </div>`).join('') : '<p class="mpl-mut">아직 곡이 없습니다. 곡 상세에서 ＋ 플레이리스트로 담아 보세요.</p>'}`;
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
      <div class="mpl-pick">${list.map((p) => `<button type="button" class="mpl-prow" data-addto="${p.id}" data-drop-pl="${p.id}" title="클릭하면 담기·열기, 곡을 끌어다 놓아도 담깁니다"><span>${esc(p.name)}</span><span class="mpl-mut">${p.count}곡</span></button>`).join('') || '<p class="mpl-mut">아직 플레이리스트가 없습니다.</p>'}</div>
      <form class="mpl-newform"><input class="lauth-in" name="name" maxlength="60" placeholder="새 플레이리스트 이름"><button type="submit" class="lauth-b1">만들고 담기</button></form>`;
    body.querySelectorAll('[data-addto]').forEach((b) => b.addEventListener('click', async () => {
      if(item){await A.addToPlaylist(b.dataset.addto, item);}else{location.href='me.html#mypl';return;}
      L.toast('담았습니다');
      close();
    }));
    body.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = e.target.name.value.trim();
      if (!name) return;
      const pl = await A.createPlaylist(name);
      if(item)await A.addToPlaylist(pl.id, item);
      L.toast('새 플레이리스트에 담았습니다');
      close();
    });
  }

  // 목록의 '＋ 담기' — 로그인 상태면 서버 플레이리스트를 고르게 한다
  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]'); if(add&&add.closest('.mpl-picker'))return;
    if (!add || !A || !A.token) return;
    e.preventDefault(); e.stopPropagation();
    picker(add.dataset.add);
  }, true);

  document.addEventListener('lets:open-playlists',(e)=>picker(e.detail&&e.detail.id));document.addEventListener('mouseover',(e)=>{const b=e.target.closest&&e.target.closest('.roll-add');if(b)b.draggable=true;});let dragData=null,trash=null;document.addEventListener('dragstart',(e)=>{const row=e.target.closest&&e.target.closest('[data-drag-track]');const add=e.target.closest&&e.target.closest('.roll-add');if(!row&&!add)return;dragData={id:row?row.dataset.dragTrack:add.dataset.add,from:row?row.dataset.fromPl:null};try{e.dataTransfer.setData('text/plain',dragData.id);e.dataTransfer.effectAllowed='copyMove';}catch(_){}if(dragData.from){trash=document.createElement('div');trash.className='mpl-trash';trash.textContent='여기에 놓으면 플레이리스트에서 빼기';document.body.appendChild(trash);}});document.addEventListener('dragend',()=>{dragData=null;if(trash)trash.remove();trash=null;document.querySelectorAll('.mpl-drop-on').forEach((x)=>x.classList.remove('mpl-drop-on'));});document.addEventListener('dragover',(e)=>{const t=e.target.closest&&e.target.closest('[data-drop-pl],.mpl-trash');if(!t||!dragData)return;e.preventDefault();t.classList.add('mpl-drop-on');});document.addEventListener('dragleave',(e)=>{const t=e.target.closest&&e.target.closest('[data-drop-pl],.mpl-trash');if(t)t.classList.remove('mpl-drop-on');});document.addEventListener('drop',async(e)=>{const t=e.target.closest&&e.target.closest('[data-drop-pl],.mpl-trash');if(!t||!dragData||!A||!A.token)return;e.preventDefault();const d=dragData;dragData=null;if(trash)trash.remove();trash=null;if(t.classList.contains('mpl-trash')){if(d.from){await A.removeFromPlaylist(d.from,d.id);L.toast('플레이리스트에서 뺐습니다');if(sec()){current=null;render();}}return;}const target=t.dataset.dropPl;if(d.from&&d.from!==target)await A.removeFromPlaylist(d.from,d.id);if(d.from!==target){await A.addToPlaylist(target,d.id);L.toast(d.from?'다른 플레이리스트로 옮겼습니다':'플레이리스트에 담았습니다');}if(sec())render();const pick=t.closest('.mpl-picker');if(pick)pick.remove();});window.LetsPlaylists = { render, picker };
  document.addEventListener('DOMContentLoaded', () => {
    if (sec()) render();
    A && A.on && A.on('auth', () => { if (sec()) { current = null; render(); } });
  });
})();
