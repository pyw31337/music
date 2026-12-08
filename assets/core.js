/* 렛츠뮤직 v2 — 데이터 로더 · 표지 · 재생 엔진 · 시각화 · 선반
   - 카탈로그는 data/playable_catalog.json.gz (모든 곡 재생 검증 완료)
   - data/featured.json 으로 첫 화면을 즉시 그린다
   - ESSENTIAL/액자 배경 이미지는 렛츠아트(/art) 공개 피드에서 가져온다 */
(function () {
  const L = (window.LM = window.LM || {});
  L.meta = L.meta || {};
  L.tracks = [];
  L.byId = {};
  L.ready = false;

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
  L.cover = function (t, extraClass) {
    if (!t) return '';
    if (t.img) {
      return `<img class="cover-img ${extraClass || ''}" src="${L.esc(t.img)}" alt="" loading="lazy" decoding="async" data-gen="1">`;
    }
    return L.genCover(t, extraClass);
  };
  L.genCover = function (t, extraClass) {
    const [bg, ink, paper] = L.paletteOf(t || {});
    const style = `--cg-bg:${bg};--cg-ink:${ink};--cg-paper:${paper}`;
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
  function adopt(data) {
    if (!data || !data.tracks) return;
    L.meta = data.meta || L.meta;
    L.tracks = data.tracks;
    L.byId = {};
    L.tracks.forEach((t) => (L.byId[t.id] = t));
    // AI 채널 곡은 카탈로그(L.tracks)와 분리한 채 조회용 byId에만 얹는다
    if (L.ai && L.ai.length) L.ai.forEach((t) => (L.byId[t.id] = t));
    L.ready = true;
    window.dispatchEvent(new CustomEvent('lm:data', { detail: { full: true } }));
  }

  L.loadFeatured = async function () {
    try {
      const r = await fetch('data/featured.json?v=' + (L.cacheKey || '1'));
      const d = await r.json();
      L.featured = d.tracks || [];
      if (!L.ready) {
        L.meta = d.meta || {};
        L.tracks = L.featured;
        L.byId = {};
        L.tracks.forEach((t) => (L.byId[t.id] = t));
        window.dispatchEvent(new CustomEvent('lm:data', { detail: { full: false } }));
      }
      return L.featured;
    } catch (e) { return []; }
  };
  L.loadAll = async function () {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch('data/playable_catalog.json.gz?v=' + (L.cacheKey || '1'), { signal: ctl.signal });
      clearTimeout(timer);
      adopt(await gunzip(r));
      await L.loadAiChannel();
      return L.tracks;
    } catch (e) {
      L.lastError = 'catalog: ' + (e && e.message);
      console.warn('full catalog failed', e);
      if (!L.ready) await L.loadFeatured();
      return L.tracks;
    }
  };

  /* ---------------- AI 채널 (렛츠뮤직이 직접 생성한 음악) ----------------
     data/ai_channel.json — 카탈로그와 선반을 나눠 두고, 재생·좋아요·플레이리스트는 같은 엔진을 쓴다. */
  L.ai = [];
  L.aiById = {};
  L.aiLoaded = false;
  L.aiMeta = null;
  L.aiCollections = [];
  L.aiStats = {};
  L.loadAiChannel = async function () {
    if (L.aiLoaded) {
      L.ai.forEach((t) => (L.byId[t.id] = t));
      return L.ai;
    }
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 10000);
      const r = await fetch('data/ai_channel.json?v=' + (L.cacheKey || '1'), { signal: ctl.signal });
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      L.ai = d.tracks || [];
      L.aiMeta = d.channel || {};
      L.aiCollections = d.collections || [];
      L.aiStats = d.stats || {};
      L.aiById = {};
      L.ai.forEach((t) => { t.channel = 'ai'; L.aiById[t.id] = t; L.byId[t.id] = t; });
      L.aiLoaded = true;
      window.dispatchEvent(new CustomEvent('lm:ai', { detail: { tracks: L.ai.length } }));
    } catch (e) {
      L.lastError = 'ai: ' + (e && e.message);
      console.warn('AI channel failed', e);
    }
    return L.ai;
  };
  L.aiCollectionById = (id) => (L.aiCollections || []).find((c) => c.id === id);

  /* ---------------- 렛츠아트 피드 (ESSENTIAL 배경) ---------------- */
  const ART_BASE = 'https://pyw31337.github.io/art/data/v2/lists/';
  L.art = { lists: {}, loaded: false };
  const ART_PICK = {
    'highlights': 'special/highlights', 'night': 'theme/night', 'calm': 'theme/m-calm',
    'dreamy': 'theme/m-dreamy', 'solitude': 'theme/m-solitude', 'warm': 'theme/m-warm',
    'rain': 'theme/w-rain', 'spring': 'theme/spring', 'sea': 'theme/p-sea', 'music': 'theme/m-music',
  };
  L.loadArt = async function () {
    if (L.art.loaded) return L.art;
    let local = null;
    try { local = await (await fetch('data/art_feed.json?v=' + (L.cacheKey || '1'))).json(); } catch (e) { /* 캐시 없음 */ }
    if (local && local.lists) { L.art.lists = local.lists; L.art.source = local.source; }
    L.art.loaded = true;
    // 온라인일 때 렛츠아트 최신 피드로 조용히 갱신한다 (화면을 기다리게 하지 않음)
    const keys = Object.keys(ART_PICK);
    keys.forEach(async (k) => {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 5000);
        const r = await fetch(ART_BASE + ART_PICK[k] + '.json', { cache: 'no-cache', signal: ctl.signal });
        clearTimeout(timer);
        if (!r.ok) return;
        const d = await r.json();
        if (d && d.items && d.items.length) {
          L.art.lists[k] = d.items.slice(0, 80);
          window.dispatchEvent(new CustomEvent('lm:art', { detail: k }));
        }
      } catch (e) { /* CORS·오프라인 → 캐시 유지 */ }
    });
    return L.art;
  };
  window.addEventListener('error', (e) => { L.lastError = L.lastError || ('js: ' + e.message); });
  window.addEventListener('unhandledrejection', (e) => { L.lastError = L.lastError || ('promise: ' + (e.reason && e.reason.message)); });

  /* 그림 한 장을 고른다 — 렛츠아트 피드의 이미지 주소가 바뀌었으면 다음 후보로 넘어간다 */
  L.pickImage = function (cands) {
    return new Promise((resolve) => {
      let i = 0;
      const next = () => {
        if (i >= cands.length) return resolve(null);
        const url = cands[i++];
        if (!url) return next();
        const img = new Image();
        img.onload = () => resolve(url);
        img.onerror = next;
        img.src = url;
      };
      next();
    });
  };
  L.artUrls = function (art) {
    if (!art) return [];
    const urls = [art.im, art.th];
    // 렛츠아트가 R2에 올린 원본이 사라진 경우가 있어 위키미디어·오픈액세스 주소를 먼저 시도한다
    return urls.filter(Boolean).sort((a, b) => {
      const good = (u) => (/upload\.wikimedia\.org|openaccess-cdn|artic\.edu|images\.metmuseum/.test(u) ? 0 : 1);
      return good(a) - good(b);
    });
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

  /* ---------------- 시각화 ---------------- */
  class Visualizer {
    constructor(canvas, opts = {}) {
      this.c = canvas; this.ctx = canvas.getContext('2d');
      this.bars = opts.bars || 64; this.style = opts.style || 'bars';
      this.color = opts.color || '#2F5E5F';
      this.levels = new Float32Array(this.bars);
      this.analyser = null; this.playing = false; this.t = 0; this.seed = Math.random() * 100;
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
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
    loop(ts) {
      const dt = Math.min(0.05, (ts - (this._last || ts)) / 1000);
      this._last = ts;
      this.t += this.playing ? dt : dt * 0.18;
      const ctx = this.ctx, w = this.w, h = this.h;
      if (!ctx || !w) { requestAnimationFrame(this.loop); return; }
      ctx.clearRect(0, 0, w, h);
      let data = null;
      if (this.analyser && this.playing) {
        const buf = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteFrequencyData(buf);
        let any = false;
        data = new Float32Array(this.bars);
        for (let i = 0; i < this.bars; i++) {
          const p = Math.pow(i / this.bars, 1.35) * (buf.length * 0.5);
          const raw = buf[Math.min(buf.length - 1, Math.round(p))] / 255;
          if (raw > 0.02) any = true;
          data[i] = Math.min(1, Math.pow(Math.max(0, (raw - 0.2) / 0.8) * (1 - 0.3 * i / this.bars), 0.85));
        }
        if (!any) {
          data = null;
          // 분석기가 계속 0을 내면(교차 출처 등) 절차적 파형으로 바꾼다
          this._zero = (this._zero || 0) + 1;
          if (this._zero > 150) { this.analyser = null; }
        } else { this._zero = 0; }
      }
      ctx.fillStyle = this.color;
      const n = this.bars, gap = Math.max(1, (w / n) * 0.28), bw = Math.max(1.5, (w - gap * (n - 1)) / n);
      for (let i = 0; i < n; i++) {
        const v = data ? data[i] : this.synthetic(i, this.t);
        this.levels[i] += (v - this.levels[i]) * 0.32;
        const lv = Math.max(0.035, this.levels[i]);
        const bh = Math.max(2, Math.pow(lv, 0.92) * h * 0.9);
        const x = i * (bw + gap), y = (h - bh) / 2, r = Math.min(bw / 2, 4);
        ctx.globalAlpha = 0.34 + 0.66 * Math.min(1, lv * 1.35);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, bw, bh, r); else ctx.rect(x, y, bw, bh);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(this.loop);
    }
  }
  L.Visualizer = Visualizer;

  /* ---------------- 재생 엔진 ---------------- */
  class Player {
    constructor() {
      this.audio = new Audio();
      this.audio.preload = 'metadata';
      if (!/nocors/.test(location.search)) this.audio.crossOrigin = 'anonymous';
      this.audio.volume = 0.9;
      this.queue = []; this.index = -1; this.ctx = null; this.analyser = null;
      this.viz = []; this.mode = 'idle'; this.listeners = {};
      const a = this.audio;
      a.addEventListener('timeupdate', () => this.emit('time', a.currentTime));
      a.addEventListener('durationchange', () => this.emit('meta', a.duration));
      a.addEventListener('ended', () => this.next(true));
      a.addEventListener('play', () => { this.viz.forEach((v) => v.setPlaying(true)); this.emit('state', 'playing'); });
      a.addEventListener('pause', () => { this.viz.forEach((v) => v.setPlaying(false)); this.emit('state', 'paused'); });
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
    setQueue(ids, at = 0) { this.queue = ids.slice(); this.index = Math.max(0, Math.min(at, ids.length - 1)); }
    add(id) { if (!L.byId[id]) return; this.queue.push(id); this.emit('queue', this.queue); }
    _fail() {
      const t = this.current;
      const at = this.audio.currentTime;
      // 1) 직접 서버(d1) 주소가 죽으면 archive.org 표준 주소로
      if (t && t.streamAlt && this.audio.src !== t.streamAlt) {
        this._loadedId = t.id;
        this.audio.src = t.streamAlt;
        this.audio.currentTime = at || 0;
        this.audio.play().catch(() => this.emit('error', t));
        return;
      }
      // 교차 출처 분석기 문제로 실패하면 CORS 없이 재시도 (파형은 절차적)
      if (this.audio.crossOrigin) {
        this.audio.removeAttribute('crossorigin');
        this.mode = 'synthetic-only';
        if (t && t.stream) {
          this._loadedId = t.id;
          this.audio.src = t.stream;
          this.audio.currentTime = at || 0;
          this.audio.play().catch(() => this.emit('error', t));
          return;
        }
      }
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
    use(v) { this.viz.push(v); if (this.analyser) v.attach(this.analyser); return v; }
    async play(id, queueIds) {
      if (queueIds && queueIds.length) {
        this.setQueue(queueIds, Math.max(0, queueIds.indexOf(id)));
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
        this.audio.src = t.stream;
        this._loadedId = t.id;
        this.emit('track', t);
        this._session(t);
      }
      if (this.audio.crossOrigin) this._connect();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      try { await this.audio.play(); } catch (e) { L.lastError = 'play: ' + e.name; this.emit('blocked', t); }
      // 교차 출처 분석기 경로에서 데이터가 오지 않으면 CORS 없이 다시 시도한다
      clearTimeout(this._guard);
      this._guard = setTimeout(() => {
        if (this.audio.readyState === 0 && this._loadedId === t.id && t.stream) {
          this.mode = 'synthetic-only';
          this.audio.removeAttribute('crossorigin');
          this.audio.src = t.stream;
          this.audio.load();
          this.audio.play().catch(() => this.emit('error', t));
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
      this.index = (this.index + 1) % this.queue.length;
      this._loadedId = null;
      this.play();
    }
    prev() {
      if (!this.queue.length) return;
      if (this.audio.currentTime > 3) { this.audio.currentTime = 0; return; }
      this.index = (this.index - 1 + this.queue.length) % this.queue.length;
      this._loadedId = null;
      this.play();
    }
    seek(ratio) { if (!isFinite(this.audio.duration)) return; this.audio.currentTime = Math.max(0, Math.min(0.995, ratio)) * this.audio.duration; }
    setVolume(v) { this.audio.volume = Math.max(0, Math.min(1, v)); }
  }
  L.Player = Player;
  L.player = new Player();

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

  /* ---------------- 하단 미니 플레이어 (모든 화면 공용) ---------------- */
  L.miniPlayer = function () {
    if (document.querySelector('.miniplayer')) return;
    const P = L.player;
    const el = document.createElement('div');
    el.className = 'miniplayer';
    el.innerHTML = `
      <a class="mp-art" data-mp="art" href="#" aria-label="곡 상세"></a>
      <div class="mp-meta">
        <a class="mp-title" data-mp="title" href="#">—</a>
        <span class="mp-artist">재생할 곡을 골라 주세요</span>
      </div>
      <div class="mp-seek"><input type="range" min="0" max="1000" value="0" aria-label="재생 위치"><span class="mp-time">0:00</span></div>
      <span class="mp-re" data-mp="re"></span>
      <div class="mp-ctl">
        <button type="button" data-mp="prev" aria-label="이전 곡"><svg viewBox="0 0 24 24"><path d="M7 6h2v12H7zM18 6v12l-9-6z"/></svg></button>
        <button type="button" class="mp-play" data-mp="play" aria-label="재생"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg></button>
        <button type="button" data-mp="next" aria-label="다음 곡"><svg viewBox="0 0 24 24"><path d="M15 6h2v12h-2zM6 6v12l9-6z"/></svg></button>
      </div>
      <a class="mp-frame" data-mp="frame" href="frame.html" aria-label="액자 모드"><svg viewBox="0 0 24 24"><path d="M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z"/></svg><span>액자</span></a>`;
    document.body.appendChild(el);
    document.body.classList.add('has-miniplayer');
    const q = (k) => el.querySelector('[data-mp="' + k + '"]');
    const seek = el.querySelector('input');
    q('play').addEventListener('click', () => P.toggle());
    q('prev').addEventListener('click', () => P.prev());
    q('next').addEventListener('click', () => P.next());
    seek.addEventListener('input', (e) => P.seek(e.target.value / 1000));
    const paint = (t) => {
      if (!t) return;
      el.classList.add('on');
      q('art').innerHTML = L.cover(t);
      const href = L.trackHref(t);
      q('art').href = href;
      q('title').href = href;
      q('title').textContent = t.titleKo || t.title;
      el.querySelector('.mp-artist').textContent = [t.composerKo || t.composer, t.artist].filter(Boolean).join(' · ') || t.genreKo || '';
      q('frame').href = L.frameHref('shelf:classic', { theme: (localStorage.getItem('letsmusic.frameTheme') || 'lp'), go: 1, start: t.id });
      if (window.LetsAuth) {
        const re = q('re');
        if (re) { re.innerHTML = LetsAuth.reactionBar(t.id); LetsAuth.repaint(re); }
      }
    };
    P.on('track', paint);
    P.on('state', (st) => {
      el.classList.toggle('playing', st === 'playing');
      q('play').innerHTML = st === 'playing'
        ? '<svg viewBox="0 0 24 24"><path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z"/></svg>'
        : '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>';
    });
    P.on('time', (cur) => {
      const d = P.audio.duration || (P.current && P.current.dur) || 0;
      seek.value = d ? Math.round((cur / d) * 1000) : 0;
      el.querySelector('.mp-time').textContent = L.fmt(cur) + ' / ' + L.fmt(d);
    });
    if (P.current) { paint(P.current); el.classList.toggle('playing', P.playing); }
    document.addEventListener('lets:reactions', () => {
      if (window.LetsAuth && P.current) { const re = q('re'); if (re) { re.innerHTML = LetsAuth.reactionBar(P.current.id); LetsAuth.repaint(re); } }
    });
  };

  L.trackHref = (t) => 'player.html?id=' + encodeURIComponent(t.id);
  L.frameHref = (listRef, opts = {}) => {
    const p = new URLSearchParams({ list: listRef });
    if (opts.theme) p.set('theme', opts.theme);
    if (opts.start) p.set('start', opts.start);
    if (opts.go) p.set('go', '1');
    return 'frame.html?' + p.toString();
  };

  L.toast = function (msg) {
    let el = document.querySelector('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 2600);
  };
})();
