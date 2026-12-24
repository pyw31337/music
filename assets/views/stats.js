/* 수집 현황 (설정 › 수집 현황) — 값은 모두 실제 목록에서 센다 */
(function () {
  const U = window.U6, L = LM, esc = L.esc, root = LMS.byId('v6');
  U.back('설정', 'settings.html'); root.innerHTML = U.sk(6);
  Promise.all([L.loadHome(), L.loadAll()]).then(() => {
    if (!LMS.alive()) return;
    const ts = L.tracks || []; if (!ts.length) { root.innerHTML = U.fail(); return; }
    const m = L.meta || {}, sec = ts.reduce((a, t) => a + (t.dur || 0), 0), n = (f) => ts.filter(f).length;
    const tally = (f) => { const c = {}; ts.forEach((t) => { const k = f(t); if (k) c[k] = (c[k] || 0) + 1; }); return Object.entries(c).sort((a, b) => b[1] - a[1]); };
    const day = m.updated && !isNaN(new Date(m.updated)) ? U.date(new Date(new Date(m.updated).getTime() + 324e5).toISOString().slice(0, 10)) : '';
    const bars = (t, rows) => { const max = Math.max(1, ...rows.map((r) => r[1])); return rows.length ? `<div><h3>${t}</h3>${rows.map((r) => `<div class="br6"><span>${esc(r[0])}</span><i><u style="width:${Math.max(1, r[1] / max * 100).toFixed(1)}%"></u></i><em>${L.nf(r[1])}곡</em></div>`).join('')}</div>` : ''; };
    const tile = (k, v, u) => v === '0' ? '' : `<div><dt>${k}</dt><dd><b>${v}</b>${u}</dd></div>`;
    root.innerHTML = `<h1 class="t6 pt6">수집 현황</h1><p class="sub6">${day ? day + '에 마지막으로 갱신했습니다. ' : ''}모든 곡은 수집할 때 실제로 재생되는지 확인합니다.</p>
      <dl class="nu6">${tile('들을 수 있는 곡', L.nf(ts.length), '곡') + tile('모두 들으려면', L.nf(Math.round(sec / 86400)), '일') + tile('장르', L.nf(tally((t) => t.genreKo).length), '가지') + tile('이름이 확인된 작곡가', L.nf(m.composers || tally((t) => t.composer).length), '명') + tile('AI 음악', L.nf(n((t) => L.isAi(t))), '곡') + tile('국내 음악', L.nf(n((t) => t.region === 'KR')), '곡') + tile('100년 넘은 녹음', L.nf(n((t) => t.year && t.year <= new Date().getFullYear() - 100)), '곡') + tile('가사가 있는 곡', L.nf(n((t) => t.lyrics)), '곡')}</dl>
      <section class="sec6"><div class="fc6 w2">${bars('장르', tally((t) => t.genreKo).slice(0, 12)) + bars('녹음한 때', tally((t) => (t.year ? Math.floor(t.year / 10) * 10 + '년대' : '')).sort((a, b) => (a[0] < b[0] ? -1 : 1))) + bars('작곡가', tally((t) => t.composerKo || '').slice(0, 10)) + bars('이용 조건', tally((t) => t.lic).slice(0, 10)) + bars('가져온 곳', tally((t) => String(t.source || '').split(' · ')[0]).slice(0, 10))}</div></section>`;
  });
})();
