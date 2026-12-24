/* 테마 플레이리스트 목록 · 한 묶음(?pl=) · 내가 만든 목록(?my=) */
(function () {
  const U = window.U6, L = LM, esc = L.esc, root = LMS.byId('v6'), pl = L.qs('pl', ''), my = L.qs('my', '');
  root.innerHTML = U.sk(6);
  function detail(o) {                               // {title, desc, ts, href, acts, mine}
    document.title = o.title + ' — 렛츠뮤직';
    U.top(`<a class="back6" href="${o.href}">${U.ic('back')}${o.back}</a>`);
    if (!o.ts.length) { root.innerHTML = `<h1 class="t6" style="margin-bottom:20px">${esc(o.title)}</h1>` + U.empty('아직 담은 곡이 없습니다', '곡 옆의 ⋯를 눌러 담을 수 있습니다.', `<div class="act6" style="justify-content:center">${o.acts}</div>`); return; }
    const f = o.ts[0], ids = o.ts.map((t) => t.id), secs = o.ts.reduce((a, t) => a + (t.dur || 0), 0);
    root.innerHTML = `<section class="ah6" style="${U.toneStyle(L.home && L.home.tones[L.identOf(f)])}">${U.lp(f, 'main')}<div class="sl">${U.mosaic(o.ts)}</div><div class="in"><h1 class="${o.title.length > 14 ? 'long' : ''}">${esc(o.title)}</h1>${o.desc ? `<p class="who">${esc(o.desc)}</p>` : ''}<p class="meta">${o.ts.length}곡, ${L.fmtLong(secs)}</p><div class="act6">${U.pbtn('data-pp', 68, o.title + ' 재생')}${U.btn('data-ps', 'shuf', '섞어 듣기')}${o.acts}</div></div></section>
      <section class="sec6" style="margin-top:28px">${U.songs(o.ts, { num: 1, cls: 'grid6 line6', name: o.title })}</section>`;
    root.querySelector('[data-pp]').onclick = () => U.playIds(ids); root.querySelector('[data-ps]').onclick = () => U.playIds(U.shuffled(ids));
    U.sync(); U.repaint();
  }
  const frame = (ref) => `<a class="bt6" href="${L.frameHref(ref, { theme: 'lp', go: 1 })}">${U.ic('frame', 20)}<span>액자로 보기</span></a>`;
  const on = (q, f) => { const b = root.querySelector(q); if (b) b.onclick = f; };
  Promise.all([L.loadHome(), L.loadAll()]).then(() => {
    if (!LMS.alive()) return;
    if (!L.tracks.length) { root.innerHTML = U.fail(); return; }
    const p = pl && L.playlists.find((x) => x.id === pl);
    if (p) {
      const ts = L.playlistDay(p);
      detail({ title: p.name, desc: p.desc, ts, href: 'playlists.html', back: '테마 플레이리스트', acts: U.btn('data-pa', 'add', '담기') + frame('pl:' + p.id) + U.btn('data-sh', 'share', '공유') });
      on('[data-pa]', () => U.saveList(p.name, ts.map((t) => t.id))); on('[data-sh]', () => L.share({ url: location.href, title: p.name + ' — 렛츠뮤직', text: p.desc })); return;
    }
    if (my) {
      const draw = () => {
        const m = L.localPl.get(my);
        if (!m) { U.top(`<a class="back6" href="me.html">${U.ic('back')}보관함</a>`); root.innerHTML = U.empty('목록을 찾지 못했습니다', '이 기기에 없는 목록입니다.'); return; }
        detail({ title: m.name, ts: m.items.map((id) => L.byId[id]).filter(Boolean), href: 'me.html?t=pl', back: '보관함', acts: U.btn('data-ed', 'set', '목록 관리') });
        on('[data-ed]', (e) => { e.stopPropagation(); U.pop(e.currentTarget, [
          { icon: 'lib', text: '이름 바꾸기', run: () => { const n = prompt('새 이름을 적어 주세요', m.name); if (n && n.trim()) L.localPl.rename(my, n.trim()); } },
          { icon: 'x', text: '목록 지우기', run: async () => { const A = window.LetsAuth, q = `‘${m.name}’ 목록을 지울까요?`; if (A && A.confirm ? await A.confirm(q) : confirm(q)) { L.localPl.remove(my); L.router.go('me', 'me.html?t=pl', true); } } }]); });
        root.querySelectorAll('.tr6').forEach((r) => { const b = r.querySelector('[data-menu]'); b.removeAttribute('data-menu'); b.setAttribute('aria-label', '곡 관리'); b.onclick = (e) => { e.stopPropagation(); const id = r.dataset.song; U.pop(b, [{ icon: 'x', text: '이 목록에서 빼기', run: () => L.localPl.removeTrack(my, id) }, { icon: 'heart', text: '더 보기', run: () => U.songMenu(id, b) }]); }; });
      };
      draw(); LMS.onDoc('lets:local-playlists', draw); LMS.onWin('lets:local-playlists', draw); return;
    }
    U.top(U.h1('테마 플레이리스트')); document.title = '테마 플레이리스트 — 렛츠뮤직';
    root.innerHTML = `<p class="sub6">${L.dayLabel()}의 조합입니다. 날마다 곡이 조금씩 바뀝니다.</p><div class="th6">${L.playlists.map(U.theme).join('')}</div>`
      + `<div class="act6">${U.btn('data-all', 'shuf', '모두 섞어 듣기')}</div>`;
    on('[data-all]', () => U.playIds(U.shuffled([...new Set(L.playlists.flatMap((x) => L.playlistDay(x)).map((t) => t.id))])));
    U.sync();
  });
})();
