/* 렛츠뮤직 — 내 취향 분석과 취향 맞춤 추천 (taste.js)
   - 취향 표시(👍 좋아요 · 👎 싫어요, D1 /me/preferences)와 곡별 분석(data/analysis.json.gz)을 겹쳐 프로필을 만든다.
     ♥ 좋아요는 마이페이지에 모으는 목록(/me/likes)이라 취향 계산과 섞지 않는다.
   - 프로필: 장르·국가·언어·보컬·음색·악기·무드·비트·키워드별 가중치
   - 추천: 프로필 가중치로 카탈로그를 점수화하고, 왜 추천하는지(사유 키워드)를 함께 보여준다.
   - 계산은 브라우저에서 한다 (서버는 반응만 저장) → D1 읽기·쓰기를 아껴 무료 한도 안에서 돈다. */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const A = window.LetsAuth;
  const L = window.LM;
  let analysis = null;
  let taste = null;
  const W = { g: 1.0, co: 0.55, la: 0.6, vo: 0.8, ti: 0.5, in: 0.75, kw: 0.85, mo: 0.7, bpm: 0.5 };

  const LANG = { ko: '한국어', en: '영어', it: '이탈리아어', fr: '프랑스어', de: '독일어', ru: '러시아어', es: '스페인어', la: '라틴어', el: '그리스어', none: '기악', UNK: '미상' };
  const COUNTRY = { KR: '대한민국', US: '미국', GB: '영국', DE: '독일', FR: '프랑스', IT: '이탈리아', AT: '오스트리아', RU: '러시아', PL: '폴란드', CZ: '체코', HU: '헝가리', NO: '노르웨이', FI: '핀란드', ES: '스페인', DK: '덴마크', SE: '스웨덴', BR: '브라질', AR: '아르헨티나', JP: '일본', CN: '중국', IN: '인도', UA: '우크라이나', IE: '아일랜드', MX: '멕시코', CU: '쿠바', UNK: '미상' };
  const VOCAL = { m: '남성 보컬', f: '여성 보컬', x: '합창·혼성', none: '기악', UNK: '미상' };

  function labels(f) {
    const [k, v] = f.split(':');
    if (k === 'g') return v;
    if (k === 'co') return COUNTRY[v] || v;
    if (k === 'la') return LANG[v] || v;
    if (k === 'vo') return VOCAL[v] || v;
    if (k === 'ti') return v + ' 음색';
    if (k === 'in') return v;
    if (k === 'kw') return v;
    if (k === 'mo') return v;
    if (k === 'bpm') return v + ' BPM대';
    return v;
  }
  function facetsOf(an) {
    const out = [];
    if (!an) return out;
    if (an.g) out.push('g:' + an.g);
    if (an.co && an.co !== 'UNK') out.push('co:' + an.co);
    if (an.la && an.la !== 'UNK') out.push('la:' + an.la);
    if (an.vo && an.vo !== 'UNK') out.push('vo:' + an.vo);
    if (an.ti) out.push('ti:' + an.ti);
    (an.in || []).forEach((x) => out.push('in:' + x));
    (an.kw || []).forEach((x) => out.push('kw:' + x));
    if (an.mo) out.push('mo:' + an.mo);
    if (an.bpm) out.push('bpm:' + Math.floor(an.bpm / 10) * 10);
    return out;
  }

  async function loadAnalysis() {
    if (analysis) return analysis;
    try {
      const r = await fetch('data/analysis.json.gz?v=' + ((L && L.cacheKey) || '1'));
      const ds = new DecompressionStream('gzip');
      const j = await new Response(r.body.pipeThrough(ds)).json();
      analysis = j.tracks || {};
    } catch (e) {
      // gzip 스트림을 못 쓰는 브라우저·서버
      try { analysis = (await (await fetch('data/analysis.json?v=1')).json()).tracks || {}; } catch (e2) { analysis = {}; }
    }
    return analysis;
  }

  /* 곡 하나의 취향 태그 — 취향 표시(👍/👎)에 함께 저장해 서버에서도 축을 만들 수 있게 */
  function trackTags(t) {
    if (!t) return [];
    const a = analysis[t.id] || {};
    const tags = [];
    if (t.genreKo || a.g) tags.push('장르:' + (t.genreKo || a.g));
    if (a.co) tags.push('국가:' + a.co);
    if (a.la) tags.push('언어:' + a.la);
    (t.moods || []).slice(0, 3).forEach((m) => { if (m) tags.push('무드:' + m); });
    if (t.era) tags.push('시대:' + t.era);
    if (t.composerKo || t.composer) tags.push('작곡:' + (t.composerKo || t.composer));
    return tags;
  }

  /* ------------------------------------------------------------ 취향 계산 */
  function computeTaste(reactions) {
    const likes = [], dislikes = [];
    Object.entries(reactions).forEach(([k, r]) => {
      const id = k.indexOf('music:') === 0 ? k.slice(6) : k;
      const v = (r && typeof r === 'object') ? r.value : r;
      if (!analysis[id]) return;
      if (v === 1) likes.push(id); else if (v === -1) dislikes.push(id);
    });
    const counts = new Map();      // facet -> {like, dislike}
    const bump = (f, k) => {
      const c = counts.get(f) || { like: 0, dislike: 0 };
      c[k] += 1; counts.set(f, c);
    };
    likes.forEach((id) => facetsOf(analysis[id]).forEach((f) => bump(f, 'like')));
    dislikes.forEach((id) => facetsOf(analysis[id]).forEach((f) => bump(f, 'dislike')));
    const weights = [];
    counts.forEach((c, f) => {
      const lr = likes.length ? c.like / likes.length : 0;
      const dr = dislikes.length ? c.dislike / dislikes.length : 0;
      const w = (lr - 0.65 * dr) * (W[f.split(':')[0]] || 0.5);
      if (Math.abs(w) > 0.001) weights.push({ f, w, like: c.like, dislike: c.dislike, lr, dr });
    });
    weights.sort((a, b) => b.w - a.w);
    const wmap = {};
    weights.forEach((x) => (wmap[x.f] = x.w));

    // 공통 키워드: 좋아요 곡의 30% 이상에서 겹치는 키워드
    const common = weights.filter((x) => x.f.startsWith('kw:') && x.w > 0 && x.lr >= 0.3).slice(0, 12)
      .map((x) => ({ label: labels(x.f), w: x.w, share: x.lr }));

    // 추천
    const candidates = (L.tracks || []).filter((t) => analysis[t.id] && !reactions['music:' + t.id] && !reactions[t.id]
      && (!L.quality || L.quality(t) > -2));
    const scored = candidates.map((t) => {
      const fs = facetsOf(analysis[t.id]);
      let score = 0;
      const reasons = [];
      const seenLabel = new Set();
      fs.forEach((f) => {
        const w = wmap[f];
        if (!w) return;
        score += w;
        const label = labels(f);
        if (w > 0.02 && !seenLabel.has(label)) { seenLabel.add(label); reasons.push({ f, w, label }); }
      });
      reasons.sort((a, b) => b.w - a.w);
      return { t, score: score + (L.quality ? L.quality(t) * 0.012 : 0), reasons: reasons.slice(0, 3) };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
    // 한 장르가 추천을 독차지하지 않게 다양화
    const out = [], byGenre = {}, seen = new Set();
    for (const x of scored) {
      const g = analysis[x.t.id].g || '';
      const key = (x.t.album || x.t.title || '').toLowerCase().replace(/\s+/g, '');
      if (seen.has(key)) continue;
      if ((byGenre[g] || 0) >= 3) continue;
      seen.add(key); byGenre[g] = (byGenre[g] || 0) + 1;
      out.push(x);
      if (out.length >= 18) break;
    }
    return { likes, dislikes, weights, wmap, common, recs: out, counts };
  }

  /* ------------------------------------------------------------ 그리기 */
  function barList(items, opts) {
    const max = Math.max(...items.map((x) => Math.abs(x.w)), 0.001);
    return items.map((x) => `<div class="tbar">
      <span class="tb-l">${A.esc(x.label || labels(x.f))}</span>
      <span class="tb-t"><i style="width:${Math.max(3, Math.abs(x.w) / max * 100).toFixed(1)}%;${x.w < 0 ? 'background:var(--faint)' : ''}"></i></span>
      <span class="tb-v num">${Math.round((x.w) * 100)}</span>
    </div>`).join('');
  }

  function render() {
    const box = $('#tasteRoot');
    if (!box) return;
    const hasAny = Object.keys((A && A.prefs) || {}).some((k) => k.indexOf('music:') === 0);
    if (!A.token && !hasAny) { box.innerHTML = guest(); return; }
    if (!taste) { box.innerHTML = '<p class="tskel">취향을 계산하는 중…</p>'; return; }
    const { weights, common, recs, likes, dislikes } = taste;
    if (!likes.length && !dislikes.length) {
      box.innerHTML = `<div class="tempty">
        <h2>아직 취향을 알려 준 곡이 없습니다</h2>
        <p>곡 화면에서 <b>👍 좋아요 · 👎 싫어요</b>를 누르면 그 곡들의 공통점(장르·국가·언어·보컬·비트·음색·악기)을 모아 취향 지도를 만듭니다. <b>♥ 좋아요</b>는 마이페이지에 모으는 목록이라 취향 계산과 따로 쌓입니다.</p>
        <a class="tbtn" href="explore.html">곡 둘러보기</a></div>`;
      return;
    }
    if (likes.length < 3) {
      box.innerHTML = `<div class="tempty">
        <h2>조금만 더 들려주세요</h2>
        <p>좋아요 ${likes.length}곡 · 싫어요 ${dislikes.length}곡. <b>3곡만 더</b> 표시하면 취향 지도가 열립니다. 지금도 좋아요한 곡의 공통점은 아래에서 볼 수 있습니다.</p>
        ${profileBlock(weights, common, likes.length, dislikes.length, true)}
        <a class="tbtn" href="explore.html">곡 둘러보기</a></div>`;
      return;
    }
    const group = (k, n) => weights.filter((x) => x.f.startsWith(k + ':') && x.w > 0).slice(0, n);
    box.innerHTML = `
      ${profileBlock(weights, common, likes.length, dislikes.length)}
      <div class="tgrid">
        <section class="tcard"><h3>장르</h3>${barList(group('g', 6)) || '<p class="tmut">—</p>'}</section>
        <section class="tcard"><h3>국가</h3>${barList(group('co', 5)) || '<p class="tmut">—</p>'}</section>
        <section class="tcard"><h3>언어</h3>${barList(group('la', 5)) || '<p class="tmut">—</p>'}</section>
        <section class="tcard"><h3>보컬</h3>${barList(group('vo', 4)) || '<p class="tmut">—</p>'}</section>
        <section class="tcard"><h3>악기</h3>${barList(group('in', 6)) || '<p class="tmut">—</p>'}</section>
        <section class="tcard"><h3>음색 · 무드 <small class="tmut">장르 기준 분류</small></h3>${barList(group('ti', 3).concat(group('mo', 3))) || '<p class="tmut">—</p>'}</section>
        <section class="tcard"><h3>비트 <small class="tmut">실측한 곡만</small></h3>${barList(group('bpm', 5)) || '<p class="tmut">—</p>'}</section>
        <section class="tcard"><h3>덜 보여 줄 결</h3>${barList(weights.filter((x) => x.w < -0.02).sort((a, b) => a.w - b.w).slice(0, 5)) || '<p class="tmut">아직 없습니다</p>'}</section>
      </div>
      <section class="trec">
        <div class="thd"><h2>취향 맞춤 추천</h2><p>좋아요한 곡의 공통 요소로 고른 ${recs.length}곡입니다. 곡마다 왜 골랐는지 이유를 붙였습니다.</p></div>
        <div class="rlist">${recs.map(recRow).join('') || '<p class="tmut">추천할 곡을 찾지 못했습니다.</p>'}</div>
      </section>`;
    A.repaint(box);
  }

  function profileBlock(weights, common, nLike, nDis, small) {
    const top = weights.filter((x) => x.w > 0).slice(0, 10);
    const sentence = top.slice(0, 4).map((x) => labels(x.f)).join(' · ');
    return `<section class="tprof">
      <div class="thd">
        <h2>${small ? '지금까지의 취향' : '내 취향 지도'}</h2>
        <p>좋아요 <b>${nLike}</b>곡 · 싫어요 <b>${nDis}</b>곡의 공통 요소에서 뽑았습니다.${sentence ? ' 지금은 <b>' + A.esc(sentence) + '</b> 쪽을 좋아합니다.' : ''}</p>
      </div>
      <div class="tcloud">${common.length ? common.map((c) => `<span class="tkw" style="font-size:${(12 + c.w * 16).toFixed(0)}px;opacity:${(0.62 + Math.min(.38, c.w * 2)).toFixed(2)}">${A.esc(c.label)}</span>`).join('') : '<span class="tmut">좋아요가 쌓이면 공통 키워드가 나타납니다</span>'}</div>
    </section>`;
  }

  function recRow(x) {
    const t = x.t;
    const why = x.reasons.map((r) => `<span class="trw">${A.esc(r.label)}</span>`).join('');
    return `<article class="rrow" data-id="${t.id}">
      <button type="button" class="rplay" data-play="${t.id}" aria-label="${A.esc(t.titleKo || t.title)} 재생">
        <span class="rart" data-tid="${t.id}">${L.cover(t)}</span>
        <span class="rgo"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></span>
      </button>
      <div class="rmeta">
        <a class="rtitle" href="${L.trackHref(t)}">${A.esc(t.titleKo || t.title)}</a>
        <span class="rsub">${A.esc(t.composerKo || t.composer || t.artist || '—')} · ${A.esc(t.genreKo || '')}${t.year ? ' · ' + t.year : ''}</span>
        <span class="rwhy">${why}</span>
      </div>
      <div class="ract">${LM.likeBtn(t.id, { cls: 'sm', title: (t.titleKo || t.title), subtitle: (t.composerKo || t.composer || ''), url: L.trackHref(t) })}${A.prefBar(t.id, { title: (t.titleKo || t.title), tags: trackTags(t) })}<span class="rdur num">${L.fmt(t.dur)}</span></div>
    </article>`;
  }

  function guest() {
    return `<div class="tempty">
      <h2>로그인하면 취향 지도가 열립니다</h2>
      <p>♥ 좋아요(마이페이지 모음)와 👍👎 취향 표시를 서버에 저장하고, 취향 표시의 공통 요소로 분석과 맞춤 추천을 만듭니다. 비로그인으로도 감상은 그대로 됩니다.</p>
      <button type="button" class="tbtn" data-lauth="login">로그인 · 회원가입</button></div>`;
  }

  function summary() {
    const tk = $('#tickerText');
    if (tk) tk.innerHTML = '내 취향 · 좋아요와 싫어요로 만든 지도';
    const el = $('#tasteSummary');
    if (!el) return;
    if (!A.token && (!taste || (!taste.likes.length && !taste.dislikes.length))) { el.textContent = '좋아요 0곡'; return; }
    if (!taste) { el.textContent = '계산 중'; return; }
    el.innerHTML = `👍 좋아요 <b class="num">${taste.likes.length}</b> · 👎 싫어요 <b class="num">${taste.dislikes.length}</b>`;
  }

  async function boot() {
    await L.loadFeatured();
    L.miniPlayer();
    await A.init();
    await loadAnalysis();
    await L.loadAll();
    // 반응이 늦게 도착할 수 있어 조금 기다린다
    if (A.token && !A.prefsLoaded()) { await new Promise((r) => setTimeout(r, 700)); }
    taste = computeTaste((A && A.prefs) || {});
    render(); summary();
    A.on('auth', async (u) => {
      if (!u) { taste = null; render(); summary(); return; }
      await new Promise((r) => setTimeout(r, 400));
      taste = computeTaste(A.prefs || {}); render(); summary();
    });
    A.on('prefs', () => {
      if (!A.token) return;
      taste = computeTaste(A.prefs || {});
      render(); summary();
    });
    document.addEventListener('click', (e) => {
      const p = e.target.closest('[data-play]');
      if (p) L.player.play(p.dataset.play, (taste ? taste.recs.map((x) => x.t.id) : null));
    });
    // 같은 이름의 곡이 여러 장 — 원반을 고르면 다음 곡도 이어진다
    $('#tasteRoot').addEventListener('click', (e) => {
      if (e.target.closest('a') || e.target.closest('[data-re]')) e.stopPropagation();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
  window.LMTaste = { recompute: () => { taste = computeTaste((A && A.prefs) || {}); render(); summary(); } };
})();
