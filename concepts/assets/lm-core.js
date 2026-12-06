/* 렛츠뮤직 v2 시안 — 공용 재생 엔진과 시각화
   실제 archive.org 음원을 <audio>로 재생하고, 가능하면 Web Audio 분석기로 파형을 그립니다.
   분석기가 막히면(교차 출처 등) 절차적 파형으로 자연스럽게 대체합니다. */
(function () {
  const L = (window.LM = window.LM || {});
  L.tracks = L.tracks || [];
  if (window.LM_DATA) L.tracks = window.LM_DATA.tracks;

  L.byId = {};
  L.tracks.forEach(t => (L.byId[t.id] = t));

  L.fmt = function (s) {
    if (s == null || !isFinite(s)) return '0:00';
    s = Math.max(0, Math.round(s));
    const m = Math.floor(s / 60), r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
  };
  L.total = function (ids) {
    return (ids || []).reduce((a, id) => a + (L.byId[id]?.dur || 0), 0);
  };
  L.initials = function (name) {
    if (!name) return 'LM';
    const parts = name.replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean);
    if (!parts.length) return 'LM';
    return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  /* 표지: 생성 아트워크가 있으면 이미지, 없으면 음악에서 뽑은 색으로 만든 타이포 표지 */
  const palettes = [
    ['#E8DFCB', '#8A6A3B', '#F7F2E7'],
    ['#DFE6DF', '#3F6350', '#F6F8F4'],
    ['#E9DCD6', '#8C4536', '#FBF3EF'],
    ['#DDE2EA', '#3D4E68', '#F4F6FA'],
    ['#EDE3D0', '#7A5B2E', '#FBF6EA'],
    ['#E3E0EC', '#51496F', '#F7F5FA'],
  ];
  L.paletteOf = function (t) {
    let h = 0;
    for (const c of (t.id || '')) h = (h * 31 + c.charCodeAt(0)) % 997;
    return palettes[h % palettes.length];
  };
  L.cover = function (t, extraClass) {
    if (t.art) return `<img class="cover-img ${extraClass || ''}" src="${t.art}" alt="" loading="lazy" decoding="async">`;
    const [bg, ink, paper] = L.paletteOf(t);
    const ini = L.initials(t.composer || t.performer || t.title);
    return `<div class="cover-gen ${extraClass || ''}" style="--cg-bg:${bg};--cg-ink:${ink};--cg-paper:${paper}">
      <span class="cg-imp">LET'S MUSIC</span>
      <span class="cg-ini">${ini}</span>
      <span class="cg-rule"></span>
    </div>`;
  };

  /* 작곡가 인장 — 초상 대신 타이포그래피 모노그램 */
  L.seal = function (t) {
    const name = t.composer || t.performer || '작곡가 미상';
    const ini = L.initials(t.composer || '?');
    return `<svg class="seal" viewBox="0 0 120 120" aria-hidden="true">
      <defs><path id="sealArc" d="M60,18 a42,42 0 1,1 -0.1,0"/></defs>
      <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" stroke-opacity=".28"/>
      <circle cx="60" cy="60" r="46" fill="none" stroke="currentColor" stroke-opacity=".14"/>
      <text class="seal-ini" x="60" y="60" text-anchor="middle" dominant-baseline="central">${ini}</text>
      <text class="seal-name" font-size="7.4" letter-spacing="1.6" fill="currentColor"><textPath href="#sealArc" startOffset="2%">${name.toUpperCase()} · LET'S MUSIC</textPath></text>
    </svg>`;
  };

  /* ---------- 시각화 ---------- */
  class Visualizer {
    constructor(canvas, opts = {}) {
      this.c = canvas;
      this.ctx = canvas.getContext('2d');
      this.bars = opts.bars || 64;
      this.style = opts.style || 'bars';
      this.color = opts.color || '#2F5E5F';
      this.levels = new Float32Array(this.bars);
      this.analyser = null;
      this.playing = false;
      this.t = 0;
      this.seed = Math.random() * 100;
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.loop = this.loop.bind(this);
      requestAnimationFrame(this.loop);
    }
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = this.c.getBoundingClientRect();
      this.c.width = Math.max(1, Math.round(r.width * dpr));
      this.c.height = Math.max(1, Math.round(r.height * dpr));
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.w = r.width; this.h = r.height;
    }
    attach(analyser) { this.analyser = analyser; }
    setPlaying(p) { this.playing = p; }
    setColor(c) { this.color = c; }
    synthetic(i, t) {
      const n = this.bars;
      const x = i / n;
      const env = Math.pow(Math.sin(Math.PI * x), 0.62);           // 가운데가 큰 아치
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
          const x = i / this.bars;
          const p = Math.pow(x, 1.35) * (buf.length * 0.5);
          const idx = Math.min(buf.length - 1, Math.round(p));
          const raw = buf[idx] / 255;
          if (raw > 0.02) any = true;
          const v = Math.max(0, (raw - 0.2) / 0.8) * (1 - 0.3 * x);
          data[i] = Math.min(1, Math.pow(v, 0.85));
        }
        if (!any) data = null;
      }

      ctx.fillStyle = this.color;
      const n = this.bars;
      const gap = Math.max(1, w / n * 0.28);
      const bw = Math.max(1.5, (w - gap * (n - 1)) / n);
      for (let i = 0; i < n; i++) {
        let v = data ? data[i] : this.synthetic(i, this.t);
        this.levels[i] += (v - this.levels[i]) * 0.32;
        const lv = Math.max(0.035, this.levels[i]);
        const bh = Math.max(2, Math.pow(lv, 0.92) * h * 0.9);
        const x = i * (bw + gap);
        const y = (h - bh) / 2;
        const r = Math.min(bw / 2, 4);
        ctx.globalAlpha = 0.34 + 0.66 * Math.min(1, lv * 1.35);
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, bw, bh, r);
        else ctx.rect(x, y, bw, bh);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(this.loop);
    }
  }
  L.Visualizer = Visualizer;

  /* ---------- 재생 엔진 ---------- */
  class Player {
    constructor(opts = {}) {
      this.audio = new Audio();
      this.audio.preload = 'metadata';
      this.audio.crossOrigin = 'anonymous';
      this.audio.volume = 0.9;
      this.queue = [];
      this.index = -1;
      this.ctx = null;
      this.analyser = null;
      this.viz = [];
      this.mode = 'idle';
      this.listeners = {};
      this.audio.addEventListener('timeupdate', () => this.emit('time', this.audio.currentTime));
      this.audio.addEventListener('durationchange', () => this.emit('meta', this.audio.duration));
      this.audio.addEventListener('ended', () => this.next());
      this.audio.addEventListener('play', () => { this.viz.forEach(v => v.setPlaying(true)); this.emit('state', 'playing'); });
      this.audio.addEventListener('pause', () => { this.viz.forEach(v => v.setPlaying(false)); this.emit('state', 'paused'); });
      this.audio.addEventListener('error', () => this.emit('error', this.current));
    }
    on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); return this; }
    emit(ev, arg) { (this.listeners[ev] || []).forEach(f => { try { f(arg); } catch (e) { console.warn(e); } }); }
    get current() { return this.queue[this.index] ? L.byId[this.queue[this.index]] : null; }
    get playing() { return !this.audio.paused && !this.audio.ended; }
    setQueue(ids, at = 0) {
      this.queue = ids.slice();
      this.index = Math.max(0, Math.min(at, ids.length - 1));
    }
    add(id) {
      if (!L.byId[id]) return;
      this.queue.push(id);
      this.emit('queue', this.queue);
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
        this.viz.forEach(v => v.attach(this.analyser));
        this.mode = 'analyser';
      } catch (e) {
        this.mode = 'synthetic-only';
        console.warn('analyser unavailable, using procedural visual', e);
      }
      L.playerMode = this.mode;
    }
    use(v) { this.viz.push(v); if (this.analyser) v.attach(this.analyser); return v; }
    async play(id, queueIds) {
      if (queueIds && queueIds.length) {
        const at = Math.max(0, queueIds.indexOf(id));
        this.setQueue(queueIds, at);
      } else if (id && (!this.current || this.current.id !== id)) {
        const at = this.queue.indexOf(id);
        if (at >= 0) this.index = at; else { this.queue = [id]; this.index = 0; }
      }
      const t = this.current;
      if (!t) return;
      if (!t.audio) { this.emit('error', t); return; }
      if (this._loadedId !== t.id) {
        this.audio.src = t.audio;
        this._loadedId = t.id;
        this.emit('track', t);
      }
      this._connect();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      try { await this.audio.play(); } catch (e) { this.emit('blocked', t); }
    }
    toggle(id, queueIds) {
      if (id && (!this.current || this.current.id !== id)) return this.play(id, queueIds);
      if (this.audio.paused) return this.play(); else { this.audio.pause(); return Promise.resolve(); }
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
    seek(ratio) {
      if (!isFinite(this.audio.duration)) return;
      this.audio.currentTime = Math.max(0, Math.min(0.995, ratio)) * this.audio.duration;
    }
    setVolume(v) { this.audio.volume = Math.max(0, Math.min(1, v)); }
  }
  L.Player = Player;
  L.player = new Player();
})();
