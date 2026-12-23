/* 액자모드: 실시간 가사 오버레이 및 배경 작품 정보 표시 옵션 (플레이바는 frame.html 통일 플레이바 사용) */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var artOn = false;
  try { artOn = localStorage.getItem('letsmusic.frameArtInfo') === '1'; } catch (e) {}

  var style = document.createElement('style');
  style.textContent = [
    '.fp-lyrics{position:fixed;right:clamp(14px,3vw,40px);bottom:calc(var(--frame-bar-h,92px) + 20px);z-index:35;max-width:min(420px,42vw);padding:14px 18px;border-radius:16px;background:rgba(14,15,19,.56);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.14);color:#F7F4EE;line-height:1.55;pointer-events:none;transition:opacity .35s ease}',
    '.frame.moodview[data-tone="light"] .fp-lyrics{background:rgba(252,249,243,.84);border-color:rgba(28,25,21,.14);color:#1C1915}',
    '.fp-lyrics:empty,.fp-lyrics[hidden]{display:none!important}',
    '.fp-lyrics h3{margin:0 0 6px;font-size:.75em;letter-spacing:.14em;opacity:.68;text-transform:uppercase}',
    '.fp-cur{font-size:1.05em;font-weight:700}',
    '.fp-next{opacity:.65;margin-top:4px;font-size:.94em}',
    '.fp-ko{opacity:.82;font-size:.88em;margin-top:5px}',
    'body.fp-art-off .caption{display:none!important}',
    '.sheetBody{display:flex;flex-direction:column}.sheetBody dl{order:1}.sheetBody p{order:2}',
    '@media(max-width:860px){.fp-lyrics{display:none!important}}',
    'body:not(.frame-running) .fp-lyrics{display:none!important}'
  ].join('\n');
  document.head.appendChild(style);

  function applyArt() {
    document.body.classList.toggle('fp-art-off', !artOn);
    var b = $('#fpArtBtn'); if (b) b.setAttribute('aria-pressed', artOn ? 'true' : 'false');
    var c = $('#fpArtChk'); if (c) c.checked = artOn;
    try { localStorage.setItem('letsmusic.frameArtInfo', artOn ? '1' : '0'); } catch (e) {}
  }

  var lyricsMap = null, lyricsLoading = null;
  function loadLyrics() {
    if (lyricsMap) return Promise.resolve(lyricsMap);
    if (lyricsLoading) return lyricsLoading;
    lyricsLoading = fetch('data/lyrics.json.gz')
      .then(function (r) { if (!r.ok) throw 0; return r.body.pipeThrough(new DecompressionStream('gzip')); })
      .then(function (s) { return new Response(s).text(); })
      .then(function (t) { lyricsMap = JSON.parse(t).tracks || {}; return lyricsMap; })
      .catch(function () { lyricsMap = {}; return lyricsMap; });
    return lyricsLoading;
  }
  function parseSynced(s) {
    return String(s || '').split(/\n/).map(function (l) {
      var m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s?(.*)$/);
      return m ? { t: +m[1] * 60 + +m[2], x: m[3] } : null;
    }).filter(Boolean);
  }

  var curLines = [], curSynced = [], curKo = [];
  function setLyrics(t) {
    curLines = []; curSynced = []; curKo = [];
    if (t && t.lyrics) { curLines = t.lyrics.lines || []; curKo = t.lyrics.ko || []; }
    var box = $('#fpLyrics'); if (!box) return;
    var render = function () {
      if (curSynced.length) {
        box.hidden = false;
        box.innerHTML = '<h3>가사</h3><div class="fp-cur"></div><div class="fp-next"></div>';
        tick(); return;
      }
      if (curLines.length) {
        box.hidden = false;
        box.innerHTML = '<h3>가사</h3><div class="fp-cur">' + esc(curLines[0]) + '</div>' +
          (curLines[1] ? '<div class="fp-next">' + esc(curLines[1]) + '</div>' : '') +
          (curKo[0] ? '<div class="fp-ko">' + esc(curKo[0]) + '</div>' : '');
        return;
      }
      box.hidden = true; box.innerHTML = '';
    };
    render();
    if (t && !curLines.length) {
      loadLyrics().then(function (map) {
        var e = map[t.id]; if (!e) return;
        curSynced = parseSynced(e.synced);
        curLines = e.plain ? String(e.plain).split(/\n/).filter(Boolean) : curSynced.map(function (l) { return l.x; });
        render();
      });
    }
  }

  function tick() {
    var P = window.LM && LM.player; if (!P || !P.audio) return;
    var a = P.audio;
    if (curSynced.length) {
      var i = 0;
      for (var k = 0; k < curSynced.length; k++) { if (curSynced[k].t <= a.currentTime) i = k; else break; }
      var c = $('#fpLyrics .fp-cur'), n = $('#fpLyrics .fp-next');
      if (c) c.textContent = curSynced[i].x;
      if (n) n.textContent = curSynced[i + 1] ? curSynced[i + 1].x : '';
    } else if (curLines.length > 2 && a.duration) {
      var j = Math.min(curLines.length - 1, Math.floor(a.currentTime / a.duration * curLines.length));
      var c2 = $('#fpLyrics .fp-cur'), n2 = $('#fpLyrics .fp-next');
      if (c2) c2.textContent = curLines[j];
      if (n2) n2.textContent = curLines[j + 1] || '';
    }
  }

  function refresh() {
    var P = window.LM && LM.player, t = P && P.current; if (!t) return;
    setLyrics(t); tick();
  }

  function build() {
    if (!$('#fpLyrics')) {
      var box = document.createElement('section');
      box.id = 'fpLyrics'; box.className = 'fp-lyrics'; box.setAttribute('aria-label', '가사');
      box.hidden = true;
      document.body.appendChild(box);
    }
    var top = $('.topbar');
    if (top && !$('#fpArtBtn')) {
      var b = document.createElement('button');
      b.id = 'fpArtBtn'; b.type = 'button'; b.className = 'tbtn'; b.textContent = '작품 정보'; b.title = '배경 작품 정보 켜기/끄기';
      b.addEventListener('click', function () { artOn = !artOn; applyArt(); });
      var sheet = $('#btnSheet');
      if (sheet) top.insertBefore(b, sheet); else top.appendChild(b);
    }
    var pop = $('#settingsPop');
    if (pop && !$('#fpArtChk')) {
      var row = document.createElement('label');
      row.className = 'setRow';
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:10px 0 0;font-size:13px;cursor:pointer';
      row.innerHTML = '<span>배경 작품 정보 표시</span><input type="checkbox" id="fpArtChk">';
      row.querySelector('input').addEventListener('change', function (e) { artOn = e.target.checked; applyArt(); });
      pop.appendChild(row);
    }
    applyArt(); refresh();
    var P = window.LM && LM.player;
    if (P && P.audio) { P.audio.addEventListener('timeupdate', tick); P.audio.addEventListener('loadedmetadata', tick); }
    if (P && P.on) { P.on('track', refresh); P.on('state', tick); }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
