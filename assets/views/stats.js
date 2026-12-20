
(function () {
  const $ = LMS.$;
  // 차트 툴팁: meat .chart-tooltip 패턴 — 공유 팝오버 1개, pointer-events:none,
  // 호버/포커스/터치 탭에서 항목·값·비중을 보여준다. 화면 밖으로 나가지 않게
  // 좌우를 접고, 위쪽 공간이 부족하면 아래에 띄운다.
  const chartTip = document.createElement('div');
  chartTip.className = 'chart-tip';
  chartTip.setAttribute('role', 'status');
  chartTip.hidden = true;
  document.body.appendChild(chartTip);
  let tipRow = null;

  function showTip(row) {
    chartTip.innerHTML = `<strong>${LM.esc(row.dataset.label || '')}</strong><span>${LM.esc(row.dataset.value || '')} · ${LM.esc(row.dataset.share || '')}</span>`;
    chartTip.hidden = false;
    chartTip.classList.remove('is-left', 'is-right', 'is-below');
    const r = row.getBoundingClientRect();
    const w = chartTip.offsetWidth;
    const h = chartTip.offsetHeight;
    const cx = r.left + r.width / 2;
    let top = r.top - 8;
    let left = cx;
    if (top - h < 8) { chartTip.classList.add('is-below'); top = r.bottom + 8; }
    if (cx - w / 2 < 8) { chartTip.classList.add('is-left'); left = 8; }
    else if (cx + w / 2 > window.innerWidth - 8) { chartTip.classList.add('is-right'); left = window.innerWidth - 8; }
    chartTip.style.left = `${left}px`;
    chartTip.style.top = `${top}px`;
    row.classList.add('is-active');
    tipRow = row;
  }

  function hideTip() {
    if (!tipRow) return;
    tipRow.classList.remove('is-active');
    tipRow = null;
    chartTip.hidden = true;
  }

  LMS.onDoc('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
  LMS.onDoc('scroll', hideTip, true);
  LMS.onWin('resize', () => { if (tipRow) showTip(tipRow); });
  LMS.onDoc('pointerdown', (e) => { if (tipRow && !tipRow.contains(e.target)) hideTip(); });

  function bars(el, rows, opts = {}) {
    const max = Math.max(1, ...rows.map((r) => r[1]));
    const total = rows.reduce((a, r) => a + (r[1] || 0), 0);
    el.innerHTML = rows.map(([k, v]) => {
      const pct = (v / max) * 100;
      const share = total > 0 ? `${((v / total) * 100).toFixed(1)}%` : '0.0%';
      const val = opts.num ? LM.nf(v) : String(v);
      return `
      <div class="barrow" tabindex="0" data-label="${LM.esc(k)}" data-value="${LM.esc(val)}" data-share="${share}" aria-label="${LM.esc(k)}: ${LM.esc(val)} (${share})"><span>${LM.esc(k)}</span>
        <span class="track"><i style="--w:${pct.toFixed(2)}%"></i></span>
        <span class="v">${opts.num ? LM.nf(v) : v}</span></div>`;
    }).join('');
    el.querySelectorAll('.barrow').forEach((row) => {
      row.addEventListener('mouseenter', () => showTip(row));
      row.addEventListener('mouseleave', hideTip);
      row.addEventListener('focus', () => showTip(row));
      row.addEventListener('blur', hideTip);
      row.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch') return;
        if (tipRow === row) hideTip();
        else showTip(row);
      });
    });
  }

  async function boot() {
    await LM.loadFeatured();
    await LM.loadAll();
    const m = LM.meta || {};
    const tracks = LM.tracks || [];
    const total = m.total || tracks.length;
    const composers = m.topComposers || [];
    const composerCount = m.composers || composers.length;
    const totalSec = m.totalSeconds || tracks.reduce((a, t) => a + (t.dur || 0), 0);
    const long = tracks.filter((t) => (t.dur || 0) > 300).length;
    const withNote = tracks.filter((t) => t.note).length;
    const withLyrics = tracks.filter((t) => t.lyrics).length;

    const updated = m.updated ? new Date(m.updated) : null;
    $('#updatedLine').setAttribute('data-tip', updated
      ? `최근 갱신 ${updated.toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })} · 모든 곡 즉시 재생 확인 완료`
      : '렛츠뮤직 카탈로그');

    const sg = $('#statgrid');
    sg.innerHTML = [
      ['카탈로그', LM.nf(total), '재생 가능한 곡', '곡'],
      ['작곡가', LM.nf(composerCount), '작곡가가 확인된 작품', '명'],
      ['총 재생 시간', LM.fmtLong(totalSec), `평균 ${LM.fmt(totalSec / Math.max(1, total))}`, ''],
      ['장르', LM.nf((m.genres || []).length), (m.genres || [])[0] ? `가장 많은 장르 ${(m.genres || [])[0][0]}` : '', '종'],
      ['해설', LM.nf(withNote), `가사 ${LM.nf(withLyrics)}곡`, '곡'],
      ['긴 호흡', LM.nf(long), '5분 넘는 곡 (오페라·관현악)', '곡'],
      ['국내 음악', LM.nf(tracks.filter((t) => t.region === 'KR').length), '국악 · 한국 인디 · 힙합', '곡'],
      ['현대음악', LM.nf(tracks.filter((t) => t.scene === '현대').length), '앰비언트 · 시네마틱 · 로파이', '곡'],
      ['AI 음원', LM.nf(tracks.filter((t) => t.source_type === 'ai').length), 'CC0 · 장르·취향 안에서 함께 재생', '곡'],
    ].map(([k, v, s]) => {
      const num = /^[\d,]+$/.test(v);
      return `<div class="stat"><div class="k">${k}</div><div class="v"${num ? ` data-roll="${v}"` : ''}>${num ? '0' : v}</div><div class="s">${s}</div></div>`;
    }).join('');
    LM.rollNumbers(sg);
    sg.removeAttribute('aria-busy');

    bars($('#genreChart'), (m.genres || []).slice(0, 12).map(([k, v]) => [k, v]).map((r) => r), { num: true });
    bars($('#decadeChart'), (m.decades || []).map(([d, c]) => [d + '년대', c]));
    bars($('#licChart'), (m.licenses || []).map(([k, v]) => [k, v]));
    bars($('#composerChart'), composers.map((c) => Array.isArray(c) ? [c[0], c[1]] : [c.name, c.count]), { num: true });
    bars($('#playableChart'), [['재생 확인', total], ['미확인', 0]]);
    const scopes = []
      .concat((m.regions || []).map(([k, v]) => [k === 'KR' ? '국내 (KR)' : k, v]))
      .concat((m.scenes || []).map(([k, v]) => [k, v]));
    bars($('#scopeChart'), scopes);
    bars($('#sourceChart'), (m.sources || []).map(([k, v]) => [k, v]), { num: true });

    const tk = $('#tickerText'), ft = $('#footCounts');
    if (tk) { tk.innerHTML = `카탈로그 <b class="num" data-roll="${LM.nf(total)}">0</b>곡 · 모두 즉시 재생`; LM.rollNumbers(tk); }
    if (ft) { ft.innerHTML = `카탈로그 <b class="num" data-roll="${LM.nf(total)}">0</b>곡 · 작곡가 <b class="num" data-roll="${LM.nf(composerCount)}">0</b>명`; LM.rollNumbers(ft); }
  }
  boot();
})();
