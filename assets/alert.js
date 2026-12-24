/* 렛츠뮤직 — 신곡 알림. 화면과 서비스워커(sw.js)가 같은 파일을 쓴다.
   서버에 구독 정보를 보내지 않는다. 설정은 이 기기의 캐시 저장소(lmalert)에만 둔다.
   하루 한 번 수집 때 새로 들어온 곡(data/new.json)이 있을 때만 하루 한 건 알린다.
   닫아 둔 상태의 확인은 브라우저의 '주기적 백그라운드 동기화'가 허용된 기기에서만 된다.
   저장소 이름을 lets-music- 으로 시작하게 바꾸면 배포 때 지워진다. */
(function (root) {
  'use strict';
  var BOX = 'lmalert', KEY = '/music/__alert', FROM = 9, TO = 22, TAG = 'lm-new';
  function kst(d) { return new Date(d.getTime() + 9 * 3600000); }
  function ymd(d) { return kst(d).toISOString().slice(0, 10); }
  function read() { return caches.open(BOX).then(function (c) { return c.match(KEY); }).then(function (r) { return r ? r.json() : null; }).catch(function () { return null; }); }
  function write(o) { return caches.open(BOX).then(function (c) { return c.put(KEY, new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json' } })); }); }

  /* 아직 알리지 않은 새 묶음이면 알림 한 건, 아니면 null */
  function digest(st, d) {
    if (!d || !d.date || !(d.count > 0) || !Array.isArray(d.tracks)) return null;
    if (st && st.seen && d.date <= st.seen) return null;
    var g = st && Array.isArray(st.genres) ? st.genres : [];
    var list = g.length ? d.tracks.filter(function (t) { return g.indexOf(t.genreKo) >= 0; }) : d.tracks;
    var n = g.length ? g.reduce(function (a, k) { return a + ((d.genres || {})[k] || 0); }, 0) : d.count;
    if (!n || !list.length) return null;
    var lines = list.slice(0, 3).map(function (t) { return (t.titleKo || t.title) + (t.artist ? ' — ' + t.artist : ''); });
    return { title: '새로 들어온 곡 ' + n.toLocaleString('ko-KR') + '곡', body: lines.join('\n') };
  }
  function due(st, now) { var h = kst(now).getUTCHours(); return !!(st && st.on && st.last !== ymd(now) && h >= FROM && h < TO); }
  function get(u) { return fetch(u, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function () { return null; }); }
  function run(reg, base, now) {
    now = now || new Date();
    return read().then(function (st) {
      if (!due(st, now)) return false;
      return get(base + 'data/new.json').then(function (d) {
        return read().then(function (cur) {            // 화면과 서비스워커가 겹쳐 두 번 알리지 않게 다시 확인
          var m = due(cur, now) && digest(cur, d);
          if (!m) return false;
          cur.last = ymd(now); cur.seen = d.date;
          return write(cur).then(function () {
            return reg.showNotification(m.title, { body: m.body, tag: TAG, icon: base + 'icon-192.png', lang: 'ko', data: { url: base + 'explore.html?new=1' } });
          }).then(function () { return true; });
        });
      });
    });
  }
  var A = root.LMAlert = { TAG: TAG, digest: digest, due: due, run: run, read: read, write: write, ymd: ymd };
  if (typeof document === 'undefined') return;

  /* ── 화면 쪽 ── */
  var SEEN = 'lm.newSeen', base = location.pathname.replace(/[^/]*$/, '');
  A.supported = function () { return 'Notification' in root && 'serviceWorker' in navigator && 'caches' in root; };
  function ready() { return Promise.race([navigator.serviceWorker.ready, new Promise(function (_, no) { setTimeout(function () { no(new Error('sw')); }, 8000); })]); }
  /* 'bg' 닫아 둬도 확인 · 'open' 열어 둔 동안만 · 'denied' · 'off' · 'none' */
  A.mode = function () {
    if (!A.supported()) return Promise.resolve('none');
    if (Notification.permission === 'denied') return Promise.resolve('denied');
    return read().then(function (st) {
      if (!st || !st.on || Notification.permission !== 'granted') return 'off';
      return ready().then(function (reg) { return reg.periodicSync ? reg.periodicSync.getTags().then(function (t) { return t.indexOf(TAG) >= 0 ? 'bg' : 'open'; }) : 'open'; }).catch(function () { return 'open'; });
    });
  };
  A.enable = function () {
    if (!A.supported()) return Promise.resolve('none');
    return Promise.resolve(Notification.requestPermission()).then(function (p) {
      if (p !== 'granted') return p === 'denied' ? 'denied' : 'off';
      return Promise.all([read(), A.news()]).then(function (r) {
        var st = r[0] || {}; st.on = true; st.seen = (r[1] && r[1].date) || st.seen || '';   // 이미 들어와 있는 곡은 알리지 않는다
        return write(st);
      }).then(ready).then(function (reg) { return reg.periodicSync ? reg.periodicSync.register(TAG, { minInterval: 12 * 3600000 }).catch(function () {}) : null; })
        .catch(function () {}).then(A.mode);
    });
  };
  A.disable = function () {
    return read().then(function (st) { st = st || {}; st.on = false; return write(st); }).then(ready)
      .then(function (reg) { return reg.periodicSync ? reg.periodicSync.unregister(TAG) : null; }).catch(function () {}).then(function () { return 'off'; });
  };
  A.genres = function (list) { return read().then(function (st) { st = st || {}; if (list) { st.genres = list; return write(st).then(function () { return list; }); } return st.genres || []; }); };
  var news = null;
  A.news = function () { if (!news) news = fetch('data/new.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(function () { news = null; return null; }); return news; };
  /* 화면 위 종 모양의 점 — 아직 열어 보지 않은 새 묶음이 있을 때 */
  A.unseen = function () { return A.news().then(function (d) { var s = ''; try { s = localStorage.getItem(SEEN) || ''; } catch (e) { /* 무시 */ } return !!(d && d.date > s); }); };
  A.markSeen = function () { return A.news().then(function (d) { if (d) try { localStorage.setItem(SEEN, d.date); } catch (e) { /* 무시 */ } root.dispatchEvent(new Event('lm:new-seen')); }); };
  function tick() { if (document.hidden && A.supported() && Notification.permission === 'granted') ready().then(function (reg) { return run(reg, base); }).catch(function () {}); }
  setInterval(tick, 20 * 60000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) setTimeout(tick, 60000); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) {
    if (!e.data || e.data.type !== 'lm-open') return;
    var u = new URL(e.data.url, location.href), R = root.LM && root.LM.router;
    if (R) R.go('explore', u.pathname.slice(base.length) + u.search, true); else location.href = u.href;
  });
})(typeof self !== 'undefined' ? self : this);
