// 렛츠뮤직 서비스 워커 — 화면은 네트워크 우선(최신), 끊기면 저장본. 정적 자산은 캐시 우선 + 뒤에서 갱신.
// 스코프는 /music/. 캐시 삭제는 자기 접두사(lets-music-)만 — github.io 한 출처에 다른 서비스 캐시가 함께 있다.
const CACHE = 'lets-music-shell-v14';
const PREFIX = 'lets-music-';

/* 신곡 알림: 판단은 assets/alert.js 한 곳에서 한다(화면과 같은 파일) */
importScripts('assets/alert.js?v=20261224r');
self.addEventListener('periodicsync', e => { if (e.tag === LMAlert.TAG) e.waitUntil(LMAlert.run(self.registration, self.registration.scope)); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const to = (e.notification.data || {}).url || self.registration.scope;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const w = ws.find(x => x.url.startsWith(self.registration.scope) && !/frame\.html/.test(x.url));
    if (!w) return clients.openWindow(to);
    w.postMessage({ type: 'lm-open', url: to });
    return w.focus();
  }));
});

const CORE = ['./', './manifest.webmanifest?v=20261217cd', './icon-192.png?v=20261217cd', './icon-512.png?v=20261217cd', './maskable-512.png?v=20261217cd', './apple-touch-icon-180.png?v=20261217cd', './favicon.svg?v=20261217cd'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.allSettled(CORE.map(u => c.add(u))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return r; })
        .catch(() => caches.match(req).then(r => r || caches.match('./')))
    );
    return;
  }

  if (/\.(?:css|js|mjs|png|jpe?g|svg|webp|woff2?)$/.test(url.pathname) || url.pathname.includes('/music/assets/')) {
    e.respondWith(
      caches.match(req).then(hit => {
        const net = fetch(req).then(r => {
          if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
          return r;
        });
        return hit || net;
      })
    );
  }
});
