/* 렛츠뮤직 SPA 라우터 — 페이지를 옮겨도 <audio> 플레이어·하단 미니플레이어가 끊기지 않는다.
   - 모든 주요 화면(index·explore·genres·playlists·player·taste·stats·magazine·me)은 같은 셸을 쓴다.
   - 화면마다 views/<key>.html 조각과 assets/views/<key>.js 스크립트를 불러와 <main> 안만 바꾼다.
   - 각 화면 스크립트는 화면 전용 LMS API(스코프)로 실행한다 — document·window·플레이어·인증 이벤트는
     화면을 떠날 때 모두 정리되고, 늦게 도착한 응답은 죽은 스코프라 아무것도 건드리지 않는다. */
(function () {
  'use strict';
  const L = window.LM;
  const V = '20261230a';
  const ROUTES = {
    home:      { file: 'index.html',     tpl: 'views/home.html',      js: 'assets/views/home.js',      cls: '',       id: '',    title: '렛츠뮤직 — 바로 듣는 자유 음악' },
    explore:   { file: 'explore.html',   tpl: 'views/explore.html',   js: 'assets/views/explore.js',   cls: '',       id: '',    title: '둘러보기 — 렛츠뮤직' },
    genres:    { file: 'genres.html',    tpl: 'views/genres.html',    js: 'assets/views/genres.js',    cls: '',       id: '',    title: '장르 — 렛츠뮤직' },
    playlists: { file: 'playlists.html', tpl: 'views/playlists.html', js: 'assets/views/playlists.js', cls: '',       id: '',    title: '플레이리스트 — 테마로 듣기 · 렛츠뮤직' },
    player:    { file: 'player.html',    tpl: 'views/player.html',    js: 'assets/views/player.js',    cls: '',       id: '',    title: '곡 — 렛츠뮤직' },
    taste:     { file: 'taste.html',     tpl: 'views/taste.html',     js: 'assets/views/taste.js',     cls: '',       id: '',    title: '내 취향 — 렛츠뮤직' },
    stats:     { file: 'stats.html',     tpl: 'views/stats.html',     js: 'assets/views/stats.js',     cls: '',       id: '',    title: '수집 현황 — 렛츠뮤직' },
    magazine:  { file: 'magazine.html',  tpl: 'views/magazine.html',  js: 'assets/views/magazine.js',  cls: '',       id: '',    title: '읽을거리 — 렛츠뮤직 매거진' },
    me:        { file: 'me.html',        tpl: 'views/me.html',        js: 'assets/views/me.js',        cls: '',       id: '',    title: '보관함 — 렛츠뮤직' },
    prefs:     { file: 'prefs.html',     tpl: 'views/prefs.html',     js: 'assets/views/prefs.js',     cls: '',           id: '',    title: '좋아요 정리 — 렛츠뮤직' },
    settings:  { file: 'settings.html',  tpl: 'views/settings.html',  js: 'assets/views/settings.js',  cls: '',           id: '',    title: '설정 — 렛츠뮤직' },
    artist:    { file: 'artist.html',    tpl: 'views/artist.html',    js: 'assets/views/artist.js',    cls: '',       id: '',    title: '아티스트 — 렛츠뮤직' },
  };
  const FILE_KEY = { '': 'home', 'index.html': 'home' };
  Object.keys(ROUTES).forEach((k) => { FILE_KEY[ROUTES[k].file] = k; });

  if (!L || !document.getElementById('lm-view')) return;

  /* 죽은 스코프에서 돌아오는 DOM 접근을 안전한 무해 객체로 바꾼다 (늦게 온 응답이 옛 화면을 건드려도 오류 없음) */
  const DEAD = new Proxy(function () { return DEAD; }, {
    get(t, k) {
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === 'hidden' || k === 'value' || k === 'textContent' || k === 'innerHTML') return '';
      return DEAD;
    },
    apply() { return DEAD; },
    set() { return true; },
    construct() { return DEAD; },
  });

  let current = null;      // { key, rel, scope }
  let seq = 0;
  const cache = new Map(); // url -> text

  function fetchText(url) {
    if (cache.has(url)) return Promise.resolve(cache.get(url));
    return fetch(url, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return r.text();
    }).then((t) => { cache.set(url, t); return t; });
  }

  function makeScope() {
    const sc = { dead: false, cleanups: [] };
    const add = (target, ev, fn, opts) => {
      if (sc.dead) return;
      target.addEventListener(ev, fn, opts);
      sc.cleanups.push(() => target.removeEventListener(ev, fn, opts));
    };
    const api = {
      alive: () => !sc.dead,
      $: (s, r) => sc.dead ? DEAD : (r || document).querySelector(s),
      $$: (s, r) => sc.dead ? [] : Array.from((r || document).querySelectorAll(s)),
      byId: (id) => sc.dead ? DEAD : document.getElementById(id),
      onDoc: (ev, fn, opts) => add(document, ev, fn, opts),
      onWin: (ev, fn, opts) => add(window, ev, fn, opts),
      playerOn: (ev, fn) => {
        if (sc.dead) return;
        L.player.on(ev, fn);
        sc.cleanups.push(() => L.player.off(ev, fn));
      },
      authOn: (ev, fn) => {
        const A = window.LetsAuth;
        if (!A || sc.dead) return;
        const w = (d) => { if (!sc.dead) { try { fn(d); } catch (e) { console.warn(e); } } };
        A.on(ev, w);
        sc.cleanups.push(() => {
          const arr = A.listeners && A.listeners[ev];
          if (!arr) return;
          const i = arr.indexOf(w);
          if (i >= 0) arr.splice(i, 1);
        });
      },
      useViz: (viz) => {
        if (!viz || sc.dead) return viz;
        L.player.use(viz);
        sc.cleanups.push(() => {
          L.player.viz = L.player.viz.filter((x) => x !== viz);
          if (viz.dispose) viz.dispose();
        });
        return viz;
      },
      scope: sc,
    };
    api.dispose = () => {
      if (sc.dead) return;
      sc.dead = true;
      sc.cleanups.forEach((fn) => { try { fn(); } catch (e) { /* 무시 */ } });
      sc.cleanups = [];
    };
    return api;
  }

  function basePath() { return location.pathname.replace(/[^/]*$/, ''); }

  function routeOf(href) {
    let u;
    try { u = new URL(href, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin) return null;
    const bp = basePath();
    if (!u.pathname.startsWith(bp)) return null;
    const key = FILE_KEY[u.pathname.slice(bp.length)];
    if (!key) return null;
    return { key, url: u };
  }

  function relOf(u) { return u.pathname.slice(basePath().length) + u.search + u.hash; }

  /* 미니플레이어는 앱 전체에 하나 — 셸에서 한 번만 만든다 */
  if (L.miniPlayer) L.miniPlayer();
  /* 취향 메타데이터(장르·템포·보컬·BPM·시대…)는 첫 화면부터 미리 받아 둔다 */
  /* 첫 화면(featured 188KB)을 먼저 그리고, 0.7MB 분석 파일은 그 뒤 유휴 시간에 받는다.
     분석이 필요한 화면은 L.loadAnalysis() 를 직접 불러 같은 요청을 쓴다. */
  if (L.loadAnalysis) {
    const warm = () => L.loadAnalysis();
    if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 4000 });
    else setTimeout(warm, 2500);
  }

  const view = document.getElementById('lm-view');

  async function show(key, rel, opts) {
    const cfg = ROUTES[key];
    if (!cfg) return;
    const my = ++seq;
    const prevScope = current && current.scope;
    if (prevScope) prevScope.dispose();

    /* LDS §32-6 뼈대 먼저 보이기 — 화면 조각을 받는 동안 공용 .lds-skeleton 을 먼저 보인다 */
    view.className = cfg.cls || '';
    view.innerHTML = '<div class="lds-skeleton-group" aria-busy="true" aria-label="불러오는 중"><span class="lds-skeleton lds-skeleton--title" aria-hidden="true"></span><span class="lds-skeleton lds-skeleton--text" aria-hidden="true"></span><span class="lds-skeleton lds-skeleton--text" aria-hidden="true"></span><span class="lds-skeleton lds-skeleton--block" aria-hidden="true"></span></div>';
    let tpl, code;
    try {
      [tpl, code] = await Promise.all([
        fetchText(cfg.tpl + '?v=' + V),
        fetchText(cfg.js + '?v=' + V),
      ]);
    } catch (e) {
      // 조각을 못 받으면 그 주소로 실제 이동해 기존 페이지가 그대로 뜨게 한다
      console.warn('route load failed', key, e);
      if (opts && opts.initial) location.reload();
      return;
    }
    if (my !== seq) return; // 그 사이 다른 화면으로 이동함

    view.className = cfg.cls || '';
    view.id = cfg.id ? cfg.id : 'lm-view';
    if (!cfg.id) view.id = 'lm-view';
    // id가 있는 화면(magazine → #app)은 #lm-view 대신 id를 유지한다
    if (cfg.id) { view.setAttribute('data-lm-view', ''); } else { view.removeAttribute('data-lm-view'); }
    view.innerHTML = tpl;

    current = { key, rel: rel || '', scope: null };
    document.documentElement.setAttribute('data-lm-route', key);
    if (!opts || !opts.keepTitle) document.title = cfg.title || document.title;
    if (!opts || !opts.keepScroll) window.scrollTo(0, 0);

    const api = makeScope();
    current.scope = api;
    try {
      new Function('LMS', code)(api);
    } catch (e) {
      console.error('route script error', key, e);
    }
    // 죽은 시각화 정리
    L.player.viz = L.player.viz.filter((v) => !v.dead);
    if (opts && opts.after) opts.after();
    window.dispatchEvent(new Event('lm:route'));
  }

  function go(key, rel, push) {
    const cfg = ROUTES[key];
    if (!cfg) return;
    const url = basePath() + (rel || cfg.file);
    if (push) history.pushState({ lm: key }, '', url);
    show(key, rel || cfg.file, {});
    closeNav();
  }

  function closeNav() {
    const n = document.getElementById('mobileNav');
    if (n) n.classList.remove('open');
    const b = document.getElementById('menuBtn');
    if (b) b.setAttribute('aria-expanded', 'false');
  }

  /* ---- 헤더 메뉴 버튼(한 번만) ---- */
  const menuBtn = document.getElementById('menuBtn');
  if (menuBtn) menuBtn.addEventListener('click', () => {
    const n = document.getElementById('mobileNav');
    if (!n) return;
    n.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', String(n.classList.contains('open')));
  });

  /* ---- 링크 가로채기: 같은 앱 안의 화면 이동은 새 문서를 열지 않는다 ---- */
  const SKIP_TARGET = 'button, input, select, textarea, summary, label, [data-re], [data-lets-like], [data-play], [data-add], [data-goto], [data-track-play], [data-pl-play], [data-composer-play], [data-lm-skip], [data-lauth], [data-song] .t, [data-al-play], [data-menu]';
  window.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    /* 마이페이지 버튼(lets-auth 통합 바) — 로그인 상태면 새 문서 대신 앱 안에서 마이페이지로 */
    const panel = t.closest('[data-lauth="panel"]');
    if (panel) {
      const A = window.LetsAuth;
      if (A && A.token) {
        e.preventDefault();
        e.stopPropagation();
        if (current && current.key === 'me') { window.scrollTo(0, 0); return; }
        go('me', 'me.html', true);
      }
      return;
    }
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = t.closest('a[href]');
    if (!a) return;
    if (a.target && a.target !== '_self') return;
    if (a.hasAttribute('download') || a.hasAttribute('data-lauth')) return;
    if (t !== a && t.closest(SKIP_TARGET)) return;
    const raw = a.getAttribute('href') || '';
    if (!raw || raw.charAt(0) === '#' || /^(mailto|tel|javascript):/i.test(raw)) return;
    if (a.target === '_blank') return;
    const r = routeOf(a.href);
    if (!r) return;
    e.preventDefault();
    e.stopPropagation();
    const rel = relOf(r.url);
    if (current && current.key === r.key && current.rel === rel) { window.scrollTo(0, 0); closeNav(); return; }
    history.pushState({ lm: r.key }, '', r.url.href);
    /* 곡 카드 → 곡 상세: 눌린 카드의 표지가 큰 표지로 이어지며 커진다(지원 브라우저만, 모션 줄이기면 끔) */
    const holder = t.closest && t.closest('.miniplayer, .tr6, .ab6, .card, li, article');
    const src = r.key === 'player' && holder ? (holder.querySelector('.b6-art, .cv6, .art') || holder.querySelector('.cover-art, .cover-img, .cover-gen')) : null;
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (src && document.startViewTransition && !calm) {
      src.style.viewTransitionName = 'lm-cover';
      const vt = document.startViewTransition(async () => {
        await show(r.key, rel, {});
        for (let i = 0; i < 40; i++) { const bc = document.getElementById('bigcover'); if (bc && bc.firstElementChild) break; await new Promise((res) => setTimeout(res, 40)); }
        src.style.viewTransitionName = '';
        const bc = document.getElementById('bigcover'); if (bc) bc.style.viewTransitionName = 'lm-cover';
      });
      vt.finished.catch(() => {}).then(() => { const bc = document.getElementById('bigcover'); if (bc) bc.style.viewTransitionName = ''; src.style.viewTransitionName = ''; });
    } else {
      show(r.key, rel, {});
    }
    closeNav();
  }, true);

  window.addEventListener('popstate', () => {
    const r = routeOf(location.href);
    if (r) show(r.key, relOf(r.url), {});
  });

  /* ---- 시작: 지금 주소의 화면을 그린다 ---- */
  const start = routeOf(location.href) || { key: 'home', url: new URL(basePath(), location.href) };
  const startRel = relOf(start.url) || ROUTES[start.key].file;
  L.router = { go, show, current: () => current && current.key, routes: ROUTES };
  /* LDS §32-7 당기면 늘어나기 — SPA 셸(html)을 맨 위에서 당기면 지금 화면을 다시 그린다.
     재생은 core.js 의 <audio> 가 셸 밖에 있어 끊기지 않는다. content 는 documentElement (fixed 모달 기준 유지). */
  if (L.bindPull) L.bindPull(document.documentElement, {
    content: document.documentElement,
    onRefresh: function () {
      var c = current;
      if (!c) return;
      show(c.key, c.rel || (ROUTES[c.key] && ROUTES[c.key].file), { keepScroll: true });
    },
  });
  show(start.key, startRel, { initial: true, keepTitle: start.key !== 'home' ? false : false });
})();
