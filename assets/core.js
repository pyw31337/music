/* 렛츠뮤직 v2 — 데이터 로더 · 표지 · 재생 엔진 · 시각화 · 선반
   - 카탈로그는 data/playable_catalog.json.gz (모든 곡 재생 검증 완료)
   - data/featured.json 으로 첫 화면을 즉시 그린다
   - ESSENTIAL/액자 배경 이미지는 렛츠아트(/art) 공개 피드에서 가져온다 */
(function () {
  const L = (window.LM = window.LM || {});
  L.meta = L.meta || {};
  L.tracks = [];
  L.byId = {};
  L.ready = false;   /* 주요 메뉴: 탐색·장르·매거진·플레이리스트·액자 */   (function(){function fixNav(){var items=[['explore.html','탐색'],['genres.html','장르'],['magazine.html','매거진'],['playlists.html','플레이리스트'],['frame.html','액자']];document.querySelectorAll('nav').forEach(function(nav){var links=nav.querySelectorAll('a');if(!links.length||nav.dataset.menuFixed)return;var has=false;links.forEach(function(a){if(/explore|genres|magazine|playlists|frame|me\.html/.test(a.getAttribute('href')||''))has=true;});if(!has)return;nav.dataset.menuFixed='1';var cur=location.pathname.split('/').pop()||'index.html';nav.innerHTML=items.map(function(it){return '<a href="'+it[0]+'"'+(cur===it[0]?' aria-current="page" class="on"':'')+'>'+it[1]+'</a>';}).join('');});}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',fixNav);else fixNav();new MutationObserver(fixNav).observe(document.documentElement,{childList:true,subtree:true});})();

  /* ---------------- 기본 유틸 ---------------- */
  L.qs = (k, d) => new URLSearchParams(location.search).get(k) ?? d;
  L.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  L.fmt = (s) => {
    if (s == null || !isFinite(s)) return '0:00';
    s = Math.max(0, Math.round(s));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    if (h) return h + ':' + String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
    return m + ':' + String(r).padStart(2, '0');
  };
  L.fmtLong = (s) => {
    const h = Math.floor((s || 0) / 3600), m = Math.round(((s || 0) % 3600) / 60);
    return h ? `${h}시간 ${m}분` : `${m}분`;
  };
  L.nf = (n) => (n == null ? '—' : Number(n).toLocaleString('ko-KR'));

  /* ---------------- LDS v5.9 §32 마이크로인터랙션 공용 SDK 도우미 ----------------
     애니메이션 CSS/JS 는 복제하지 않는다. lets-auth.js 가 sdk/lds-common.css(§32 CSS)+sdk/lds-motion.js 를
     비동기로 싣기 전에 호출해도 whenMotion 이 50ms 간격으로 재시도해 이어서 실행한다. */
  var __ldsWaiters = [], __ldsTimer = 0;
  L.motion = () => window.LDSMotion || window.LdsMotion || null;
  L.whenMotion = function (fn, tries) {
    if (typeof fn !== 'function') return;
    var m = L.motion();
    if (m) { try { fn(m); } catch (e) { /* SDK 오류가 화면을 막지 않는다 */ } return; }
    __ldsWaiters.push(fn);
    if (__ldsTimer) return;
    var n = 0, max = tries || 120;
    __ldsTimer = setInterval(function () {
      var mm = L.motion();
      if (mm || ++n > max) {
        clearInterval(__ldsTimer); __ldsTimer = 0;
        if (!mm) return;
        __ldsWaiters.splice(0).forEach(function (f) { try { f(mm); } catch (e) { /* noop */ } });
      }
    }, 50);
  };
  /* 32-2 그 자리에서 펼치기 */
  L.motionOpen = function (src, fn, target) {
    var m = L.motion();
    if (m && m.expandInPlace && src && src.getBoundingClientRect && !m.reducedMotion) {
      try { return m.expandInPlace(src, fn, { target: target }); } catch (e) { /* 바로 연다 */ }
    }
    return Promise.resolve().then(fn);
  };
  /* 32-5 숫자 굴리기 — data-roll="1,234" 자리를 0 에서 목표 값까지 */
  L.rollNumbers = function (root) {
    root = root || document;
    var els = root.querySelectorAll ? root.querySelectorAll('[data-roll]') : [root];
    [].forEach.call(els, function (el) {
      if (!el || el.__ldsRolled) return;
      var raw = el.getAttribute('data-roll');
      if (raw == null || raw === '') return;
      el.__ldsRolled = true;
      var tgt = String(raw).trim(), n = Number(tgt.replace(/,/g, ''));
      var apply = function (m) {
        if (!m || m.reducedMotion || !m.rollNumber) { el.textContent = tgt; return; }
        el.textContent = '0';
        if (isFinite(n) && /^[0-9,.]+$/.test(tgt)) {
          var dec = (tgt.split('.')[1] || '').length;
          m.rollNumber(el, n, { group: tgt.indexOf(',') >= 0, decimals: dec });
        } else m.rollNumber(el, tgt);
      };
      if (L.motion()) apply(L.motion());
      else { L.whenMotion(apply); setTimeout(function () { if (!L.motion()) el.textContent = tgt; }, 1500); }
    });
  };
  /* 32-6 뼈대 먼저 보이기 */
  L.skel = function (rows) {
    rows = rows || 3;
    var out = '<div class="lds-skeleton-group" aria-busy="true" aria-label="불러오는 중">';
    out += '<span class="lds-skeleton lds-skeleton--title" aria-hidden="true"></span>';
    for (var i = 0; i < rows; i++) out += '<span class="lds-skeleton lds-skeleton--text" aria-hidden="true"></span>';
    return out + '</div>';
  };
  /* 32-7 당기면 늘어나기 */
  L.bindPull = function (el, opts) {
    if (!el) return;
    L.whenMotion(function (m) {
      if (!m.bindPull || el.__ldsPullBound) return;
      var o = Object.assign({ threshold: 64 }, opts || {});
      if (!o.content) o.content = document.documentElement;
      m.bindPull(el, o);
    });
  };
  /* 32-1 하트 터뜨리기 — 통합 로그인 좋아요 버튼에 공용 훅을 달고, 캐처 단계에서 먼저 터뜨린다
     (lets-auth 가 캡처 단계에서 전파를 멈추므로 서비스 쪽 캡처 리스너가 먼저 실행돼야 한다). */
  L.likeBtn = function (item, opts) {
    var A = window.LetsAuth;
    if (!A || typeof A.likeButton !== 'function' || !item) return '';
    return A.likeButton(item, opts || '').replace('<button ', '<button data-lds-heart="true" ').replace('class="lauth-like', 'class="lauth-like lds-tap44');
  };
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-lets-like], [data-lets-save]') : null;
    if (!btn || btn.getAttribute('aria-pressed') === 'true') return;
    if (window.LetsAuth && !window.LetsAuth.token) return;
    L.whenMotion(function (m) { if (m.heartBurst) m.heartBurst(btn, { size: 60 }); });
  }, true);

  L.thumbSvg = (dir) => '<svg class="thumb-ico' + (dir === 'down' ? ' thumb-down' : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>';
  L.initials = (name) => {
    if (!name) return 'LM';
    const parts = String(name).replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean);
    if (!parts.length) return 'LM';
    return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };
  const palettes = [
    ['#E8DFCB', '#8A6A3B', '#F7F2E7'], ['#DFE6DF', '#3F6350', '#F6F8F4'],
    ['#E9DCD6', '#8C4536', '#FBF3EF'], ['#DDE2EA', '#3D4E68', '#F4F6FA'],
    ['#EDE3D0', '#7A5B2E', '#FBF6EA'], ['#E3E0EC', '#51496F', '#F7F5FA'],
  ];
  L.paletteOf = (t) => {
    let h = 0;
    for (const c of (t.id || t.title || '')) h = (h * 31 + c.charCodeAt(0)) % 997;
    return palettes[h % palettes.length];
  };

  /* 표지 — archive.org 아이템 이미지(레이블 스캔·앨범 아트), 실패 시 타이포 표지 */
  /* ---- 곡별 표지 그림 — 같은 앨범 이미지가 반복되거나 표지가 없는 곡에 그림·사진을 입힌다 ----
     출처는 렛츠아트 공개 피드 중 이용 조건을 알 수 있는 것(오픈액세스 미술관·Pexels)만(data/cover_pool.json).
     곡의 장르·무드·연도로 후보를 좁히고, 곡 ID로 한 장과 잘라 보이는 부분(크롭)을 정해 곡마다 다르게 보이게 한다.
     실제 앨범 표지가 아님을 곡 상세·툴팁에 밝힌다. */
  L.coverPool = null;
  L.loadCoverPool = function () {
    if (L._poolPromise) return L._poolPromise;
    L._poolPromise = (async () => {
      try {
        const ctl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = ctl ? setTimeout(() => ctl.abort(), 6000) : 0;
        const r = await fetch('data/cover_pool.json?v=' + (L.cacheKey || '1'), ctl ? { signal: ctl.signal } : undefined);
        clearTimeout(timer);
        if (!r.ok) throw new Error('pool ' + r.status);
        const d = await r.json();
        const byId = {};
        /* 용량을 줄이려고 풀 파일에서 뺀 공통 값을 되돌린다 */
        const OPEN = '퍼블릭 도메인 · 오픈 액세스(CC0)', MUSEUM = { met: '메트로폴리탄 미술관', cma: '클리블랜드 미술관' };
        (d.items || []).forEach((x) => {
          const pre = String(x.id).split('_')[0];
          if (!x.c) x.c = [0, 0, 100, 100];
          if (pre === 'px') { const n = String(x.id).slice(3); if (!x.th) x.th = 'https://images.pexels.com/photos/' + n + '/pexels-photo-' + n + '.jpeg?auto=compress&cs=tinysrgb&w=480'; x.m = x.m || 'Pexels'; x.lic = x.lic || 'Pexels 라이선스'; x.u = x.u || 'https://www.pexels.com/photo/' + String(x.id).slice(3) + '/'; }
          else if (x.k === 'art') { x.lic = x.lic || OPEN; x.m = x.m || MUSEUM[pre] || ''; }
          byId[x.id] = x;
        });
        L.coverPool = { items: d.items || [], byId, repeat: new Set(d.repeatImgs || []), art: (d.items || []).filter((x) => x.k === 'art'), photo: (d.items || []).filter((x) => x.k === 'photo') };
        window.dispatchEvent(new CustomEvent('lm:covers'));
      } catch (e) { L.coverPool = null; }
      return L.coverPool;
    })();
    return L._poolPromise;
  };
  const hash32 = (str) => { let h = 2166136261; for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; };
  const PHOTO_GENRES = /electronic|dance|ambient|cinematic|synthpop|disco|seasonal|실험|앰비언트|일렉트로닉|시네마틱|월드|world/i;
  const MOOD_THEME = { '밤': ['night', 'dreamy'], '새벽': ['solitude', 'rain'], '집중': ['calm', 'music'], '저녁': ['warm', 'sea'], '산책': ['spring', 'calm'], '주말 아침': ['spring', 'warm'] };
  const PHOTO_MOOD = { '밤': ['wp-dark', 'wp-space', 'wp-city'], '새벽': ['wp-sky', 'wp-ocean', 'wp-pastel', 'wp-minimal'], '집중': ['wp-minimal', 'wp-space', 'wp-dark'], '저녁': ['wp-ocean', 'wp-sky', 'wp-pastel', 'wp-city'], '산책': ['wp-nature', 'wp-flowers', 'wp-pastel'], '주말 아침': ['wp-nature', 'wp-sky', 'wp-pastel', 'wp-flowers'] };
  L.needsArt = function (t) {
    if (!t || !L.coverPool) return false;
    return !t.img || L.coverPool.repeat.has(t.img);
  };
  /* 곡의 시대(연도) — 제목·id의 연도, 시대 낱말, 작곡가 순으로 짐작. 녹음 연도가 아니라 음악이 만들어진 때를 본다. */
  const COMPOSER_YEAR = { machaut: 1350, josquin: 1500, palestrina: 1570, byrd: 1590, dowland: 1600, monteverdi: 1620, lully: 1680, purcell: 1690, pachelbel: 1690, corelli: 1700, vivaldi: 1725, bach: 1730, handel: 1730, telemann: 1730, couperin: 1715, scarlatti: 1740, rameau: 1740, gluck: 1770, haydn: 1780, boccherini: 1780, mozart: 1785, clementi: 1800, beethoven: 1810, field: 1820, schubert: 1825, paganini: 1825, rossini: 1825, weber: 1820, chopin: 1840, mendelssohn: 1840, berlioz: 1840, schumann: 1845, liszt: 1855, wagner: 1860, verdi: 1860, bizet: 1870, mussorgsky: 1875, brahms: 1875, tchaikovsky: 1880, grieg: 1880, 'saint-sa': 1880, dvo: 1890, dvorak: 1890, 'fauré': 1890, faure: 1890, albeniz: 1890, 'albéniz': 1890, 'rimsky': 1890, strauss: 1890, mahler: 1900, elgar: 1900, debussy: 1905, sibelius: 1905, joplin: 1905, satie: 1910, rachmaninoff: 1910, rachmaninov: 1910, ravel: 1915, schoenberg: 1920, stravinsky: 1920, 'villa-lobos': 1920, gershwin: 1930, prokofiev: 1930, bartok: 1930, 'bartók': 1930 };
  L.eraYear = function (t) {
    const txt = ((t.id || '') + ' ' + (t.title || '') + ' ' + (t.composer || '') + ' ' + (t.artist || '')).toLowerCase();
    const y = txt.match(/\b(1[3-9]\d\d)\b/); if (y) return +y[1];
    if (/medieval|gregorian/.test(txt)) return 1300;
    if (/renaissance/.test(txt)) return 1550;
    if (/baroque/.test(txt)) return 1700;
    if (/early[- ]romantic/.test(txt)) return 1820;
    if (/late[- ]romantic/.test(txt)) return 1890;
    if (/romantic/.test(txt)) return 1850;
    if (/classical[- ](era|period)|viennese/.test(txt)) return 1790;
    if (/impression/.test(txt)) return 1900;
    for (const k in COMPOSER_YEAR) if (txt.indexOf(k) >= 0) return COMPOSER_YEAR[k];
    if (t.year && t.year < 1990) return t.year;
    return null;
  };
  L.isEastTrack = function (t) {
    return t.region === 'KR' || /korean|gugak|traditional/i.test(t.genre || '') || t.era === '전통' || /국악|민요|판소리/.test(t.genreKo || '');
  };
  L.artFor = function (t) {
    const P = L.coverPool; if (!P || !t) return null;
    const h = hash32(t.id || t.title || '');
    const east = L.isEastTrack(t);
    const photo = !east && (PHOTO_GENRES.test((t.genre || '') + ' ' + (t.genreKo || '')) || (t.source_type === 'ai' && !/classical|클래식/i.test((t.genre || '') + ' ' + (t.genreKo || ''))));
    let pool = photo ? P.photo : P.art;
    if (!photo) {
      /* 지역: 국악은 동아시아 그림, 그 밖은 서양 그림만 — 곡과 어울리지 않는 문화권 그림은 쓰지 않는다 */
      const rr = pool.filter((x) => x.r === (east ? 'e' : 'w')); if (rr.length) pool = rr;
      /* 시대: 곡과 가까운 작품부터, 모자라면 범위를 넓힌다 */
      const ey = east ? null : L.eraYear(t);
      if (ey) { for (const w of [40, 80, 150]) { const near = pool.filter((x) => x.y && Math.abs(x.y - ey) <= w); if (near.length >= 8) { pool = near; break; } } }
      const mood = (t.moods && t.moods[0]) || '';   // 분석 파일이 늦게 오면 표지가 바뀌므로 카탈로그 무드만 쓴다
      const themes = MOOD_THEME[mood];
      if (themes) { const m = pool.filter((x) => (x.themes || []).some((k) => themes.indexOf(k) >= 0)); if (m.length >= 6) pool = m; }
    }
    if (photo) {   // 사진은 곡 분위기에 맞는 분류에서 — 곡 id 해시로 골라 같은 곡은 늘 같은 사진
      const pm = PHOTO_MOOD[(t.moods && t.moods[0]) || ''];
      if (pm) { const m = pool.filter((x) => (x.themes || []).some((k) => pm.indexOf(k) >= 0)); if (m.length >= 20) pool = m; }
    }
    if (!pool.length) pool = P.items;
    const a = pool[h % pool.length];
    const g = hash32('crop' + (t.id || ''));
    /* 정사각 창을 그림 안(내용이 있는 범위)에서 곡마다 다르게 잡는다 */
    const W = a.w || 480, H = a.h || 480, m = Math.min(W, H), bx = a.c || [0, 0, 100, 100];
    const bw = (bx[2] - bx[0]) / 100 * W, bh = (bx[3] - bx[1]) / 100 * H;
    const c = Math.max(m * 0.5, Math.min(m, Math.min(bw, bh) * (0.78 + ((g >> 3) % 23) / 100)));
    const place = (lo, hi, size, max, k) => { const a0 = lo + size / 2, a1 = hi - size / 2; const mid = a1 >= a0 ? a0 + (a1 - a0) * k : (lo + hi) / 2; return Math.min(max - size / 2, Math.max(size / 2, mid)); };
    const cx = place(bx[0] / 100 * W, bx[2] / 100 * W, c, W, ((g >> 9) % 101) / 100);
    const cy = place(bx[1] / 100 * H, bx[3] / 100 * H, c, H, ((g >> 16) % 101) / 100);
    return { a, iw: W / c * 100, ih: H / c * 100, il: -(cx - c / 2) / c * 100, it: -(cy - c / 2) / c * 100 };
  };
  L.artCover = function (t, extraClass) {
    const r = L.artFor(t); if (!r) return null;
    const a = r.a;
    const tip = L.esc('표지 이미지: ' + a.t + ' — ' + a.a + (a.m ? ' · ' + a.m : '') + ' (곡 분위기에 맞춘 이미지이며 실제 앨범 표지가 아닙니다)');
    const wide = /\bwide\b/.test(extraClass || '');
    const big = /\bhero\b/.test(extraClass || '');
    const src = big ? (a.hi || a.th).replace(/([?&])w=\d+/, '$1w=1000') : a.th;
    const im = `<img class="cover-art-img" src="${L.esc(src)}" alt="" loading="lazy" decoding="async" data-gen="1">`;
    return `<span class="cover-art ${extraClass || ''}" data-art-id="${L.esc(a.id)}" data-hi="${L.esc(a.hi || (a.k === 'photo' ? a.th.replace(/([?&])w=\d+/, '$1w=1200') : ''))}" data-tid="${L.esc(t.id || '')}" title="${tip}" style="--iw:${r.iw.toFixed(1)}%;--ih:${r.ih.toFixed(1)}%;--il:${r.il.toFixed(1)}%;--it:${r.it.toFixed(1)}%">${im}</span>`;
  };
  /* 곡이 아닌 곳(장르 타일·머리 배경 등)에 쓰는 그림 — key 가 같으면 항상 같은 그림. opts: { photo, moods, cls } */
  L.artBlock = function (key, opts) {
    const o = opts || {};
    const fake = { id: 'k:' + key, moods: o.moods || [], genre: o.photo ? 'electronic' : 'classical', region: o.region || '', year: 0 };
    return L.artCover(fake, o.cls || '');
  };
  /* 곡 상세 등에 쓰는 한 줄 출처 */
  L.artCredit = function (t) {
    if (!L.needsArt(t)) return null;
    const r = L.artFor(t); if (!r) return null;
    const a = r.a;
    return { title: a.t, artist: a.a, museum: a.m, license: a.lic, url: a.u || ('https://pyw31337.github.io/art/w/' + encodeURIComponent(a.id) + '.html') };
  };
  L.cover = function (t, extraClass) {
    if (!t) return '';
    if (L.needsArt && L.needsArt(t)) { const ac = L.artCover(t, extraClass); if (ac) return ac; }
    if (t.img) {
      /* LDS §32-10 흐림에서 선명하게 — 앨범아트·표지 이미지에 공용 blur-up 훅 */
      return `<img class="cover-img ${extraClass || ''}" src="${L.esc(t.img)}" alt="" loading="lazy" decoding="async" data-gen="1">`;
    }
    return L.genCover(t, extraClass);
  };
  L.isAi = (t) => !!(t && t.source_type === 'ai');
  /* AI가 만든 음악은 카드·상세에서 작은 배지만 — 메뉴나 별도 채널은 두지 않는다 */
  L.aiBadge = function (t, cls) {
    if (!L.isAi(t)) return '';
    return `<span class="ai-badge${cls ? ' ' + cls : ''}" title="AI가 만든 음악 · ${L.esc(t.lic || 'CC0')}">AI · ${L.esc(t.lic || 'CC0')}</span>`;
  };
  L.genCover = function (t, extraClass) {
    const [bg, ink, paper] = L.paletteOf(t || {});
    const style = `--cg-bg:${bg};--cg-ink:${ink};--cg-paper:${paper}`;
    if (t && t.source_type === 'ai') {
      const ini = L.initials(t.title || t.album || 'AI');

/* 주요 메뉴: 탐색·장르·매거진·플레이리스트·액자 */
(function(){
 function fixNav(){
  var items=[['explore.html','탐색'],['genres.html','장르'],['magazine.html','매거진'],['playlists.html','플레이리스트'],['frame.html','액자']];
  document.querySelectorAll('nav').forEach(function(nav){
   var links=nav.querySelectorAll('a'); if(!links.length)return;
   var has=false; links.forEach(function(a){if(/explore|genres|magazine|playlists|frame|me\.html/.test(a.getAttribute('href')||''))has=true;});
   if(!has||nav.dataset.menuFixed)return; nav.dataset.menuFixed='1';
   var cur=location.pathname.split('/').pop()||'index.html';
   nav.innerHTML=items.map(function(it){return '<a href="'+it[0]+'"'+(cur===it[0]?' aria-current="page" class="on"':'')+'>'+it[1]+'</a>';}).join('');
  });
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',fixNav);else fixNav();
 new MutationObserver(fixNav).observe(document.documentElement,{childList:true,subtree:true});
})();
      return `<div class="cover-gen ai ${extraClass || ''}" style="${style}">
        <span class="cg-imp">AI · ${L.esc(t.lic || 'CC0')}</span>
        <span class="cg-ini">${L.esc(ini)}</span><span class="cg-rule"></span>
        <span class="cg-name">${L.esc(t.genreKo || '')}</span></div>`;
    }
    // 국내 음악은 장르 이름을 크게 — 악기·갈래가 한눈에 보이게
    if (t && t.region === 'KR') {
      const big = (t.genreKo || '국악').slice(0, 2);
      const sub = (t.artist || t.composer || '국립국악원').replace(/\s*\(.*?\)/, '');
      return `<div class="cover-gen kr ${extraClass || ''}" style="${style}">
        <span class="cg-imp">${L.esc((t.source || '국립국악원').split(' · ')[0])}</span>
        <span class="cg-ini">${L.esc(big)}</span><span class="cg-rule"></span>
        <span class="cg-name">${L.esc(sub)}</span></div>`;
    }
    // 케빈 맥클라우드 라이브러리는 곡 제목 첫 글자로 — 같은 표지가 반복되지 않게
    if (t && /Kevin MacLeod/.test(t.artist || '')) {
      const ch = ((t.title || 'K').match(/[A-Za-z가-힣]/) || ['K'])[0].toUpperCase();
      return `<div class="cover-gen km ${extraClass || ''}" style="${style}">
        <span class="cg-imp">KEVIN MACLEOD</span>
        <span class="cg-ini">${L.esc(ch)}</span><span class="cg-rule"></span>
        <span class="cg-name">${L.esc(t.genreKo || '')}</span></div>`;
    }
    const ini = L.initials((t && (t.composerKo || t.composer || t.artist)) || '');
    return `<div class="cover-gen ${extraClass || ''}" style="${style}">
      <span class="cg-imp">LET'S MUSIC</span><span class="cg-ini">${L.esc(ini)}</span><span class="cg-rule"></span></div>`;
  };
  /* 깨진 이미지는 타이포 표지로 교체 — 페이지에 깨진 <img> 0건 유지 */
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (img.dataset.fallback && img.src !== img.dataset.fallback) { img.src = img.dataset.fallback; return; }
    if (img.dataset.art === '1') { img.style.visibility = 'hidden'; return; }
    if (img.dataset.gen !== '1') return;
    const holder = img.parentElement;
    if (!holder) return;
    const t = L.byId[holder.dataset.tid || ''] || { title: img.alt };
    holder.innerHTML = L.genCover(t);
  }, true);

  L.seal = function (t) {
    const name = (t && (t.composer || t.artist)) || '작곡가 미상';
    const ini = L.initials((t && t.composer) || '?');
    return `<svg class="seal" viewBox="0 0 120 120" aria-hidden="true">
      <defs><path id="sealArc" d="M60,18 a42,42 0 1,1 -0.1,0"/></defs>
      <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" stroke-opacity=".28"/>
      <circle cx="60" cy="60" r="46" fill="none" stroke="currentColor" stroke-opacity=".14"/>
      <text class="seal-ini" x="60" y="60" text-anchor="middle" dominant-baseline="central">${L.esc(ini)}</text>
      <text class="seal-name" font-size="7.4" letter-spacing="1.6" fill="currentColor"><textPath href="#sealArc" startOffset="2%">${L.esc(name.toUpperCase())} · LET'S MUSIC</textPath></text>
    </svg>`;
  };

  /* ---------------- 데이터 ---------------- */
  async function gunzip(res) {
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (!('DecompressionStream' in window)) return res.json().catch(() => { throw new Error('no-gzip'); });
    const ds = new DecompressionStream('gzip');
    return new Response(res.body.pipeThrough(ds)).json();
  }
  /* 신고로 내린 곡 — 서버 목록이 우선이고, 서버가 안 되면 이 기기의 마지막 목록과 수집 때 저장한 목록을 쓴다.
     목록에서 빼는 일은 여기 한 곳에서만 한다(화면들은 L.tracks·L.byId·L.featured 만 읽는다). */
  L.REPORT_API = (window.LETS_ACCOUNT_BASE || 'https://lets-account.pages.dev').replace(/\/$/, '');
  L.blocked = new Set();
  let blocksAt = 0, blocksRun = null;
  try { L.blocked = new Set(JSON.parse(localStorage.getItem('lm.blocked') || '[]')); } catch (e) { /* 무시 */ }
  L.isBlocked = (id) => L.blocked.has(id);
  const unblocked = (list) => (L.blocked.size ? list.filter((t) => !L.blocked.has(t.id)) : list);
  function setBlocked(ids) {
    const added = ids.some((id) => !L.blocked.has(id));
    L.blocked = new Set(ids);
    try { localStorage.setItem('lm.blocked', JSON.stringify(ids)); } catch (e) { /* 무시 */ }
    if (!added) return;
    const P = L.player;
    if (P) for (let i = P.queue.length - 1; i >= 0; i--) if (L.blocked.has(P.queue[i])) P.removeAt(i);
    const same = L.tracks === L.featured;
    if (L.featured) L.featured = unblocked(L.featured);
    L.tracks = same ? L.featured : unblocked(L.tracks);
    ids.forEach((id) => { delete L.byId[id]; });
  }
  L.loadBlocks = function () {
    if (blocksRun) return blocksRun;
    if (Date.now() - blocksAt < 300000) return Promise.resolve();
    const get = (u) => {
      const c = new AbortController(); const t = setTimeout(() => c.abort(), 6000);
      return fetch(u, { signal: c.signal, cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then((j) => [].concat(j.hidden || [], j.removed || [])).finally(() => clearTimeout(t));
    };
    blocksRun = get(L.REPORT_API + '/music/blocks').then(setBlocked)
      .catch(() => get('data/takedowns.json').then((ids) => setBlocked([...new Set([...L.blocked, ...ids])])))
      .catch(() => {}).then(() => { blocksAt = Date.now(); blocksRun = null; });
    return blocksRun;
  };
  /* 서버가 느려도 화면을 2초 넘게 붙잡지 않는다. 늦게 온 목록은 setBlocked 가 그때 반영한다. */
  const blocksSoon = () => Promise.race([L.loadBlocks(), new Promise((res) => setTimeout(res, 2000))]);

  function adopt(data) {
    if (!data || !data.tracks) return;
    L.meta = data.meta || L.meta;
    L.tracks = unblocked(data.tracks);
    if (L.meta && L.meta.total) L.meta.total -= data.tracks.length - L.tracks.length;
    L.byId = {};
    L.tracks.forEach((t) => (L.byId[t.id] = t));
    L.ready = true;
    window.dispatchEvent(new CustomEvent('lm:data', { detail: { full: true } }));
  }

  L.loadFeatured = async function () {
    if (L._featuredPromise) return L._featuredPromise;
    L._featuredPromise = (async () => {
    try {
      /* 표지 그림 풀(작음)을 같이 받는다 — 늦어도 3초까지만 기다린다 */
      await Promise.all([blocksSoon(), Promise.race([L.loadCoverPool(), new Promise((res) => setTimeout(res, 3000))])]);
      const ctl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), 12000) : 0;
      const r = await fetch('data/featured.json?v=' + (L.cacheKey || '1'), ctl ? { signal: ctl.signal } : undefined);
      clearTimeout(timer);
      if (!r.ok) throw new Error('featured ' + r.status);
      const d = await r.json();
      try { const at = (d.meta && (d.meta.updated_at || d.meta.generated_at || d.meta.built_at)) || ''; if (at) localStorage.setItem('lm.lastData', at); } catch (_) { /* ignore */ }
      L.featured = unblocked(d.tracks || []);
      if (!L.ready) {
        L.meta = d.meta || {};
        L.tracks = L.featured;
        L.byId = {};
        L.tracks.forEach((t) => (L.byId[t.id] = t));
        window.dispatchEvent(new CustomEvent('lm:data', { detail: { full: false } }));
      }
      return L.featured;
    } catch (e) { return []; }
    })();
    return L._featuredPromise;
  };
  L.loadAll = async function () {
    if (L._allPromise) { await L._allPromise; return L.tracks; }
    L._allPromise = (async () => {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch('data/playable_catalog.json.gz?v=' + (L.cacheKey || '1'), { signal: ctl.signal });
      clearTimeout(timer);
      const data = await gunzip(r);
      await blocksSoon();
      adopt(data);
      return L.tracks;
    } catch (e) {
      L.lastError = 'catalog: ' + (e && e.message);
      console.warn('full catalog failed', e);
      if (!L.ready) await L.loadFeatured();
      return L.tracks;
    }
    })();
    await L._allPromise;
    return L.tracks;
  };

  /* ---------------- 곡 분석 메타데이터 (data/analysis.json.gz) ----------------
     장르·국가·언어·보컬·BPM(템포)·음색·악기·무드·키워드 — 취향(👍/👎) 가중치의 축이다. */
  L.analysis = L.analysis || {};
  L.analysisReady = false;
  L.loadAnalysis = function () {
    if (L._analysisPromise) return L._analysisPromise;
    L._analysisPromise = (async () => {
      try {
        const r = await fetch('data/analysis.json.gz?v=' + (L.cacheKey || '1'));
        if (!r.ok) throw new Error('analysis ' + r.status);
        const ds = new DecompressionStream('gzip');
        const j = await new Response(r.body.pipeThrough(ds)).json();
        L.analysis = j.tracks || {};
      } catch (e) {
        try { L.analysis = (await (await fetch('data/analysis.json?v=1')).json()).tracks || {}; }
        catch (e2) { L.analysis = L.analysis || {}; }
      }
      L.analysisReady = true;
      try { window.dispatchEvent(new CustomEvent('lm:analysis')); } catch (e) { /* 무시 */ }
      return L.analysis;
    })();
    return L._analysisPromise;
  };

  /* ---------------- 렛츠아트 피드 (ESSENTIAL 배경) ---------------- */
  const ART_BASE = 'https://pyw31337.github.io/art/data/v2/lists/';
  L.art = { lists: {}, loaded: false };
  const ART_PICK = {
    'highlights': 'special/highlights', 'night': 'theme/night', 'calm': 'theme/m-calm',
    'dreamy': 'theme/m-dreamy', 'solitude': 'theme/m-solitude', 'warm': 'theme/m-warm',
    'rain': 'theme/w-rain', 'spring': 'theme/spring', 'sea': 'theme/p-sea', 'music': 'theme/m-music',
    // Pexels 배경화면 테마(렛츠아트 wp-*) — 액자 '배경' 테마에서 고른다
    'wallpapers': 'theme/wp-all', 'wp_dark': 'theme/wp-dark', 'wp_space': 'theme/wp-space',
    'wp_nature': 'theme/wp-nature', 'wp_ocean': 'theme/wp-ocean', 'wp_sky': 'theme/wp-sky',
    'wp_flowers': 'theme/wp-flowers', 'wp_city': 'theme/wp-city', 'wp_minimal': 'theme/wp-minimal',
    'wp_pastel': 'theme/wp-pastel', 'wp_winter': 'theme/wp-winter',
  };
  L.loadArt = async function () {
    if (L.art.loaded) return L.art;
    // 렛츠아트 배경화면 목록은 경량 항목(i·t·a·th·r·wp·wt·wo) — 화면이 쓰는 m·im·y 를 채운다(2026-12-21 샤딩).
    const normArtItem = (k, x) => {
      if (!x) return x;
      const y = Object.assign({}, x);
      if (y.wp || k === 'wallpapers' || k.startsWith('wp_')) {
        if (!y.m) y.m = 'Pexels';
        if (y.y == null) y.y = '';
        if (!y.im && y.th) y.im = String(y.th).replace(/([?&])w=\d+/, '$1w=2400');
      }
      return y;
    };
    L._normArtItem = normArtItem;
    let local = null;
    try { local = await (await fetch('data/art_feed.json?v=' + (L.cacheKey || '1'))).json(); } catch (e) { /* 캐시 없음 */ }
    if (local && local.lists) {
      const ls = {};
      for (const k of Object.keys(local.lists)) ls[k] = (local.lists[k] || []).map((x) => normArtItem(k, x));
      L.art.lists = ls; L.art.source = local.source;
    }
    L.art.loaded = true;
    // 온라인일 때 렛츠아트 최신 피드로 조용히 갱신한다 (화면을 기다리게 하지 않음)
    const keys = Object.keys(ART_PICK);
    const refresh = () => keys.forEach(async (k) => {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 5000);
        const r = await fetch(ART_BASE + ART_PICK[k] + '.json', { cache: 'no-cache', signal: ctl.signal });
        clearTimeout(timer);
        if (!r.ok) return;
        const d = await r.json();
        if (d && d.items && d.items.length) {
          L.art.lists[k] = d.items.slice(0, 80).map((x) => normArtItem(k, x));
          window.dispatchEvent(new CustomEvent('lm:art', { detail: k }));
        }
      } catch (e) { /* CORS·오프라인 → 캐시 유지 */ }
    });
    /* 배경 그림 목록(합 1MB 내외)은 첫 화면 뒤 유휴 시간에 받는다 */
    if ('requestIdleCallback' in window) requestIdleCallback(refresh, { timeout: 5000 });
    else setTimeout(refresh, 2000);
    return L.art;
  };
  window.addEventListener('error', (e) => { L.lastError = L.lastError || ('js: ' + e.message); });
  window.addEventListener('unhandledrejection', (e) => { L.lastError = L.lastError || ('promise: ' + (e.reason && e.reason.message)); });

  /* 그림 한 장을 고른다 — 렛츠아트 피드의 이미지 주소가 바뀌었으면 다음 후보로 넘어간다 */
  /* 그림 한 장을 고른다 — 주소가 바뀌었으면 다음 후보로 넘어가고, 해상도가 낮은 그림(가로 minW 미만)은
     더 큰 후보가 있으면 건너뛴다. 끝까지 큰 것이 없으면 가장 큰 것을 쓴다. */
  L.pickImage = function (cands, minW) {
    const need = minW || 0;
    return new Promise((resolve) => {
      let i = 0, best = null, bestW = 0;
      const next = () => {
        if (i >= cands.length) return resolve(best);
        const url = cands[i++];
        if (!url) return next();
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          const w = img.naturalWidth || 0;
          if (!need || w >= need) return resolve(url);
          if (w > bestW) { best = url; bestW = w; }
          next();
        };
        img.onerror = next;
        img.src = url;
      };
      next();
    });
  };
  /* 배경 그림용 고해상도 주소 — 기관 CDN 이 제공하는 큰 크기로 바꾼다 */
  L.hiresUrl = function (u) {
    if (!u) return u;
    try {
      if (/artic\.edu\/iiif\//.test(u)) return u.replace(/\/full\/\d*,?\d*\//, '/full/2400,/');
      if (/openaccess-cdn\.clevelandart\.org/.test(u)) return u.replace(/_web\.jpg$/, '_print.jpg');
      if (/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\//.test(u)) return u.replace(/\/(\d+)px-([^/]+)$/, '/2400px-$2');
      if (/images\.unsplash\.com/.test(u)) return u.replace(/([?&])w=\d+/, '$1w=2400').replace(/([?&])q=\d+/, '$1q=85');
      if (/images\.pexels\.com/.test(u)) {
        let v = u.replace(/([?&])w=\d+/, '$1w=2400');
        if (!/[?&]w=/.test(v)) v += (v.includes('?') ? '&' : '?') + 'auto=compress&cs=tinysrgb&w=2400';
        return v;
      }
    } catch (e) { /* 원래 주소 사용 */ }
    return u;
  };
  L.artUrls = function (art, hires) {
    if (!art) return [];
    const urls = [art.im, art.th];
    // 렛츠아트가 R2에 올린 원본이 사라진 경우가 있어 위키미디어·오픈액세스 주소를 먼저 시도한다
    const out = urls.filter(Boolean).sort((a, b) => {
      const good = (u) => (/upload\.wikimedia\.org|openaccess-cdn|artic\.edu|images\.metmuseum/.test(u) ? 0 : 1);
      return good(a) - good(b);
    });
    if (!hires) return out;
    const up = out.map(L.hiresUrl);
    return Array.from(new Set(up.concat(out)));
  };
  L.artTile = function (t, seed = 0) {
    const lists = L.art.lists || {};
    const moodMap = { '밤': 'night', '새벽': 'solitude', '집중': 'calm', '저녁': 'warm', '산책': 'spring', '주말 아침': 'spring' };
    let pool = null;
    for (const m of (t && t.moods) || []) { if (lists[moodMap[m]]) { pool = lists[moodMap[m]]; break; } }
    if (!pool) pool = lists.highlights || lists.calm || [];
    if (!pool.length) return null;
    return pool[seed % pool.length];
  };

  /* ---------------- 나만의 플레이리스트 (localStorage) ---------------- */
  const KEY = 'letsmusic.queue.v2';
  L.store = {
    read() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } },
    write(ids) { try { localStorage.setItem(KEY, JSON.stringify(ids.slice(0, 200))); } catch (e) { /* private mode */ } },
    add(id) { const q = this.read(); if (!q.includes(id)) q.push(id); this.write(q); return q; },
    remove(id) { const q = this.read().filter((x) => x !== id); this.write(q); return q; },
    has(id) { return this.read().includes(id); },
    clear() { this.write([]); },
  };

  /* ---------------- 로컬 멀티 플레이리스트 (비로그인 포함 모든 화면 공용, L.store와 동기화) ---------------- */
  const LPL_KEY = 'letsmusic.localPlaylists.v1';
  const LPL_DEFAULT_ID = 'local:default';
  function _readLocalPls() {
    let arr = [];
    try { arr = JSON.parse(localStorage.getItem(LPL_KEY) || '[]'); } catch (e) { arr = []; }
    if (!Array.isArray(arr)) arr = [];
    const legacy = L.store.read();
    let def = arr.find((p) => p && p.id === LPL_DEFAULT_ID);
    if (!def && legacy.length) {
      def = { id: LPL_DEFAULT_ID, name: '내 보관함', items: legacy.slice(0, 500), createdAt: Date.now(), updatedAt: Date.now() };
      arr.unshift(def);
      try { localStorage.setItem(LPL_KEY, JSON.stringify(arr)); } catch (e) { /* 무시 */ }
    } else if (def && legacy.length) {
      // L.store에 새로 추가된 곡이 있으면 기본 보관함에 합친다
      let changed = false;
      for (const id of legacy) { if (!def.items.includes(id)) { def.items.push(id); changed = true; } }
      if (changed) { def.updatedAt = Date.now(); try { localStorage.setItem(LPL_KEY, JSON.stringify(arr)); } catch (e) { /* 무시 */ } }
    }
    return arr;
  }
  function _writeLocalPls(arr) {
    try { localStorage.setItem(LPL_KEY, JSON.stringify(arr)); } catch (e) { /* private mode */ }
    const def = arr.find((p) => p && p.id === LPL_DEFAULT_ID);
    if (def) L.store.write(def.items || []);
    document.dispatchEvent(new CustomEvent('lets:local-playlists'));
  }
  L.localPl = {
    list() { return _readLocalPls(); },
    get(id) { return _readLocalPls().find((p) => p.id === id) || null; },
    create(name, items = []) {
      const arr = _readLocalPls();
      const pl = {
        id: 'local:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: String(name || '새 플레이리스트').trim().slice(0, 60) || '새 플레이리스트',
        items: Array.from(new Set((items || []).filter(Boolean))).slice(0, 500),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      arr.unshift(pl);
      _writeLocalPls(arr);
      return pl;
    },
    rename(id, name) {
      const arr = _readLocalPls();
      const pl = arr.find((p) => p.id === id);
      if (!pl) return null;
      pl.name = String(name || '').trim().slice(0, 60) || pl.name;
      pl.updatedAt = Date.now();
      _writeLocalPls(arr);
      return pl;
    },
    remove(id) {
      const arr = _readLocalPls().filter((p) => p.id !== id);
      if (id === LPL_DEFAULT_ID) L.store.clear();
      _writeLocalPls(arr);
    },
    addTrack(id, trackId) {
      if (!trackId) return false;
      const arr = _readLocalPls();
      const pl = arr.find((p) => p.id === id);
      if (!pl || pl.items.includes(trackId) || pl.items.length >= 500) return false;
      pl.items.push(trackId);
      pl.updatedAt = Date.now();
      _writeLocalPls(arr);
      return true;
    },
    removeTrack(id, trackId) {
      const arr = _readLocalPls();
      const pl = arr.find((p) => p.id === id);
      if (!pl) return false;
      const prev = pl.items.length;
      pl.items = pl.items.filter((x) => x !== trackId);
      if (pl.items.length === prev) return false;
      pl.updatedAt = Date.now();
      _writeLocalPls(arr);
      return true;
    },
    setItems(id, items) {
      const arr = _readLocalPls();
      const pl = arr.find((p) => p.id === id);
      if (!pl) return false;
      pl.items = Array.from(new Set((items || []).filter(Boolean))).slice(0, 500);
      pl.updatedAt = Date.now();
      _writeLocalPls(arr);
      return true;
    },
    moveItem(id, from, to) {
      const arr = _readLocalPls();
      const pl = arr.find((p) => p.id === id);
      if (!pl || from === to || from < 0 || to < 0 || from >= pl.items.length || to >= pl.items.length) return false;
      const [x] = pl.items.splice(from, 1);
      pl.items.splice(to, 0, x);
      pl.updatedAt = Date.now();
      _writeLocalPls(arr);
      return true;
    },
  };

  /* ---------------- 시각화 (파형 7종 + 취향 저장) ---------------- */
  const VIZ_KEY = 'letsmusic.vizStyle';
  const VIZ_STYLES = [
    { id: 'bars',   name: '클래식 바',     desc: '둥근 막대로 그리는 주파수 스펙트럼' },
    { id: 'mirror', name: '대칭 스펙트럼', desc: '가운데 축 위아래로 비추는 스펙트럼' },
    { id: 'wave',   name: '리본 파형',     desc: '부드럽게 흐르는 사인 리본' },
    { id: 'line',   name: '웜 라인',       desc: '가는 한 줄의 미니멀 웨이브' },
    { id: 'dots',   name: '도트 펄스',     desc: '점 격자가 숨쉬듯 밝아지는 파형' },
    { id: 'arc',    name: '아크 리플',     desc: '수면처럼 겹겹이 번지는 호' },
    { id: 'orbit',  name: '오비트',        desc: '저음에 맞춰 궤도를 도는 점' },
    { id: 'none',   name: '없음',          desc: '파형을 그리지 않습니다' },
  ];
  const VIZ_IDS = VIZ_STYLES.map((s) => s.id);
  L.vizStyles = VIZ_STYLES;

  /* 색 문자열(#rgb·#rrggbb·rgb())에 투명도를 입힌다 */
  function hexA(color, a) {
    const c = String(color || '#2F5E5F').trim();
    if (c.charAt(0) === '#') {
      let h = c.slice(1);
      if (h.length === 3) h = h.split('').map((x) => x + x).join('');
      const n = parseInt(h.slice(0, 6), 16);
      if (isFinite(n)) return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    }
    const m = c.match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/);
    return m ? `rgba(${m[1]},${m[2]},${m[3]},${a})` : c;
  }

  /* 파형 취향 — 모든 화면이 같은 키를 읽고 쓴다 */
  L.vizStore = {
    get() {
      try { const v = localStorage.getItem(VIZ_KEY); return VIZ_IDS.indexOf(v) >= 0 ? v : 'bars'; } catch (e) { return 'bars'; }
    },
    set(id) {
      if (VIZ_IDS.indexOf(id) < 0) return;
      try { localStorage.setItem(VIZ_KEY, id); } catch (e) { /* 사생활 보호 모드 */ }
      document.dispatchEvent(new CustomEvent('lm:vizstyle', { detail: { style: id } }));
    },
  };
  window.addEventListener('storage', (e) => {
    if (e.key === VIZ_KEY && VIZ_IDS.indexOf(e.newValue) >= 0) {
      document.dispatchEvent(new CustomEvent('lm:vizstyle', { detail: { style: e.newValue } }));
    }
  });

  class Visualizer {
    constructor(canvas, opts = {}) {
      this.c = canvas; this.ctx = canvas.getContext('2d');
      this.bars = opts.bars || 64;
      this.style = VIZ_IDS.indexOf(opts.style) >= 0 ? opts.style : L.vizStore.get();
      this.color = opts.color || '#2F5E5F';
      this.levels = new Float32Array(this.bars);
      this.analyser = null; this.playing = false; this.t = 0; this.seed = Math.random() * 100;
      this._fade = 1;
      this.resize();
      this.dead = false;
      this._ac = (typeof AbortController === 'function') ? new AbortController() : null;
      const sig = this._ac ? { signal: this._ac.signal } : undefined;
      window.addEventListener('resize', () => { if (!this.dead) this.resize(); }, sig);
      document.addEventListener('lm:vizstyle', (e) => {
        const id = e.detail && e.detail.style;
        if (id && id !== this.style) this.setStyle(id);
      }, sig);
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }
    dispose() {
      this.dead = true;
      if (this._ac) { try { this._ac.abort(); } catch (e) { /* 무시 */ } }
    }
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = this.c.getBoundingClientRect();
      if (!r.width) return;
      this.c.width = Math.max(1, Math.round(r.width * dpr));
      this.c.height = Math.max(1, Math.round(r.height * dpr));
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.w = r.width; this.h = r.height;
    }
    attach(a) { this.analyser = a; }
    setPlaying(p) { this.playing = p; }
    setColor(c) { this.color = c; }
    setStyle(id) {
      if (VIZ_IDS.indexOf(id) < 0 || id === this.style) return;
      this.style = id; this._fade = 0;
    }
    /* 투명도 — 스타일을 바꾸면 살짝 흐려졌다가 떠오른다 */
    _a(v) { this.ctx.globalAlpha = Math.max(0, Math.min(1, v * this._alpha)); }
    /* 점들을 잇는 부드러운 곡선. move=true면 새 경로를 연다 */
    _smooth(ctx, pts, move) {
      const n = pts.length;
      if (n < 2) return;
      if (move) ctx.moveTo(pts[0][0], pts[0][1]); else ctx.lineTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < n - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      ctx.quadraticCurveTo(pts[n - 2][0], pts[n - 2][1], pts[n - 1][0], pts[n - 1][1]);
    }
    synthetic(i, t) {
      const n = this.bars, x = i / n;
      const env = Math.pow(Math.sin(Math.PI * x), 0.62);
      const slow = 0.55 + 0.45 * Math.sin(t * 0.72 + this.seed);
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(t * 2.7 + i * 0.37), 3);
      const grain = 0.5 + 0.5 * Math.sin(t * (6.4 + (i % 7)) + i * 1.9 + this.seed);
      const bass = Math.exp(-Math.pow((x - 0.1) / 0.14, 2));
      const treble = Math.exp(-Math.pow((x - 0.92) / 0.18, 2)) * 0.28;
      const shape = 0.5 + 0.5 * Math.sin(t * 0.85 + i * 0.57 + this.seed) * Math.cos(i * 0.23 + this.seed);
      const v = env * (0.3 + 0.26 * slow) + shape * 0.44 + pulse * 0.26 + grain * 0.14 + bass * 0.42 + treble;
      return Math.min(1, v * (this.playing ? 1 : 0.68) + 0.04);
    }
    sample() {
      if (!this.analyser || !this.playing) return null;
      const buf = new Uint8Array(this.analyser.frequencyBinCount);
      this.analyser.getByteFrequencyData(buf);
      let any = false;
      const data = new Float32Array(this.bars);
      for (let i = 0; i < this.bars; i++) {
        const p = Math.pow(i / this.bars, 1.35) * (buf.length * 0.5);
        const raw = buf[Math.min(buf.length - 1, Math.round(p))] / 255;
        if (raw > 0.02) any = true;
        data[i] = Math.min(1, Math.pow(Math.max(0, (raw - 0.2) / 0.8) * (1 - 0.3 * i / this.bars), 0.85));
      }
      if (any) { this._zero = 0; return data; }
      // 분석기가 계속 0을 내면(교차 출처 등) 절차적 파형으로 바꾼다
      this._zero = (this._zero || 0) + 1;
      if (this._zero > 150) this.analyser = null;
      return null;
    }
    loop(ts) {
      if (this.dead || !this.c.isConnected) { this.dispose(); return; }
      const dt = Math.min(0.05, (ts - (this._last || ts)) / 1000);
      this._last = ts;
      this.t += dt * (this.playing ? 1 : 0.22);
      const ctx = this.ctx, w = this.w, h = this.h;
      if (!ctx || !w || !h) { requestAnimationFrame(this.loop); return; }
      ctx.clearRect(0, 0, w, h);
      const data = this.sample();
      for (let i = 0; i < this.bars; i++) {
        const v = data ? data[i] : this.synthetic(i, this.t);
        this.levels[i] += (v - this.levels[i]) * (this.playing ? 0.34 : 0.16);
      }
      if (this._fade < 1) this._fade = Math.min(1, this._fade + dt * 3.4);
      this._alpha = 0.3 + 0.7 * this._fade;
      const fn = this['draw_' + this.style] || this.draw_bars;
      ctx.save();
      fn.call(this, ctx, w, h);
      ctx.restore();
      ctx.globalAlpha = 1;
      requestAnimationFrame(this.loop);
    }
    /* 8. 없음 — 아무것도 그리지 않는다 */
    draw_none() {}
    /* 1. 클래식 바 — 가운데를 축으로 둥근 막대 */
    draw_bars(ctx, w, h) {
      const n = this.bars;
      const gap = Math.max(1, (w / n) * 0.28), bw = Math.max(1.5, (w - gap * (n - 1)) / n);
      ctx.fillStyle = this.color;
      for (let i = 0; i < n; i++) {
        const lv = Math.max(0.035, this.levels[i]);
        const bh = Math.max(2, Math.pow(lv, 0.92) * h * 0.9);
        const x = i * (bw + gap), y = (h - bh) / 2, r = Math.min(bw / 2, 4);
        this._a(0.34 + 0.66 * Math.min(1, lv * 1.35));
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, bw, bh, r); else ctx.rect(x, y, bw, bh);
        ctx.fill();
      }
    }
    /* 2. 대칭 스펙트럼 — 지평선 위로 솟고 아래로 비친다 */
    draw_mirror(ctx, w, h) {
      const n = this.bars, mid = h / 2;
      const gap = Math.max(1, (w / n) * 0.22), bw = Math.max(1.5, (w - gap * (n - 1)) / n);
      const up = ctx.createLinearGradient(0, 0, 0, mid);
      up.addColorStop(0, hexA(this.color, 0.08)); up.addColorStop(1, hexA(this.color, 0.95));
      const dn = ctx.createLinearGradient(0, mid, 0, h);
      dn.addColorStop(0, hexA(this.color, 0.42)); dn.addColorStop(1, hexA(this.color, 0));
      this._a(1);
      for (let i = 0; i < n; i++) {
        const lv = Math.max(0.04, this.levels[i]);
        const bh = Math.max(1.5, Math.pow(lv, 1.02) * mid * 0.94);
        const x = i * (bw + gap);
        ctx.fillStyle = up; ctx.fillRect(x, mid - bh, bw, bh);
        ctx.fillStyle = dn; ctx.fillRect(x, mid, bw, bh * 0.68);
      }
      ctx.fillStyle = hexA(this.color, 0.28);
      ctx.fillRect(0, mid - 0.5, w, 1);
    }
    /* 3. 리본 파형 — 위아래로 부푸는 띠 */
    draw_wave(ctx, w, h) {
      const n = this.bars, mid = h / 2, step = w / Math.max(1, n - 1);
      const up = [], dn = [];
      for (let i = 0; i < n; i++) {
        const a = Math.pow(Math.max(0.02, this.levels[i]), 1.12);
        up.push([i * step, mid - a * h * 0.36]);
        dn.push([i * step, mid + a * h * 0.42]);
      }
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, hexA(this.color, 0.05));
      g.addColorStop(0.5, hexA(this.color, 0.46));
      g.addColorStop(1, hexA(this.color, 0.05));
      this._a(1);
      ctx.beginPath();
      this._smooth(ctx, up, true);
      this._smooth(ctx, dn.slice().reverse(), false);
      ctx.closePath();
      ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); this._smooth(ctx, up, true);
      ctx.strokeStyle = hexA(this.color, 0.9); ctx.lineWidth = 1.4; ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.beginPath(); this._smooth(ctx, dn, true);
      ctx.strokeStyle = hexA(this.color, 0.34); ctx.lineWidth = 1;
      ctx.stroke();
    }
    /* 4. 웜 라인 — 가는 한 줄기 */
    draw_line(ctx, w, h) {
      const n = this.bars, mid = h / 2, step = w / Math.max(1, n - 1);
      const pts = [], echo = [];
      for (let i = 0; i < n; i++) {
        const a = Math.max(0.015, this.levels[i]);
        pts.push([i * step, mid - a * h * 0.36]);
        echo.push([i * step, mid + a * h * 0.16]);
      }
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); this._smooth(ctx, echo, true);
      ctx.strokeStyle = hexA(this.color, 0.18); ctx.lineWidth = 1; ctx.stroke();
      this._a(1);
      ctx.shadowColor = hexA(this.color, 0.35); ctx.shadowBlur = 9;
      ctx.beginPath(); this._smooth(ctx, pts, true);
      ctx.strokeStyle = hexA(this.color, 0.92); ctx.lineWidth = 1.8; ctx.stroke();
      ctx.shadowBlur = 0;
      const last = pts[pts.length - 1], first = pts[0];
      ctx.fillStyle = hexA(this.color, 0.9);
      [first, last].forEach((p) => { ctx.beginPath(); ctx.arc(p[0], p[1], 1.8, 0, Math.PI * 2); ctx.fill(); });
    }
    /* 5. 도트 펄스 — 점 격자 */
    draw_dots(ctx, w, h) {
      const n = this.bars;
      const cols = Math.max(10, Math.min(n, Math.floor(w / 13)));
      const rows = h < 70 ? 3 : 4;
      const cw = w / cols, ch = h / rows;
      ctx.fillStyle = this.color;
      for (let i = 0; i < cols; i++) {
        const lv = Math.max(0.02, this.levels[Math.min(n - 1, Math.round((i / Math.max(1, cols - 1)) * (n - 1)))]);
        for (let r = 0; r < rows; r++) {
          const mid = (rows - 1) / 2;
          const spread = (r - mid) * lv * ch * 0.3;
          const sway = Math.sin(this.t * 1.5 + i * 0.42 + r * 0.9 + this.seed) * ch * 0.06;
          const x = cw * (i + 0.5);
          const y = ch * (r + 0.5) + spread + sway;
          const rr = 1 + lv * (3.6 - Math.abs(r - mid) * 0.7);
          this._a(0.12 + 0.85 * lv * (1 - Math.abs(r - mid) * 0.18));
          ctx.beginPath(); ctx.arc(x, y, Math.max(0.7, rr), 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    /* 6. 아크 리플 — 바닥에서 겹겹이 번지는 호 */
    draw_arc(ctx, w, h) {
      const n = this.bars, K = 5;
      const ratio = w / Math.max(1, h);
      // 넓고 낮은 캔버스에서는 호가 거의 직선이 되므로 물결을 여러 개 놓는다
      const centers = ratio > 20 ? [0.2, 0.5, 0.8] : (ratio > 12 ? [0.3, 0.7] : [0.5]);
      const maxR = centers.length > 1 ? Math.min(w * 0.42, h * 3.6) : Math.min(w * 0.62, h * 6.5);
      const cy = h * 0.98;
      for (let c = 0; c < centers.length; c++) {
        const cx = w * centers[c];
        const gain = centers.length === 3 && c !== 1 ? 0.6 : 1;
        for (let k = 0; k < K; k++) {
          const band = this.levels[Math.min(n - 1, Math.round(((c / centers.length) * 0.5 + (k / K) * 0.5) * n))];
          const spread = (k + 1) / K;
          const rx = maxR * spread * (0.86 + 0.14 * band);
          const ry = Math.min(h * 0.86, rx * 0.5) * (0.8 + 0.3 * band);
          this._a((0.1 + 0.55 * (1 - spread * 0.7) * (0.35 + band)) * gain);
          ctx.strokeStyle = this.color;
          ctx.lineWidth = 1 + (1 - spread) * 1.8;
          ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, Math.PI, Math.PI * 2); ctx.stroke();
        }
        const bass = this.levels[Math.min(n - 1, Math.round((c / centers.length) * n))];
        this._a((0.25 + 0.6 * bass) * gain);
        ctx.fillStyle = this.color;
        ctx.beginPath(); ctx.arc(cx, cy - 2, 1.6 + bass * 2.4, 0, Math.PI * 2); ctx.fill();
      }
    }
    /* 7. 오비트 — 궤도를 도는 점들 */
    draw_orbit(ctx, w, h) {
      const n = this.bars;
      let bass = 0, treble = 0, c = 0;
      for (let i = 0; i < n; i++) { const lv = this.levels[i]; if (i < n * 0.25) bass += lv; else if (i > n * 0.65) { treble += lv; c++; } }
      bass /= Math.max(1, n * 0.25); treble /= Math.max(1, c);
      const cx = w / 2, cy = h / 2;
      const rx = w * (0.26 + 0.1 * bass), ry = h * (0.28 + 0.2 * bass);
      ctx.strokeStyle = hexA(this.color, 0.14); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = hexA(this.color, 0.08);
      ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(1, rx * 0.62), Math.max(1, ry * 0.62), 0, 0, Math.PI * 2); ctx.stroke();
      const count = 16;
      for (let i = 0; i < count; i++) {
        const lv = this.levels[Math.min(n - 1, Math.round((i / count) * n))];
        const ang = this.t * (0.35 + 0.5 * bass) + (i / count) * Math.PI * 2;
        const wob = 1 + 0.08 * Math.sin(this.t * 1.3 + i * 1.7);
        const x = cx + Math.cos(ang) * rx * wob, y = cy + Math.sin(ang) * ry * wob;
        this._a(0.18 + 0.8 * lv);
        ctx.fillStyle = this.color;
        ctx.beginPath(); ctx.arc(x, y, 1 + lv * (2.2 + treble * 1.6), 0, Math.PI * 2); ctx.fill();
      }
      this._a(0.3 + 0.6 * bass);
      ctx.beginPath(); ctx.arc(cx, cy, 1.4 + bass * 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  L.Visualizer = Visualizer;

  /* 파형 아이콘 — 스타일을 한눈에 알아보는 작은 그림 */
  const VIZ_ICON = {
    bars: '<path d="M4 12.5V6M8 15V4M12 16V3M16 13.5V5M20 12V7"/>',
    mirror: '<path d="M2 9h20"/><path d="M5 9V5M9 9V2.5M13 9V6M17 9V3.5M21 9V7"/><path d="M5 9v2.5M9 9v4.5M13 9v2M17 9v3.5M21 9v1.5"/>',
    wave: '<path d="M2 9c2-5 4-5 6 0s4 5 6 0 4-5.6 8-1.6"/>',
    line: '<path d="M2 10.8c3-.4 4-3.4 6.6-3.4s4 5.4 6.6 5.4 2.8-2.6 6.8-2.6"/>',
    dots: '<circle cx="4" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="8" cy="9" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="6.5" r="1.7" fill="currentColor" stroke="none"/><circle cx="16" cy="9.6" r="1.5" fill="currentColor" stroke="none"/><circle cx="20" cy="12.4" r="1.3" fill="currentColor" stroke="none"/>',
    arc: '<path d="M2 16c2.6-9 17.4-9 20 0"/><path d="M5.6 16c1.8-5.6 11-5.6 12.8 0"/><path d="M9.2 16c1-2.6 4.6-2.6 5.6 0"/>',
    none: '<circle cx="12" cy="9" r="6.5"/><path d="M7.4 13.6l9.2-9.2"/>',
    orbit: '<ellipse cx="12" cy="9" rx="9" ry="4.4"/><ellipse cx="12" cy="9" rx="5" ry="2.5"/><circle cx="21" cy="9" r="1.7" fill="currentColor" stroke="none"/>',
  };

  L.vizIcon = VIZ_ICON;

  /* 팝업이 브라우저 화면 밖으로 나가지 않게 — 열린 뒤 위치를 재서 가로·세로로 밀어 넣는다(320px 포함) */
  L.keepInView = function (pop, pad = 8) {
    if (!pop) return;
    pop.style.transform = ''; pop.style.maxWidth = 'calc(100vw - ' + (pad * 2) + 'px)';
    const fit = () => {
      const r = pop.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = window.innerHeight;
      let dx = 0, dy = 0;
      if (r.right > vw - pad) dx = vw - pad - r.right;
      if (r.left + dx < pad) dx = pad - r.left;
      if (r.top < pad) dy = pad - r.top; else if (r.bottom > vh - pad) dy = vh - pad - r.bottom;
      if (dx || dy) pop.style.transform = 'translate(' + Math.round(dx) + 'px,' + Math.round(dy) + 'px)';
    };
    fit(); requestAnimationFrame(fit);
  };

  /* 파형 취향 선택 — 어느 화면에나 같은 칩 줄을 붙인다 */
  L.vizPicker = function (el, opts = {}) {
    if (!el) return null;
    const label = opts.label === undefined ? '파형' : opts.label;
    el.classList.add('vizpick');
    if (opts.className) el.classList.add(opts.className);
    /* 상시 펼친 7칩 대신, 지금 파형 아이콘 + 이름을 단 버튼 하나. 누르면 7종 패널이 열린다(렛츠아트 효과 버튼과 같은 방식). */
    el.innerHTML =
      `<button type="button" class="vz-toggle" aria-haspopup="true" aria-expanded="false" title="파형 스타일 바꾸기">
        <svg class="vz-ic" viewBox="0 0 24 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${VIZ_ICON[(L.vizStore.get() || '')] || VIZ_ICON[VIZ_STYLES[0].id] || ''}</svg>
        <span class="vz-lbl">${L.esc(label)}</span><span class="vz-now"></span><span class="vz-caret" aria-hidden="true">▾</span>
      </button>
      <div class="vz-menu" role="menu" aria-label="파형 스타일" hidden>` +
      VIZ_STYLES.map((s) => `<button type="button" class="vz-chip" role="menuitemradio" data-vz="${s.id}" aria-checked="false" aria-label="${L.esc(s.name)}" title="${L.esc(s.name)} · ${L.esc(s.desc)}">` +
        `<svg class="vz-ic" viewBox="0 0 24 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${VIZ_ICON[s.id] || ''}</svg>` +
        `<span class="vz-tx">${L.esc(s.name)}</span></button>`).join('') +
      '</div>';
    const toggle = el.querySelector('.vz-toggle');
    const menu = el.querySelector('.vz-menu');
    const cur = () => VIZ_STYLES.find((x) => x.id === L.vizStore.get()) || VIZ_STYLES[0];
    const paint = () => {
      const c = cur();
      el.querySelectorAll('[data-vz]').forEach((b) => {
        const on = b.dataset.vz === c.id;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      });
      const nm = el.querySelector('.vz-now');
      if (nm) nm.textContent = c.name;
      const ic = toggle && toggle.querySelector('.vz-ic');
      if (ic) ic.innerHTML = VIZ_ICON[c.id] || '';
    };
    const open = (on) => {
      menu.hidden = !on;
      el.classList.toggle('open', on);
      toggle.setAttribute('aria-expanded', String(on));
      if (on) L.keepInView(menu);
    };
    toggle.addEventListener('click', (e) => { e.stopPropagation(); open(menu.hidden); });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-vz]');
      if (!b) return;
      L.vizStore.set(b.dataset.vz);
      if (opts.onPick) opts.onPick(b.dataset.vz);
      open(false);
    });
    document.addEventListener('click', (e) => { if (!el.contains(e.target)) open(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
    document.addEventListener('lm:vizstyle', paint);
    paint();
    return el;
  };

  /* ---------------- 재생 엔진 ---------------- */
  class Player {
    constructor() {
      this.audio = new Audio();
      this.audio.preload = 'metadata';
      if (!/nocors/.test(location.search)) this.audio.crossOrigin = 'anonymous';
      this.audio.volume = 0.9;
      this.queue = []; this.index = -1; this.hist = []; try { this._shuffle = localStorage.getItem('lm_shuffle') === '1'; } catch (e) { this._shuffle = false; } try { const r = localStorage.getItem('lm_repeat'); this._repeat = (r === 'one' || r === 'off' || r === 'all') ? r : 'all'; } catch (e) { this._repeat = 'all'; } this.ctx = null; this.analyser = null;
      this.viz = []; this.mode = 'idle'; this.listeners = {};
      this._loading = false; this._failAttempts = 0;
      const a = this.audio;
      // 로딩 표시는 오디오 요소의 실제 이벤트로만 켜고 끈다 (타이머 흉내 없음):
      // 새 곡 로드·waiting/stalled에서 켜지고, playing·시간 흐름·일시정지·최종 실패에서 꺼진다.
      a.addEventListener('timeupdate', () => {
        this.emit('time', a.currentTime);
        this._tick(a);
        if (this._loading && a.currentTime > 0) this._setLoading(false); // 시간이 흐르면 실제 재생 시작
      });
      a.addEventListener('durationchange', () => this.emit('meta', a.duration));
      a.addEventListener('ended', () => {
        // 취침 타이머가 '이 곡이 끝나면'이면 다음 곡으로 넘어가지 않고 멈춘다
        if (this._sleep && this._sleep.mode === 'track') { this.setSleep(0); L.toast && L.toast('곡이 끝나 재생을 멈췄습니다'); this.emit('state', 'paused'); return; }
        if (this._repeat === 'one') {
          a.currentTime = 0;
          a.play().catch((e) => this._playErr(e, this.current));
          return;
        }
        if (this._repeat === 'off' && !this._shuffle && this.index >= this.queue.length - 1) {
          this.emit('state', 'paused');
          return;
        }
        this.next(true);
      });
      a.addEventListener('play', () => { this.viz.forEach((v) => v.setPlaying(true)); this._vinylSync(); this.emit('state', 'playing'); });
      a.addEventListener('playing', () => this._setLoading(false));
      a.addEventListener('waiting', () => { if (!a.paused) this._setLoading(true); });
      a.addEventListener('stalled', () => { if (!a.paused) this._setLoading(true); });
      a.addEventListener('pause', () => { this._saveResume(); this.viz.forEach((v) => v.setPlaying(false)); this._setLoading(false); this._vinylSync(); this.emit('state', 'paused'); });
      a.addEventListener('error', () => this._fail());
      if ('mediaSession' in navigator) {
        navigator.mediaSession.setActionHandler('play', () => this.toggle());
        navigator.mediaSession.setActionHandler('pause', () => this.toggle());
        navigator.mediaSession.setActionHandler('previoustrack', () => this.prev());
        navigator.mediaSession.setActionHandler('nexttrack', () => this.next());
      }
    }
    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); return this; }
    emit(ev, arg) { (this.listeners[ev] || []).forEach((f) => { try { f(arg); } catch (e) { console.warn(e); } }); }
    get current() { return this.queue[this.index] ? L.byId[this.queue[this.index]] : null; }
    get playing() { return !this.audio.paused && !this.audio.ended; }
    /* 재생 목록은 최대 500곡 — 넘치면 지금 곡 주변을 남기고 자른다 */
    setQueue(ids, at = 0) {
      let list = ids.slice(), i = Math.max(0, Math.min(at, ids.length - 1));
      if (list.length > L.MAX_Q) {
        const from = Math.max(0, Math.min(i - 20, list.length - L.MAX_Q));
        list = list.slice(from, from + L.MAX_Q); i -= from;
        L.toast && L.toast('재생 목록은 최대 ' + L.MAX_Q + '곡까지 담깁니다');
      }
      this.queue = list; this.index = i; this.hist = [];
    }
    add(id) {
      if (!L.byId[id] || this.queue.includes(id)) return false;
      if (this.queue.length >= L.MAX_Q) { L.toast && L.toast('재생 목록은 최대 ' + L.MAX_Q + '곡까지 담을 수 있습니다'); return false; }
      this.queue.push(id); if (this.index < 0) this.index = 0; this.emit('queue', this.queue); return true;
    }
    /* 여러 곡을 뒤에 붙인다(중복 제외, 500곡 한도) — 실제로 붙은 개수를 돌려준다 */
    addMany(ids) {
      let n = 0;
      for (const id of ids) { if (this.queue.length >= L.MAX_Q) break; if (L.byId[id] && !this.queue.includes(id)) { this.queue.push(id); n++; } }
      if (this.index < 0 && this.queue.length) this.index = 0;
      if (n) this.emit('queue', this.queue);
      return n;
    }
    /* 끌어서 순서 바꾸기 — 재생 중인 곡은 그대로 이어진다 */
    moveItem(from, to) {
      const n = this.queue.length;
      if (from === to || from < 0 || to < 0 || from >= n || to >= n) return false;
      const cur = this.queue[this.index];
      const [x] = this.queue.splice(from, 1); this.queue.splice(to, 0, x); this.hist = [];
      this.index = Math.max(0, this.queue.indexOf(cur));
      this._saveResume();   // 바꾼 순서를 새로고침 뒤에도 유지
      this.emit('queue', this.queue); return true;
    }
    /* 셔플 — 켜면 아직 안 들은 곡 중에서 무작위로 다음 곡을 고른다(한 바퀴 돌면 처음부터) */
    get shuffle() { return !!this._shuffle; }
    setShuffle(on) {
      this._shuffle = !!on; this.hist = [];
      try { localStorage.setItem('lm_shuffle', on ? '1' : '0'); } catch (e) { /* 무시 */ }
      this.emit('shuffle', this._shuffle);
    }
    /* 반복 모드: 'all'(전체 반복) · 'one'(한 곡 반복) · 'off'(반복 끄기) */
    get repeat() { return this._repeat || 'all'; }
    setRepeat(mode) {
      const m = (mode === 'one' || mode === 'off' || mode === 'all') ? mode : 'all';
      this._repeat = m;
      try { localStorage.setItem('lm_repeat', m); } catch (e) { /* 무시 */ }
      this.emit('repeat', m);
    }
    cycleRepeat() {
      const order = ['all', 'one', 'off'];
      const next = order[(order.indexOf(this.repeat) + 1) % order.length];
      this.setRepeat(next);
      return next;
    }
    _pickNext() {
      const n = this.queue.length; if (n < 2) return 0;
      this.hist = this.hist || [];
      if (this.hist[this.hist.length - 1] !== this.index) this.hist.push(this.index);
      const played = new Set(this.hist);
      let pool = []; for (let i = 0; i < n; i++) if (!played.has(i)) pool.push(i);
      if (!pool.length) { this.hist = [this.index]; for (let i = 0; i < n; i++) if (i !== this.index) pool.push(i); }
      return pool[Math.floor(Math.random() * pool.length)];
    }
    /* 재생 목록에서 곡 빼기 — 재생 중인 곡을 빼면 다음 곡으로 이어 재생한다 */
    removeAt(i) {
      if (i < 0 || i >= this.queue.length) return;
      const wasCur = i === this.index, wasPlaying = this.playing;
      this.queue.splice(i, 1); this.hist = [];
      if (!this.queue.length) { this.index = -1; try { this.audio.pause(); } catch (e) { /* 무시 */ } this.emit('queue', this.queue); this.emit('state', 'paused'); return; }
      if (i < this.index) this.index--; else if (wasCur) this.index = i % this.queue.length;
      this.emit('queue', this.queue);
      if (wasCur) { if (wasPlaying) this.play(this.queue[this.index]); else this.emit('track', this.current); }
    }
    /* 지금 곡만 남기고 비운다 */
    clearOthers() { this.hist = []; const c = this.queue[this.index]; this.queue = c ? [c] : []; this.index = c ? 0 : -1; this.emit('queue', this.queue); }
    get loading() { return this._loading; }
    _setLoading(on) { if (this._loading === on) return; this._loading = on; this.emit('loading', on); }
    // play() 거절 사유를 구분한다 — 버퍼링 중 일시정지·곡 교체로 play()가 중단되는
    // AbortError는 실패가 아니므로 조용히 넘기고, 자동재생 차단(NotAllowedError)만
    // 'blocked', 그 외(지원 불가 등)는 _fail의 대체 경로 재시도에 맡긴다.
    // 기존 코드는 모든 거절을 'blocked'·'error'로 토스트했기 때문에, 느리게 버퍼링되는
    // 곡에서 재생 버튼을 다시 누르면 실패 안내가 떴다.
    _playErr(e, t) {
      if (!e) return;
      if (e.name === 'AbortError') return;
      if (e.name === 'NotAllowedError') { this._setLoading(false); this.emit('blocked', t); return; }
      this._fail();
    }
    _fail() {
      const t = this.current;
      // 이미 다른 곡으로 넘어간 뒤에 도착한 낡은 오류는 무시한다.
      if (!t || this._loadedId !== t.id) return;
      const at = this.audio.currentTime;
      this._failAttempts = (this._failAttempts || 0) + 1;
      // 대체 경로가 남아 있으면 조용히 재시도한다 — 이 단계에서는 실패 토스트를 띄우지 않는다.
      // 1) 직접 서버(d1) 주소가 죽으면 archive.org 표준 주소로
      if (this._failAttempts <= 2 && t.streamAlt && this.audio.src !== t.streamAlt) {
        this._loadedId = t.id;
        this.audio.src = t.streamAlt;
        this.audio.currentTime = at || 0;
        this.audio.play().catch((e) => this._playErr(e, t));
        return;
      }
      // 교차 출처 분석기 문제로 실패하면 CORS 없이 재시도 (파형은 절차적)
      if (this._failAttempts <= 2 && this.audio.crossOrigin) {
        this.audio.removeAttribute('crossorigin');
        this.mode = 'synthetic-only';
        if (t.stream) {
          this._loadedId = t.id;
          this.audio.src = t.stream;
          this.audio.currentTime = at || 0;
          this.audio.play().catch((e) => this._playErr(e, t));
          return;
        }
      }
      // 대체 경로를 다 써도 안 될 때만 실제 실패로 알린다 (버퍼링 중에는 여기까지 오지 않는다).
      this._setLoading(false);
      this.emit('error', this.current);
    }
    _connect() {
      if (this.ctx || this.mode === 'synthetic-only') return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
        const src = this.ctx.createMediaElementSource(this.audio);
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 1024;
        this.analyser.smoothingTimeConstant = 0.82;
        src.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
        this.viz.forEach((v) => v.attach(this.analyser));
        this.mode = 'analyser';
      } catch (e) {
        this.mode = 'synthetic-only';
        console.warn('analyser unavailable', e);
      }
    }
    use(v) { this.viz.push(v); if (this.analyser && v.attach) v.attach(this.analyser); return v; }
    off(ev, fn) { const a = this.listeners[ev]; if (!a) return; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
    async play(id, queueIds, meta) {
      L.loadBlocks();
      if (id && L.isBlocked(id)) { L.toast('신고가 접수돼 내린 곡입니다'); return; }
      if (queueIds) queueIds = queueIds.filter((x) => !L.isBlocked(x));
      if (queueIds && queueIds.length) {
        this.setQueue(queueIds, Math.max(0, queueIds.indexOf(id)));
        this.plId = (meta && meta.id) || null; this.plName = (meta && meta.name) || '';   // 내 플레이리스트에서 재생한 경우 편집이 서버에 바로 반영된다
        this.emit('queue', this.queue);
      } else if (id && (!this.current || this.current.id !== id)) {
        const at = this.queue.indexOf(id);
        if (at >= 0) this.index = at; else { this.queue = [id]; this.index = 0; }
      }
      const t = this.current;
      if (!t) return;
      if (!t.stream) { this.emit('error', t); return; }
      if (this._loadedId !== t.id) {
        if (t.cors === false) this.audio.removeAttribute('crossorigin');
        else if (!/nocors/.test(location.search)) this.audio.crossOrigin = 'anonymous';
        const baseRate = (L.deckRate > 0 ? L.deckRate : 1);
        try { this.audio.defaultPlaybackRate = baseRate; this.audio.playbackRate = baseRate; } catch (e) { /* 무시 */ }
        this.audio.src = t.stream;
        try { this.audio.playbackRate = baseRate; } catch (e) { /* 무시 */ }
        if (this._resumeAt && this._resumeAt.id === t.id) {
          const at = this._resumeAt.t; this._resumeAt = null;
          if (at > 1) this.audio.addEventListener('loadedmetadata', () => { try { if (this.audio.duration > at + 2) this.audio.currentTime = at; } catch (e) { /* 무시 */ } }, { once: true });
        }
        this._loadedId = t.id;
        this._failAttempts = 0;
        this._setLoading(true); // 새 곡: 실제 재생이 시작될 때까지 로딩 표시
        this.emit('track', t);
        this._session(t);
      } else if (this.audio.readyState < 3) {
        // 같은 곡을 이어 재생하는데 아직 충분히 버퍼되지 않았으면 로딩 표시를 다시 켠다.
        // 이미 버퍼된 곡의 일시정지→재생에는 표시가 깜빡이지 않는다.
        this._setLoading(true);
      }
      if (this.audio.crossOrigin) this._connect();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      try { await this.audio.play(); } catch (e) { L.lastError = 'play: ' + e.name; this._playErr(e, t); }
      // 교차 출처 분석기 경로에서 데이터가 오지 않으면 CORS 없이 다시 시도한다
      clearTimeout(this._guard);
      this._guard = setTimeout(() => {
        if (this._loading && !this.audio.paused && this.audio.readyState === 0 && this._loadedId === t.id && t.stream) {
          this.mode = 'synthetic-only';
          this.audio.removeAttribute('crossorigin');
          this.audio.src = t.stream;
          this.audio.load();
          this.audio.play().catch((e) => this._playErr(e, t));
        }
      }, 7000);
    }
    _session(t) {
      if (!('mediaSession' in navigator) || !t) return;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: t.titleKo || t.title, artist: t.artist || t.composerKo || '렛츠뮤직',
          album: t.album || 'Let\'s Music', artwork: t.img ? [{ src: t.img, sizes: '512x512', type: 'image/jpeg' }] : [],
        });
      } catch (e) { /* 무시 */ }
    }
    toggle(id, queueIds) {
      if (id && (!this.current || this.current.id !== id)) return this.play(id, queueIds);
      if (this.audio.paused) return this.play();
      this.audio.pause();
      return Promise.resolve();
    }
    next(auto) {
      if (!this.queue.length) return;
      this.index = this._shuffle ? this._pickNext() : (this.index + 1) % this.queue.length;
      this._loadedId = null;
      this.play();
    }
    prev() {
      if (!this.queue.length) return;
      if (this.audio.currentTime > 3) { this.audio.currentTime = 0; return; }
      if (this._shuffle && this.hist && this.hist.length > 1) { this.hist.pop(); this.index = this.hist[this.hist.length - 1]; }
      else this.index = (this.index - 1 + this.queue.length) % this.queue.length;
      this._loadedId = null;
      this.play();
    }
    seek(ratio) { if (!isFinite(this.audio.duration)) return; this.audio.currentTime = Math.max(0, Math.min(0.995, ratio)) * this.audio.duration; }

    /* ---------- 취침 타이머 ----------
       setSleep(0) 끔 · setSleep(분) 그 시간 뒤에 서서히 줄여 멈춤 · setSleep('track') 지금 곡이 끝나면 멈춤.
       서서히 줄이는 8초 동안 사용자가 직접 멈추거나 타이머를 바꾸면 음량을 원래대로 되돌린다. */
    get sleepState() {
      const s = this._sleep; if (!s) return null;
      return s.mode === 'track' ? { mode: 'track' } : { mode: 'time', min: s.min, left: Math.max(0, Math.round((s.at - Date.now()) / 1000)) };
    }
    setSleep(spec) {
      clearTimeout(this._sleepT); clearInterval(this._fadeT); this._sleepT = this._fadeT = 0;
      if (this._fadeVol != null) { this.audio.volume = this._fadeVol; this._fadeVol = null; }
      if (!spec) this._sleep = null;
      else if (spec === 'track') this._sleep = { mode: 'track' };
      else {
        const min = Math.max(1, Math.min(720, Math.round(Number(spec)) || 0));
        this._sleep = { mode: 'time', min, at: Date.now() + min * 60000 };
        this._sleepT = setTimeout(() => this._sleepFire(), min * 60000);
      }
      this.emit('sleep', this.sleepState);
    }
    _sleepFire() {
      const a = this.audio;
      if (a.paused) { this.setSleep(0); return; }
      const v0 = a.volume, steps = 40; let i = 0;
      this._fadeVol = v0;
      this._fadeT = setInterval(() => {
        if (a.paused) { this.setSleep(0); return; }   // 사용자가 직접 멈췄다
        i++; a.volume = Math.max(0, v0 * (1 - i / steps));
        if (i >= steps) {
          clearInterval(this._fadeT); this._fadeT = 0;
          a.pause(); a.volume = v0; this._fadeVol = null; this._sleep = null;
          this.emit('sleep', null);
          L.toast && L.toast('취침 타이머가 재생을 멈췄습니다');
        }
      }, 200);
    }
    /* ---------- 다음 곡 미리 받기 · 이어 듣기 저장 ---------- */
    _tick(a) {
      const now = Date.now();
      if (!this._lastSave || now - this._lastSave > 5000) { this._lastSave = now; this._saveResume(); }
      if (a.duration && isFinite(a.duration) && a.duration - a.currentTime < 25) this._prefetchNext();
    }
    _prefetchNext() {
      // 순서대로 재생할 때만: 곡이 끝나기 25초 전에 다음 곡 연결을 미리 열어 두어 곡 사이의 빈틈(로딩)을 줄인다.
      if (this._shuffle || this.queue.length < 2) return;
      const id = this.queue[(this.index + 1) % this.queue.length];
      const t = L.byId[id];
      if (!t || !t.stream || this._preId === id) return;
      this._preId = id;
      try {
        if (!this._pre) { this._pre = new Audio(); this._pre.preload = 'auto'; this._pre.muted = true; }
        this._pre.src = t.stream; this._pre.load();
      } catch (e) { /* 미리 받기는 실패해도 재생에 영향 없음 */ }
    }
    _saveResume() {
      try {
        const t = this.current || (this.queue.length ? L.byId[this.queue[Math.max(0, this.index)]] : null); if (!t) return;
        localStorage.setItem('lm_resume', JSON.stringify({ id: t.id, t: this.audio.src ? Math.floor(this.audio.currentTime || 0) : 0, q: this.queue.slice(0, 80), at: Date.now() }));
      } catch (e) { /* 저장 불가(사생활 보호 모드) */ }
    }
    /* 마지막으로 듣던 곡과 재생 목록을 되살린다 — 재생은 시작하지 않고, 누르면 그 자리부터 이어진다 */
    restoreResume() {
      if (this.current || this._restored) return !!this.current;
      let s = null;
      try { s = JSON.parse(localStorage.getItem('lm_resume') || 'null'); } catch (e) { s = null; }
      if (!s || !s.id || Date.now() - (s.at || 0) > 7 * 86400000) { this._restored = true; return false; }
      const ids = (s.q || []).filter((x) => L.byId[x]);
      if (!ids.length || !L.byId[s.id] || !ids.includes(s.id)) return false;   // 아직 전체 카탈로그가 오지 않았을 수 있다
      this._restored = true;
      this.setQueue(ids, ids.indexOf(s.id));
      this._resumeAt = { id: s.id, t: s.t || 0 };
      this.emit('queue', this.queue); this.emit('track', this.current);
      if (s.t > 1) this.emit('time', s.t);
      return true;
    }
    setVolume(v) { this.audio.volume = Math.max(0, Math.min(1, v)); this._vinylSync();  this.emit('volume', this.audio.volume); }
    /* LP 노이즈 — 음악 경로는 건드리지 않고 병렬로만 얹는다. 백색소음은 거칠어 핑크 계열로 눌러
       320Hz 하이패스(웅웅거림 제거)·4.2kHz 로우패스(쉬익거림 제거)를 거치고, 팝은 드물게만 넣는다.
       게인은 볼륨 비례 0.018로 조용한 도입부에서만 은은히 들리는 수준. 재생 중에만, 램프로 켜고 끈다. */
    setVinylNoise(on) { this._vinylOn = !!on; this._vinylSync(); }
    _vinylSync() {
      try {
        const want = !!(this._vinylOn && this.playing);
        if (!want) { if (this._vinylGain) this._vinylGain.gain.setTargetAtTime(0, this._vinylGain.context.currentTime, 0.12); return; }
        let ctx = this.ctx || this._noiseCtx;
        if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = this._noiseCtx = new AC(); }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        if (!this._vinylSrc || this._vinylGain.context !== ctx) {
          const len = ctx.sampleRate * 4;
          const buf = ctx.createBuffer(1, len, ctx.sampleRate);
          const d = buf.getChannelData(0);
          let last = 0;
          for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
          for (let p = 0; p < 22; p++) { const pos = Math.floor(Math.random() * (len - 240)); const amp = (0.3 + Math.random() * 0.55) * (Math.random() < 0.5 ? -1 : 1); for (let j = 0; j < 200; j++) d[pos + j] += amp * Math.exp(-j / 26) * (Math.random() * 2 - 1); }
          for (let i = 0; i < len; i++) d[i] = Math.max(-1, Math.min(1, d[i]));
          const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
          const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 320;
          const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200; lp.Q.value = 0.4;
          const gain = ctx.createGain(); gain.gain.value = 0;
          src.connect(hp); hp.connect(lp); lp.connect(gain); gain.connect(ctx.destination);
          src.start(); this._vinylSrc = src; this._vinylGain = gain;
        }
        this._vinylGain.gain.setTargetAtTime(0.018 * this.audio.volume, ctx.currentTime, 0.18);
      } catch (e) { /* 노이즈 실패가 재생을 막지 않는다 */ }
    }
  }
  L.Player = Player;
  L.player = new Player();
  /* 카탈로그가 도착하면(첫 화면 목록 → 전체) 마지막으로 듣던 곡을 되살린다. 미니 플레이어가 있는 화면에서만. */
  window.addEventListener('lm:data', () => { if (document.querySelector('.miniplayer')) L.player.restoreResume(); });

  /* ---------------- 재생 연동 모션 · 카드 반응 ----------------
     - 지금 재생 중인 곡의 카드/표지에 이퀄라이저 막대와 천천히 움직이는 구도(켄 번스)를 준다.
     - 미니 플레이어 표지는 저음 세기에 맞춰 살짝 숨 쉰다(15fps, 재생 중·화면 보일 때만).
     - 카드 위에서 포인터를 움직이면 표지 그림이 따라 미세하게 움직인다(마우스에만).
     모션 줄이기 설정이면 모두 끈다. */
  (function () {
    const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const P = L.player;
    const st = document.createElement('style'); st.id = 'lmNowStyle'; document.head.appendChild(st);
    const q = (id) => String(id).replace(/["\\]/g, '\\$&');
    function paintNow() {
      const t = P.current, on = !!(t && P.playing !== false && P.audio && !P.audio.paused);
      document.documentElement.dataset.playing = on ? '1' : '';
      if (!t) { st.textContent = ''; return; }
      const id = q(t.id);
      st.textContent = `.card[data-id="${id}"] .art{outline:2px solid var(--accent);outline-offset:2px}`
        + `.card[data-id="${id}"] .art::before{content:"";position:absolute;left:10px;bottom:10px;z-index:5;width:18px;height:14px;background:linear-gradient(var(--accent),var(--accent)) 0 100%/4px 100% no-repeat,linear-gradient(var(--accent),var(--accent)) 7px 100%/4px 100% no-repeat,linear-gradient(var(--accent),var(--accent)) 14px 100%/4px 100% no-repeat;border-radius:1px;pointer-events:none}`
        + (on ? `@media (prefers-reduced-motion:no-preference){.card[data-id="${id}"] .art::before{animation:lm-eq .9s ease-in-out infinite alternate}.card[data-id="${id}"] .cover-art .cover-art-img,#bigcover .cover-art .cover-art-img{animation:lm-kb 16s ease-in-out infinite alternate}}` : '');
    }
    P.on('track', paintNow); P.on('state', paintNow);
    window.addEventListener('lm:route', paintNow);
    /* 저음에 맞춰 미니 플레이어 표지가 숨 쉰다 */
    let raf = 0, last = 0;
    function loop(ts) {
      raf = 0;
      const mp = document.querySelector('.miniplayer');
      if (!P.analyser || !mp || document.hidden || reduce() || !P.audio || P.audio.paused) { if (mp) mp.style.setProperty('--lvl', '0'); return; }
      raf = requestAnimationFrame(loop);
      if (ts - last < 66) return;
      last = ts;
      try {
        const buf = P._lvlBuf || (P._lvlBuf = new Uint8Array(P.analyser.frequencyBinCount));
        P.analyser.getByteFrequencyData(buf);
        let sum = 0; for (let i = 1; i < 9; i++) sum += buf[i];
        mp.style.setProperty('--lvl', Math.min(1, sum / 8 / 255 * 1.4).toFixed(2));
      } catch (e) { /* 분석기를 쓸 수 없음 */ }
    }
    P.on('state', () => { if (!raf) raf = requestAnimationFrame(loop); });
    /* 카드 위 포인터를 따라 그림이 미세하게 움직인다 */
    if (window.matchMedia && matchMedia('(hover:hover) and (pointer:fine)').matches) {
      document.addEventListener('pointermove', (e) => {
        if (reduce()) return;
        const art = e.target && e.target.closest && e.target.closest('.card .art');
        if (!art) return;
        const r = art.getBoundingClientRect();
        art.style.setProperty('--px', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(2));
        art.style.setProperty('--py', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(2));
      }, { passive: true });
      document.addEventListener('pointerout', (e) => {
        const art = e.target && e.target.closest && e.target.closest('.card .art');
        if (art && !art.contains(e.relatedTarget)) { art.style.removeProperty('--px'); art.style.removeProperty('--py'); }
      }, { passive: true });
    }
  })();


  /* ---------------- 통합 좋아요(👍)/싫어요(👎) 브리지 (외부 lets-auth SDK 위에서 동작) ----------------
     - 하트(♥) 개념을 없애고 엄지(👍 좋아요 · 👎 싫어요)로 단일화
     - 👍 좋아요: 곡 저장(A.likes + localStorage) + 메타데이터 태그 분석/저장(A.prefs) → 취향 추천 반영
     - 👎 싫어요: 취향 제외 + 저장 해제 + 플레이어에서 다음 곡 이동
     - 기존 하트 저장 내역(localStorage 및 서버 A.likes) 자동 마이그레이션 */
  (function initUnifiedLikes() {
    const LOCAL_KEY = 'letsmusic.prefs.v1';
    const LEGACY_DONE = 'letsmusic.prefs.legacyDone';
    const tagsOf = (v) => {
      const arr = Array.isArray(v) ? v : (typeof v === 'string' && v.trim() ? v.split(',') : []);
      const out = [];
      for (const x of arr) {
        const s = String(x || '').trim().replace(/\s+/g, ' ').slice(0, 48);
        if (s && !out.includes(s)) { out.push(s); if (out.length >= 16) break; }
      }
      return out;
    };
    const readLocal = () => {
      let map = {};
      try {
        const raw = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) map = Object.assign({}, raw);
      } catch (_) {}
      // 옛 하트 목록은 한 번만 옮긴다 — 매번 합치면 취소한 곡이 되살아난다(원래 목록은 지우지 않는다)
      let migrated = false;
      try { migrated = localStorage.getItem(LEGACY_DONE) === '1'; } catch (_) {}
      if (!migrated) ['letsmusic.likes', 'lm_likes', 'lets_likes_music', 'lets.likes.music'].forEach((lk) => {
        try {
          const legacy = JSON.parse(localStorage.getItem(lk) || 'null');
          if (!legacy) return;
          const items = Array.isArray(legacy) ? legacy : (typeof legacy === 'object' ? Object.keys(legacy) : []);
          items.forEach((raw) => {
            const id = String(raw || '').replace(/^music:/, '');
            if (!id) return;
            const k = 'music:' + id;
            if (!map[k]) {
              const meta = (!Array.isArray(legacy) && legacy[raw] && typeof legacy[raw] === 'object') ? legacy[raw] : { app: 'music', item: id };
              map[k] = { value: 1, tags: tagsOf(meta.tags), meta: Object.assign({ app: 'music', item: id }, meta) };
            }
          });
        } catch (_) {}
      });
      return map;
    };
    const saveLocal = (A) => {
      const out = {};
      Object.keys((A && A.prefs) || {}).forEach((k) => {
        if (k.indexOf('music:') !== 0) return;
        const r = A.prefs[k];
        if (!r || (r.value !== 1 && r.value !== -1)) return;
        out[k] = { value: r.value, tags: tagsOf(r.tags), meta: r.meta || { app: 'music', item: k.slice(6) } };
      });
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(out)); localStorage.setItem(LEGACY_DONE, '1'); } catch (_) {}
    };
    const syncLikes = (A) => {
      if (!A) return;
      A.likes = A.likes || {};
      Object.keys(A.likes).forEach((k) => { if (k.indexOf('music:') === 0) delete A.likes[k]; });
      Object.keys(A.prefs || {}).forEach((k) => {
        if (k.indexOf('music:') !== 0) return;
        const r = A.prefs[k];
        if (r && r.value === 1) A.likes[k] = Object.assign({ app: 'music', item: k.slice(6) }, r.meta || {});
      });
      A.bookmarks = A.likes;
    };
    const mergeServerLikes = (A) => {
      if (!A || !A.likes) return;
      let changed = false;
      Object.keys(A.likes).forEach((k) => {
        if (k.indexOf('music:') !== 0) return;
        if (!A.prefs[k]) {
          const m = A.likes[k] || {};
          const id = k.slice(6);
          const tr = L.byId && L.byId[id];
          const tags = tagsOf(m.tags && m.tags.length ? m.tags : (tr ? L.trackTags(tr) : []));
          A.prefs[k] = { value: 1, tags, meta: Object.assign({ app: 'music', item: id, tags }, m) };
          changed = true;
        }
      });
      if (changed) { A.reactions = A.prefs; syncLikes(A); saveLocal(A); }
    };

    const patchAuth = () => {
      const A = window.LetsAuth;
      if (!A || A._lmUnifiedPatched) return !!A;
      A._lmUnifiedPatched = true;
      A.prefs = A.prefs || {};
      const local = readLocal();
      Object.keys(local).forEach((k) => { if (!A.prefs[k]) A.prefs[k] = local[k]; });
      A.reactions = A.prefs;
      mergeServerLikes(A);
      syncLikes(A);

      const origSetPref = typeof A.setPref === 'function' ? A.setPref.bind(A) : null;
      const origSetLike = typeof A.setLike === 'function' ? A.setLike.bind(A) : null;
      const origPrefBar = typeof A.prefBar === 'function' ? A.prefBar.bind(A) : null;

      if (origPrefBar) {
        A.prefBar = function (item, opts) {
          return origPrefBar(item, opts)
            .replace(/aria-label="취향 표시[^"]*"/g, 'aria-label="좋아요·싫어요"')
            .replace(/aria-label="추천해요"/g, 'aria-label="좋아요"')
            .replace(/aria-label="별로예요"/g, 'aria-label="싫어요"')
            .replace(/title="추천해요[^"]*"/g, 'title="좋아요 — 곡을 저장하고 취향에 맞는 노래를 추천합니다"')
            .replace(/title="별로예요[^"]*"/g, 'title="싫어요 — 취향 추천에서 제외합니다"');
        };
        A.reactionBar = A.prefBar;
      }

      A.setPref = async function (item, value, meta) {
        const key = 'music:' + item;
        const before = A.prefValue ? A.prefValue(item) : (A.prefs[key] ? A.prefs[key].value : 0);
        const next = before === value ? 0 : value;
        const tr = L.byId && L.byId[item];
        const rawTags = (meta && meta.tags && meta.tags.length) ? meta.tags : (tr ? L.trackTags(tr) : []);
        const tags = tagsOf(rawTags);
        const nowIso = new Date().toISOString();
        const mergedMeta = Object.assign(
          { app: 'music', item, tags, updated_at: nowIso },
          tr ? { title: tr.titleKo || tr.title || '', subtitle: tr.composerKo || tr.composer || tr.artist || '', target_url: L.trackHref(tr) } : {},
          meta || {}
        );
        const prev = A.prefs[key] || null;
        const put = (rec) => { if (rec) A.prefs[key] = rec; else delete A.prefs[key]; };
        const apply = (rec) => {
          put(rec);
          A.reactions = A.prefs;
          syncLikes(A);
          saveLocal(A);   // 알리기 전에 저장한다 — 'prefs' 처리기가 기기 저장분을 다시 합친다
          if (A.tasteClear) A.tasteClear();
          if (A.emit) { A.emit('prefs', A.prefs); A.emit('likes', A.likes); }
          document.dispatchEvent(new CustomEvent('lets:prefs'));
          document.dispatchEvent(new CustomEvent('lets:likes'));
          if (A.repaint) A.repaint(document);
        };
        apply(next === 0 ? null : { value: next, tags, meta: mergedMeta });
        if (A.token && origSetPref) {
          // 공용 SDK 의 setPref 는 '지금 값과 같으면 취소'하는 토글이다. 누르기 전 값으로 돌려 놓고 불러야 서버에 같은 값이 저장된다
          put(prev);
          let saved = null;
          try { saved = await origSetPref(item, value, Object.assign({}, mergedMeta, { tags })); } catch (_) {}
          if (saved === null) {   // 저장 실패 — 안내는 SDK 가 띄운다. 화면과 기기 저장도 누르기 전으로 되돌린다
            apply(prev);
            return null;
          }
          if (origSetLike) origSetLike(item, next === 1, mergedMeta).catch(() => {});
        }
        return next;
      };

      if (A.on) {
        A.on('likes', () => mergeServerLikes(A));
        A.on('prefs', () => {
          const loc = readLocal();
          Object.keys(loc).forEach((k) => { if (!A.prefs[k]) A.prefs[k] = loc[k]; });
          mergeServerLikes(A);
          syncLikes(A);
          saveLocal(A);
        });
      }
      if (A.repaint) A.repaint(document);
      return true;
    };

    if (!patchAuth()) {
      document.addEventListener('DOMContentLoaded', patchAuth, { once: true });
      const iv = setInterval(() => { if (patchAuth()) clearInterval(iv); }, 80);
      setTimeout(() => clearInterval(iv), 8000);
    }

    // window 캡처 단계에서 외부 lets-auth의 로그인 강제 클릭 핸들러보다 먼저 통합 좋아요/싫어요를 처리
    window.addEventListener('click', async (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-re] [data-re-val]') : null;
      if (!btn) return;
      patchAuth();
      const A = window.LetsAuth;
      if (!A) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const host = btn.closest('[data-re]');
      const item = host && host.dataset.re;
      if (!item) return;
      const val = Number(btn.dataset.reVal);
      const tr = L.byId && L.byId[item];
      if (tr && host) host.dataset.letsTags = L.trackTags(tr).join(',');
      const wasDown = A.prefValue && A.prefValue(item) === -1;
      const meta = {
        title: host.dataset.letsTitle || (tr ? (tr.titleKo || tr.title || '') : ''),
        subtitle: host.dataset.letsSubtitle || (tr ? (tr.composerKo || tr.composer || tr.artist || '') : ''),
        tags: tagsOf(host.dataset.letsTags || (tr ? L.trackTags(tr) : [])),
        image_url: host.dataset.letsImage || '',
        target_url: host.dataset.letsUrl || (tr ? L.trackHref(tr) : ''),
      };
      const v = await A.setPref(item, val, meta);
      if (v !== null && L.toast) {
        L.toast(v === 0 ? '표시를 취소했습니다' : v === 1 ? '좋아요 — 곡을 저장하고 취향 추천에 반영합니다' : '싫어요 — 취향 추천에서 제외합니다');
      }
      if (v === -1 && !wasDown && btn.closest('[data-lm-skip]')) {
        const P = L.player;
        if (P && P.current && P.current.id === item && P.queue.length >= 2) P.next();
      }
    }, true);
  })();

  /* ---------------- 비선호(👎) → 바로 다음 곡 ----------------
     플레이어 UI([data-lm-skip]: 메인 히어로·곡 플레이어·미니플레이어)의 👎 별로예요를 눌러
     지금 듣는 곡이 '새로' 비선호가 되면, 취향 기록을 남기면서 바로 다음 곡으로 넘어가 재생한다.
     이미 비선호인 곡에서 다시 눌러 취소(토글 해제)할 때는 넘기지 않는다.
     (window 캡처 단계로 먼저 눌림을 기억해 두고, lets-auth가 취향을 기록하며 보내는
      lets:prefs에서 실제로 -1이 되었을 때만 다음 곡으로 넘긴다.) */
  (function () {
    let pending = null;
    window.addEventListener('click', (e) => {
      /* 👍/👎 어느 버튼이든 누르기 직전에 최신 세부 메타데이터 태그로 갱신한다 —
         lets-auth가 이 data-lets-tags 를 취향 프로필(/me/preferences)에 저장한다. */
      const any = e.target && e.target.closest ? e.target.closest('[data-re] [data-re-val]') : null;
      if (any) {
        const h = any.closest('[data-re]');
        const tid = h && h.dataset.re;
        const tr = tid && L.byId[tid];
        if (tr && h) h.dataset.letsTags = L.trackTags(tr).join(',');
      }
      const btn = e.target && e.target.closest ? e.target.closest('[data-lm-skip] [data-re] [data-re-val="-1"]') : null;
      const host = btn && btn.closest('[data-re]');
      const id = host && host.dataset.re;
      const A = window.LetsAuth;
      pending = btn && id && A ? { id, wasDown: A.prefValue(id) === -1, canSave: true } : null;
    }, true);
    document.addEventListener('lets:prefs', () => {
      if (!pending) return;
      const p = pending; pending = null;
      if (!p.canSave || p.wasDown) return;
      const A = window.LetsAuth;
      if (!A || A.prefValue(p.id) !== -1) return;
      const P = L.player;
      if (!P || !P.current || P.current.id !== p.id) return;
      if (P.queue.length < 2) return; // 다음 곡이 없으면 같은 곡을 다시 틀지 않는다
      P.next();
    });
  })();

  /* ---------------- DJ 스타일 LP 턴테이블 조작 (터치·마우스 포인터) ----------------
     LP판을 누르고 돌리면 atan2 각도 변화만큼 LP가 회전하고,
       · 시계방향(정방향) → 회전 속도에 따라 playbackRate 가속 + 앞으로 탐색
       · 반시계방향(역방향) → currentTime 뒤로 되감기 스크럽(스트리밍 폴백)
       · 누르고 멈춘(홀드) → 일시정지·감속 / 손을 떼면 1.0x로 이어서 재생 */
  L.bindTurntable = function (el, opts) {
    if (!el || el._lmTT) return;
    el._lmTT = true;
    const P = L.player;
    const disc = el.querySelector('.disc') || el;
    const SPIN_SEC = 5.4;
    let drag = null, angleDeg = 0, raf = 0;
    const angleAt = (x, y, cx, cy) => Math.atan2(y - cy, x - cx) * 180 / Math.PI;
    const norm = (d) => ((d + 540) % 360) - 180;
    const baseRate = () => (el._lmRate > 0 ? el._lmRate : 1);
    const setRate = (r) => { try { if (Math.abs(P.audio.playbackRate - r) > 0.001) P.audio.playbackRate = r; } catch (e) { /* 무시 */ } };
    const applyRot = () => { disc.style.transform = 'rotate(' + angleDeg.toFixed(2) + 'deg)'; };

    function onDown(e) {
      if (e.button != null && e.button !== 0) return;
      if (!P.current || !P.current.stream) return;
      e.preventDefault();
      const r = disc.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const a = angleAt(e.clientX, e.clientY, cx, cy);
      angleDeg = parseFloat(disc.dataset.lmAngle || '0') || 0;
      drag = { id: e.pointerId, cx, cy, lastAngle: a, lastT: performance.now(), prevT: performance.now(), wasPlaying: !P.audio.paused, startedPlaying: false, vel: 0 };
      try { disc.setPointerCapture(e.pointerId); } catch (_) { /* 무시 */ }
      disc.classList.add('scratching');
      el.classList.add('scratching');
      /* 누르는 동안은 회전을 멈춘다(홀드) */
      if (!P.audio.paused) P.audio.pause();
      setRate(baseRate());
      applyRot();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    }

    function onMove(e) {
      if (!drag || e.pointerId !== drag.id) return;
      e.preventDefault();
      const now = performance.now();
      const a = angleAt(e.clientX, e.clientY, drag.cx, drag.cy);
      const d = norm(a - drag.lastAngle);
      if (!d) return;
      drag.lastAngle = a;
      const dt = Math.max(0.008, (now - drag.prevT) / 1000);
      drag.prevT = now; drag.lastT = now;
      angleDeg += d;
      disc.dataset.lmAngle = angleDeg.toFixed(2);
      applyRot();
      const vel = d / dt; // deg/s — 양수 = 시계방향
      drag.vel = drag.vel * 0.45 + vel * 0.55;
      if (drag.vel > 25) {
        /* 정방향: 속도에 따른 playbackRate 가속 + 앞으로 탐색 */
        if (P.audio.paused) { drag.startedPlaying = true; P.audio.play().catch(() => {}); }
        setRate(Math.max(0.5, Math.min(4, 0.6 + drag.vel / 120)));
        if (drag.vel > 240 && isFinite(P.audio.duration)) {
          P.audio.currentTime = Math.min(Math.max(0, P.audio.duration - 0.25), P.audio.currentTime + Math.min(0.2, (drag.vel - 240) / 2400));
        }
      } else if (drag.vel < -25) {
        /* 역방향: 뒤로 되감기 스크럽 (CORS·스트리밍 제약에도 모든 곡에서 동작하는 폴백) */
        if (!P.audio.paused) P.audio.pause();
        setRate(1);
        P.audio.currentTime = Math.max(0, P.audio.currentTime + d * 0.03);
      } else {
        setRate(baseRate());
      }
    }

    function tick(now) {
      if (!drag) { raf = 0; return; }
      const idle = now - drag.lastT;
      if (idle > 90) {
        /* 손이 멈춰 있으면(홀드) 속도를 줄이고 재생을 멈춘다 */
        drag.vel *= 0.82;
        if (drag.vel > 30) setRate(Math.max(0.4, 0.6 + drag.vel / 120));
        else if (drag.vel < -30) { if (!P.audio.paused) P.audio.pause(); }
        else {
          drag.vel = 0; setRate(baseRate());
          if (!P.audio.paused) P.audio.pause();
        }
      }
      raf = requestAnimationFrame(tick);
    }

    function onUp(e) {
      if (!drag || (e && e.pointerId != null && e.pointerId !== drag.id)) return;
      const wasPlaying = drag.wasPlaying || drag.startedPlaying;
      cancelAnimationFrame(raf); raf = 0;
      try { disc.releasePointerCapture(drag.id); } catch (_) { /* 무시 */ }
      disc.classList.remove('scratching');
      el.classList.remove('scratching');
      drag = null;
      disc.dataset.lmAngle = angleDeg.toFixed(2);
      disc.style.transform = '';
      /* 시각 회전을 이어받아 CSS 회전 애니메이션을 그 각도부터 재개한다 */
      disc.style.animationDelay = (-(angleDeg / 360) * SPIN_SEC) + 's';
      setRate(baseRate());
      if (wasPlaying && P.current) { try { P.play(); } catch (e) { /* 무시 */ } }
    }

    disc.addEventListener('pointerdown', onDown);
    disc.addEventListener('pointermove', onMove);
    disc.addEventListener('pointerup', onUp);
    disc.addEventListener('pointercancel', onUp);
    disc.addEventListener('lostpointercapture', (e) => { if (drag && e.pointerId === drag.id) onUp(e); });
  };

  /* ---------------- 테마 선반 ---------------- */
  const inG = (t, ...names) => names.includes(t.genreKo);
  L.shelves = [
    { id: 'classic', name: '클래식의 방', desc: '작곡가가 확인된 기악·관현악', match: (t) => inG(t, '기악', '관현악', '실내악'), perComposer: 2 },
    { id: 'gugak', name: '국악 — 오늘의 악구', desc: '국립국악원이 공개한 가야금·판소리·민요', match: (t) => t.region === 'KR' && inG(t, '국악', '민요', '판소리', '산조', '정가', '정악', '사물놀이', '무악', '잡가', '구음', '창사', '행악', '독주', '민속악'), perComp: 2, perArtist: 2 },
    { id: 'korea', name: '한국의 노래', desc: '힙합·록·슈게이즈, 지금의 한국', match: (t) => t.region === 'KR' && inG(t, '한국 힙합', '한국 록', '슈게이즈', '실험', '한국 인디'), perComp: 2 },
    { id: 'ambient', name: '앰비언트 · 고요', desc: '작업과 밤을 감싸는 현대음악', match: (t) => inG(t, '앰비언트', '드론', '미니멀', '뉴에이지'), perComp: 2 },
    { id: 'cinematic', name: '영화 같은 음악', desc: '장면을 그리는 시네마틱 스코어', match: (t) => inG(t, '시네마틱'), perComp: 2 },
    { id: 'focus', name: '로파이 · 포커스', desc: '집중을 위한 낮은 볼륨의 전자음악', match: (t) => inG(t, '로파이', '칠아웃', '다운템포', '일렉트로닉', 'IDM', '전자'), perComp: 2 },
    { id: 'jazz', name: '1920년대 재즈 클럽', desc: '비트가 살아 있는 78회전 원반', match: (t) => inG(t, '재즈', '래그타임') },
    { id: 'opera', name: '오페라의 목소리', desc: '아리아와 성악의 황금기', match: (t) => inG(t, '오페라', '성악') },
    { id: 'folk', name: '블루스와 옛 노래', desc: '포크·블루스·컨트리의 뿌리', match: (t) => inG(t, '블루스', '포크', '옛 노래', '컨트리', '어쿠스틱') },
    { id: 'piano', name: '피아노의 밤', desc: '쇼팽에서 현대 피아노까지', match: (t) => inG(t, '클래식', '네오클래시컬', '피아노') && /piano|chopin|nocturne|ballade|prelude|쇼팽|피아노/i.test((t.title || '') + (t.composer || '') + (t.instrument || '')) },
  ];
  L.buildShelves = function (limit = 14) {
    const tracks = L.tracks || [];
    const out = [];
    for (const s of L.shelves) {
      const hits = tracks.filter(s.match);
      // 작곡가 확인곡 → 연대 순으로 앞에, 나머지는 뒤에
      hits.sort((a, b) => L.quality(b) - L.quality(a) || (a.year || 9999) - (b.year || 9999));
      // 같은 곡의 다른 녹음이 한 선반을 채우지 않게 제목 기준으로 한 번만
      const seen = new Set();
      const byComposer = new Map();
      const byArtist = new Map();
      const picked = [];
      for (const t of hits) {
        const key = (t.titleKo || t.title || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
        if (seen.has(key)) continue;
        if (s.perArtist) {
          const an = byArtist.get(t.artist || '') || 0;
          if (an >= s.perArtist) continue;
          byArtist.set(t.artist || '', an + 1);
        }
        if ((s.perComposer && t.composer) || s.perComp) {
          const key2 = s.perComposer ? t.composer : (t.album || t.composer || t.artist || '');
          const n = byComposer.get(key2) || 0;
          if (n >= (s.perComposer || s.perComp)) continue;
          byComposer.set(key2, n + 1);
        }
        seen.add(key);
        picked.push(t.id);
        if (picked.length >= limit) break;
      }
      if (hits.length >= 4) out.push({ ...s, ids: picked, total: hits.length });
    }
    return out;
  };
  L.shelfById = (id) => L.shelves.find((s) => s.id === id);

  /* 무드 선반 — 액자모드 배경과 연결 */
  L.moods = ['새벽', '집중', '밤', '저녁', '산책', '주말 아침'];
  L.byMood = (m) => (L.tracks || []).filter((t) => (t.moods || []).includes(m));

  /* ---------------- 큐레이션 품질 점수 · 테마 플레이리스트 ---------------- */
  const GOOD_ARTIST = /Kevin MacLeod|Parannoul|가리온|거리의 시인들|Huremic|Musopen|Blacky Daylight|Emil Davydov|Candlegravity/i;
  L.quality = function (t) {
    if (!t) return -99;
    let s = 0;
    if (t.composer) s += 2;
    if (GOOD_ARTIST.test(t.artist || '')) s += 4;
    if ((t.source || '').indexOf('국립국악원') === 0) s += 1;
    if ((t.dur || 0) >= 90 && (t.dur || 0) <= 900) s += 2;
    if (t.scene === '현대') s += 1;
    const title = (t.title || '').trim();
    if (/^\[|^[0-9\s]+$|^.{0,2}$/.test(title)) s -= 5;
    if (/untitled|sputnik|hash|test tone|demo\s*\d/i.test(title)) s -= 3;
    return s;
  };
  L.pick = function (match, n, opts) {
    const out = (L.tracks || []).filter(match);
    out.sort((a, b) => L.quality(b) - L.quality(a) || (a.year || 9999) - (b.year || 9999));
    const seen = new Set();
    const picked = [];
    for (const t of out) {
      const key = (opts && opts.byAlbum) ? (t.album || t.id) : (t.title || '').toLowerCase().replace(/\s+/g, '');
      if (seen.has(key)) continue;
      seen.add(key);
      picked.push(t);
      if (picked.length >= (n || 20)) break;
    }
    return picked;
  };
  L.playlists = [
    { id: 'gugak-walk', name: '국악 산책', desc: '가야금·대금·민요로 걷는 오후', match: (t) => t.region === 'KR' && ['민요', '정악', '산조', '정가'].includes(t.genreKo), n: 22 },
    { id: 'pansori', name: '판소리 한 대목', desc: '심청가·적벽가, 그리고 단가', match: (t) => ['판소리', '정가', '잡가', '창사', '구음'].includes(t.genreKo), n: 20 },
    { id: 'korea-now', name: '한국의 지금', desc: '힙합·록·슈게이즈로 듣는 2020년대', match: (t) => t.region === 'KR' && t.scene === '현대', n: 22 },
    { id: 'ambient-focus', name: '앰비언트 집중', desc: '책상 앞에서 틀어 두는 고요', match: (t) => ['앰비언트', '드론', '미니멀'].includes(t.genreKo), n: 26, byAlbum: true },
    { id: 'lofi-desk', name: '로파이 작업실', desc: '낮은 볼륨, 느린 리듬', match: (t) => ['로파이', '일렉트로닉', '다운템포', 'IDM'].includes(t.genreKo), n: 24, byAlbum: true },
    { id: 'cinema-night', name: '영화 같은 밤', desc: '장면 없이도 장면이 그려지는 음악', match: (t) => t.genreKo === '시네마틱', n: 22, byAlbum: true },
    { id: 'jazz-78', name: '1920년대 재즈', desc: '78회전 원반에 남은 즉흥', match: (t) => ['재즈', '래그타임'].includes(t.genreKo), n: 22 },
    { id: 'opera-night', name: '오페라의 밤', desc: '카루소와 함께하는 아리아', match: (t) => ['오페라', '성악'].includes(t.genreKo), n: 22 },
    { id: 'chopin', name: '쇼팽, 밤의 피아노', desc: '녹턴과 발라드, 야상곡의 시간', match: (t) => /Chopin|쇼팽/.test((t.composer || '') + (t.title || '')), n: 20 },
    { id: 'shellac', name: '78회전의 잡음', desc: '원반의 지글거림까지 음악', match: (t) => (t.year || 9999) <= 1928 && t.lic === 'PD', n: 24 },
    { id: 'postrock', name: '기타의 지형', desc: '포스트록과 슈게이즈', match: (t) => ['포스트록', '슈게이즈', '드림팝'].includes(t.genreKo), n: 18, byAlbum: true },
    { id: 'cc-new', name: '크리에이티브 커먼즈 신작', desc: '오늘도 새로 올라오는 자유 음악', match: (t) => t.lic !== 'PD' && t.scene === '현대', n: 26, byAlbum: true },
  ];
  L.playlistById = (id) => L.playlists.find((p) => p.id === id);
  L.playlistTracks = (p) => L.pick(p.match, p.n, p);
  L.playPlaylist = function (id) {
    const p = L.playlistById(id);
    if (!p) return;
    const list = L.playlistTracks(p);
    if (list.length) L.player.play(list[0].id, list.map((t) => t.id));
  };

  /* ---------------- 데일리 로테이션 (한국 날짜 시드) --------------
     렛츠캠핑과 같은 방식이다. 오늘 날짜(한국 시각)로 만든 해시로 목록을 섞어서
       · 같은 날 새로고침해도 같은 목록
       · 날짜가 바뀌면 새 조합
     이 되게 한다. 로그인했다면 좋아요·싫어요 취향을 점수에 더해, 내가 좋아하는 결이
     앞줄에 오도록 한다. 서버를 부르지 않고 브라우저에서 계산한다(무료 한도 보호). */
  const KST = 9 * 3600e3;
  const p2 = (n) => String(n).padStart(2, '0');
  L.dayKey = function () { return new Date(Date.now() + KST).toISOString().slice(0, 10); };
  L.dayLabel = function () {
    const d = new Date(Date.now() + KST);
    return `${d.getUTCFullYear()}.${p2(d.getUTCMonth() + 1)}.${p2(d.getUTCDate())} (${'일월화수목금토'[d.getUTCDay()]})`;
  };
  /* 오늘 날짜 + 문자열 → 0~1 사이의 고정된 수 */
  L.dayHash = function (salt) {
    const s = L.dayKey() + ':' + String(salt == null ? '' : salt);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) / 4294967296;
  };
  L.dayShuffle = function (list, salt) {
    return (list || []).map((x, i) => ({ x, k: L.dayHash((salt || 's') + ':' + (x && x.id ? x.id : x) + ':' + i) }))
      .sort((a, b) => a.k - b.k).map((o) => o.x);
  };
  L.dayPick = function (list, n, salt) { return L.dayShuffle(list, salt).slice(0, n || 10); };
  /* 한국 날짜의 일련번호 — 날마다 정확히 한 칸씩 움직여야 하는 자리에 쓴다 */
  L.dayIndex = function () { return Math.floor((Date.now() + KST) / 86400000); };

  /* 취향 가중치 — 로그인해 좋아요·싫어요를 누른 곡의 장르·작곡가·연주자·지역 */
  L.tasteProfile = function () {
    const A = window.LetsAuth;
    const r = (A && (A.prefs || A.reactions)) || {};
    const prof = { genres: {}, composers: {}, artists: {}, regions: {}, likes: 0, dislikes: 0, n: 0 };
    Object.keys(r).forEach((k) => {
      const id = k.indexOf('music:') === 0 ? k.slice(6) : k;
      const t = L.byId[id];
      const entry = r[k];
      const v = entry && typeof entry === 'object' ? Number(entry.value) : Number(entry);
      if (!t || (v !== 1 && v !== -1)) return;
      if (v === 1) prof.likes++; else prof.dislikes++;
      prof.n++;
      const w = v === 1 ? 1 : -0.7;
      const bump = (map, k) => { if (k) map[k] = (map[k] || 0) + w; };
      bump(prof.genres, t.genreKo);
      bump(prof.composers, t.composer);
      bump(prof.artists, t.artist);
      bump(prof.regions, t.region);
    });
    return prof;
  };
  L.tasteBoost = function (t, prof) {
    if (!t || !prof || !prof.n) return 0;
    const raw = (prof.genres[t.genreKo] || 0) * 0.6 + (prof.composers[t.composer] || 0) * 1.0
      + (prof.artists[t.artist] || 0) * 0.8 + (prof.regions[t.region] || 0) * 0.15;
    // 좋아요가 쌓일수록 부드럽게 눌러 -1~1 사이로
    return Math.max(-1, Math.min(1, raw / Math.max(2, prof.n * 0.6)));
  };

  /* 날짜 시드 + 품질 + 취향으로 n곡 고르기 (같은 곡의 다른 녹음은 한 번만)
     한 연주자·한 장르가 목록을 다 채우지 않게 상한을 두고, 모자라면 상한을 풀어 채운다. */
  L.daySelect = function (pool, n, salt, opts) {
    const o = opts || {};
    const w = Object.assign({ h: 0.60, t: 0.28, q: 0.12 }, o.w || {});
    const want = n || 12;
    const prof = L.tasteProfile();
    const scored = (pool || []).map((t) => {
      const h = L.dayHash((salt || 'sel') + ':' + t.id);
      const tb = (L.tasteBoost(t, prof) + 1) / 2;
      const q = Math.max(0, Math.min(1, L.quality(t) / 9));
      return { t, s: h * w.h + tb * w.t + q * w.q };
    }).sort((a, b) => b.s - a.s);
    const out = []; const seen = new Set(); const byG = {}; const byA = {};
    const keyOf = (t) => o.byAlbum
      ? (t.album || t.title || t.id).toLowerCase().replace(/\s+/g, '')
      : (t.titleKo || t.title || t.id).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const artistOf = (t) => t.artist || t.composer || t.album || '';
    const walk = (perGenre, perArtist) => {
      for (const { t } of scored) {
        if (out.length >= want) return;
        const k = keyOf(t);
        if (seen.has(k)) continue;
        const g = t.genreKo || '—';
        const a = artistOf(t);
        if (perGenre && (byG[g] || 0) >= perGenre) continue;
        if (perArtist && a && (byA[a] || 0) >= perArtist) continue;
        seen.add(k); byG[g] = (byG[g] || 0) + 1; if (a) byA[a] = (byA[a] || 0) + 1;
        out.push(t);
      }
    };
    walk(o.perGenre == null ? 2 : o.perGenre, o.perArtist == null ? 1 : o.perArtist);
    if (out.length < want) walk(o.perGenre == null ? 4 : o.perGenre + 2, 0);
    if (out.length < want) walk(0, 0);
    return out;
  };

  /* 오늘의 선반에 올릴 수 있는 곡 — 재생되고, 길이가 무난하고, 품질 점수가 낮지 않은 곡 */
  L.dailyPool = function () {
    return (L.tracks || []).filter((t) => t.stream && (t.dur || 0) >= 30 && (t.dur || 0) <= 1500 && L.quality(t) >= 2);
  };
  L.dailyTracks = function (n) { return L.daySelect(L.dailyPool(), n || 12, 'daily'); };

  /* 오늘의 작곡가 — 곡이 여러 개 있는 작곡가 중 날짜 시드로 한 명 */
  L.dailyComposer = function (n) {
    const pool = L.dailyPool().filter((t) => t.composer && !/^(traditional|작곡가 미상|unknown)$/i.test(t.composer));
    const counts = new Map();
    pool.forEach((t) => counts.set(t.composer, (counts.get(t.composer) || 0) + 1));
    const prof = L.tasteProfile();
    const ranked = [];
    counts.forEach((c, name) => {
      if (c < 3) return;
      const tb = (L.tasteBoost({ composer: name }, prof) + 1) / 2;
      ranked.push({ name, c, s: tb * 0.55 + Math.min(1, c / 80) * 0.45 });
    });
    if (!ranked.length) return null;
    ranked.sort((a, b) => b.s - a.s || (a.name < b.name ? -1 : 1));
    // 날마다 정확히 한 칸씩 — 작게 시작한 작곡가도 순서를 돌아가며 주인공이 된다
    const pool24 = ranked.slice(0, 24);
    const best = pool24[L.dayIndex() % pool24.length];
    const mine = pool.filter((t) => t.composer === best.name);
    const tracks = L.daySelect(mine, n || 4, 'composer-tracks:' + best.name, { w: { h: 0.3, t: 0.15, q: 0.55 }, perGenre: 4, perArtist: 1 });
    const sample = mine[0] || {};
    return { name: best.name, nameKo: sample.composerKo || best.name, life: sample.life || '', count: best.c, tracks };
  };

  /* 오늘의 플레이리스트 — 열두 테마 중 하나가 오늘의 주인공 */
  L.dailyPlaylist = function () {
    const list = L.playlists || [];
    if (!list.length) return null;
    const i = L.dayIndex() % list.length;
    const p = list[i];
    return Object.assign({}, p, { items: L.playlistDay(p) });
  };

  /* 플레이리스트도 날짜 시드로 매일 조금씩 다른 조합이 된다 */
  L.playlistDay = function (p) {
    const hits = (L.tracks || []).filter((t) => p.match(t) && t.stream);
    return L.daySelect(hits, p.n, 'pl:' + p.id, { byAlbum: p.byAlbum, perGenre: 4, perArtist: 2 });
  };

  /* 오늘의 테마 선반 — 열 개 중 셋, 각 선반은 날마다 곡 구성이 바뀐다 */
  L.dailyShelves = function (n) {
    const all = L.buildShelves(60);
    return L.dayShuffle(all, 'shelves').slice(0, n || 3).map((s) => {
      const hits = (L.tracks || []).filter((t) => s.match(t) && t.stream);
      const ids = L.daySelect(hits, 12, 'shelf:' + s.id, { w: { h: 0.42, t: 0.18, q: 0.40 }, perGenre: 3, perArtist: 1 }).map((t) => t.id);
      return Object.assign({}, s, { ids });
    });
  };

  /* 오늘의 그림 — 렛츠아트 피드에서 날짜 시드로 한 장 */
  L.dailyArt = function () {
    const lists = (L.art && L.art.lists) || {};
    const pools = [lists.highlights, lists.calm, lists.warm, lists.night].filter((x) => x && x.length);
    if (!pools.length) return null;
    const pool = pools[Math.min(pools.length - 1, Math.floor(L.dayHash('artpool') * pools.length))];
    return pool[Math.min(pool.length - 1, Math.floor(L.dayHash('art') * pool.length))];
  };

  /* 오늘의 묶음 — 화면 하나가 쓰는 데일리 셋트 (하루 동안 그대로) */
  L.daily = function () {
    const key = L.dayKey();
    if (L._daily && L._daily.key === key) return L._daily;
    const tracks = L.dailyTracks(12);
    // 첫 곡은 오늘의 한 장 — 너무 짧은 곡(국악 악구 등)보다 한 곡으로 들을 만한 길이를 앞세운다
    const hi = tracks.findIndex((t) => (t.dur || 0) >= 90);
    if (hi > 0) tracks.unshift(tracks.splice(hi, 1)[0]);
    L._daily = {
      key, label: L.dayLabel(), tracks, hero: tracks[0] || null,
      composer: L.dailyComposer(4), playlist: L.dailyPlaylist(), shelves: L.dailyShelves(3),
    };
    return L._daily;
  };
  L.dailyReset = function () { L._daily = null; };

  /* ---------------- 유튜브 뮤직식 자동 믹스 (전체 + 장르별) ----------------
     👍 취향 믹스 — 추천해요/별로예요의 분석 메타데이터(장르·템포·보컬·BPM·시대·악기·키워드) 가중치
     ♥ 좋아요 믹스 — 하트(♥)로 모은 곡의 결에서 이어지는 믹스
     두 축 모두 전체 장르 통합 + 장르별 카드를 만들고, 카드마다 바로 재생할 수 있는 곡 목록(ids)을 가진다. */
  const MIX_W = { g: 1.0, co: 0.55, la: 0.6, vo: 0.8, ti: 0.5, in: 0.75, kw: 0.85, mo: 0.7, bpm: 0.5 };
  L.tasteWeightMap = function (prefs) {
    const lr = {}, dr = {};
    let up = 0, down = 0;
    Object.keys(prefs || {}).forEach((key) => {
      const r = prefs[key];
      const id = key.indexOf('music:') === 0 ? key.slice(6) : key;
      const v = r && typeof r === 'object' ? r.value : r;
      const an = L.analysis && L.analysis[id];
      if (!an || (v !== 1 && v !== -1)) return;
      if (v === 1) up++; else down++;
      L.facetsOf(an).forEach((f) => {
        if (v === 1) lr[f] = (lr[f] || 0) + 1; else dr[f] = (dr[f] || 0) + 1;
      });
    });
    const wmap = {};
    Object.keys(Object.assign({}, lr, dr)).forEach((f) => {
      const w = ((lr[f] || 0) / Math.max(1, up)) - 0.65 * ((dr[f] || 0) / Math.max(1, down));
      const W = MIX_W[f.split(':')[0]] || 0.5;
      if (Math.abs(w) > 0.0005) wmap[f] = w * W;
    });
    return { wmap, up, down };
  };
  L.buildMixes = function () {
    const A = window.LetsAuth;
    const res = { taste: null, likes: null };
    const an = L.analysis || {};
    const tracks = (L.tracks || []).filter((t) => t && t.stream);
    const quality = L.quality || (() => 0);
    const gOf = (t) => (an[t.id] && an[t.id].g) || t.genreKo || '기타';
    const pickDiverse = (items, n, perGenre) => {
      const sorted = items.slice().sort((a, b) => b.s - a.s);
      const out = []; const seen = new Set(); const byG = {};
      for (const x of sorted) {
        const t = x.t; if (!t) continue;
        const key = (t.album || t.title || t.id).toLowerCase().replace(/\s+/g, '');
        if (seen.has(key)) continue;
        const g = gOf(t);
        if (perGenre && (byG[g] || 0) >= perGenre) continue;
        seen.add(key); byG[g] = (byG[g] || 0) + 1; out.push(t.id);
        if (out.length >= n) break;
      }
      return out;
    };
    const prefs = (A && A.prefs) || {};
    const likedSet = {};
    Object.keys(prefs).forEach((k) => {
      const r = prefs[k]; const v = r && typeof r === 'object' ? r.value : r;
      const id = k.indexOf('music:') === 0 ? k.slice(6) : k;
      if (v === -1) likedSet[id] = -1; else if (v === 1) likedSet[id] = 1;
    });

    /* 👍 좋아요 기반 취향 추천 믹스 (비로그인 로컬 좋아요도 즉시 반영) */
    if (A && L.analysisReady) {
      const { wmap, up, down } = L.tasteWeightMap(prefs);
      if (up > 0) {
        const scored = []; const byGenre = new Map();
        tracks.forEach((t) => {
          const a = an[t.id]; if (!a || quality(t) <= -2 || likedSet[t.id] === -1) return;
          let s = 0;
          L.facetsOf(a).forEach((f) => { if (wmap[f]) s += wmap[f]; });
          if (s <= 0) return;
          const item = { t, s: s + quality(t) * 0.012 };
          scored.push(item);
          const g = gOf(t);
          if (!byGenre.has(g)) byGenre.set(g, []);
          byGenre.get(g).push(item);
        });
        scored.sort((a, b) => b.s - a.s);
        const overall = pickDiverse(scored, 30, 3);
        const upGenres = new Set();
        Object.keys(likedSet).forEach((id) => { if (likedSet[id] === 1 && an[id]) upGenres.add(an[id].g || (L.byId[id] && L.byId[id].genreKo) || '기타'); });
        const genres = Array.from(byGenre.keys())
          .map((g) => ({ g, w: wmap['g:' + g] || 0, fav: upGenres.has(g), items: byGenre.get(g) }))
          .filter((x) => x.w > 0 || x.fav)
          .sort((a, b) => (b.w + (b.fav ? 0.05 : 0)) - (a.w + (a.fav ? 0.05 : 0)) || b.items.length - a.items.length)
          .slice(0, 4)
          .map((x) => ({ genre: x.g, title: x.g + ' 취향 믹스', ids: pickDiverse(x.items, 20, 20), w: x.w }))
          .filter((x) => x.ids.length >= 4);
        if (overall.length) res.taste = { up, down, overall: { title: '취향 믹스', sub: `좋아요 ${up}곡 · 싫어요 ${down}곡의 장르·템포·보컬·BPM·시대를 분석한 추천 믹스`, ids: overall }, genres };
      }
    }

    /* 👍 좋아요로 통합됨 — 별도 하트 믹스 없음 */
    return res;
  };

  /* ---------------- 좋아요(♥)와 취향(👍/👎) — 모든 화면 공용 ----------------
     👍 좋아요 = 곡 저장 + 취향 반영, 👎 싫어요 = 취향 추천에서 제외. 하트는 쓰지 않는다. */
  const TAG_COUNTRY = { KR: '대한민국', US: '미국', GB: '영국', DE: '독일', FR: '프랑스', IT: '이탈리아', AT: '오스트리아', RU: '러시아', PL: '폴란드', CZ: '체코', HU: '헝가리', NO: '노르웨이', FI: '핀란드', ES: '스페인', DK: '덴마크', SE: '스웨덴', BR: '브라질', AR: '아르헨티나', JP: '일본', CN: '중국', IN: '인도', UA: '우크라이나', IE: '아일랜드', MX: '멕시코', CU: '쿠바' };
  const TAG_LANG = { ko: '한국어', en: '영어', it: '이탈리아어', fr: '프랑스어', de: '독일어', ru: '러시아어', es: '스페인어', la: '라틴어', el: '그리스어' };
  const TAG_VOCAL = { m: '남성 보컬', f: '여성 보컬', x: '합창·혼성', none: '기악' };
  /* 곡의 취향 태그 — 장르·시대·보컬·템포·비트(BPM)·언어·국가·음색·무드·악기·키워드·작곡가.
     👍 추천해요·👎 별로예요를 누르면 이 태그들이 취향 프로필의 가중치로 저장된다. */
  L.trackTags = function (t) {
    if (!t) return [];
    const an = (L.analysis && L.analysis[t.id]) || null;
    const out = [];
    const add = (s) => { s = String(s || '').trim(); if (s && !out.includes(s)) out.push(s); };
    add('장르:' + (t.genreKo || (an && an.g) || ''));
    if (t.era) add('시대:' + t.era);
    if (an && an.vo) add('보컬:' + (TAG_VOCAL[an.vo] || an.vo));
    if (an && an.bpm) {
      const bpm = Number(an.bpm);
      add('템포:' + (bpm < 80 ? '느린 템포' : bpm < 120 ? '보통 템포' : '빠른 템포'));
      add('비트:' + Math.floor(bpm / 10) * 10 + ' BPM대');
    }
    if (an && an.la && an.la !== 'UNK' && an.la !== 'none') add('언어:' + (TAG_LANG[an.la] || an.la));
    else if (t.lang) add('언어:' + t.lang);
    if (an && an.co && an.co !== 'UNK') add('국가:' + (TAG_COUNTRY[an.co] || an.co));
    else if (t.country || t.region) add('국가:' + (t.country || t.region));
    if (an && an.ti) add('음색:' + an.ti);
    (t.moods || []).slice(0, 2).forEach((m) => add('무드:' + m));
    if (an && an.in) an.in.slice(0, 2).forEach((x) => add('악기:' + x));
    if (an && an.kw) an.kw.slice(0, 2).forEach((x) => add('키워드:' + x));
    if (t.composerKo || t.composer) add('작곡:' + (t.composerKo || t.composer));
    return out.slice(0, 16);
  };
  /* 분석 메타데이터를 취향 축(facet)으로 — 추천·믹스 점수 계산용 */
  L.facetsOf = function (an) {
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
  };
  L.acts = function (t, opts = {}) {
    if (!window.LetsAuth || !t) return '';
    const A = window.LetsAuth;
    const title = t.titleKo || t.title || '';
    const meta = { title, subtitle: (t.composerKo || t.composer || t.artist || ''), url: location.origin + location.pathname.replace(/[^/]*$/, '') + 'player.html?id=' + encodeURIComponent(t.id), image: (t.cover || t.art || '') };
    return '<span class="lm-acts' + (opts.cls ? ' ' + opts.cls : '') + '">' +
      A.prefBar(t.id, { title: meta.title, tags: L.trackTags(t), url: meta.url }) +
      '<button type="button" class="addbtn roll-add" data-add="' + L.esc(t.id) + '" aria-label="플레이리스트에 넣기" title="플레이리스트에 넣기">+</button>' +
      '</span>';
  };

  /* ---------------- 하단 미니 플레이어 (모든 화면 공용) ---------------- */
  /* ---------------- 재생 목록 패널 — 미니 플레이어에서 보고, 곡을 실시간으로 추가·삭제한다 ----------------
     · 지금 재생 목록(P.queue)을 그대로 편집한다. 곡을 누르면 바로 재생, X 로 빼기, 검색해서 + 로 추가.
     · 내 플레이리스트에서 재생 중이면 추가·삭제가 서버(내 플레이리스트)에도 바로 반영된다.
     · 그 밖의 재생 목록은 '플레이리스트로 저장'으로 내 플레이리스트에 담을 수 있다. */
  const QI = {
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
    save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    grip: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
    shuf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h3.5c2 0 3.2 1 4.3 2.8l2.4 4.4c1.1 1.8 2.3 2.8 4.3 2.8H21M3 17h3.5c1.4 0 2.4-.5 3.2-1.4M13.5 8.6C14.3 7.6 15.4 7 17 7h4"/><path d="m18.5 4.5 2.5 2.5-2.5 2.5M18.5 14.5l2.5 2.5-2.5 2.5"/></svg>',
    pls: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4 6h12M4 11h12M4 16h7"/><path d="M18 14v6M15 17h6"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
    eq: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="10" width="3" height="9" rx="1"/><rect x="10.5" y="5" width="3" height="14" rx="1"/><rect x="16" y="12" width="3" height="7" rx="1"/></svg>',
  };
  L.MAX_Q = 500;

  /* 손잡이(⋮⋮)를 잡아 끌어 순서를 바꾸는 공용 도우미 — 마우스·터치 모두(Pointer Events).
     opts: { rowSel, handleSel, onDrop(from, to) }  · 행의 순서는 DOM 순서가 곧 인덱스. */
  L.dragSort = function (box, opts) {
    let drag = null;
    const rows = () => Array.from(box.querySelectorAll(opts.rowSel));
    const clear = () => rows().forEach((r) => r.classList.remove('ds-over-a', 'ds-over-b'));
    box.addEventListener('pointerdown', (e) => {
      const h = e.target.closest(opts.handleSel); if (!h || (e.button && e.button !== 0)) return;
      const row = h.closest(opts.rowSel); if (!row) return;
      e.preventDefault();
      const all = rows();
      drag = { row, h, from: all.indexOf(row), to: all.indexOf(row), y0: e.clientY, id: e.pointerId, tops: all.map((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; }), sc: box.scrollTop, sc0: box.scrollTop };
      try { h.setPointerCapture(e.pointerId); } catch (_) { /* 무시 */ }
      row.classList.add('ds-drag'); box.classList.add('ds-active');
    });
    box.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dy = e.clientY - drag.y0 + (box.scrollTop - drag.sc0);
      drag.row.style.transform = 'translateY(' + dy + 'px)';
      // 가장자리에 가까우면 목록을 자동으로 스크롤
      const br = box.getBoundingClientRect();
      if (e.clientY < br.top + 36) box.scrollTop -= 10; else if (e.clientY > br.bottom - 36) box.scrollTop += 10;
      const all = rows();
      const y = e.clientY;
      let to = drag.from;
      all.forEach((r, i) => { if (r === drag.row) return; const b = r.getBoundingClientRect(); const mid = b.top + b.height / 2; if (i > drag.from && y > mid) to = i; if (i < drag.from && y < mid && to === drag.from) to = i; });
      drag.to = to; clear();
      if (to !== drag.from) all[to].classList.add(to > drag.from ? 'ds-over-b' : 'ds-over-a');
    });
    const end = (e, cancel) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      try { d.h.releasePointerCapture(d.id); } catch (_) { /* 무시 */ }
      d.row.classList.remove('ds-drag'); d.row.style.transform = ''; box.classList.remove('ds-active'); clear();
      if (!cancel && d.to !== d.from) opts.onDrop(d.from, d.to);
    };
    box.addEventListener('pointerup', (e) => end(e, false));
    box.addEventListener('pointercancel', (e) => end(e, true));
  };
  /* ---------------- 공용 SVG 아이콘 (플레이바·드로어 통일) ---------------- */
  const PBI = {
    shuf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h3.5c2 0 3.2 1 4.3 2.8l2.4 4.4c1.1 1.8 2.3 2.8 4.3 2.8H21M3 17h3.5c1.4 0 2.4-.5 3.2-1.4M13.5 8.6C14.3 7.6 15.4 7 17 7h4"/><path d="m18.5 4.5 2.5 2.5-2.5 2.5M18.5 14.5l2.5 2.5-2.5 2.5"/></svg>',
    rep: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
    rep1: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/><path d="M11 10.5l1.5-1v5" stroke-width="2"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h2.2v14H6zM18 5.5v13L9.5 12z"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M15.8 5H18v14h-2.2zM6 5.5v13L14.5 12z"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z"/></svg>',
    plist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5h12v17l-6-4-6 4z"/><path d="M12 7.5v5M9.5 10h5"/></svg>',
    queue: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h12M4 12h12M4 18h8"/><path d="m17 14 4 3-4 3z"/></svg>',
    vol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h3l4-3v12l-4-3H4z"/><path class="vw1" d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path class="vw2" d="M18 6.5a7.6 7.6 0 0 1 0 11"/></svg>',
    frame: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  };
  L.PBI = PBI;

  /* ---------------- 전 화면 공용: 곡을 플레이리스트에 담기 모달 (로그인·비로그인 모두 지원) ---------------- */
  L.openAddToPlaylist = async function (trackId) {
    const id = trackId || (L.player.current && L.player.current.id);
    if (!id) { L.toast('먼저 재생하거나 선택할 곡을 골라 주세요'); return; }
    const t = L.byId[id];
    const A = window.LetsAuth;
    const isServer = !!(A && A.token);
    document.querySelectorAll('.lm-plmodal').forEach((x) => x.remove());
    const modal = document.createElement('div');
    modal.className = 'lm-plmodal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', '플레이리스트에 담기');
    modal.innerHTML = `
      <div class="lm-plmodal-bd" data-plm="close"></div>
      <div class="lm-plmodal-box">
        <div class="lm-plmodal-head">
          <div class="lm-plmodal-track">
            ${t ? '<span class="lm-plmodal-th">' + L.cover(t) + '</span>' : ''}
            <div class="lm-plmodal-tx">
              <b>플레이리스트에 담기</b>
              <span>${L.esc(t ? (t.titleKo || t.title) : id)}</span>
            </div>
          </div>
          <button type="button" class="qp-ic" data-plm="close" aria-label="닫기">${QI.x}</button>
        </div>
        ${!isServer ? '<div class="lm-plmodal-note">이 기기에 바로 저장됩니다 · <button type="button" class="lm-linkbtn" data-plm="login">로그인</button>하면 서버에 동기화됩니다</div>' : ''}
        <form class="lm-plmodal-new" data-plm-new>
          <input type="text" maxlength="60" placeholder="새 플레이리스트 이름으로 바로 만들기…" aria-label="새 플레이리스트 이름">
          <button type="submit" class="qp-btn">＋ 만들어 담기</button>
        </form>
        <div class="lm-plmodal-list" data-plm-list><p class="qp-empty">불러오는 중…</p></div>
      </div>`;
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.addEventListener('click', (e) => {
      const b = e.target.closest('[data-plm]');
      if (!b) return;
      if (b.dataset.plm === 'close') close();
      if (b.dataset.plm === 'login') { close(); const lb = document.querySelector('[data-lauth="login"]'); if (lb) lb.click(); }
    });
    const onEsc = (e) => { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onEsc); } };
    document.addEventListener('keydown', onEsc);

    const listBox = modal.querySelector('[data-plm-list]');
    const renderList = async () => {
      let pls = [];
      let membership = new Map();
      if (isServer) {
        try {
          pls = await A.myPlaylists(true);
          await Promise.all(pls.map(async (p) => {
            try { const d = await A.playlistItems(p.id); membership.set(p.id, (d.items || []).includes(id)); } catch (_) { membership.set(p.id, false); }
          }));
        } catch (e) { listBox.innerHTML = '<p class="qp-empty">플레이리스트를 불러오지 못했습니다.</p>'; return; }
      } else {
        pls = L.localPl.list().map((p) => ({ id: p.id, name: p.name, count: (p.items || []).length, items: p.items || [] }));
        pls.forEach((p) => membership.set(p.id, p.items.includes(id)));
      }
      if (!pls.length) {
        listBox.innerHTML = '<p class="qp-empty">아직 만든 플레이리스트가 없습니다. 위 입력창에서 새 플레이리스트를 만들어 바로 담아 보세요.</p>';
        return;
      }
      listBox.innerHTML = pls.map((p) => {
        const has = !!membership.get(p.id);
        return `<button type="button" class="lm-plmodal-row${has ? ' has' : ''}" data-toggle-pl="${L.esc(p.id)}" data-name="${L.esc(p.name)}" aria-pressed="${has}">
          <span class="lm-plmodal-chk">${has ? QI.check : QI.plus}</span>
          <span class="lm-plmodal-name"><b>${L.esc(p.name)}</b><em>${p.count}곡</em></span>
          <span class="lm-plmodal-st">${has ? '담김' : '담기'}</span>
        </button>`;
      }).join('');
      listBox.querySelectorAll('[data-toggle-pl]').forEach((row) => {
        row.addEventListener('click', async () => {
          const pid = row.dataset.togglePl, pname = row.dataset.name;
          const had = row.getAttribute('aria-pressed') === 'true';
          row.disabled = true;
          try {
            if (isServer) {
              if (had) { await A.removeFromPlaylist(pid, id); L.toast(pname + '에서 뺐습니다'); }
              else { await A.addToPlaylist(pid, id); L.toast(pname + '에 담았습니다'); }
            } else {
              if (had) { L.localPl.removeTrack(pid, id); L.toast(pname + '에서 뺐습니다'); }
              else { L.localPl.addTrack(pid, id); L.toast(pname + '에 담았습니다'); }
            }
            if (L.player.plId === pid) {
              if (had) { const idx = L.player.queue.indexOf(id); if (idx >= 0) L.player.removeAt(idx); }
              else L.player.add(id);
            }
            await renderList();
          } catch (err) { L.toast('변경하지 못했습니다. 잠시 후 다시 시도해 주세요.'); row.disabled = false; }
        });
      });
    };

    const form = modal.querySelector('[data-plm-new]');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const inp = form.querySelector('input');
      const name = String(inp.value || '').trim().slice(0, 60);
      if (!name) { inp.focus(); return; }
      try {
        if (isServer) {
          const pl = await A.createPlaylist(name, '');
          await A.addToPlaylist(pl.id, id);
        } else {
          L.localPl.create(name, [id]);
        }
        inp.value = '';
        L.toast('"' + name + '" 플레이리스트를 만들고 곡을 담았습니다');
        await renderList();
      } catch (err) { L.toast('플레이리스트를 만들지 못했습니다'); }
    });

    await renderList();
  };

  /* ---------------- 전 화면 공용: 통합 재생목록 · 플레이리스트 드로어 ---------------- */
  L.queuePanel = function (mini, listBtn, opts) {
    if (L._qpanel) return L._qpanel;
    const P = L.player;
    const A = () => window.LetsAuth;
    const isServer = () => !!(A() && A().token);
    const panel = document.createElement('aside');
    panel.className = 'queue-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '재생 목록 및 플레이리스트');
    panel.innerHTML = `
      <div class="qp-head">
        <div class="qp-ttl"><b>재생 목록</b><span class="qp-count">0곡</span></div>
        <button type="button" class="qp-ic" data-qp="close" aria-label="재생 목록 닫기" title="닫기">${QI.x}</button>
        <span class="qp-src"></span>
      </div>
      <div class="qp-tabs" role="tablist">
        <button type="button" role="tab" data-qp="tab-q" aria-selected="true">현재 재생목록</button>
        <button type="button" role="tab" data-qp="tab-p" aria-selected="false">내 플레이리스트</button>
      </div>
      <div class="qp-pane qp-pane-q">
        <!-- 2026-12-23 v4 — 순서: 탭 / 검색 / 검색 결과 / 한 줄 도구막대(재생 설정 | 목록 관리) / 목록 -->
        <div class="qp-add">
          ${QI.search}
          <input type="search" class="qp-q" placeholder="곡·작곡가·연주자 검색" aria-label="곡·작곡가·연주자를 검색해 재생목록에 추가" autocomplete="off">
        </div>
        <ul class="qp-res" hidden></ul>
        <!-- 같은 기능끼리 한 줄로: 왼쪽 = 재생 설정(셔플·반복·취침), 오른쪽 = 목록 관리(저장·비우기) -->
        <div class="qp-tools">
          <div class="qp-grp qp-grp-play" role="group" aria-label="재생 설정">
            <button type="button" class="qp-ic qp-shuf" data-qp="shuffle" aria-pressed="false" aria-label="셔플" title="셔플 — 무작위 순서로 재생">${PBI.shuf}</button>
            <button type="button" class="qp-ic qp-rep" data-qp="repeat" aria-label="반복 모드" title="전체 반복">${PBI.rep}</button>
            <button type="button" class="qp-ic qp-sleepbtn" data-qp="sleep" aria-expanded="false" aria-controls="qpSleep" aria-label="취침 타이머" title="취침 타이머">${QI.moon}<span class="qp-sleep-lbl" hidden>취침 타이머</span></button>
          </div>
          <div class="qp-grp qp-grp-list" role="group" aria-label="목록 관리">
            <button type="button" class="qp-btn" data-qp="save" aria-label="플레이리스트로 저장" title="내 플레이리스트로 저장">${QI.save}<span>저장</span></button>
            <button type="button" class="qp-btn" data-qp="clear" aria-label="목록 비우기 (현재 곡만 남김)" title="목록 비우기 — 현재 곡만 남깁니다">${QI.x}<span>비우기</span></button>
          </div>
        </div>
        <div class="qp-cur" hidden></div>
        <div class="qp-sleep" id="qpSleep" role="group" aria-label="취침 타이머" hidden>
          <button type="button" data-qp="sleep-set" data-v="0">끄기</button>
          <button type="button" data-qp="sleep-set" data-v="15">15분</button>
          <button type="button" data-qp="sleep-set" data-v="30">30분</button>
          <button type="button" data-qp="sleep-set" data-v="60">1시간</button>
          <button type="button" data-qp="sleep-set" data-v="90">1시간 30분</button>
          <button type="button" data-qp="sleep-set" data-v="track">이 곡이 끝나면</button>
        </div>
        <ol class="qp-list"></ol>
      </div>
      <div class="qp-pane qp-pane-p" hidden>
        <div class="qp-pls"></div>
      </div>`;

    const scrim = document.createElement('div');
    scrim.className = 'qp-scrim';
    scrim.setAttribute('aria-hidden', 'true');
    document.body.appendChild(scrim);
    document.body.appendChild(panel);
    scrim.addEventListener('click', () => open(false));

    const $ = (sel) => panel.querySelector(sel);
    const list = $('.qp-list'), res = $('.qp-res'), qin = $('.qp-q');
    const nameOf = (t) => t.titleKo || t.title || '';
    const subOf = (t) => [t.composerKo || t.composer, t.artist].filter(Boolean).join(' · ') || t.genreKo || '';
    /* 곡 길이 — 아티스트 오른쪽에 '아티스트 · 5:11' 로 표시. 길이 정보가 없으면 표시하지 않는다 */
    const durTxt = (t) => { const d = Number(t && t.dur); return Number.isFinite(d) && d > 0 ? L.fmt(d) : ''; };
    const subDur = (t) => { const sub = L.esc(subOf(t)), d = durTxt(t); return (sub ? '<span class="qp-sub">' + sub + '</span>' : '') + (d ? (sub ? '<span class="qp-dot" aria-hidden="true">·</span>' : '') + '<span class="qp-dur">' + d + '</span>' : ''); };
    const GRIP_LABEL = '끌어서 순서 바꾸기 (위·아래 화살표 키로도 이동)';
    const gripBtn = () => `<button type="button" class="qp-grip" data-qp="grip" aria-label="${GRIP_LABEL}" title="끌어서 순서 바꾸기">${QI.grip}</button>`;
    const norm = (x) => String(x || '').toLowerCase().replace(/\s+/g, '');
    let activePlDetail = null; // { id, name, items, server }

    function updateBadges() {
      const n = P.queue.length;
      const txt = n > 99 ? '99+' : String(n);
      document.querySelectorAll('.mp-listn').forEach((b) => { b.textContent = txt; });
    }

    function paintRepeatBtn(btn) {
      if (!btn) return;
      const m = P.repeat;
      btn.innerHTML = m === 'one' ? PBI.rep1 : PBI.rep;
      btn.classList.toggle('on', m !== 'off');
      btn.dataset.repeat = m;
      const label = m === 'one' ? '한 곡 반복 중 (누르면 반복 끄기)' : m === 'all' ? '전체 반복 중 (누르면 한 곡 반복)' : '반복 꺼짐 (누르면 전체 반복)';
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }

    let sleepTick = 0;
    function paintSleep() {
      const st = P.sleepState, sb = panel.querySelector('.qp-sleepbtn'); if (!sb) return;
      const label = !st ? '취침 타이머' : st.mode === 'track' ? '취침 · 곡 끝까지' : '취침 ' + Math.max(1, Math.ceil(st.left / 60)) + '분 남음';
      const lbl = sb.querySelector('span'); if (lbl) lbl.textContent = !st ? '' : st.mode === 'track' ? '곡 끝' : Math.max(1, Math.ceil(st.left / 60)) + '분';
      if (lbl) lbl.hidden = !st;
      sb.classList.toggle('on', !!st); sb.setAttribute('aria-label', label); sb.title = label;
      panel.querySelectorAll('[data-qp="sleep-set"]').forEach((c) => {
        const v = c.dataset.v; c.setAttribute('aria-pressed', String(!st ? v === '0' : st.mode === 'track' ? v === 'track' : Number(v) === st.min));
      });
      clearInterval(sleepTick); sleepTick = st && st.mode === 'time' ? setInterval(paintSleep, 15000) : 0;
    }
    P.on('sleep', paintSleep);

    async function syncQueueToActivePl() {
      if (!P.plId) return;
      if (String(P.plId).startsWith('local:')) {
        L.localPl.setItems(P.plId, P.queue.slice());
      } else if (isServer()) {
        try { await A().setPlaylistItems(P.plId, P.queue.slice(0, L.MAX_Q)); } catch (_) { L.toast('순서를 저장하지 못했습니다'); }
      }
    }

    function paintList() {
      if (list.classList.contains('ds-active')) return;
      const n = P.queue.length;
      $('.qp-count').textContent = n + ' / ' + L.MAX_Q + '곡';
      const sb = $('[data-qp="shuffle"]'); sb.setAttribute('aria-pressed', String(P.shuffle)); sb.classList.toggle('on', P.shuffle);
      paintRepeatBtn($('[data-qp="repeat"]'));
      updateBadges();
      $('.qp-src').textContent = P.plId ? '내 플레이리스트 · ' + (P.plName || '') + ' — 편집이 바로 반영됩니다' : '';
      const saveBtn = $('[data-qp="save"]');
      if (saveBtn && !saveBtn.hasAttribute('data-lds-done')) saveBtn.hidden = !!P.plId || !n;
      const curBox = $('.qp-cur');
      if (curBox) {
        /* '현재 곡' 상자는 재생목록과 기능이 겹쳐 없앴다. 다만 현재 곡이 재생목록에 없을 때만 '목록에 추가'를 한 줄로 남긴다 */
        const curTrack = (P.mode === "playing" && P.current) ? P.current : (L._heroTrack || P.current || (P.queue.length ? L.byId[P.queue[P.index >= 0 ? P.index : 0]] : null));
        if (curTrack && !P.queue.includes(curTrack.id)) {
          curBox.hidden = false;
          curBox.innerHTML = `<span class="qp-cur-meta"><span class="qp-cur-lbl">현재 곡</span><b>${L.esc(nameOf(curTrack))}</b></span>`
            + `<button type="button" class="qp-btn" data-qp="cur-add" data-id="${L.esc(curTrack.id)}">${QI.plus}<span>목록에 추가</span></button>`;
        } else {
          curBox.hidden = true;
          curBox.innerHTML = '';
        }
      }
      if (!n) { list.innerHTML = '<li class="qp-empty">재생 목록이 비어 있습니다. 위 검색창에서 곡을 추가하거나 다른 곡을 재생해 보세요.</li>'; return; }
      list.innerHTML = P.queue.map((id, i) => {
        const t = L.byId[id];
        if (!t) return '';
        const cur = i === P.index;
        return `<li class="qp-row${cur ? ' on' : ''}" data-i="${i}" data-id="${L.esc(id)}">
          ${gripBtn()}
          <button type="button" class="qp-play" data-qp="go" aria-label="${L.esc(nameOf(t))} 재생">
            <span class="qp-th">${L.cover(t)}</span>
            <span class="qp-tx"><b>${L.esc(nameOf(t))}</b><em>${subDur(t)}</em></span>
            ${cur ? '<span class="qp-mark">' + QI.eq + '</span>' : ''}
          </button>
          <button type="button" class="qp-ic sm" data-qp="to-pl" aria-label="플레이리스트에 담기" title="플레이리스트에 담기">${QI.plus}</button>
          <button type="button" class="qp-ic sm" data-qp="rm" aria-label="재생 목록에서 빼기" title="빼기">${QI.x}</button>
        </li>`;
      }).join('');
      const on = list.querySelector('.qp-row.on');
      if (on && panel.classList.contains('on') && !list._userScrolled) on.scrollIntoView({ block: 'nearest' });
    }

    async function runSearch() {
      const v = norm(qin.value);
      if (!v) { res.hidden = true; res.innerHTML = ''; return; }
      if (!L._allPromise) { res.hidden = false; res.innerHTML = '<li class="qp-empty">곡 목록을 불러오는 중…</li>'; }
      await L.loadAll();
      if (norm(qin.value) !== v) return;
      const hits = [];
      for (const t of L.tracks) {
        if (norm([t.titleKo, t.title, t.composerKo, t.composer, t.artist].join(' ')).includes(v)) { hits.push(t); if (hits.length >= 8) break; }
      }
      res.hidden = false;
      res.innerHTML = hits.length ? hits.map((t) => {
        const has = P.queue.includes(t.id);
        return `<li class="qp-hit" data-id="${L.esc(t.id)}">
          <span class="qp-th">${L.cover(t)}</span>
          <span class="qp-tx"><b>${L.esc(nameOf(t))}</b><em>${L.esc(subOf(t))}</em></span>
          <button type="button" class="qp-ic add${has ? ' done' : ''}" data-qp="add" ${has ? 'disabled' : ''} aria-label="${has ? '이미 담긴 곡' : '재생 목록에 추가'}" title="${has ? '이미 담긴 곡' : '추가'}">${has ? QI.check : QI.plus}</button></li>`;
      }).join('') : '<li class="qp-empty">검색 결과가 없습니다.</li>';
    }
    let st = null;
    qin.addEventListener('input', () => { clearTimeout(st); st = setTimeout(runSearch, 180); });
    qin.addEventListener('keydown', (e) => { if (e.key === 'Escape') { qin.value = ''; runSearch(); e.stopPropagation(); } });

    async function syncRemove(id) {
      if (!P.plId) return;
      if (String(P.plId).startsWith('local:')) { L.localPl.removeTrack(P.plId, id); return; }
      if (!isServer()) return;
      try { await A().removeFromPlaylist(P.plId, id); } catch (e) { L.toast('내 플레이리스트에서 빼지 못했습니다.'); }
    }
    async function syncAdd(id) {
      if (!P.plId) return;
      if (String(P.plId).startsWith('local:')) { L.localPl.addTrack(P.plId, id); return; }
      if (!isServer() || P.queue.length > L.MAX_Q) return;
      try { await A().addToPlaylist(P.plId, id); } catch (e) { L.toast('내 플레이리스트에 담지 못했습니다.'); }
    }

    /* ---- 내 플레이리스트 탭 (목록 + 상세 편집기, 로그인·비로그인 모두 완전 지원) ---- */
    function showTab(k) {
      panel.dataset.tab = k;
      panel.querySelectorAll('.qp-tabs [role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.qp === 'tab-' + k)));
      panel.querySelector('.qp-pane-q').hidden = k !== 'q';
      panel.querySelector('.qp-pane-p').hidden = k !== 'p';
      if (k === 'p') {
        if (activePlDetail) paintPlDetail(activePlDetail.id, activePlDetail.name);
        else paintPls();
      }
    }

    async function fetchAllPlaylists() {
      if (isServer()) {
        const list = await A().myPlaylists(true);
        return { server: true, items: list.map((p) => ({ id: p.id, name: p.name, count: p.count || 0, preview: [] })) };
      }
      const list = L.localPl.list();
      return { server: false, items: list.map((p) => ({ id: p.id, name: p.name, count: (p.items || []).length, preview: (p.items || []).slice(0, 4) })) };
    }

    async function fetchPlaylistItems(id) {
      if (String(id).startsWith('local:') || !isServer()) {
        const p = L.localPl.get(id);
        return p ? { id: p.id, name: p.name, items: (p.items || []).slice(), server: false } : null;
      }
      const res = await A().playlistItems(id);
      return { id, name: (res.playlist && res.playlist.name) || '플레이리스트', items: (res.items || []).slice(), server: true };
    }

    async function paintPls() {
      activePlDetail = null;
      const box = $('.qp-pls');
      box.innerHTML = '<p class="qp-empty">불러오는 중…</p>';
      let data;
      try { data = await fetchAllPlaylists(); } catch (e) { box.innerHTML = '<p class="qp-empty">플레이리스트를 불러오지 못했습니다.</p>'; return; }
      const curT = P.current;
      box.innerHTML = `
        <div class="qp-pl-bar">
          <form class="qp-pl-new" data-qp-new>
            <input type="text" maxlength="60" placeholder="새 플레이리스트 이름…" aria-label="새 플레이리스트 이름">
            <button type="submit" class="qp-btn">＋ 만들기</button>
          </form>
          ${curT ? '<button type="button" class="qp-btn qp-btn-acc" data-qp="add-cur">' + QI.plus + '<span>현재 곡 담기</span></button>' : ''}
        </div>
        ${!data.server ? '<div class="qp-pl-hint">이 기기에 저장됩니다 · <button type="button" class="lm-linkbtn" data-qp="login">로그인</button>하면 모든 기기에 동기화</div>' : ''}
        ${data.items.length ? '<div class="qp-pl-grid">' + data.items.map((p) => {
          const thumbs = (p.preview || []).map((tid) => L.byId[tid]).filter(Boolean).slice(0, 4);
          return `<div class="qp-pl${P.plId === p.id ? ' on' : ''}" data-pl="${L.esc(p.id)}" data-name="${L.esc(p.name)}">
            <button type="button" class="qp-pl-open" data-qp="pl-open" aria-label="${L.esc(p.name)} 열기·편집">
              <span class="qp-pl-art">${thumbs.length ? thumbs.map((t) => L.cover(t)).join('') : QI.pls}</span>
              <span class="qp-pltx"><b>${L.esc(p.name)}</b><em>${p.count}곡${P.plId === p.id ? ' · 재생 중' : ''}</em></span>
            </button>
            <button type="button" class="qp-ic sm" data-qp="pl-play" aria-label="${L.esc(p.name)} 재생" title="바로 재생">${QI.play}</button>
            <button type="button" class="qp-ic sm" data-qp="pl-shuf" aria-label="${L.esc(p.name)} 셔플 재생" title="셔플 재생">${PBI.shuf}</button>
            <button type="button" class="qp-ic sm" data-qp="pl-add" aria-label="재생목록 뒤에 추가" title="재생목록 뒤에 추가">${QI.plus}</button>
            <button type="button" class="qp-ic sm" data-qp="pl-ren" aria-label="이름 변경" title="이름 변경">${PBI.edit}</button>
            <button type="button" class="qp-ic sm" data-qp="pl-del" aria-label="삭제" title="삭제">${PBI.trash}</button>
          </div>`;
        }).join('') + '</div>' : '<p class="qp-empty">아직 만든 플레이리스트가 없습니다. 위에서 새 플레이리스트를 만들어 보세요.</p>'}`;

      const form = box.querySelector('[data-qp-new]');
      if (form) form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const inp = form.querySelector('input');
        const name = String(inp.value || '').trim().slice(0, 60);
        if (!name) { inp.focus(); return; }
        try {
          if (isServer()) await A().createPlaylist(name, '');
          else L.localPl.create(name, []);
          L.toast('"' + name + '" 플레이리스트를 만들었습니다');
          await paintPls();
        } catch (_) { L.toast('플레이리스트를 만들지 못했습니다'); }
      });
    }

    async function paintPlDetail(plId, fallbackName) {
      const box = $('.qp-pls');
      box.innerHTML = '<p class="qp-empty">플레이리스트 불러오는 중…</p>';
      let detail;
      try { detail = await fetchPlaylistItems(plId); } catch (_) { detail = null; }
      if (!detail) { L.toast('플레이리스트를 찾지 못했습니다'); return paintPls(); }
      if (!detail.name && fallbackName) detail.name = fallbackName;
      activePlDetail = detail;
      const tracks = detail.items.map((id) => L.byId[id]).filter(Boolean);
      const totalDur = tracks.reduce((s, t) => s + (t.dur || 0), 0);
      const curT = P.current;
      const curIn = curT && detail.items.includes(curT.id);
      const frameRef = detail.server ? null : (detail.id === LPL_DEFAULT_ID ? 'mine' : detail.id);

      box.innerHTML = `
        <div class="qp-pld-head">
          <button type="button" class="qp-ic" data-qp="pl-back" aria-label="목록으로 돌아가기" title="목록으로">${PBI.back}</button>
          <div class="qp-pld-ttl">
            <b>${L.esc(detail.name)}</b>
            <span>${tracks.length}곡 · ${L.fmtLong(totalDur)}</span>
          </div>
          <button type="button" class="qp-ic sm" data-qp="pld-ren" aria-label="이름 변경" title="이름 변경">${PBI.edit}</button>
          <button type="button" class="qp-ic sm" data-qp="pld-del" aria-label="삭제" title="삭제">${PBI.trash}</button>
        </div>
        <div class="qp-tools">
          <button type="button" class="qp-btn qp-btn-acc" data-qp="pld-play">${QI.play}<span>전체 재생</span></button>
          <button type="button" class="qp-btn" data-qp="pld-shuf">${PBI.shuf}<span>셔플</span></button>
          ${curT ? '<button type="button" class="qp-btn" data-qp="pld-addcur" ' + (curIn ? 'disabled' : '') + '>' + (curIn ? QI.check : QI.plus) + '<span>' + (curIn ? '현재 곡 담김' : '현재 곡 추가') + '</span></button>' : ''}
          ${frameRef ? '<a class="qp-btn" href="' + L.frameHref(frameRef, { theme: localStorage.getItem('letsmusic.frameTheme') || 'mood', go: 1 }) + '">' + PBI.frame + '<span>액자</span></a>' : ''}
        </div>
        <div class="qp-add">
          ${QI.search}
          <input type="search" class="qp-pld-q" placeholder="이 플레이리스트에 곡 검색해 추가…" aria-label="플레이리스트에 추가할 곡 검색" autocomplete="off">
        </div>
        <ul class="qp-res qp-pld-res" hidden></ul>
        <ol class="qp-list qp-pld-list">
          ${tracks.length ? tracks.map((t, i) => {
            const on = P.current && P.current.id === t.id && P.plId === detail.id;
            return `<li class="qp-row${on ? ' on' : ''}" data-i="${i}" data-id="${L.esc(t.id)}">
              ${gripBtn()}
              <button type="button" class="qp-play" data-qp="pld-go" aria-label="${L.esc(nameOf(t))} 재생">
                <span class="qp-th">${L.cover(t)}</span>
                <span class="qp-tx"><b>${L.esc(nameOf(t))}</b><em>${subDur(t)}</em></span>
                ${on ? '<span class="qp-mark">' + QI.eq + '</span>' : ''}
              </button>
              <button type="button" class="qp-ic sm" data-qp="pld-rm" aria-label="플레이리스트에서 빼기" title="빼기">${QI.x}</button>
            </li>`;
          }).join('') : '<li class="qp-empty">아직 곡이 없습니다. 위 검색창에서 곡을 추가하거나 현재 재생 중인 곡을 담아 보세요.</li>'}
        </ol>`;

      const dList = box.querySelector('.qp-pld-list');
      L.dragSort(dList, {
        rowSel: '.qp-row',
        handleSel: '.qp-grip',
        async onDrop(from, to) {
          if (!activePlDetail) return;
          const items = activePlDetail.items.slice();
          const [moved] = items.splice(from, 1);
          items.splice(to, 0, moved);
          await savePlDetailItems(items);
        }
      });
      dList.addEventListener('keydown', async (e) => {
        const h = e.target.closest('.qp-grip'); if (!h || !activePlDetail) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        const i = parseInt(h.closest('.qp-row').dataset.i, 10);
        const to = e.key === 'ArrowUp' ? i - 1 : i + 1;
        if (to < 0 || to >= activePlDetail.items.length) return;
        const items = activePlDetail.items.slice();
        const [x] = items.splice(i, 1); items.splice(to, 0, x);
        await savePlDetailItems(items);
        const nh = dList.querySelector('.qp-row[data-i="' + to + '"] .qp-grip'); if (nh) nh.focus();
      });

      const dIn = box.querySelector('.qp-pld-q');
      const dRes = box.querySelector('.qp-pld-res');
      let dt = null;
      const runDetailSearch = async () => {
        const v = norm(dIn.value);
        if (!v) { dRes.hidden = true; dRes.innerHTML = ''; return; }
        await L.loadAll();
        if (norm(dIn.value) !== v) return;
        const hits = [];
        for (const t of L.tracks) {
          if (norm([t.titleKo, t.title, t.composerKo, t.composer, t.artist].join(' ')).includes(v)) { hits.push(t); if (hits.length >= 8) break; }
        }
        dRes.hidden = false;
        dRes.innerHTML = hits.length ? hits.map((t) => {
          const has = activePlDetail && activePlDetail.items.includes(t.id);
          return `<li class="qp-hit" data-id="${L.esc(t.id)}">
            <span class="qp-th">${L.cover(t)}</span>
            <span class="qp-tx"><b>${L.esc(nameOf(t))}</b><em>${L.esc(subOf(t))}</em></span>
            <button type="button" class="qp-ic add${has ? ' done' : ''}" data-qp="pld-addhit" ${has ? 'disabled' : ''} aria-label="${has ? '이미 담긴 곡' : '추가'}">${has ? QI.check : QI.plus}</button>
          </li>`;
        }).join('') : '<li class="qp-empty">검색 결과가 없습니다.</li>';
      };
      dIn.addEventListener('input', () => { clearTimeout(dt); dt = setTimeout(runDetailSearch, 180); });
      dIn.addEventListener('keydown', (e) => { if (e.key === 'Escape') { dIn.value = ''; runDetailSearch(); e.stopPropagation(); } });
    }

    async function savePlDetailItems(items) {
      if (!activePlDetail) return;
      activePlDetail.items = items;
      try {
        if (activePlDetail.server) await A().setPlaylistItems(activePlDetail.id, items);
        else L.localPl.setItems(activePlDetail.id, items);
        if (P.plId === activePlDetail.id) {
          const curId = P.current && P.current.id;
          const idx = curId ? items.indexOf(curId) : 0;
          P.setQueue(items, Math.max(0, idx));
          P.emit('queue', P.queue);
        }
        await paintPlDetail(activePlDetail.id, activePlDetail.name);
      } catch (_) { L.toast('플레이리스트 순서를 저장하지 못했습니다'); }
    }

    async function promptText(msg, def, title) {
      return window.LDSC && window.LDSC.prompt
        ? await window.LDSC.prompt(msg, def, { title: title || '입력', okText: '확인' })
        : window.prompt(msg, def);
    }

    async function plAction(b) {
      const row = b.closest('.qp-pl'), id = row.dataset.pl, name = row.dataset.name, act = b.dataset.qp;
      if (act === 'pl-open') { await paintPlDetail(id, name); return; }
      if (act === 'pl-ren') {
        const next = String((await promptText('새 플레이리스트 이름', name, '이름 변경')) || '').trim().slice(0, 60);
        if (!next || next === name) return;
        try {
          if (String(id).startsWith('local:') || !isServer()) L.localPl.rename(id, next);
          else await A().renamePlaylist(id, next);
          if (P.plId === id) P.plName = next;
          L.toast('이름을 변경했습니다');
          await paintPls();
        } catch (_) { L.toast('이름을 변경하지 못했습니다'); }
        return;
      }
      if (act === 'pl-del') {
        const ok = window.LDSC && window.LDSC.confirm
          ? await window.LDSC.confirm('"' + name + '" 플레이리스트를 삭제할까요?', { title: '플레이리스트 삭제', okText: '삭제' })
          : window.confirm('"' + name + '" 플레이리스트를 삭제할까요?');
        if (!ok) return;
        try {
          if (String(id).startsWith('local:') || !isServer()) L.localPl.remove(id);
          else await A().deletePlaylist(id);
          if (P.plId === id) { P.plId = null; P.plName = ''; }
          L.toast('플레이리스트를 삭제했습니다');
          await paintPls();
        } catch (_) { L.toast('삭제하지 못했습니다'); }
        return;
      }
      const pl = await fetchPlaylistItems(id);
      const ids = (pl && pl.items || []).filter((x) => L.byId[x]);
      if (!ids.length) { L.toast('이 플레이리스트에는 아직 곡이 없습니다'); return; }
      if (act === 'pl-add') { const n = P.addMany(ids); L.toast(n ? n + '곡을 재생 목록 뒤에 추가했습니다' : '이미 모두 담겨 있거나 500곡 한도에 도달했습니다'); return; }
      if (act === 'pl-shuf') P.setShuffle(true);
      const start = act === 'pl-shuf' ? ids[Math.floor(Math.random() * ids.length)] : ids[0];
      P.play(start, ids, { id, name });
      showTab('q'); L.toast(name + ' · ' + ids.length + '곡을 재생합니다');
    }

    panel.addEventListener('click', async (e) => {
      e._inQP = true;
      const b = e.target.closest('[data-qp]'); if (!b) return;
      const act = b.dataset.qp;
      if (act === 'login') { const lb = document.querySelector('[data-lauth="login"]'); if (lb) lb.click(); return; }
      if (act === 'close') { open(false); if (listBtn) listBtn.focus(); return; }
      if (act === 'shuffle') { P.setShuffle(!P.shuffle); paintList(); L.toast(P.shuffle ? '셔플 재생을 켰습니다' : '셔플 재생을 껐습니다'); return; }
      if (act === 'repeat') {
        const m = P.cycleRepeat();
        paintRepeatBtn(b);
        L.toast(m === 'one' ? '한 곡 반복' : m === 'all' ? '전체 반복' : '반복 끄기');
        return;
      }
      if (act === 'sleep') { const bx = panel.querySelector('#qpSleep'); bx.hidden = !bx.hidden; b.setAttribute('aria-expanded', String(!bx.hidden)); return; }
      if (act === 'sleep-set') {
        const v = b.dataset.v; P.setSleep(v === 'track' ? 'track' : Number(v));
        L.toast(v === '0' ? '취침 타이머를 껐습니다' : v === 'track' ? '지금 곡이 끝나면 재생을 멈춥니다' : (v === '60' ? '1시간' : v === '90' ? '1시간 30분' : v + '분') + ' 뒤에 서서히 줄여 멈춥니다');
        return;
      }
      if (act === 'tab-q' || act === 'tab-p') { showTab(act === 'tab-p' ? 'p' : 'q'); return; }
      if (act === 'add-cur') { const t = P.current || L._heroTrack; L.openAddToPlaylist(t && t.id); return; }
      if (act === 'cur-add') {
        const id = b.dataset.id || (P.current && P.current.id) || (L._heroTrack && L._heroTrack.id);
        if (id && !P.queue.includes(id)) {
          if (P.add(id)) syncAdd(id);
          paintList();
          L.toast('현재 곡을 재생목록에 추가했습니다');
        }
        return;
      }
      if (act === 'cur-rm') {
        const id = b.dataset.id || (P.current && P.current.id) || (L._heroTrack && L._heroTrack.id);
        const idx = id ? P.queue.indexOf(id) : -1;
        if (idx >= 0) {
          P.removeAt(idx);
          syncRemove(id);
          paintList();
          L.toast('현재 곡을 재생목록에서 뺐습니다');
        }
        return;
      }
      if (act === 'pl-open' || act === 'pl-play' || act === 'pl-shuf' || act === 'pl-add' || act === 'pl-ren' || act === 'pl-del') { await plAction(b); return; }
      if (act === 'pl-back') { activePlDetail = null; await paintPls(); return; }
      if (act === 'pld-ren' && activePlDetail) {
        const next = String((await promptText('새 플레이리스트 이름', activePlDetail.name, '이름 변경')) || '').trim().slice(0, 60);
        if (!next || next === activePlDetail.name) return;
        try {
          if (activePlDetail.server) await A().renamePlaylist(activePlDetail.id, next);
          else L.localPl.rename(activePlDetail.id, next);
          activePlDetail.name = next;
          if (P.plId === activePlDetail.id) P.plName = next;
          L.toast('이름을 변경했습니다');
          await paintPlDetail(activePlDetail.id, next);
        } catch (_) { L.toast('이름을 변경하지 못했습니다'); }
        return;
      }
      if (act === 'pld-del' && activePlDetail) {
        const ok = window.LDSC && window.LDSC.confirm
          ? await window.LDSC.confirm('"' + activePlDetail.name + '" 플레이리스트를 삭제할까요?', { title: '플레이리스트 삭제', okText: '삭제' })
          : window.confirm('"' + activePlDetail.name + '" 플레이리스트를 삭제할까요?');
        if (!ok) return;
        try {
          if (activePlDetail.server) await A().deletePlaylist(activePlDetail.id);
          else L.localPl.remove(activePlDetail.id);
          if (P.plId === activePlDetail.id) { P.plId = null; P.plName = ''; }
          activePlDetail = null;
          L.toast('플레이리스트를 삭제했습니다');
          await paintPls();
        } catch (_) { L.toast('삭제하지 못했습니다'); }
        return;
      }
      if ((act === 'pld-play' || act === 'pld-shuf') && activePlDetail) {
        const ids = activePlDetail.items.filter((x) => L.byId[x]);
        if (!ids.length) { L.toast('이 플레이리스트에는 아직 곡이 없습니다'); return; }
        if (act === 'pld-shuf') P.setShuffle(true);
        const start = act === 'pld-shuf' ? ids[Math.floor(Math.random() * ids.length)] : ids[0];
        P.play(start, ids, { id: activePlDetail.id, name: activePlDetail.name });
        showTab('q'); L.toast(activePlDetail.name + ' · ' + ids.length + '곡을 재생합니다');
        return;
      }
      if (act === 'pld-addcur' && activePlDetail && P.current) {
        const id = P.current.id;
        if (activePlDetail.items.includes(id)) return;
        try {
          if (activePlDetail.server) await A().addToPlaylist(activePlDetail.id, id);
          else L.localPl.addTrack(activePlDetail.id, id);
          L.toast('현재 곡을 담았습니다');
          await paintPlDetail(activePlDetail.id, activePlDetail.name);
        } catch (_) { L.toast('곡을 담지 못했습니다'); }
        return;
      }
      if (act === 'pld-addhit' && activePlDetail) {
        const id = b.closest('.qp-hit').dataset.id;
        try {
          if (activePlDetail.server) await A().addToPlaylist(activePlDetail.id, id);
          else L.localPl.addTrack(activePlDetail.id, id);
          L.toast('플레이리스트에 추가했습니다');
          await paintPlDetail(activePlDetail.id, activePlDetail.name);
        } catch (_) { L.toast('곡을 추가하지 못했습니다'); }
        return;
      }
      if (act === 'pld-go' && activePlDetail) {
        const row = b.closest('.qp-row');
        const ids = activePlDetail.items.filter((x) => L.byId[x]);
        P.play(row.dataset.id, ids, { id: activePlDetail.id, name: activePlDetail.name });
        return;
      }
      if ((act === 'pld-up' || act === 'pld-dn') && activePlDetail) {
        const i = parseInt(b.closest('.qp-row').dataset.i, 10);
        const to = act === 'pld-up' ? i - 1 : i + 1;
        if (to < 0 || to >= activePlDetail.items.length) return;
        const items = activePlDetail.items.slice();
        const [x] = items.splice(i, 1); items.splice(to, 0, x);
        await savePlDetailItems(items);
        return;
      }
      if (act === 'pld-rm' && activePlDetail) {
        const id = b.closest('.qp-row').dataset.id;
        try {
          if (activePlDetail.server) await A().removeFromPlaylist(activePlDetail.id, id);
          else L.localPl.removeTrack(activePlDetail.id, id);
          L.toast('플레이리스트에서 뺐습니다');
          await paintPlDetail(activePlDetail.id, activePlDetail.name);
        } catch (_) { L.toast('곡을 빼지 못했습니다'); }
        return;
      }
      if (act === 'go') { const row = b.closest('.qp-row'); P.play(row.dataset.id); return; }
      if (act === 'mv-up' || act === 'mv-dn') {
        const i = parseInt(b.closest('.qp-row').dataset.i, 10);
        const to = act === 'mv-up' ? i - 1 : i + 1;
        if (P.moveItem(i, to)) syncQueueToActivePl();
        return;
      }
      if (act === 'to-pl') { const row = b.closest('.qp-row'); L.openAddToPlaylist(row.dataset.id); return; }
      if (act === 'rm') { const row = b.closest('.qp-row'); const id = row.dataset.id; P.removeAt(parseInt(row.dataset.i, 10)); syncRemove(id); if (!res.hidden) runSearch(); return; }
      if (act === 'add') {
        const id = b.closest('.qp-hit').dataset.id;
        if (P.add(id)) { syncAdd(id); L.toast('재생 목록에 추가했습니다'); }
        runSearch(); return;
      }
      if (act === 'clear') {
        const others = P.queue.filter((_, i) => i !== P.index);
        P.clearOthers(); others.forEach(syncRemove);
        L.toast('현재 곡만 남기고 목록을 비웠습니다');
        return;
      }
      if (act === 'save') {
        const d = new Date();
        const def = '재생 목록 ' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
        const asked = await promptText('저장할 플레이리스트 이름을 입력해 주세요', def, '플레이리스트로 저장');
        const name = String(asked || '').trim().slice(0, 60);
        if (!name) return;
        L.whenMotion(function (m) { if (m.setButtonLoading) m.setButtonLoading(b, true); });
        try {
          if (isServer()) {
            const pl = await A().createPlaylist(name, '');
            await A().setPlaylistItems(pl.id, P.queue.slice(0, L.MAX_Q));
            P.plId = pl.id; P.plName = name;
          } else {
            const pl = L.localPl.create(name, P.queue.slice(0, L.MAX_Q));
            P.plId = pl.id; P.plName = name;
          }
          L.whenMotion(function (m) {
            if (m.setButtonLoading) m.setButtonLoading(b, false);
            if (m.setButtonDone) m.setButtonDone(b, { resetAfter: 1200 });
          });
          paintList();
          setTimeout(paintList, 1300);
          L.toast('내 플레이리스트에 저장했습니다. 이제 편집이 바로 반영됩니다');
        } catch (err) {
          L.whenMotion(function (m) { if (m.setButtonLoading) m.setButtonLoading(b, false); if (m.shake) m.shake(b); });
          L.toast('저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
        }
      }
    });

    L.dragSort(list, { rowSel: '.qp-row', handleSel: '.qp-grip', onDrop(from, to) {
      if (!P.moveItem(from, to)) return;
      clearTimeout(list._sy); list._sy = setTimeout(syncQueueToActivePl, 400);
    } });
    /* 키보드 — 손잡이에 포커스한 채 ↑/↓ 로 한 칸씩 이동, 포커스는 옮긴 곡의 손잡이로 따라간다 */
    list.addEventListener('keydown', (e) => {
      const h = e.target.closest('.qp-grip'); if (!h) return;
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const i = parseInt(h.closest('.qp-row').dataset.i, 10);
      const to = e.key === 'ArrowUp' ? i - 1 : i + 1;
      if (!P.moveItem(i, to)) return;
      syncQueueToActivePl();
      const nh = list.querySelector('.qp-row[data-i="' + to + '"] .qp-grip'); if (nh) nh.focus();
    });

    function open(on, tab) {
      panel.classList.toggle('on', on);
      scrim.classList.toggle('on', on);
      document.querySelectorAll('[data-mp="list"], [data-pbar="queue"]').forEach((btn) => {
        btn.setAttribute('aria-expanded', String(on));
        btn.classList.toggle('open', on);
      });
      if (on) {
        paintSleep();
        list._userScrolled = false;
        showTab(tab || panel.dataset.tab || 'q');
        paintList();
        const o = list.querySelector('.qp-row.on');
        if (o && (!tab || tab === 'q')) o.scrollIntoView({ block: 'center' });
      }
    }
    L.openQueueDrawer = (tab) => open(true, tab || 'q');
    L.closeQueueDrawer = () => open(false);

    if (listBtn) {
      listBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (panel.classList.contains('on')) { open(false); return; }
        L.motionOpen(listBtn, () => open(true, 'q'), panel);
      });
    }
    document.addEventListener('click', (e) => {
      if (!panel.classList.contains('on') || e._inQP || panel.contains(e.target)) return;
      if (mini && mini.contains(e.target)) return;
      if (e.target.closest && e.target.closest('[data-pbar="queue"], [data-mp="list"], .lm-plmodal')) return;
      open(false);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel.classList.contains('on')) open(false); });
    list.addEventListener('scroll', () => { list._userScrolled = true; }, { passive: true });
    const refresh = () => paintList();
    P.on('queue', refresh); P.on('track', refresh); P.on('shuffle', refresh); P.on('repeat', refresh);
    document.addEventListener('lets:local-playlists', () => { if (panel.classList.contains('on') && panel.dataset.tab === 'p') { if (activePlDetail) paintPlDetail(activePlDetail.id, activePlDetail.name); else paintPls(); } });
    paintList();
    L._qpanel = panel;
    return panel;
  };

  /* 취향 따봉 버튼 한 개 — 메인 화면 히어로와 같은 마크업(추천해요/별로예요) */
  const THUMB_PATH = {
    up: '<path d="M7 21V9l4.2-6 1.3 1a3 3 0 0 1 1 2.3V9h4.2a2 2 0 0 1 2 2.4l-1.2 7A2.2 2.2 0 0 1 16.3 20H7Z"/><path d="M3 9h4v12H3z"/>',
    down: '<path d="M17 3v12l-4.2 6-1.3-1a3 3 0 0 1-1-2.3V15H6.3a2 2 0 0 1-2-2.4l1.2-7A2.2 2.2 0 0 1 7.7 4H17Z"/><path d="M21 15h-4V3h4z"/>',
  };
  L.singleThumb = function (t, val) {
    const up = val === 1;
    return '<span class="lauth-re big" data-re="' + L.esc(t.id) + '" data-lets-title="' + L.esc(t.titleKo || t.title) + '" data-lets-tags="' + L.esc(L.trackTags(t).join(',')) + '" role="group" aria-label="좋아요·싫어요">'
      + '<button type="button" class="lauth-re-b ' + (up ? 'up' : 'down') + '" data-re-val="' + val + '" aria-pressed="false" aria-label="' + (up ? '좋아요' : '싫어요') + '" title="' + (up ? '좋아요 — 곡을 저장하고 취향에 맞는 노래를 추천합니다' : '싫어요 — 취향 추천에서 제외하고 다음 곡으로 넘어갑니다') + '">'
      + '<svg class="lauth-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (up ? THUMB_PATH.up : THUMB_PATH.down) + '</svg>'
      + '</button></span>';
  };

  /* 음량 컨트롤 — 메인·곡 상세 플레이바 공용 모듈. 마우스를 올리면 가로 슬라이더, 아이콘 클릭은 음소거, 터치는 누르면 열림 */
  L.volumeControl = function (P) {
    const vol = document.querySelector('#vol'), num = document.querySelector('#volNum'), btn = document.querySelector('#volBtn'), pop = document.querySelector('#volPop'), ctl = document.querySelector('#volCtl');
    if (!vol) return;
    let saved = 90, last = 90;
    try { const v = parseInt(localStorage.getItem('letsmusic.vol') || '90', 10); if (v >= 0 && v <= 100) saved = v; } catch (e) { /* 무시 */ }
    last = saved || 90;
    const paint = () => {
      const v = parseInt(vol.value, 10);
      num.textContent = String(v);
      vol.style.setProperty('--p', v + '%');
      btn.classList.toggle('muted', v === 0);
      btn.classList.toggle('low', v > 0 && v < 40);
      btn.setAttribute('aria-pressed', String(v === 0));
      btn.title = v === 0 ? '음소거 해제' : '음량 ' + v + ' (누르면 음소거)';
    };
    const set = (v) => { vol.value = String(v); P.setVolume(v / 100); try { localStorage.setItem('letsmusic.vol', String(v)); } catch (e) { /* 무시 */ } paint(); };
    const open = (on) => { pop.hidden = !on; btn.setAttribute('aria-expanded', String(on)); if (on) L.keepInView(pop); };
    vol.addEventListener('input', () => { const v = parseInt(vol.value, 10); if (v > 0) last = v; set(v); });
    const hoverUI = window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    let closeT = null;
    const toggleMute = () => set(parseInt(vol.value, 10) === 0 ? last : 0);
    btn.addEventListener('click', (e) => { e.stopPropagation(); if (hoverUI) toggleMute(); else open(pop.hidden); });
    if (hoverUI) {
      ctl.addEventListener('mouseenter', () => { clearTimeout(closeT); open(true); });
      ctl.addEventListener('mouseleave', () => { clearTimeout(closeT); closeT = setTimeout(() => open(false), 350); });
      ctl.addEventListener('focusin', () => open(true));
    }
    vol.addEventListener('wheel', (e) => { e.preventDefault(); set(Math.max(0, Math.min(100, parseInt(vol.value, 10) + (e.deltaY < 0 ? 5 : -5)))); }, { passive: false });
    document.addEventListener('click', (e) => { if (!pop.hidden && !ctl.contains(e.target)) open(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { open(false); btn.focus(); } });
    set(saved);
  };


  /* 모바일(≤760px) 플레이어: 파형 줄 = [파형 아이콘] [파형 그래프] [재생목록 버튼].
     넓은 화면에서는 원래 자리(파형 아이콘은 그래프 오른쪽, 재생목록은 컨트롤 줄 오른쪽)로 되돌린다. */
  L.placeQueueBtn = function () {
    const mq = window.matchMedia('(max-width: 760px)');
    const apply = () => {
      document.querySelectorAll('.spectrum-row').forEach((row) => {
        const scope = row.parentElement || document;
        const btn = scope.querySelector('[data-pbar="queue"]') || document.querySelector('.pbar [data-pbar="queue"]');
        const viz = row.querySelector('.vizpick');
        if (!btn) return;
        if (mq.matches) {
          if (viz && row.firstElementChild !== viz) row.insertBefore(viz, row.firstElementChild);
          if (btn.parentElement !== row) row.appendChild(btn);
        } else {
          if (viz && row.lastElementChild !== viz) row.appendChild(viz);
          if (btn.parentElement === row) {
            const side = scope.querySelector('.controls .ctr-side.right') || document.querySelector('.controls .ctr-side.right');
            if (side) { const vol = side.querySelector('.volctl'); side.insertBefore(btn, vol || null); }
          }
        }
        btn.classList.toggle('in-spectrum', mq.matches);
      });
    };
    apply();
    if (!L._placeQBound) { L._placeQBound = true; mq.addEventListener ? mq.addEventListener('change', apply) : mq.addListener(apply); }
  };

  /* ---------------- 인라인 플레이바(메인·곡 상세) 공용 바인딩 ---------------- */
  L.bindInlinePlaybar = function (root) {
    if (!root || root._lmBound) return;
    root._lmBound = true;
    /* 재생목록 버튼은 모바일에서 파형 줄로 옮겨지므로, 옮기기 전에 먼저 찾아 둔다 */
    const qbtn = root.querySelector('[data-pbar="queue"]');
    if (L.placeQueueBtn) L.placeQueueBtn();
    const P = L.player;
    const shuf = root.querySelector('[data-pbar="shuffle"]');
    const rep = root.querySelector('[data-pbar="repeat"]');
    const plist = root.querySelector('[data-pbar="plist"]');
    const paintShuf = () => {
      if (!shuf) return;
      shuf.classList.toggle('on', P.shuffle);
      shuf.setAttribute('aria-pressed', String(P.shuffle));
    };
    const paintRep = () => {
      if (!rep) return;
      const m = P.repeat;
      rep.innerHTML = m === 'one' ? PBI.rep1 : PBI.rep;
      rep.classList.toggle('on', m !== 'off');
      rep.dataset.repeat = m;
      const lbl = m === 'one' ? '한 곡 반복' : m === 'all' ? '전체 반복' : '반복 꺼짐';
      rep.setAttribute('aria-label', lbl);
      rep.title = lbl;
    };
    if (shuf) shuf.addEventListener('click', () => { P.setShuffle(!P.shuffle); L.toast(P.shuffle ? '셔플 재생 켜짐' : '셔플 재생 꺼짐'); });
    if (rep) rep.addEventListener('click', () => { const m = P.cycleRepeat(); L.toast(m === 'one' ? '한 곡 반복' : m === 'all' ? '전체 반복' : '반복 끄기'); });
    if (plist) plist.addEventListener('click', () => L.openAddToPlaylist(P.current && P.current.id));
    if (qbtn) qbtn.addEventListener('click', (e) => { e.stopPropagation(); if (L.openQueueDrawer) L.openQueueDrawer('q'); });
    P.on('shuffle', paintShuf);
    P.on('repeat', paintRep);
    paintShuf(); paintRep();
  };

  /* ---------------- 통일된 하단 미니 플레이어 (YouTube Music / Spotify 스타일 3-Zone + 상단 풀폭 시크바) ---------------- */
  L.miniPlayer = function () {
    if (document.querySelector('.miniplayer')) return;
    const P = L.player;
    const el = document.createElement('div');
    el.className = 'miniplayer mp-unified';
    el.innerHTML = `
      <div class="mp-topseek">
        <input class="seek" data-lds-native type="range" min="0" max="1000" value="0" aria-label="재생 위치">
      </div>
      <div class="mp-row">
        <div class="mp-left">
          <a class="mp-art" data-mp="art" href="#" aria-label="곡 상세"></a>
          <div class="mp-meta">
            <a class="mp-title" data-mp="title" href="#">—</a>
            <span class="mp-artist">재생할 곡을 골라 주세요</span>
          </div>
          <span class="mp-time-inline" aria-live="off"><span class="mp-now">0:00</span><em>/</em><span class="mp-dur">0:00</span></span>
        </div>
        <div class="mp-center">
          <button type="button" class="mp-ic" data-mp="shuffle" aria-pressed="false" aria-label="셔플" title="셔플">${PBI.shuf}</button>
          <button type="button" class="skip" data-mp="prev" aria-label="이전 곡" title="이전 곡">${PBI.prev}</button>
          <button type="button" class="pbtn mp-play" data-mp="play" aria-label="재생" title="재생 / 일시정지">${PBI.play}</button>
          <button type="button" class="skip" data-mp="next" aria-label="다음 곡" title="다음 곡">${PBI.next}</button>
          <button type="button" class="mp-ic" data-mp="repeat" aria-label="반복" title="전체 반복">${PBI.rep}</button>
        </div>
        <div class="mp-right">
          <div class="mp-taste">
            <span class="mp-up lauth-slot" data-mp="up" data-lm-skip></span>
            <span class="mp-down lauth-slot" data-mp="down" data-lm-skip></span>
          </div>
          <div class="mp-volctl">
            <button type="button" class="mp-ic mp-volbtn" data-mp="volbtn" aria-haspopup="true" aria-expanded="false" aria-label="음량 조절" title="음량">${PBI.vol}</button>
            <div class="mp-volpop" data-mp="volpop" hidden>
              <input type="range" data-lds-native class="volrange" data-mp="vol" min="0" max="100" value="90" step="1" aria-label="음량">
              <output class="volnum" data-mp="volnum">90</output>
            </div>
          </div>
          <button type="button" class="mp-list" data-mp="list" aria-haspopup="dialog" aria-expanded="false" aria-label="재생목록 및 플레이리스트 열기" title="재생목록 · 플레이리스트">${PBI.queue}<b class="mp-listn">0</b></button>
          <a class="mp-frame" data-mp="frame" href="frame.html" aria-label="액자 모드" title="액자 모드">${PBI.frame}<span>액자</span></a>
        </div>
      </div>`;
    document.body.appendChild(el);
    try { sessionStorage.removeItem('lm_mini_closed'); localStorage.removeItem('lm_mini_folded'); } catch (e) { /* 무시 */ }
    const q = (k) => el.querySelector('[data-mp="' + k + '"]');
    const seek = el.querySelector('input.seek');
    L.queuePanel(el, q('list'));
    const setH = () => { document.documentElement.style.setProperty('--mp-h', (el.offsetHeight || 74) + 'px'); };
    setH(); window.addEventListener('resize', setH); if (window.ResizeObserver) new ResizeObserver(setH).observe(el);

    q('play').addEventListener('click', () => P.toggle());
    q('prev').addEventListener('click', () => P.prev());
    q('next').addEventListener('click', () => P.next());
    q('shuffle').addEventListener('click', () => { P.setShuffle(!P.shuffle); L.toast(P.shuffle ? '셔플 재생을 켰습니다' : '셔플 재생을 껐습니다'); });
    q('repeat').addEventListener('click', () => { const m = P.cycleRepeat(); L.toast(m === 'one' ? '한 곡 반복' : m === 'all' ? '전체 반복' : '반복 끄기'); });
    seek.addEventListener('input', (e) => { seek.style.setProperty('--p', (e.target.value / 10) + '%'); P.seek(e.target.value / 1000); });

    // 음량 팝오버 (미니플레이어 공용)
    const vol = q('vol'), volnum = q('volnum'), volbtn = q('volbtn'), volpop = q('volpop'), volctl = el.querySelector('.mp-volctl');
    let lastVol = 90;
    try { const sv = parseInt(localStorage.getItem('letsmusic.vol') || '90', 10); if (sv >= 0 && sv <= 100) { vol.value = String(sv); lastVol = sv || 90; } } catch (_) {}
    const paintVol = (v) => {
      v = Math.max(0, Math.min(100, Math.round(v)));
      vol.value = String(v);
      volnum.textContent = String(v);
      vol.style.setProperty('--p', v + '%');
      volbtn.classList.toggle('muted', v === 0);
      volbtn.classList.toggle('low', v > 0 && v < 40);
      volbtn.title = v === 0 ? '음소거 해제' : '음량 ' + v;
    };
    const setVol = (v) => { P.setVolume(v / 100); try { localStorage.setItem('letsmusic.vol', String(v)); } catch (_) {} paintVol(v); };
    vol.addEventListener('input', () => { const v = parseInt(vol.value, 10); if (v > 0) lastVol = v; setVol(v); });
    const hoverUI = window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    let vt = null;
    const openVol = (on) => { volpop.hidden = !on; volbtn.setAttribute('aria-expanded', String(on)); };
    volbtn.addEventListener('click', (e) => { e.stopPropagation(); if (hoverUI) setVol(parseInt(vol.value, 10) === 0 ? lastVol : 0); else openVol(volpop.hidden); });
    if (hoverUI) {
      volctl.addEventListener('mouseenter', () => { clearTimeout(vt); openVol(true); });
      volctl.addEventListener('mouseleave', () => { vt = setTimeout(() => openVol(false), 300); });
    }
    document.addEventListener('click', (e) => { if (!volpop.hidden && !volctl.contains(e.target)) openVol(false); });
    P.on('volume', (v) => paintVol(v * 100));
    paintVol(parseInt(vol.value, 10));

    const paintShufRep = () => {
      q('shuffle').classList.toggle('on', P.shuffle);
      q('shuffle').setAttribute('aria-pressed', String(P.shuffle));
      const m = P.repeat;
      q('repeat').innerHTML = m === 'one' ? PBI.rep1 : PBI.rep;
      q('repeat').classList.toggle('on', m !== 'off');
      q('repeat').title = m === 'one' ? '한 곡 반복' : m === 'all' ? '전체 반복' : '반복 꺼짐';
    };
    P.on('shuffle', paintShufRep);
    P.on('repeat', paintShufRep);
    paintShufRep();

    const paint = (t) => {
      if (t) { el.classList.add('on'); document.body.classList.add('has-miniplayer'); setH(); }
      if (!t) return;
      q('art').innerHTML = L.cover(t);
      const href = L.trackHref(t);
      q('art').href = href;
      q('title').href = href;
      q('title').textContent = t.titleKo || t.title;
      el.querySelector('.mp-artist').textContent = [t.composerKo || t.composer, t.artist].filter(Boolean).join(' · ') || t.genreKo || '';
      const frameRef = P.plId && String(P.plId).startsWith('local:') ? (P.plId === LPL_DEFAULT_ID ? 'mine' : P.plId) : 'shelf:classic';
      q('frame').href = L.frameHref(frameRef, { theme: (localStorage.getItem('letsmusic.frameTheme') || 'mood'), go: 1, start: t.id });
      if (window.LetsAuth) {
        q('up').innerHTML = L.singleThumb(t, 1);
        q('down').innerHTML = L.singleThumb(t, -1);
        LetsAuth.repaint(el);
      }
    };
    P.on('track', paint);
    P.on('state', (st) => {
      el.classList.toggle('playing', st === 'playing');
      q('play').innerHTML = st === 'playing' ? PBI.pause : PBI.play;
    });
    P.on('time', (cur) => {
      const d = P.audio.duration || (P.current && P.current.dur) || 0;
      const v = d ? Math.round((cur / d) * 1000) : 0;
      seek.value = v;
      seek.style.setProperty('--p', (v / 10) + '%');
      el.querySelector('.mp-now').textContent = L.fmt(cur);
      el.querySelector('.mp-dur').textContent = L.fmt(d);
    });
    P.on('loading', (on) => { q('play').classList.toggle('is-loading', !!on); });
    if (P.current) { paint(P.current); el.classList.toggle('playing', P.playing); } else P.restoreResume();
    document.addEventListener('lets:prefs', () => { if (window.LetsAuth) LetsAuth.repaint(el); });
    document.addEventListener('lets:likes', () => { if (window.LetsAuth) LetsAuth.repaint(el); });
  };

  L.trackHref = (t) => 'player.html?id=' + encodeURIComponent(t.id);
  L.frameHref = (listRef, opts = {}) => {
    const p = new URLSearchParams({ list: listRef });
    if (opts.theme) p.set('theme', opts.theme);
    if (opts.start) p.set('start', opts.start);
    if (opts.go) p.set('go', '1');
    return 'frame.html?' + p.toString();
  };


  /* (i) 정보 마크(.lm-info): hover/focus-visible 외에 클릭·터치 토글도 지원. 바깥 클릭·Esc로 닫는다.
     320px P1/P2: 툴팁이 뷰포트를 벗어나지 않게 클릭으로 열 때 가로 이동량(--tip-dx)과
     위/아래 뒤집기(tip-below)를 정한다(CSS: site.css .lm-info::after). */
  (function () {
    function clampTip(t) {
      var r = t.getBoundingClientRect();
      var w = Math.min(250, window.innerWidth - 40);
      var cx = r.left + r.width / 2;
      var dx = 0;
      if (cx - w / 2 < 8) dx = 8 - (cx - w / 2);
      else if (cx + w / 2 > window.innerWidth - 8) dx = window.innerWidth - 8 - (cx + w / 2);
      t.style.setProperty("--tip-dx", dx + "px");
      /* 위로 열 때 공간이 부족하면(트리거가 화면 상단 근처) 아래로 뒤집는다. */
      t.classList.toggle("tip-below", r.top < 76);
    }
    function closeAll(except) {
      var icons = document.querySelectorAll(".lm-info.tip-open");
      for (var i = 0; i < icons.length; i++) { if (icons[i] !== except) { icons[i].classList.remove("tip-open"); icons[i].classList.remove("tip-below"); icons[i].style.removeProperty("--tip-dx"); } }
    }
    document.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target.closest(".lm-info[data-tip]") : null;
      if (t) { var wasOpen = t.classList.contains("tip-open"); closeAll(); if (!wasOpen) { t.classList.add("tip-open"); clampTip(t); } return; }
      closeAll();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { closeAll(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
    });
    window.addEventListener("resize", function () {
      var open = document.querySelector(".lm-info.tip-open");
      if (open) clampTip(open);
    });
  })();

  L.toast = function (msg) {
    let el = document.querySelector('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 2600);
  };

  /* ---------------- 곡 신고 ----------------
     [data-lm-report="곡 id"] 를 누르면 신고 창을 연다. 접수되면 서버가 곡을 먼저 내리고 관리자가 나중에 판단한다. */
  const REPORT_REASONS = [
    ['owner', '제가 이 곡의 권리자입니다'],
    ['rights', '허락 없이 올라온 곡 같습니다'],
    ['content', '내용이 부적절합니다'],
    ['info', '곡 정보가 틀렸거나 재생되지 않습니다'],
  ];
  L.openReport = function (id) {
    const t = L.byId[id];
    if (!t) { L.toast('곡 정보를 찾지 못했습니다'); return; }
    const back = document.activeElement;
    const title = t.titleKo || t.title || '', artist = t.composerKo || t.composer || t.artist || '';
    const d = document.createElement('dialog');
    d.className = 'lm-report';
    d.setAttribute('aria-labelledby', 'lmReportT');
    d.innerHTML = `<form novalidate>
      <h2 id="lmReportT">이 음악 신고하기</h2>
      <p class="lm-report-track"><b>${L.esc(title)}</b><span>${L.esc(artist)}</span></p>
      <fieldset><legend>신고 이유</legend>${REPORT_REASONS.map(([k, v]) => `<label><input type="radio" name="reason" value="${k}" data-lds-native><span>${v}</span></label>`).join('')}</fieldset>
      <label class="lm-report-f"><span>자세한 내용 (선택)</span><textarea name="detail" rows="3" maxlength="1000"></textarea></label>
      <label class="lm-report-f"><span data-contact>답변 받을 이메일 (선택)</span><input name="contact" type="email" maxlength="120" autocomplete="email"></label>
      <label class="lm-report-hp" aria-hidden="true">비워 두세요<input name="website" tabindex="-1" autocomplete="off"></label>
      <p class="lm-report-note" data-note>신고 이유를 고르면 처리 방법을 알려 드립니다.</p>
      <p class="lm-report-err" role="alert"></p>
      <div class="lm-report-act"><button type="button" class="btn ghost" data-close>취소</button><button type="submit" class="btn">신고하기</button></div>
    </form>`;
    document.body.appendChild(d);
    const f = d.querySelector('form'), err = d.querySelector('.lm-report-err'), send = d.querySelector('[type=submit]');
    d.addEventListener('close', () => { d.remove(); if (back && back.isConnected) back.focus(); });
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
    d.addEventListener('keydown', (e) => e.stopPropagation());
    f.addEventListener('change', () => {
      const r = f.reason.value;
      d.querySelector('[data-contact]').textContent = '답변 받을 이메일' + (r === 'owner' ? ' (필수)' : ' (선택)');
      d.querySelector('[data-note]').textContent = (r === 'info' ? '확인한 뒤 고치겠습니다. 곡은 바로 내려가지 않습니다.' : '접수되면 곡을 먼저 내리고 확인합니다.') + ' 이메일은 답변에만 쓰고 180일 뒤 지웁니다.';
      err.textContent = '';
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const reason = f.reason.value;
      if (!reason) { err.textContent = '신고 이유를 골라 주세요.'; return; }
      if ((reason === 'owner' || f.contact.value) && (!f.contact.value || !f.contact.checkValidity())) { err.textContent = '이메일 주소를 확인해 주세요.'; f.contact.focus(); return; }
      send.disabled = true; err.textContent = '';
      try {
        const r = await fetch(L.REPORT_API + '/music/reports', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ track: id, title, artist, reason, detail: f.detail.value, contact: f.contact.value, website: f.website.value }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(r.status === 400 || r.status === 429 ? (j.error && j.error.message) : '');
        d.close();
        if (j.hidden) { setBlocked([...L.blocked, id]); window.dispatchEvent(new CustomEvent('lm:blocked', { detail: { id } })); }
        L.toast(j.hidden ? '신고를 접수하고 곡을 내렸습니다' : '신고를 접수했습니다. 확인하겠습니다');
      } catch (x) {
        err.textContent = (x && x.message && !/fetch|network|load failed/i.test(x.message)) ? x.message : '신고를 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
        send.disabled = false;
      }
    });
    d.showModal();
  };
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-lm-report]') : null;
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    L.openReport(b.getAttribute('data-lm-report'));
  }, true);

  /* ---------------- 공유하기 (곡 · 앨범 · 플레이리스트 · 믹스) ----------------
     Web Share API가 있으면 네이티브 공유 시트(navigator.share({title,text,url}))를 띄우고,
     없거나 취소 외 오류면 navigator.clipboard.writeText(url) 후 '링크를 복사했어요' 토스트.
     사용자가 공유 시트를 닫은 경우(AbortError)는 아무 것도 하지 않는다. */
  L.shareIcon = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/></svg>';
  L.shareHref = (rel) => { try { return new URL(rel || location.href, location.href).href; } catch (e) { return rel || location.href; } };
  L.trackShare = (t) => ({
    url: L.shareHref(L.trackHref(t)),
    title: ((t && (t.titleKo || t.title)) || '곡') + ' — 렛츠뮤직',
    text: [t && (t.composerKo || t.composer || t.artist), t && t.genreKo].filter(Boolean).join(' · '),
  });
  L.shareBtn = function (opt, cls) {
    opt = opt || {};
    const label = opt.label || '공유하기';
    const aria = opt.ariaLabel || label;
    return '<button type="button" class="lm-share' + (cls ? ' ' + cls : '') + '" data-lm-share'
      + ' data-share-url="' + L.esc(L.shareHref(opt.url || location.href)) + '"'
      + ' data-share-title="' + L.esc(opt.title || document.title || '렛츠뮤직') + '"'
      + ' data-share-text="' + L.esc(opt.text || '') + '"'
      + ' aria-label="' + L.esc(aria) + '" title="' + L.esc(aria) + '">'
      + L.shareIcon + (opt.iconOnly ? '' : '<span>' + L.esc(label) + '</span>') + '</button>';
  };
  L.share = async function (opt) {
    opt = opt || {};
    const url = L.shareHref(opt.url || location.href);
    const title = opt.title || document.title || '렛츠뮤직';
    const text = opt.text || '';
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title, text, url }); return 'shared'; }
      catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        /* 취소 외 오류는 아래 링크 복사로 대체한다 */
      }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(url);
      else {
        const ta = document.createElement('textarea');
        ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand('copy'); ta.remove();
        if (!ok) throw new Error('copy failed');
      }
      L.toast('링크를 복사했어요');
      return 'copied';
    } catch (e) {
      L.toast('링크를 복사하지 못했습니다');
      return 'failed';
    }
  };
  /* [data-lm-share] 클릭 위임 — 캡처 단계에서 처리해 카드 클릭(재생)·라우터 이동과 겹치지 않게 한다 */
  document.addEventListener('click', function (e) {
    const b = e.target && e.target.closest ? e.target.closest('[data-lm-share]') : null;
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    /* LDS §32-8/9 공유 버튼: 요청 중 스피너 → 복사·공유 완료 시 체크, 실패 시 흔들기 */
    L.whenMotion(function (m) { if (m.setButtonLoading) m.setButtonLoading(b, true); });
    Promise.resolve(L.share({ url: b.getAttribute('data-share-url'), title: b.getAttribute('data-share-title'), text: b.getAttribute('data-share-text') })).then(function (r) {
      L.whenMotion(function (m) {
        if (m.setButtonLoading) m.setButtonLoading(b, false);
        if (r === 'copied' || r === 'shared') { if (m.setButtonDone) m.setButtonDone(b, { resetAfter: 1400 }); }
        else if (r === 'failed' && m.shake) m.shake(b);
      });
    });
  }, true);
})();

/* 서비스 워커 등록 — /music/ 스코프(파일 위치 기준). 실패해도 화면에는 영향 없다. */
(function () {
  if (!('serviceWorker' in navigator)) return;
  var go = function () { navigator.serviceWorker.register('sw.js?v=20261217b').catch(function () {}); };
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
})();

/* 앨범 커버 버튼 — 터치 기기: 커버를 처음 터치하면 버튼들을 모두 보여 주고(재생하지 않음), 바깥을 터치하면 숨긴다.
   버튼이 보이는 상태에서 커버를 다시 터치하면 기존처럼 재생된다. 마우스 클릭 동작은 바꾸지 않는다. */
(function () {
  var OPEN = 'cover-touch-open';
  var lastType = '';
  function cardOf(t) {
    if (!t || !t.closest) return null;
    var art = t.closest('.card .art, .mixcard');
    if (!art) return null;
    return art.closest('.card, .mixcard');
  }
  function closeAll(except) {
    document.querySelectorAll('.' + OPEN).forEach(function (c) { if (c !== except) c.classList.remove(OPEN); });
  }
  document.addEventListener('pointerdown', function (e) { lastType = e.pointerType || ''; }, true);
  document.addEventListener('click', function (e) {
    var touch = lastType ? (lastType === 'touch' || lastType === 'pen') : matchMedia('(hover: none)').matches;
    var card = cardOf(e.target);
    if (!touch) { if (!card) closeAll(null); return; }
    if (!card) { closeAll(null); return; }
    var ctl = e.target.closest('button, a, input, select, [data-lm-share]');
    if (ctl && card.contains(ctl) && !(ctl.classList.contains('mix-art'))) {
      /* 커버 위 버튼을 누른 경우 — 버튼 고유 동작 그대로 */
      closeAll(card);
      return;
    }
    closeAll(card);
    if (card.classList.contains(OPEN)) return; /* 이미 열려 있으면 기존 동작(재생) */
    card.classList.add(OPEN);
    e.preventDefault();
    e.stopPropagation();
  }, true);
})();
