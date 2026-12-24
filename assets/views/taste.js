/* 내 취향 — 좋아요한 곡들의 공통점과, 그 공통점을 닮은 추천 곡. 계산은 모두 브라우저에서 한다 */
(function () {
  const U = window.U6, L = LM, esc = L.esc, root = LMS.byId('v6');
  const LANG = { ko: '한국어', en: '영어', it: '이탈리아어', fr: '프랑스어', de: '독일어', ru: '러시아어', es: '스페인어', la: '라틴어', el: '그리스어', none: '가사 없음' };
  const LAND = { KR: '대한민국', US: '미국', GB: '영국', DE: '독일', FR: '프랑스', IT: '이탈리아', AT: '오스트리아', RU: '러시아', PL: '폴란드', CZ: '체코', HU: '헝가리', NO: '노르웨이', FI: '핀란드', ES: '스페인', JP: '일본', CN: '중국', CA: '캐나다', BR: '브라질', NL: '네덜란드', BE: '벨기에', SE: '스웨덴', DK: '덴마크' };
  const VOICE = { m: '남성 목소리', f: '여성 목소리', x: '여럿이 함께', none: '연주곡' };
  const name = (f) => { const i = f.indexOf(':'), k = f.slice(0, i), v = f.slice(i + 1); return k === 'co' ? LAND[v] || v : k === 'la' ? LANG[v] || v : k === 'vo' ? VOICE[v] || v : k === 'ti' ? v + ' 음색' : k === 'bpm' ? v + '박대' : v; };
  const GROUP = [['g', '장르', 6], ['in', '악기', 6], ['vo', '목소리', 4], ['mo', '듣는 때', 5], ['ti', '음색', 4], ['la', '언어', 4], ['co', '나라', 5], ['bpm', '빠르기', 5]];
  U.back('보관함', 'me.html');
  root.innerHTML = `<div class="lds-skeleton" style="height:220px;border-radius:20px"></div>` + U.sk(6);

  function calc() {
    const ids = U.likedIds(1).filter((id) => L.byId[id] && L.analysis && L.analysis[id]), m = {};
    ids.forEach((id) => L.facetsOf(L.analysis[id]).forEach((f) => { m[f] = (m[f] || 0) + 1; }));
    const share = Object.keys(m).map((f) => ({ f, n: m[f], p: m[f] / ids.length })).sort((a, b) => b.n - a.n);
    const { wmap } = L.tasteWeightMap(ids.reduce((o, id) => { o['music:' + id] = 1; return o; }, {})), liked = new Set(U.likedIds(1));
    const recs = L.tracks.filter((t) => !liked.has(t.id) && L.analysis[t.id] && L.quality(t) > -2).map((t) => {
      const why = L.facetsOf(L.analysis[t.id]).filter((f) => wmap[f] && !/^(kw|la:none|vo:none|co)/.test(f)).sort((a, b) => wmap[b] - wmap[a]);
      return { t, why: [...new Set(why.map(name))].slice(0, 2), s: L.facetsOf(L.analysis[t.id]).reduce((a, f) => a + (wmap[f] || 0), 0) + L.quality(t) * .012 };
    }).sort((a, b) => b.s - a.s);
    const out = [], g = {}, al = new Set(), ar = {};
    for (const x of recs) { const k = x.t.genreKo, a = U.keyOf(x.t) || x.t.id, w = U.who(x.t); if ((g[k] || 0) >= 6 || al.has(a) || (ar[w] || 0) >= 2) continue; g[k] = (g[k] || 0) + 1; ar[w] = (ar[w] || 0) + 1; al.add(a); out.push(x); if (out.length >= 18) break; }
    return { ids, share, recs: out };
  }
  function draw() {
    if (!LMS.alive() || !L.ready || !L.analysisReady) return;
    const liked = U.likedIds(1).filter((id) => L.byId[id]);
    if (!liked.length) { root.innerHTML = '<h1 class="t6 pt6">내 취향</h1>' + U.empty('아직 좋아요한 곡이 없습니다', '마음에 드는 곡의 하트를 누르면 그 곡들의 공통점을 찾아 드립니다.', '<a class="bt6 solid" href="explore.html">음악 둘러보기</a>'); return; }
    const c = calc(), top = (k) => c.share.filter((x) => x.f.startsWith(k + ':')), lead = [top('g')[0], top('in')[0], top('mo')[0]].filter(Boolean).map((x) => name(x.f)), seen = new Set();
    const tiles = liked.map((id) => L.byId[id]).filter((t) => { const k = t.img || t.id; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4), few = c.ids.length < 3;
    root.innerHTML = `<section class="lk6 tx"><h1>내 취향</h1><p>좋아요한 ${L.nf(liked.length)}곡에서 찾았습니다.${lead.length ? `<b>${lead.map(esc).join(', ')}</b>` : ''}</p>${tiles.map((t, i) => `<div style="--n:${i};display:contents">${U.cv(t)}</div>`).join('')}</section>`
      + (few ? `<div class="gst6" style="margin-top:16px"><span>${3 - c.ids.length}곡만 더 좋아요를 누르면 취향이 또렷해집니다.</span><a class="bt6" href="explore.html"><span>둘러보기</span></a></div>` : '')
      + `<section class="sec6"><div class="sh6"><h2>좋아요한 곡의 공통점</h2></div><div class="fc6">${GROUP.map(([k, n, max]) => { const a = top(k).slice(0, max); return a.length ? `<div><h3>${n}</h3>${a.map((x) => `<div class="br6"><span>${esc(name(x.f))}</span><i><u style="width:${Math.max(3, x.p * 100).toFixed(1)}%"></u></i><em>${x.n}곡</em></div>`).join('')}</div>` : ''; }).join('')}</div></section>`
      + (c.recs.length ? U.sec('이런 곡은 어떠세요', U.songs(c.recs.map((x) => x.t), { name: '취향을 닮은 곡', mid: (t) => { const x = c.recs.find((r) => r.t === t); return x && x.why.length ? `<span class="why6">${x.why.map((w) => `<b>${esc(w)}</b>`).join('')}</span>` : ''; } })) : '');
    U.sync(); U.repaint();
  }
  LMS.onDoc('lets:prefs', draw); LMS.authOn('auth', draw);
  Promise.all([L.loadHome(), L.loadAll(), L.loadAnalysis()]).then(draw);
})();
