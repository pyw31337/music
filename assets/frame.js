/* 액자 — 틀어 두고 보는 화면. 레코드 / 그림 / 파형 세 가지. 아래 막대와 재생목록은 다른 화면과 같은 것을 쓴다 */
(function () {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const P = LM.player, toast = LM.toast, frame = $('#frame');
  const params = new URLSearchParams(location.search), get = (k, d) => { try { const v = localStorage.getItem('letsmusic.' + k); return v == null ? d : v; } catch (e) { return d; } }, put = (k, v) => { try { localStorage.setItem('letsmusic.' + k, v); } catch (e) { /* 무시 */ } };
  const listRef = params.get('list') || 'now', startId = params.get('start'), autoGo = params.get('go') === '1';
  const THEMES = ['lp', 'mood', 'wave'];
  let theme = params.get('theme') || get('frameTheme', 'lp'); if (!THEMES.includes(theme)) theme = 'lp';
  let list = [], listName = "Let's Music", started = false, wakeLock = null, drawer = '';
  let artPool = [], artIdx = 0, bgFlip = false, artTimer = null, artPaused = get('frameArtPaused', '') === '1', artTheme = get('frameArtTheme', '');
  let artInterval = parseInt(get('frameArtInterval', '20'), 10); if (![10, 20, 30, 60].includes(artInterval)) artInterval = 20;
  let vizOn = get('vizOn', '1') !== '0', artInfo = get('frameArtInfo', '1') === '1', lyricOn = get('frameLyric', '1') === '1';
  $$('[data-ic]').forEach((e) => { e.insertAdjacentHTML('afterbegin', LM.ic(e.dataset.ic)); });

  async function myList(id) {                        // 로그인 정보가 늦게 오면 잠깐 기다린다
    for (let i = 0; i < 20 && !(window.LetsAuth && window.LetsAuth.token); i++) await new Promise((r) => setTimeout(r, 100));
    const A = window.LetsAuth; return A && A.token && A.playlistItems ? A.playlistItems(id).catch(() => null) : null;
  }
  /* ---------------- 목록 해석 ---------------- */
  async function resolveList() {
    const [kind, ...rest] = listRef.split(':');
    const arg = rest.join(':');
    const all = LM.tracks || [];
    let ids = [], src = null;
    if (kind === 'now' && P.restoreResume()) { list = P.queue.slice(); listName = '듣던 음악'; return; }
    if (kind === 'shelf') {
      const s = LM.shelves.find((x) => x.id === arg);
      const hits = s ? all.filter(s.match) : [];
      hits.sort((a, b) => LM.quality(b) - LM.quality(a));
      ids = hits.slice(0, 60).map((t) => t.id);
      listName = s ? s.name : '테마 선반';
    } else if (kind === 'daily') {
      const d = LM.daily();
      ids = (d.tracks || []).map((t) => t.id);
      listName = '오늘의 추천';
    } else if (kind === 'pl') {
      const p = LM.playlistById(arg);
      ids = p ? LM.playlistTracks(p).map((t) => t.id) : [];
      listName = p ? p.name : '플레이리스트';
    } else if (kind === 'mood') {
      ids = all.filter((t) => (t.moods || []).includes(arg)).slice(0, 60).map((t) => t.id);
      listName = arg;
    } else if (kind === 'genre') {
      ids = all.filter((t) => t.genreKo === arg).sort((a, b) => LM.quality(b) - LM.quality(a)).slice(0, 60).map((t) => t.id);
      listName = arg;
    } else if (kind === 'mine') {
      ids = LM.store.read().filter((id) => LM.byId[id]);
      listName = '내 플레이리스트';
    } else if (kind === 'local') {
      const lp = LM.localPl && LM.localPl.get('local:' + arg);
      ids = lp ? (lp.items || []).filter((id) => LM.byId[id]) : [];
      listName = lp ? lp.name : '내 플레이리스트';
    } else if (kind === 'mypl') {                    // 계정에 저장한 목록
      const d = await myList(arg); ids = ((d && d.items) || []).filter((id) => LM.byId[id]);
      listName = (d && d.playlist && d.playlist.name) || '내 플레이리스트'; if (ids.length) src = { id: arg, name: listName };
    } else if (kind === 'track' || kind === 'now') {
      const t = LM.byId[kind === 'now' ? startId : arg]; const g = t ? t.genreKo : null;
      ids = (g ? all.filter((x) => x.genreKo === g).slice(0, 40) : t ? [t] : []).map((x) => x.id);
      if (t && !ids.includes(t.id)) ids.unshift(t.id);
      listName = t ? (g || '이 곡에서 시작') : "Let's Music";
    } else if (kind === 'query') {
      let q = {};
      try { q = JSON.parse(decodeURIComponent(arg)); } catch (e) { q = {}; }
      ids = all.filter((t) => {
        if (q.g && t.genreKo !== q.g) return false;
        if (q.mood && !(t.moods || []).includes(q.mood)) return false;
        if (q.lic && t.lic !== q.lic) return false;
        if (q.era && String(t.year ? Math.floor(t.year / 10) * 10 : '') !== String(q.era)) return false;
        if (q.region && t.region !== 'KR') return false;
        if (q.scene && t.scene !== '현대') return false;
        if (q.q && !JSON.stringify(t).toLowerCase().includes(String(q.q).toLowerCase())) return false;
        return true;
      }).slice(0, 60).map((t) => t.id);
      listName = '찾은 음악';
    }
    if (!ids.length) {
      ids = all.filter((t) => t.composer).slice(0, 40).map((t) => t.id);
      listName = "Let's Music";
    }
    list = ids; let at = 0;
    if (startId && ids.includes(startId)) at = ids.indexOf(startId);
    else if (/^(shelf|genre|mood)$/.test(kind)) at = Math.max(0, ids.findIndex((id) => (LM.meta.hero || []).includes(id)));   // 해설이 있는 곡에서 시작
    P.setQueue(ids, at); P.plId = src ? src.id : null; P.plName = src ? src.name : '';
  }

  /* ---------------- 파형 ---------------- */
  const small = new LM.Visualizer($('#smallwave'), { bars: 96 }), big = new LM.Visualizer($('#bigwave'), { bars: 120 });
  P.use(small); P.use(big); LM.vizPicker($('#vizPick'));
  function paintViz() {
    const c = getComputedStyle(frame).color; small.setColor(c); big.setColor(c);
    frame.classList.toggle('noviz', !vizOn); $('#smallwave').hidden = !vizOn || theme !== 'lp';
    setTimeout(() => { small.resize(); big.resize(); }, 40);
  }

  /* ---------------- 화면 ---------------- */
  function setTheme(t) {
    if (!THEMES.includes(t)) return; theme = t; put('frameTheme', t); frame.dataset.view = t; if (t === 'mood') frame.dataset.tone = 'dark'; else delete frame.dataset.tone;
    $$('[data-view-to]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.viewTo === t)));
    $('#viewLP').hidden = t !== 'lp'; $('#viewMood').hidden = t !== 'mood'; $('#viewWave').hidden = t !== 'wave';
    $('#slideCtl').hidden = t !== 'mood';
    if (t === 'mood') startArt(); else stopArt();
    paintViz(); fit();
  }
  const nameOf = (t) => t.titleKo || t.title || '', who = (t) => { const c = t.composerKo || t.composer || '', a = t.artist || ''; return LM.esc(a || c || '연주자 미상') + (c && a && c !== a ? `<small>${LM.esc(c)} 작곡</small>` : ''); };
  function fit() { const h = $('#frame h1:not([hidden])'); if (h) $$('.ti6').forEach((x) => x.classList.toggle('long', x.textContent.length > 18)); }
  function renderTrack(t) {
    if (!t) return;
    const tone = LM.home && LM.home.tones && LM.home.tones[LM.identOf(t)], n = nameOf(t);
    frame.style.setProperty('--h', tone ? tone[0] : 220); frame.style.setProperty('--s', (tone ? Math.max(12, tone[1]) : 8) + '%');
    $$('.ti6').forEach((e) => { e.textContent = n; }); $$('.wh6').forEach((e) => { e.innerHTML = who(t); });
    $('#lpYear').textContent = t.year || ''; $('#lpYear').hidden = !t.year;
    const lb = $('#disc .lb'); $('#disc').classList.toggle('b', /^78_/.test(LM.identOf(t))); lb.dataset.tid = t.id; lb.innerHTML = LM.cover(t); $('#sleeve').innerHTML = LM.cover(t);
    const nx = P.queue[(P.index + 1) % Math.max(1, P.queue.length)], nt = nx && nx !== t.id && LM.byId[nx];
    $('#lpNext').innerHTML = nt ? `다음 곡 <b>${LM.esc(nameOf(nt))}</b>` : '';
    $('#hudList').textContent = listName;
    $('#sheetTitle').textContent = n; $('#sheetSub').innerHTML = who(t);
    const row = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : ''), src = LM.esc(String(t.source || '원본 보기').split(' · ')[0]);
    $('#sheetBody').innerHTML = (t.note ? `<p>${LM.esc(t.note)}</p>` : '') + '<dl>' + row('앨범', LM.esc(t.album || '')) + row('연도', t.year ? t.year + '년' : '') + row('장르', LM.esc(t.genreKo || '')) + row('길이', LM.fmt(t.dur)) + row('이용 조건', LM.esc(t.licKo || t.lic || ''))
      + row('출처', t.page ? `<a href="${LM.esc(t.page)}" target="_blank" rel="noopener">${/^Internet Archive/.test(t.source || '') ? '<img src="assets/brands/archive-org/symbol.png" alt="" width="16" height="16">' : ''}${src}</a>` : '') + '</dl>';
    document.title = n + ' — 렛츠뮤직 액자'; fit(); setLyrics(t);
    if (theme === 'mood') startArt(true);
    paintViz();
  }

  /* ---------------- 그림 배경 ---------------- */
  /* 기본은 렛츠아트의 Pexels 배경화면. 장르와 분위기에 어울리는 테마를 골라 곡마다 바꾼다. '명화'를 고르면 그림을 보여 준다 */
  const WP_GENRE = [[/힙합|R&B|소울|재즈|라운지|하우스|테크노|신스팝|디스코|펑크|드럼앤베이스|덥스텝|베이퍼|트립합/, ['wp_city', 'wp_dark', 'wp_minimal']], [/앰비언트|드론|트랜스|IDM|칩튠|시네마틱/, ['wp_space', 'wp_sky', 'wp_ocean']],
    [/보사노바|라틴|살사|레게|덥|스카|아프리카/, ['wp_ocean', 'wp_sky', 'wp_flowers']], [/켈틱|포크|컨트리|어쿠스틱|월드|국악|민요|싱어송라이터|블루스/, ['wp_nature', 'wp_sky', 'wp_flowers']], [/메탈|록|실험/, ['wp_dark', 'wp_city', 'wp_nature']], [/크리스마스/, ['wp_winter']], [/동요|팝|인디/, ['wp_pastel', 'wp_flowers', 'wp_sky', 'wp_city']]];
  const WP_MOOD = { '밤': ['wp_dark', 'wp_space', 'wp_city'], '새벽': ['wp_sky', 'wp_ocean', 'wp_winter'], '집중': ['wp_minimal', 'wp_nature', 'wp_ocean'], '저녁': ['wp_sky', 'wp_city', 'wp_pastel'], '산책': ['wp_nature', 'wp_flowers', 'wp_sky'], '주말 아침': ['wp_pastel', 'wp_flowers', 'wp_nature'] };
  const ART_MOOD = { '밤': 'night', '새벽': 'solitude', '집중': 'calm', '저녁': 'warm', '산책': 'spring', '주말 아침': 'spring' };
  let artKey = '';
  function buildArtPool(t) {
    const lists = LM.art.lists || {}, m = (t && t.moods && t.moods[0]) || '';
    if (artTheme === 'art') { artKey = ''; return (lists[ART_MOOD[m]] || lists.highlights || []).slice(0, 80); }
    const g = WP_GENRE.find((x) => x[0].test((t && t.genreKo) || '')), set = artTheme && lists[artTheme] ? [artTheme] : (g ? g[1] : []).concat(WP_MOOD[m] || []).filter((k) => lists[k]);
    const key = artKey = set.length ? set[Math.floor(Math.random() * set.length)] : 'wallpapers';
    LM.wallpapers.more(key).then((a) => { if (artKey === key && a.length) { const cur = artPool[artIdx % Math.max(1, artPool.length)]; artPool = (cur ? [cur] : []).concat(a.filter((x) => !cur || x.i !== cur.i)); artIdx = 0; } }).catch(() => {});
    return LM.wallpapers.now(key);
  }
  /* 화면을 꽉 채우는 데 필요한 만큼만 받는다 */
  const wpWidth = (art) => Math.min(2400, Math.ceil(Math.max(innerWidth, innerHeight * (art.r || (innerWidth > innerHeight ? 1.5 : .667))) * Math.min(2, window.devicePixelRatio || 1) / 200) * 200);
  /* ---------------- 배경 이미지 색상·명도 분석 & 적응형 딤 엔진 ---------------- */
  let scrimFlip = false;
  const _toneCache = new Map();

  function _clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(v))); }
  function _lum(r, g, b) { return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }
  function _mix(c1, c2, t) {
    return [
      _clamp(c1[0] + (c2[0] - c1[0]) * t, 0, 255),
      _clamp(c1[1] + (c2[1] - c1[1]) * t, 0, 255),
      _clamp(c1[2] + (c2[2] - c1[2]) * t, 0, 255),
    ];
  }
  function _tintForMode(rgb, isDark) {
    if (isDark) {
      // 이미지 고유의 색조는 살리면서 깊이감 있는 어두운 톤(명도 10~17%)으로 정규화
      const target = [14, 15, 19];
      const lum = _lum(rgb[0], rgb[1], rgb[2]);
      const scale = lum > 0.01 ? Math.min(0.45, 0.14 / lum) : 0.2;
      const dimmed = [rgb[0] * scale, rgb[1] * scale, rgb[2] * scale];
      return _mix(target, dimmed, 0.68);
    } else {
      // 밝은 사진은 흰빛과 이미지 색조가 부드럽게 어우러진 톤(명도 92~96%)으로
      return _mix([244, 246, 249], rgb, 0.16);
    }
  }
  function _fallbackTone(art) {
    const txt = [artKey || artTheme, art && art.t, art && art.a].filter(Boolean).join(' ');
    const brightHint = /wp_winter|wp_pastel|wp_minimal|눈|파스텔|하얀|설원|밝은|화이트/.test(txt);
    if (brightHint) {
      return { isDark: false, top: [240, 242, 245], bot: [240, 242, 245] };
    }
    return { isDark: true, top: [16, 18, 23], bot: [14, 16, 20] };
  }
  function analyzeBackdropImage(url, art) {
    if (_toneCache.has(url)) return Promise.resolve(_toneCache.get(url));
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      let done = false;
      const finish = (res) => { if (done) return; done = true; _toneCache.set(url, res); resolve(res); };
      const timer = setTimeout(() => finish(_fallbackTone(art)), 3200);
      img.onload = () => {
        clearTimeout(timer);
        try {
          const w = 48, h = 32;
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          const ctx = cv.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, w, h);
          const data = ctx.getImageData(0, 0, w, h).data;
          let tR = 0, tG = 0, tB = 0, tN = 0;
          let bR = 0, bG = 0, bB = 0, bN = 0;
          let aR = 0, aG = 0, aB = 0, aW = 0, lumSum = 0, total = 0;
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const i = (y * w + x) * 4;
              const r = data[i], g = data[i + 1], b = data[i + 2];
              const l = _lum(r, g, b);
              lumSum += l; total++;
              const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
              const sat = mx > 0 ? (mx - mn) / mx : 0;
              const weight = 1 + sat * 2.2;
              aR += r * weight; aG += g * weight; aB += b * weight; aW += weight;
              if (y < 8) { tR += r; tG += g; tB += b; tN++; }
              if (y >= 19) { bR += r; bG += g; bB += b; bN++; }
            }
          }
          const topAvg = [tR / tN, tG / tN, tB / tN];
          const botAvg = [bR / bN, bG / bN, bB / bN];
          const domAvg = [aR / aW, aG / aW, aB / aW];
          const botLum = _lum(botAvg[0], botAvg[1], botAvg[2]);
          const avgLum = lumSum / total;
          const combinedLum = botLum * 0.62 + avgLum * 0.38;
          const isDark = combinedLum < 0.55;
          const top = _tintForMode(_mix(topAvg, domAvg, 0.3), isDark);
          const bot = _tintForMode(_mix(botAvg, domAvg, 0.38), isDark);
          finish({ isDark, top, bot });
        } catch (e) {
          finish(_fallbackTone(art));
        }
      };
      img.onerror = () => { clearTimeout(timer); finish(_fallbackTone(art)); };
      img.src = url;
    });
  }
  function applyTone(tone) {
    if (theme !== 'mood') return;
    frame.dataset.tone = tone.isDark ? 'dark' : 'light';
    const [tr, tg, tb] = tone.top, [br, bg, bb] = tone.bot, t = (a) => `rgba(${tr},${tg},${tb},${a})`, b = (a) => `rgba(${br},${bg},${bb},${a})`;
    const cur = scrimFlip ? $('#scrimA') : $('#scrimB'), next = scrimFlip ? $('#scrimB') : $('#scrimA');
    next.style.background = `linear-gradient(180deg,${t(.74)} 0%,${t(.2)} 18%,${b(.05)} 42%,${b(.62)} 72%,${b(.94)} 100%)`;
    next.classList.add('on'); cur.classList.remove('on'); scrimFlip = !scrimFlip; paintViz();
  }

  let artSeq = 0;
  function showArt(dir) {
    if (!artPool.length) return;
    const n = artPool.length;
    const d = dir === 1 ? 1 : dir === -1 ? -1 : 0;
    if (d !== 0) artIdx = ((artIdx + d) % n + n) % n;
    const seq = ++artSeq;
    const art = artPool[artIdx % n];
    const px = /images\.pexels\.com/.test(art.th || '') && wpWidth(art);
    Promise.resolve(px ? LM.pickImage([art.th.replace(/([?&])w=\d+/, '$1w=' + px), art.th], 0) : LM.pickImage(LM.artUrls(art, true), Math.min(2400, Math.round(Math.max(screen.width, innerWidth) * (window.devicePixelRatio > 1 ? 1.25 : 1))))).then((url) => {
      if (seq !== artSeq) return;            // 더 새로운 그림이 이미 떴다
      if (!url) { setTimeout(() => { if (seq === artSeq) showArt(0); }, 400); return; }
      const visible = bgFlip ? $('#bgA') : $('#bgB');
      const incoming = bgFlip ? $('#bgB') : $('#bgA');
      incoming.style.backgroundImage = `url("${url}")`;
      incoming.style.opacity = '1';
      visible.style.opacity = '0';
      bgFlip = !bgFlip;
      analyzeBackdropImage(url, art).then((tone) => { if (seq === artSeq) applyTone(tone); });
      const by = [art.a, art.y, art.m].filter(Boolean); $('#moodCaption').innerHTML = `<b>${LM.esc(art.t || '')}</b><span>${LM.esc(by.join(', '))}</span>`;
    });
  }
  function paintArtCtl() {
    const p = $('#artPause'); p.setAttribute('aria-pressed', String(artPaused)); p.innerHTML = LM.ic(artPaused ? 'play' : 'pause');
    p.title = artPaused ? '그림 다시 넘기기' : '이 그림에 멈추기'; p.setAttribute('aria-label', p.title); $('#artInterval').value = String(artInterval);
  }
  function scheduleArt() {
    if (artTimer) { clearInterval(artTimer); artTimer = null; }
    if (theme !== 'mood' || artPaused || !artPool.length) return;
    artTimer = setInterval(() => { if (!artPaused) showArt(1); }, artInterval * 1000);
  }
  function startArt(rebuild) {
    stopArt();
    if (rebuild || !artPool.length) { artPool = buildArtPool(P.current); artIdx = 0; }
    paintArtCtl();
    if (!artPool.length) return;
    showArt(0);
    scheduleArt();
  }
  function stopArt() { if (artTimer) clearInterval(artTimer); artTimer = null; }
  function setArtPaused(p, announce) {
    artPaused = !!p;
    try { localStorage.setItem('letsmusic.frameArtPaused', artPaused ? '1' : '0'); } catch (e) { /* 무시 */ }
    paintArtCtl();
    scheduleArt();
    if (announce) toast(artPaused ? '이 그림에 멈췄습니다' : '그림을 다시 넘깁니다');
  }
  $('#artPrev').addEventListener('click', () => { showArt(-1); wake(); });
  $('#artNext').addEventListener('click', () => { showArt(1); wake(); });
  $('#artPause').addEventListener('click', () => { setArtPaused(!artPaused, true); wake(); });
  $('#artInterval').addEventListener('change', (e) => {
    const iv = parseInt(e.target.value, 10);
    artInterval = [10, 20, 30, 60].indexOf(iv) >= 0 ? iv : 20;
    try { localStorage.setItem('letsmusic.frameArtInterval', String(artInterval)); } catch (err) { /* 무시 */ }
    paintArtCtl(); scheduleArt();
    wake();
  });
  const artSel = $('#artThemeSel');
  if (artSel) {
    artSel.value = artTheme;
    artSel.addEventListener('change', (e) => {
      artTheme = e.target.value || '';
      try { localStorage.setItem('letsmusic.frameArtTheme', artTheme); } catch (err) { /* 무시 */ }
      if (theme === 'mood') startArt(true);
    });
  }
  paintArtCtl();

  /* ---------------- 가사 ---------------- 재생 위치에 맞춰 두 줄씩. 세 화면이 같은 칸을 쓴다 */
  let lyMap = null, lines = [], sync = [], ko = [];
  const loadLyrics = () => lyMap || (lyMap = fetch('data/lyrics.json.gz').then((r) => { if (!r.ok) throw 0; return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json(); }).then((d) => d.tracks || {}).catch(() => ({})));
  const parse = (s) => String(s || '').split(/\n/).map((l) => { const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s?(.*)$/); return m ? { t: +m[1] * 60 + +m[2], x: m[3] } : null; }).filter(Boolean);
  function drawLyric(i) {
    const has = lyricOn && lines.length > 0; $$('.ly6').forEach((b) => { b.hidden = !has; if (!has) { b.innerHTML = ''; b._i = -1; return; } if (b._i === i) return; b._i = i; b.innerHTML = `<b>${LM.esc(lines[i] || '')}</b>` + (ko[i] ? `<span>${LM.esc(ko[i])}</span>` : lines[i + 1] ? `<span>${LM.esc(lines[i + 1])}</span>` : ''); });
  }
  function tick() {
    if (!lines.length) return; const a = P.audio; let i = 0;
    if (sync.length) { while (i + 1 < sync.length && sync[i + 1].t <= a.currentTime) i++; } else if (a.duration) i = Math.min(lines.length - 1, Math.floor(a.currentTime / a.duration * lines.length));
    drawLyric(i);
  }
  function setLyrics(t) {
    sync = []; lines = (t.lyrics && t.lyrics.lines) || []; ko = (t.lyrics && t.lyrics.ko) || []; $$('.ly6').forEach((b) => { b._i = -1; }); drawLyric(0);
    if (!lines.length) loadLyrics().then((m) => { const e = m[t.id]; if (!e || !P.current || P.current.id !== t.id) return; sync = parse(e.synced); lines = sync.length ? sync.map((l) => l.x) : String(e.plain || '').split(/\n/).filter(Boolean); tick(); });
  }

  /* ---------------- 재생 상태 ---------------- */
  P.on('track', (t) => { if (started) renderTrack(t); });
  P.on('state', (st) => $('#disc').classList.toggle('spin', st === 'playing'));
  P.on('time', tick);
  // 'error'는 대체 경로를 다 써도 안 될 때(실제 실패)만 온다. 'blocked'는 자동재생이 막혔을 때만 온다.
  P.on('error', () => { toast('재생하지 못해 다음 곡으로 넘어갑니다'); setTimeout(() => P.next(true), 1200); });
  P.on('blocked', () => toast('재생 단추를 눌러 주세요'));

  /* ---------------- 단추 자동 숨김 ---------------- */
  let idleT = null;
  function wake() { frame.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => { if (started && !drawer) frame.classList.add('idle'); }, 3600); }
  ['pointermove', 'pointerdown', 'keydown', 'touchstart'].forEach((ev) => addEventListener(ev, wake, { passive: true }));

  /* ---------------- 전체화면 · 화면 유지 ---------------- */
  function enterFs() {
    const el = document.documentElement;
    const fn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!fn) return;
    try { const r = fn.call(el); if (r && r.catch) r.catch(() => {}); } catch (e) { /* iOS 사파리 미지원 */ }
  }
  function exitFs() {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      try { const r = (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (r && r.catch) r.catch(() => {}); } catch (e) { /* 무시 */ }
    }
  }
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* 미지원 */ }
  }
  $('#btnFs').addEventListener('click', () => {
    if (document.fullscreenElement) { exitFs(); } else { enterFs(); keepAwake(); }
    wake();
  });
  $('#btnExit').addEventListener('click', () => {
    exitFs();
    if (history.length > 1 && document.referrer.startsWith(location.origin)) history.back(); else location.href = 'index.html';
  });

  /* ---------------- 옆 서랍(곡 정보 · 설정) ---------------- */
  function openDrawer(k) {
    drawer = drawer === k ? '' : k; if (drawer && LM.closeQueueDrawer) LM.closeQueueDrawer();
    [['info', '#sheet', '#btnSheet'], ['set', '#settingsPop', '#btnSettings']].forEach(([n, p, b]) => { const on = drawer === n; $(p).classList.toggle('on', on); $(p).inert = !on; $(b).setAttribute('aria-expanded', String(on)); }); wake();
  }
  openDrawer('');
  $('#btnSheet').onclick = () => openDrawer('info'); $('#btnSettings').onclick = () => openDrawer('set');
  $$('[data-dclose]').forEach((b) => { b.onclick = () => openDrawer(''); });
  $('#view6').addEventListener('click', () => { if (drawer) openDrawer(''); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-view-to]'); if (b) { setTheme(b.dataset.viewTo); wake(); } if (e.target.closest('[data-mp="list"]') && drawer) openDrawer(''); });
  const sw = (id, val, set) => { const b = $(id), paint = () => b.setAttribute('aria-checked', String(val())); b.onclick = () => { set(!val()); paint(); }; paint(); };
  sw('#vizToggle', () => vizOn, (v) => { vizOn = v; put('vizOn', v ? '1' : '0'); paintViz(); });
  sw('#lyToggle', () => lyricOn, (v) => { lyricOn = v; put('frameLyric', v ? '1' : '0'); $$('.ly6').forEach((b) => { b._i = -1; }); drawLyric(0); tick(); });
  const info = () => { $('#moodCaption').hidden = !artInfo; }; sw('#artToggle', () => artInfo, (v) => { artInfo = v; put('frameArtInfo', v ? '1' : '0'); info(); }); info();

  /* ---------------- 글쇠 · 쓸어넘기기 ---------------- */
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (drawer) openDrawer(''); return; }
    const a = document.activeElement; if (e.metaKey || e.ctrlKey || e.altKey || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) || document.querySelector('.lm-plmodal,dialog[open]')) return;
    if ((e.code === 'Space' || e.key === 'Enter') && e.target.closest && e.target.closest('button,a')) return;
    if (!started) { if (e.key === 'Enter' || e.code === 'Space') { e.preventDefault(); start(); } return; }
    const k = e.key.toLowerCase();
    if (e.code === 'Space') { e.preventDefault(); P.toggle(); } else if (k === 'arrowright') P.next(); else if (k === 'arrowleft') P.prev();
    else if (k === 't') setTheme(THEMES[(THEMES.indexOf(theme) + 1) % 3]); else if (k === 'n') openDrawer('info'); else if (k === 'f') { document.fullscreenElement ? exitFs() : enterFs(); }
    else if (k === 'v') { const ids = LM.vizStyles.map((x) => x.id); LM.vizStore.set(ids[(ids.indexOf(LM.vizStore.get()) + 1) % ids.length]); }
  });
  let sx = null; const vw = $('#view6');                // 화면을 좌우로 끌면 이전·다음 곡(손가락·마우스 같음)
  vw.addEventListener('pointerdown', (e) => { sx = e.button ? null : [e.clientX, e.clientY]; });
  vw.addEventListener('pointerup', (e) => { if (!sx || !started) return; const dx = e.clientX - sx[0], dy = e.clientY - sx[1]; sx = null; if (Math.abs(dx) > 70 && Math.abs(dy) < 60) { if (dx < 0) P.next(); else P.prev(); } });
  vw.addEventListener('dragstart', (e) => e.preventDefault());

  /* ---------------- 시작 ---------------- */
  async function start() {
    if (!list.length || started) return; started = true; document.body.classList.add('running'); $('#gate').hidden = true;
    enterFs(); keepAwake(); LM.miniPlayer(); renderTrack(P.current); setTheme(theme); wake(); setTimeout(paintViz, 120);
    const id = P.current && P.current.id; try { await P.play(id); } catch (e) { /* 단추를 누르면 재생 */ }
  }
  $('#startBtn').addEventListener('click', start);
  (async function boot() {
    await Promise.all([LM.loadHome(), LM.loadArt(), LM.loadAll()]); await resolveList();
    const t = P.current, secs = list.reduce((a, id) => a + ((LM.byId[id] && LM.byId[id].dur) || 0), 0), b = $('#startBtn');
    $('#gateTitle').textContent = list.length ? listName : '재생할 곡이 없습니다'; $('#gateDesc').textContent = list.length ? `${list.length}곡, ${LM.fmtLong(secs)}` : '다른 음악을 골라 주세요.';
    b.disabled = !list.length; if (t) { $('#gateArt').innerHTML = LM.cover(t); const tn = LM.home && LM.home.tones[LM.identOf(t)]; if (tn) { frame.style.setProperty('--h', tn[0]); frame.style.setProperty('--s', Math.max(12, tn[1]) + '%'); } }
    if (autoGo) start(); else setTheme(theme);
  })();
})();
