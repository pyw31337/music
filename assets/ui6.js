/* 렛츠뮤직 화면 공용 부품 (2026-12-24 시안) — 사이드바·머리글·곡 줄·앨범 줄·레코드·연도 눈금.
   데이터·재생은 core.js(LM), 화면 이동은 router.js 가 맡고 여기서는 그리기와 누르기만 다룬다. */
(function () {
  'use strict';
  const L = window.LM, P = L.player, esc = L.esc;
  const U = (window.U6 = {});
  U.ic = L.ic;
  const PLAY = L.ic('play'), PAUSE = L.ic('pause');
  U.PLAY = PLAY; U.PAUSE = PAUSE;

  /* data-format-pure:start — 화면 표시 직전 정제(lets docs/DATA_DISPLAY_STANDARD.md §2·§5 음원 · sdk/lets-format.js v1.0.0 이식). 데이터는 그대로 둔다. */
  const CP1252_TO_BYTE = { '\u20AC': 0x80, '\u201A': 0x82, '\u0192': 0x83, '\u201E': 0x84, '\u2026': 0x85, '\u2020': 0x86, '\u2021': 0x87, '\u02C6': 0x88, '\u2030': 0x89, '\u0160': 0x8A, '\u2039': 0x8B, '\u0152': 0x8C, '\u017D': 0x8E, '\u2018': 0x91, '\u2019': 0x92, '\u201C': 0x93, '\u201D': 0x94, '\u2022': 0x95, '\u2013': 0x96, '\u2014': 0x97, '\u02DC': 0x98, '\u2122': 0x99, '\u0161': 0x9A, '\u203A': 0x9B, '\u0153': 0x9C, '\u017E': 0x9E, '\u0178': 0x9F };
  const MOJI_RE = /\uFFFD|(?:Ã|Â|â€|Å|Ð|Ñ)[\u0080-\u00BF\u00A0\u2018-\u203A™œ]|Ã\s|(?:[À-ÿ]\s?){4,}/;
  function looksMojibake(s) { return !!s && MOJI_RE.test(s); }
  function mojiToBytes(s, cp1252) {
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) {
      const ch = s[i], c = ch.charCodeAt(0);
      if (cp1252 && CP1252_TO_BYTE[ch] != null) out[i] = CP1252_TO_BYTE[ch];
      else if (c <= 255) out[i] = c;
      else return null;
    }
    return out;
  }
  function tryDecode(bytes, enc) {
    try { return new TextDecoder(enc, { fatal: true }).decode(bytes); } catch (e) { return ''; }
  }
  /* UTF-8 이 latin1/cp1252 로 잘못 읽힌 글자(Ã©·â€™·Å« …)와 CP1251 이 latin1 로 읽힌 러시아어(Áåññ…)를 되돌린다. 두 번 겹친 깨짐은 두 번 돌린다. 못 되돌리면 ''. */
  function repairOnce(s) {
    const b1 = mojiToBytes(s, false);
    if (b1) { const r = tryDecode(b1, 'utf-8'); if (r && r !== s && !looksMojibake(r)) return r; }
    const b2 = mojiToBytes(s, true);
    if (b2) { const r = tryDecode(b2, 'utf-8'); if (r && r !== s && !looksMojibake(r)) return r; }
    if (b1) {
      const r = tryDecode(b1, 'windows-1251');
      if (r && r !== s && !looksMojibake(r) && /^[\u0400-\u04FF\s\d.,:;!?'"()\-–—«»…]+$/.test(r)) return r;
    }
    return '';
  }
  function repairMojibake(value) {
    let s = String(value == null ? '' : value);
    if (!looksMojibake(s)) return s;
    for (let pass = 0; pass < 2; pass++) {
      const r = repairOnce(s);
      if (!r) return '';
      s = r;
      if (!looksMojibake(s)) return s;
    }
    return looksMojibake(s) ? '' : s;
  }
  /* 제목 끝 미니앨범·레이블 카탈로그 번호([RACC013MP3]·[MDSQ002] …)는 제목에서 떼어 배지로 보여 준다. 버전 표기 [V2] 등은 카탈로그가 아니다. */
  function catalogCode(title) {
    const m = String(title || '').match(/\s*\[([^\[\]]{1,24})\]\s*$/);
    if (!m) return '';
    const g = m[1].trim(), up = g.toUpperCase();
    if (/^[VP]\.?\s*\d+$/.test(up)) return '';
    if (/\d/.test(up) && /MP3$/.test(up)) return up;
    if (/^[A-Z0-9][A-Z0-9._-]{1,23}$/.test(up) && /\d/.test(up) && /[A-Z]/.test(up)) return up;
    return '';
  }
  function splitCatalog(title) {
    const s = String(title || ''), c = catalogCode(s);
    if (!c) return { title: s, catalog: '' };
    return { title: s.replace(/\s*\[[^\[\]]{1,24}\]\s*$/, '').replace(/\s+$/, ''), catalog: c };
  }
  /* data-format-pure:end */
  /* ---------- 이름 다듬기 (화면 표시만, 데이터는 그대로) ---------- */
  const SMALL = /^(a|an|the|and|or|of|in|on|to|for|at|by|my|is|it|me|de|la|le|du|et|von|der|die|das)$/i;
  function tc(s) {                                   // 옛 음반의 전부 대문자 표기를 읽기 쉽게
    s = String(s || '').trim();
    const w = s.replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (w.length < 6 || w !== w.toUpperCase() || !/\s/.test(s)) return s;
    return s.toLowerCase().replace(/[a-zà-ÿ']+/g, (x, i) => (i && SMALL.test(x) ? x : x.charAt(0).toUpperCase() + x.slice(1)));
  }
  const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  U.name = function (t) {
    if (t.titleKo) return t.titleKo;
    let s = String(t.title || '').replace(/^0\d[\s.\-_]+(?=\S)/, '');
    if (t.track) s = s.replace(new RegExp('^' + t.track + '[.\\-_]\\s*(?=\\S)'), '');
    if (t.artist && t.album) { const c = s.replace(new RegExp('^' + rx(t.artist) + '\\s+[-–]\\s+(?:\\d+\\s*[-–]\\s*)?', 'i'), ''); if (c) s = c; }
    s = tc(s).replace(/\s+·\s+\d$/, '') || String(t.title || '');
    s = splitCatalog(s).title;                       // 카탈로그 번호 [RACC013MP3]는 배지(U.catalog)로 분리
    s = repairMojibake(s);                            // 깨진 인코딩은 복구하고, 못 되돌리면 원문 노이즈를 숨긴다
    return s || '제목 확인 필요';
  };
  U.catalog = function (t) { return t && !t.titleKo ? catalogCode(t.title) : ''; };
  U.catBadge = function (t) { const c = U.catalog(t); return c ? '<span class="catb">' + esc(c) + '</span>' : ''; };
  U.who = function (t) {
    if (L.isAi(t) && (!t.artist || /^AI\b/.test(t.artist))) return 'AI 음악';
    let a = String(t.artist || t.composerKo || t.composer || '').split(' · ')[0];
    if (/ ;|; /.test(a)) a = a.split(/\s*;\s*/)[0];                          // 'murray, billy ; banta, frank' → Billy Murray
    const cm = a.match(/^([^,\d]+), ([^,\d]{2,24})$/); if (cm && U.isOld(t)) a = cm[2] + ' ' + cm[1];
    if (a === a.toLowerCase() && /\s/.test(a) && U.isOld(t)) a = a.replace(/(^|[\s.-])([a-zà-ÿ])/g, (x, p, c) => p + c.toUpperCase());
    const w = tc(a).replace(/^Mr\.?\s+(?=\S)/i, '').replace(/^Va$/i, 'Various Artists');
    return w ? repairMojibake(w) : '';
  };
  /* ---------- 렛츠뮤직 아티스트 페이지 (artist.html?a=<slug>) ----------
     아티스트 한 명 = 창작자 이름(creators, 없으면 artist)의 슬러그.
     scripts/build_artists.py 의 slugify·BUNDLE_RX 와 같은 규칙이다(tests/artist_slug.test.mjs·test_artists.py 가 대조). */
  /* artist-slug-pure:start */
  const ARTIST_BUNDLE = /^(?:various(?:\s+artists?\b.*)?|v\.?\s*\/?\s*a\.?|va|ai\s+(?:songs|음악|music)|compilation|unknown)$/i;
  const artistSlugCache = new Map();
  function artistSlug(name) {
    const raw = String(name == null ? '' : name);
    if (artistSlugCache.has(raw)) return artistSlugCache.get(raw);
    let s = raw;
    try { s = s.normalize('NFKC'); } catch (e) { /* 무시 */ }
    s = s.toLowerCase();
    let out = '', dash = false;
    for (const ch of s) {
      if (/[\p{L}\p{N}]/u.test(ch)) { out += ch; dash = false; }
      else if (!dash && out) { out += '-'; dash = true; }
    }
    out = out.replace(/-+$/, '');
    if (artistSlugCache.size > 60000) artistSlugCache.clear();
    artistSlugCache.set(raw, out);
    return out;
  }
  function artistNameOk(name) {
    const s = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
    return !!s && !ARTIST_BUNDLE.test(s);
  }
  function artistNamesOf(t) {
    const cs = ((t && t.creators) || []).map((x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim()).filter(Boolean);
    const ns = cs.length ? cs : [String((t && t.artist) || '').replace(/\s+/g, ' ').trim()].filter(Boolean);
    return ns.filter((x, i) => ns.indexOf(x) === i);
  }
  function artistHref(name) {
    const slug = artistNameOk(name) ? artistSlug(name) : '';
    return slug ? 'artist.html?a=' + encodeURIComponent(slug) : '';
  }
  /* artist-slug-pure:end */
  U.artistSlug = artistSlug;
  U.artistNameOk = artistNameOk;
  U.artistNames = artistNamesOf;
  U.artistHref = artistHref;
  /* 곡이 실제로 속한 아티스트 페이지 — creators 첫 이름(없으면 artist)의 슬러그. 묶음 이름뿐이면 무링크 */
  U.artistHrefOf = function (t) {
    for (const n of artistNamesOf(t)) { const h = artistHref(n); if (h) return h; }
    return '';
  };

  /* ---------- 렛츠피플 인물 링크 (docs/INTEGRATION_PEOPLE.md) ----------
     규칙: ① ID(QID·인물 id)가 있고 렛츠피플에 실재함이 확인될 때만 상세로 간다.
           ② 이름만 있으면 정확히 같은 이름이 1명일 때만 상세, 2명 이상(동명이인)이면 검색,
              0명이면 링크를 걸지 않는다. ID가 있는데 확인되지 않으면 이름으로 추측하지 않는다.
     확인은 렛츠피플 공개 색인(같은 github.io 오리진)으로 한다:
       이름은 data/search/exact/{hash31%256}.json, ID는 data/profiles/{sum%64}.json (+별칭) */
  const PEOPLE = 'https://pyw31337.github.io/people/';
  const peopleNorm = (v) => String(v || '').normalize('NFKC').toLowerCase().replace(/ +/g, ' ').trim();
  const peopleSkip = (n) => !n || /^(ai 음악|various artists|va|작곡가 미상|연주자 미상|미상|unknown|traditional|전통|국립국악원)$/i.test(n);
  /* people-link-pure:start (tests/people_link.test.mjs 가 이 구간을 떼어 검사한다) */
  function peopleIdOf(raw) {
    const s = String(raw || '').trim();
    if (/^Q[1-9][0-9]*$/.test(s)) return 'wd-' + s;
    if (/^wd-Q[1-9][0-9]*$/.test(s)) return s;
    if (/^[a-z][a-z0-9]*-[A-Za-z0-9_-]+$/.test(s)) return s;
    return '';
  }
  function peopleHref(decision, name) {
    if (!decision) return '';
    if (decision.kind === 'person') return PEOPLE + 'person.html?id=' + encodeURIComponent(decision.id);
    if (decision.kind === 'search') return PEOPLE + 'people.html?q=' + encodeURIComponent(name);
    return '';
  }
  function peopleDecide(id, idExists, nameIds) {
    if (id) return idExists ? { kind: 'person', id } : null;
    const ids = [...new Set(nameIds || [])];
    if (ids.length === 1) return { kind: 'person', id: ids[0] };
    if (ids.length > 1) return { kind: 'search' };
    return null;
  }
  /* people-link-pure:end */
  const peopleCache = new Map();
  const peopleJSON = (path) => {
    if (!peopleCache.has(path)) peopleCache.set(path, fetch(PEOPLE + path).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    return peopleCache.get(path);
  };
  async function peopleByName(name) {
    const q = peopleNorm(name);
    if (!q) return [];
    const bucket = Array.from(q).reduce((n, c) => (n * 31 + c.codePointAt(0)) % 256, 0).toString(16).padStart(2, '0');
    const table = await peopleJSON('data/search/exact/' + bucket + '.json');
    const rows = table && Object.prototype.hasOwnProperty.call(table, q) ? table[q] : [];
    return rows.map((r) => r && r[0]).filter(Boolean);
  }
  async function peopleIdExists(id) {
    const bucket = (s) => (Array.from(s).reduce((n, c) => n + c.codePointAt(0), 0) % 64).toString(16).padStart(2, '0');
    const shard = await peopleJSON('data/profiles/' + bucket(id) + '.json');
    if (shard && shard.profiles && Object.prototype.hasOwnProperty.call(shard.profiles, id)) return id;
    const aliases = await peopleJSON('data/profile-aliases/' + bucket(id) + '.json');
    const canon = aliases && aliases[id];
    if (!canon) return '';
    const shard2 = await peopleJSON('data/profiles/' + bucket(canon) + '.json');
    return shard2 && shard2.profiles && Object.prototype.hasOwnProperty.call(shard2.profiles, canon) ? canon : '';
  }
  /* 이름 하나를 링크로 바꿀 수 있게 표시만 해 두고, 실제 판정은 화면에 붙은 뒤 비동기로 한다.
     opts: {names:[조회할 이름들], id:QID/인물 id} */
  U.peopleName = function (display, opts) {
    const name = String(display || '').trim();
    if (!name || peopleSkip(name)) return esc(name);
    const o = opts || {};
    const names = [...new Set([name, ...(o.names || [])].map((x) => String(x || '').trim()).filter((x) => x && !peopleSkip(x)))];
    const id = o.id ? peopleIdOf(o.id) : '';
    if (o.id && !id) return esc(name);
    return '<span class="people-name" data-people-names="' + esc(names.join(String.fromCharCode(10))) + '"' + (id ? ' data-people-id="' + esc(id) + '"' : '') + '>' + esc(name) + '</span>';
  };
  /* 곡에서 표시 이름(U.who)과 그 이름에 맞는 ID·조회 이름을 고른다.
     아티스트 페이지(artist.html?a=)가 먼저다 — 렛츠피플 링크는 작곡가와, 묶음 이름·아티스트 페이지가 없는 이름의 폴백으로 남긴다. */
  U.whoLink = function (t) {
    const display = U.who(t);
    const ah = U.artistHrefOf(t);
    if (ah && U.artistNameOk(display)) return `<a class="aw6" href="${ah}">${esc(display)}</a>`;
    if (t.artist && display !== 'AI 음악') {
      return U.peopleName(display, { names: [t.artist], id: t.artist_qid || t.artist_people_id || t.wikidata_qid || t.qid || t.people_id });
    }
    return U.peopleName(display, { names: [t.composerKo, t.composer], id: t.composer_qid || t.composer_people_id });
  };
  U.composerLink = function (t, display) {
    return U.peopleName(display || t.composerKo || t.composer || '', { names: [t.composerKo, t.composer], id: t.composer_qid || t.composer_people_id });
  };
  U.artistLink = function (t, display) {
    const d = display || U.who(t);
    const ah = U.artistHrefOf(t);
    if (ah && U.artistNameOk(d)) return `<a class="aw6" href="${ah}">${esc(d)}</a>`;
    return U.peopleName(d, { names: [t.artist], id: t.artist_qid || t.artist_people_id || t.wikidata_qid || t.qid || t.people_id });
  };
  U.albumLink = function (a) {
    if (!a) return '';
    const ah = a.first && U.artistHrefOf(a.first);
    if (ah && U.artistNameOk(a.artist)) return `<a class="aw6" href="${ah}">${esc(a.artist)}</a>`;
    return a.first && a.artist === U.who(a.first) ? U.whoLink(a.first) : U.peopleName(a.artist || '');
  };
  async function peopleEnhance(el) {
    if (el.dataset.peopleDone) return;
    el.dataset.peopleDone = '1';
    if (el.closest('a,button')) return;
    const display = el.textContent.trim();
    const id = el.dataset.peopleId || '';
    let decision = null;
    try {
      if (id) {
        const canon = await peopleIdExists(id);
        decision = peopleDecide(canon || id, !!canon, []);
      } else {
        const names = (el.dataset.peopleNames || display).split(String.fromCharCode(10));
        const found = await Promise.all(names.map(peopleByName));
        decision = peopleDecide('', false, found.flat());
      }
    } catch (e) { decision = null; }
    const href = peopleHref(decision, display);
    if (!href || !el.isConnected) return;
    const a = document.createElement('a');
    a.className = 'people-link';
    a.href = href;
    a.textContent = display;
    a.title = decision.kind === 'person' ? display + ' — 렛츠피플 인물' : display + ' — 렛츠피플에서 동명이인 찾기';
    a.addEventListener('click', (e) => e.stopPropagation());
    el.replaceWith(a);
  }
  const peopleScan = (root) => { (root || document).querySelectorAll('.people-name:not([data-people-done])').forEach(peopleEnhance); };
  U.peopleScan = peopleScan;
  if (typeof MutationObserver !== 'undefined' && document.body) {
    let queued = false;
    new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; peopleScan(document); }); })
      .observe(document.body, { childList: true, subtree: true });
    peopleScan(document);
  }
  U.alName = function (t) {
    let s = String(t.album || ''), a = String(t.artist || '');
    s = s.replace(/^[A-Za-z]{2,8}\d{2,4}\s*[-–:]\s*(?=\S)/, '').replace(/^(?:Various|VA)\s*[-–:]\s*/i, '').replace(/\s*[[(][^\])]*\d{2,}[^\])]*[\])]\s*/g, ' ').replace(/^\s*(?:TFR|DWK|EE|KPU)\d+\s*-\s*/i, '').replace(/^(?:V\/?A|Various Artists)\s*[-–:]\s*/i, '').replace(/\s*[(|]\s*(?:EP|LP|Full Album|Album)\)?\s*$/i, '').trim();
    if (a) s = s.replace(new RegExp('^' + rx(a) + '\\s*[-–:]\\s*', 'i'), '');
    s = s.replace(/^["“](.+)["”]$/, '$1').replace(/[\s–-]+$/, '');
    if (L.isAi(t)) s = s.replace(/^AI\s+(?=\S)/, '').replace(/\s+music$/i, '');
    const fixed = repairMojibake(s || t.album || U.name(t));
    return fixed || U.name(t);
  };

  /* ---------- 앨범 묶음 ---------- */
  U.is78 = (t) => /^78_/.test(L.identOf(t));
  U.keyOf = (t) => (U.is78(t) || !(t.album || t.track) ? '' : (L.identOf(t) || (t.album ? 'n:' + t.album : '')));
  let gCache = null, gFrom = null;
  function groups() {                                // 앨범 id → 곡 목록
    const src = L.ready ? L.tracks : (L.home ? L.home.tracks : []);
    if (gCache && gFrom === src) return gCache;
    const m = new Map();
    src.forEach((t) => { if (L.blocked.has(t.id)) return; const k = U.keyOf(t); if (!k) return; const a = m.get(k); if (a) a.push(t); else m.set(k, [t]); });
    m.forEach((v) => v.sort((a, b) => (a.track || 0) - (b.track || 0) || (a.title < b.title ? -1 : 1)));
    gCache = m; gFrom = src;
    return m;
  }
  U.groups = groups;
  U.album = function (k) {
    const ts = groups().get(k);
    if (!ts || !ts.length) return null;
    const nm = L.home && L.home.names[k];
    const cnt = {}; ts.forEach((t) => { cnt[t.artist || ''] = (cnt[t.artist || ''] || 0) + 1; });
    const lead = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
    const f = ts.find((t) => t.artist === lead) || ts[0];
    return { k, tracks: ts, first: f, title: nm ? nm[0] : U.alName(f), artist: nm ? nm[1] : (cnt[lead] < ts.length * .5 && Object.keys(cnt).length > 2 ? 'Various Artists' : U.who(f)), year: f.year, tone: L.home && L.home.tones[k] };
  };
  U.alHref = (k) => 'explore.html?album=' + encodeURIComponent(k);
  U.cat = (name) => ((L.home && L.home.cats[name]) || []).filter((k) => groups().has(k));
  /* 전체 카탈로그에서 앨범 고르기: 재생 횟수가 높은 순, 앞에 둔 것은 빼고 */
  U.findAlbums = function (ok, skip, min) {
    const out = [], no = new Set(skip || []);
    groups().forEach((ts, k) => { if (ts.length >= (min || 3) && ts.length <= 60 && !no.has(k) && ok(ts[0], ts)) out.push([k, Math.max.apply(null, ts.map((t) => t.pop || 0))]); });
    return out.sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  };

  /* ---------- 그리기 ---------- */
  U.cv = (t, cls) => `<span class="cv6 ${cls || ''}" data-tid="${esc(t.id)}">${L.cover(t)}</span>`;
  U.pbtn = (attr, z, label, cls) => `<button type="button" class="pl6 ${cls || ''}" ${attr} style="--z:${z || 60}px" aria-label="${esc(label || '재생')}">${PLAY}</button>`;
  U.btn = (attr, icon, text, cls) => `<button type="button" class="bt6 ${cls || ''}" ${attr}>${icon ? U.ic(icon, 20) : ''}<span>${text}</span></button>`;
  U.lp = (t, cls, style) => `<div class="lp6 ${U.is78(t) ? 'b' : ''} ${cls || ''}" ${style ? `style="${style}"` : ''}>${U.cv(t, 'lb')}</div>`;
  U.ab = function (k) {
    const a = U.album(k); if (!a) return '';
    const al = U.albumLink(a);   // 앨범 아티스트가 비면 빈 <p> 를 남기지 않는다
    return `<div class="ab6"><a class="pic" href="${U.alHref(k)}" aria-label="${esc(a.title)}">${U.cv(a.first)}</a><button type="button" class="pl6 on-pic" data-al-play="${esc(k)}" style="--z:44px" aria-label="${esc(a.title)} 재생">${PLAY}</button><a class="n" href="${U.alHref(k)}">${esc(a.title)}</a>${al ? `<p>${al}</p>` : ''}</div>`;
  };
  U.rec = (t) => { const wh = U.whoLink(t); return `<div class="ab6 r"><button type="button" class="pic" data-song="${esc(t.id)}" aria-label="${esc(U.name(t))} 재생">${U.cv(t)}</button><a class="n" href="${L.trackHref(t)}">${esc(U.name(t))}${U.catBadge(t)}</a>${wh ? `<p>${wh}</p>` : ''}</div>`; };
  U.row = (list) => `<div class="row6">${list.join('')}</div>`;
  U.albums = (ks) => U.row(ks.map(U.ab));
  U.sec = (title, body, href, cls) => `<section class="sec6 ${cls || ''}"><div class="sh6"><h2>${title}</h2>${href ? `<a href="${href}">전체 보기</a>` : ''}</div>${body}</section>`;
  const lists = new Map(); let ln = 0;
  /* 곡 줄 묶음 — 누르면 이 묶음을 재생목록으로 삼는다. o: {num, cover, cls, name} */
  U.songs = function (ts, o) {
    o = o || {};
    const key = 'l' + (++ln); lists.set(key, { ids: (o.ids || ts.map((t) => t.id)), name: o.name });
    if (lists.size > 60) lists.delete(lists.keys().next().value);
    return `<div class="${o.cls || 'grid6'}" data-list="${key}">${ts.map((t, i) => U.tr(t, o, i)).join('')}</div>`;
  };
  U.tr = (t, o, i) => {
    const wh = o.who === false ? '' : U.whoLink(t);   // 아티스트가 비면(<p> 빈 슬롯) 렌더하지 않는다
    return `<div class="tr6${P.current && P.current.id === t.id ? ' now' : ''}" data-song="${esc(t.id)}">${o.grip ? `<button type="button" class="grip6" aria-label="끌어서 순서 바꾸기, 위아래 화살표 키로도 옮길 수 있습니다" title="끌어서 순서 바꾸기">${U.ic('grip', 20)}</button>` : ''}${o.num ? `<i>${(o.from || 0) + i + 1}</i>` : ''}${o.cover === false ? '' : U.cv(t)}<div class="tx"><button type="button" class="t">${esc(U.name(t))}${U.catBadge(t)}</button>${wh ? `<p>${wh}</p>` : ''}</div>${o.mid ? o.mid(t) : ''}<em>${t.dur ? L.fmt(t.dur) : ''}</em><button type="button" class="mo" data-menu="${esc(t.id)}" aria-label="${esc(U.name(t))} 더 보기" aria-haspopup="menu">${U.ic('more', 20)}</button></div>`;
  };
  U.heart = (t, text) => `<span class="ht6 ${text ? 'txt' : ''}" data-re="${esc(t.id)}" data-lets-title="${esc(U.name(t))}" data-lets-tags="${esc(L.trackTags(t).join(','))}"><button type="button" class="${text ? 'bt6' : ''}" data-re-val="1" aria-pressed="false" aria-label="좋아요" title="좋아요">${U.ic('heart', text ? 20 : 0)}${text ? '<span>좋아요</span>' : ''}</button></span>`;
  U.repaint = (root) => { if (window.LetsAuth) window.LetsAuth.repaint(root || document); };
  U.top = (html) => { const e = document.getElementById('top6'); if (e) { e.innerHTML = html || ''; if (window.LDSHScroll && window.LDSHScroll.scan) window.LDSHScroll.scan(e); } };
  /* 하위 화면 머리: 한 단계 위로 가는 단추. 뎁스가 있는 화면은 모두 이것을 쓴다 */
  U.back = (text, href) => U.top(`<a class="back6" href="${href}">${U.ic('back')}<span>${esc(text)}</span></a>`);
  U.h1 = (t) => `<h1 class="t6">${t}</h1>`;
  U.chips = (list, on) => `<div class="chips6" role="navigation" aria-label="종류">${list.map(([k, n, href]) => (href ? `<a href="${href}" ${k === on ? 'class="on" aria-current="page"' : ''}>${n}</a>` : `<button type="button" data-chip="${k}" ${k === on ? 'class="on" aria-pressed="true"' : 'aria-pressed="false"'}>${n}</button>`)).join('')}</div>`;
  U.KINDS = [['', '전체', 'index.html'], ['indie', '인디', 'index.html?c=indie'], ['ai', 'AI 음악', 'index.html?c=ai'], ['classic', '클래식', 'index.html?c=classic'], ['old', '옛 음악', 'index.html?c=old']];
  U.toneStyle = (tone) => { const [h, s] = tone || [220, 6]; return `--h:${h};--s:${s}%`; };
  U.sk = (n) => `<div class="row6 sk6" aria-busy="true" aria-label="불러오는 중">${'<div class="ab6"><span class="lds-skeleton cv6"></span><span class="lds-skeleton lds-skeleton--text"></span></div>'.repeat(n || 6)}</div>`;
  U.empty = (title, body, act) => `<div class="em6"><b>${title}</b>${body ? `<p>${body}</p>` : ''}${act || ''}</div>`;
  U.fail = (again) => U.empty('음악 목록을 불러오지 못했습니다', '인터넷 연결을 확인하고 다시 시도해 주세요.', `<button type="button" class="bt6" onclick="location.reload()"><span>${again || '다시 시도'}</span></button>`);
  U.date = (ymd) => { const d = new Date(ymd + 'T00:00:00+09:00'); return isNaN(d) ? ymd : ymd.replace(/-/g, '.') + ' (' + '일월화수목금토'[new Date(d.getTime() + 9 * 3600000).getUTCDay()] + ')'; };
  U.shuffled = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  U.playIds = (ids, start) => { ids = ids.filter((id) => L.byId[id]); if (!ids.length) { L.toast('재생할 곡이 없습니다'); return; } P.play(start || ids[0], ids); };

  /* ---------- 연도 눈금 ---------- */
  const PX = 18;
  U.dialHtml = function (years, y, o) {               // o: {from, to, label, px} — 연도 말고도 숫자를 끌어서 고르는 곳에 함께 쓴다
    o = o || {}; const w = o.px || PX, has = new Set(years), Y0 = o.from || 1890, Y1 = o.to || 1950;
    let s = '';
    for (let v = Y0; v <= Y1; v++) {
      const x = (v - Y0) * w, ten = v % 10 === 0, five = v % 5 === 0, dim = has.has(v) ? '' : ' off';
      s += `<i class="${ten ? 'x' : five ? 'v' : ''}${dim}" style="left:${x}px"></i>`;
      if (ten && v > Y0 && v < Y1) s += `<b class="${dim}" style="left:${x}px">${v}</b>`;
    }
    return `<div class="dial6" role="slider" tabindex="0" aria-label="${o.label || '연도 고르기'}" aria-valuemin="${years[0]}" aria-valuemax="${years[years.length - 1]}" aria-valuenow="${y}" data-px="${w}" data-from="${Y0}"><div class="st">${s}</div><u></u></div>`;
  };
  U.bindDial = function (el, years, y, on) {
    const px = +el.dataset.px, Y0 = +el.dataset.from, st = el.querySelector('.st'), min = years[0], max = years[years.length - 1];
    let cur = y, drag = null;
    const put = (v, ease) => { st.style.transition = ease ? '' : 'none'; st.style.transform = `translateX(${-(v - Y0) * px}px)`; };
    const near = (v) => years.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
    const set = (v, quiet) => { v = near(Math.max(min, Math.min(max, v))); put(v, true); if (v === cur) return; cur = v; el.setAttribute('aria-valuenow', v); if (!quiet) on(v); };
    put(cur);
    el.addEventListener('pointerdown', (e) => { if (e.button) return; drag = { x: e.clientX, v: cur, moved: false, last: cur }; try { el.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ } });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const d = e.clientX - drag.x; if (Math.abs(d) > 4) drag.moved = true;
      if (!drag.moved) return;
      const v = Math.max(min - 1, Math.min(max + 1, drag.v - d / px)); put(v);
      const n = near(v); if (n !== cur) { cur = n; el.setAttribute('aria-valuenow', n); on(n, true); }
    });
    const up = (e) => {
      if (!drag) return; const d = drag; drag = null;
      if (!d.moved && e.type === 'pointerup') { const r = el.getBoundingClientRect(); set(cur + (e.clientX - r.left - r.width / 2) / (px * (r.width / el.offsetWidth))); } else { put(cur, true); on(cur); }
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('keydown', (e) => { const k = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 10, PageDown: -10 }[e.key]; if (k) { e.preventDefault(); set(cur + k); } else if (e.key === 'Home') { e.preventDefault(); set(min); } else if (e.key === 'End') { e.preventDefault(); set(max); } });
    return { set };
  };
  /* 연도 히어로: 숫자 · 재생 · 큰 레코드 · 그해의 노래 · 눈금 */
  U.years = () => (L.home ? Object.keys(L.home.years).map(Number).filter((y) => U.yearSongs(y).length > 3) : []);
  U.yearSongs = (y) => (L.home.years[y] || []).map((id) => L.byId[id]).filter(Boolean);
  U.todayYear = () => { const ys = U.years(); const i = ys.indexOf(1914); return ys[((i + (L.dayIndex() - 20811) * 5) % ys.length + ys.length) % ys.length]; };
  U.yearHero = function (box, y, o) {
    o = o || {};
    const years = U.years();
    const now = () => P.current && P.current.id;
    let songs = [];
    box.innerHTML = `<section class="hy6 ${o.many ? 'many' : ''}"><div class="disc"></div><div class="yr"></div><div class="cur"></div>${o.many ? '' : '<div class="yl"></div>'}${U.dialHtml(years, y)}</section>`;
    const $ = (s) => box.querySelector(s);
    const paintNow = (light) => {
      const t = songs.find((x) => x.id === now()) || songs[0];
      $('.cur').innerHTML = `${U.pbtn(`data-song="${esc(t.id)}"`, 60, U.name(t) + ' 재생')}<div><a class="ct" href="${L.trackHref(t)}">${esc(U.name(t))}</a><p>${U.whoLink(t)}</p></div>`;
      if (!light) $('.disc').innerHTML = o.many ? [t].concat(songs.filter((x) => x !== t)).slice(0, 4).map((x, i) => U.lp(x, i ? '' : 'main', `--n:${i}`)).join('') : U.lp(t, 'main');
      U.sync();
    };
    const show = (v, light) => {
      y = v; songs = U.yearSongs(v);
      $('.yr').textContent = v;
      if (light) return;
      if (!o.many) $('.yl').innerHTML = `<h2>${v}년의 노래</h2>` + U.songs(songs.slice(0, 6), { cover: false, cls: 'ls6', name: v + '년의 노래', ids: songs.map((t) => t.id) });
      const key = 'y' + v; lists.set(key, { ids: songs.map((t) => t.id), name: v + '년의 노래' }); $('.cur').dataset.list = key;
      paintNow(); if (o.on) o.on(v);
    };
    show(y);
    U.bindDial($('.dial6'), years, y, show);
    return { track: () => { if (songs.some((x) => x.id === now())) paintNow(); }, year: () => y };
  };

  /* ---------- 재생 표시 맞추기 ---------- */
  U.sync = function () {
    const id = P.current && P.current.id, on = !!P.playing;
    document.querySelectorAll('.tr6').forEach((e) => e.classList.toggle('now', e.dataset.song === id));
    document.querySelectorAll('.pl6[data-song]').forEach((b) => { const m = on && b.dataset.song === id; if (b._m !== m) { b._m = m; b.innerHTML = m ? PAUSE : PLAY; } });
    const ak = P.current ? U.keyOf(P.current) : '';
    document.querySelectorAll('.pl6[data-al-play]').forEach((b) => { const m = on && !!ak && b.dataset.alPlay === ak; if (b._m !== m) { b._m = m; b.innerHTML = m ? PAUSE : PLAY; b.classList.toggle('live', m); } });
    document.querySelectorAll('.lp6.main').forEach((d) => { const c = d.querySelector('.lb'); d.classList.toggle('spin', on && !!c && (c.dataset.tid === id || (!!ak && U.keyOf(L.byId[c.dataset.tid] || {}) === ak))); });
  };
  P.on('track', () => U.sync()); P.on('state', () => U.sync());

  /* 최근 들은 곡 — 이 기기에만 남긴다 */
  const RK = 'lm.recent';
  U.recent = () => { try { return JSON.parse(localStorage.getItem(RK) || '[]'); } catch (e) { return []; } };
  U.setRecent = (a) => { try { localStorage.setItem(RK, JSON.stringify(a.slice(0, 100))); } catch (e) { /* 무시 */ } };
  P.on('state', (s) => { const t = P.current; if (s !== 'playing' || !t) return; const a = U.recent(); if (a[0] !== t.id) U.setRecent([t.id].concat(a.filter((x) => x !== t.id))); });
  /* 보관한 앨범 — 이 기기에만 남긴다 */
  const AK = 'lm.albums';
  U.saved = () => { try { return JSON.parse(localStorage.getItem(AK) || '[]'); } catch (e) { return []; } };
  U.toggleAlbum = (k) => { let a = U.saved(); const on = !a.includes(k); a = on ? [k].concat(a) : a.filter((x) => x !== k); try { localStorage.setItem(AK, JSON.stringify(a.slice(0, 300))); } catch (e) { /* 무시 */ } return on; };
  U.likedIds = function (v) {
    const pr = (window.LetsAuth && window.LetsAuth.prefs) || {}, out = [];
    Object.keys(pr).forEach((k) => { if (k.indexOf('music:') !== 0) return; const r = pr[k]; if ((r && typeof r === 'object' ? r.value : r) === (v || 1)) out.push([k.slice(6), (r && r.meta && (r.meta.updated_at || r.meta.created_at)) || '']); });
    return out.map((x, i) => [x[0], x[1], i]).sort((a, b) => (a[1] && b[1] ? b[1].localeCompare(a[1]) : 0) || b[2] - a[2]).map((x) => x[0]);
  };

  /* ---------- 갈래 ---------- */
  U.GN = { 팝: ['팝'], 록: ['록', '포스트록', '슈게이즈', '드림팝', '한국 록'], 인디: ['인디', '한국 인디'], 힙합: ['힙합', '트립합', '한국 힙합'], 'R&B·소울': ['소울', 'R&B', '펑크(Funk)', '가스펠'], 재즈: ['재즈', '래그타임'], 클래식: ['클래식', '피아노', '네오클래시컬', '기악'], 앰비언트: ['앰비언트', '드론', '뉴에이지'], 일렉트로닉: ['일렉트로닉', '전자', 'IDM', '칩튠'], '하우스·테크노': ['하우스', '테크노', '트랜스', '드럼앤베이스', '덥스텝'], 신스팝: ['신스팝', '베이퍼웨이브'], 디스코: ['디스코'], '메탈·펑크': ['메탈', '펑크 록'], 레게: ['레게', '덥', '스카'], 라틴: ['라틴', '보사노바', '탱고', '플라멩코', '살사'], 월드: ['월드', '켈틱', '아프리카', '인도·중동', '발칸·집시'], 포크: ['포크', '어쿠스틱', '컨트리', '싱어송라이터'], 블루스: ['블루스'], 로파이: ['로파이', '칠아웃', '다운템포', '라운지'], 시네마틱: ['시네마틱', '사운드트랙'], 실험: ['실험', '글리치'], 오페라: ['오페라', '성악'], 국악: ['국악', '민요', '판소리', '산조', '정악', '정가', '사물놀이', '무악', '잡가'] };
  U.GC = { 재즈: '#c2410c', 클래식: '#7a5a2b', 앰비언트: '#2c7a7b', 일렉트로닉: '#3449c4', 신스팝: '#a21caf', 힙합: '#15803d', 포크: '#5d7a2a', 디스코: '#c0256a', '옛 노래': '#1f2937', 인디: '#b91c1c', 블루스: '#1d4ed8', 실험: '#4b5563', 로파이: '#0f766e', 시네마틱: '#7f1d1d', 팝: '#db2777', 록: '#9f1239', 'R&B·소울': '#9a3412', '하우스·테크노': '#5b21b6', '메탈·펑크': '#27272a', 레게: '#166534', 라틴: '#b45309', 월드: '#0e7490', 오페라: '#831843', 국악: '#365314' };
  U.isOld = (t) => U.is78(t) || (t.year || 9999) < 1950;
  U.inGenre = (t, g) => (g === '옛 노래' ? U.isOld(t) : (U.GN[g] || [g]).includes(t.genreKo));
  const CLASSIC = ['클래식', '기악', '피아노', '오페라', '성악', '네오클래시컬', '왈츠'];
  U.KIND = {
    ai: (t) => L.isAi(t), old: (t) => U.isOld(t), classic: (t) => CLASSIC.includes(t.genreKo),
    indie: (t) => !L.isAi(t) && !U.isOld(t) && t.region !== 'KR' && !CLASSIC.includes(t.genreKo),
  };
  U.KNAME = { ai: 'AI 음악', old: '옛 음악', classic: '클래식', indie: '인디' };
  U.COMPOSERS = [['쇼팽', 'Chopin', 150], ['베토벤', 'Beethoven', 34], ['라흐마니노프', 'Rachmaninoff', 218, /rachmanin|rakhmanin/i], ['베르디', 'Verdi', 6], ['푸치니', 'Puccini', 52], ['비제', 'Bizet', 318], ['드보르자크', 'Dvořák', 190, /dvo[rř][aá]k/i], ['슈베르트', 'Schubert', 230]].map((c) => ({ ko: c[0], en: c[1], h: c[2], re: c[3] || new RegExp('\\b' + c[1], 'i') }));
  const MORE_C = { 바흐: 'bach', 모차르트: 'mozart', 헨델: 'handel', 차이콥스키: 'tchaikovsky|tschaikowsky|tschaikowski', 드뷔시: 'debussy', 바그너: 'wagner', 로시니: 'rossini', 도니체티: 'donizetti', 구노: 'gounod', 리스트: 'liszt', 멘델스존: 'mendelssohn', 브람스: 'brahms', 슈만: 'schumann', 마스네: 'massenet', 생상스: 'saint-sa', 스트라우스: 'strauss', 카루소: 'caruso', 크라이슬러: 'kreisler', 조플린: 'joplin', 거슈윈: 'gershwin' };
  U.enOf = (q) => { const k = q.replace(/\s/g, ''), c = U.COMPOSERS.find((x) => x.ko === k); return c ? c.re : MORE_C[k] ? new RegExp('\\b(' + MORE_C[k] + ')', 'i') : null; };
  U.byComposer = (c) => L.tracks.filter((t) => c.re.test(t.composer || '') || c.re.test(t.title)).sort((a, b) => (c.re.test(b.composer || '') - c.re.test(a.composer || '')) || L.quality(b) - L.quality(a));
  /* 추천 곡: 한 앨범에서 한 곡씩, 날마다 다른 조합 */
  U.pick = function (ks, n, seed) {
    const d = L.dayIndex() + (seed || 0);
    return ks.map((k, i) => { const g = (groups().get(k) || []).filter((t) => t.dur > 60 && U.name(t).length < 38); return g[(d * 7 + i * 3) % (g.length || 1)]; }).filter(Boolean).slice(0, n);
  };
  /* 순서는 살리되 같은 음악가는 세 곡씩 끊어 뒤로 보낸다 — 곡이 수천 곡인 한 사람이 목록을 다 차지하지 않게 */
  U.spread = (ts) => { const n = new Map(), at = ts.map((t) => { const w = t.artist || t.id, c = n.get(w) || 0; n.set(w, c + 1); return Math.floor(c / 3); }); return ts.map((t, i) => [t, at[i], i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((x) => x[0]); };
  U.shufSpread = (ts, n) => U.spread(U.shuffled(ts)).slice(0, n).map((t) => t.id);
  U.turn = (a, by) => { if (!a.length) return a; const o = (((L.dayIndex() - 20811) * by) % a.length + a.length) % a.length; return a.slice(o).concat(a.slice(0, o)); };

  U.mosaic = (ts) => { const s = new Set(), f = ts.filter((t) => { const k = t.img || t.id; if (s.has(k)) return false; s.add(k); return true; }); return f.length > 3 ? `<div class="mo6">${f.slice(0, 4).map((t) => U.cv(t)).join('')}</div>` : f.length ? U.cv(f[0]) : `<div class="mo6 none">${U.ic('lib')}</div>`; };
  U.theme = (p) => { const ts = L.playlistDay(p); if (!ts.length) return ''; const f = ts.find((t) => L.covers[L.identOf(t)]) || ts[0]; return `<div class="thc" style="${U.toneStyle((L.home && L.home.tones[L.identOf(f)]) || [L.playlists.indexOf(p) * 30, 24])}">${U.cv(f)}<a href="playlists.html?pl=${p.id}">${esc(p.name)}<small>${esc(p.desc)}</small></a>${U.pbtn(`data-theme="${p.id}"`, 44, p.name + ' 재생')}</div>`; };
  U.mine = (m) => `<div class="ab6"><a class="pic" href="playlists.html?my=${encodeURIComponent(m.id)}" aria-label="${esc(m.name)}">${U.mosaic(m.items.map((id) => L.byId[id]).filter(Boolean))}</a><a class="n" href="playlists.html?my=${encodeURIComponent(m.id)}">${esc(m.name)}</a><p>${m.items.length}곡</p></div>`;
  /* ---------- 끌기 ---------- */
  /* 좌우로 끌어 넘기기: 표지처럼 '한 장씩' 넘기는 곳. go(1) 다음 · go(-1) 이전 */
  U.swipe = function (el, go) {
    let d = null;
    el.addEventListener('pointerdown', (e) => { if (e.button) return; d = { x: e.clientX, y: e.clientY, dx: 0, on: false }; });
    el.addEventListener('pointermove', (e) => {
      if (!d) return; d.dx = e.clientX - d.x;
      if (!d.on) { if (Math.abs(e.clientY - d.y) > 14 && Math.abs(d.dx) < 14) { d = null; return; } if (Math.abs(d.dx) < 8) return; d.on = true; try { el.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ } el.classList.add('drag6'); }
      el.style.transform = `translateX(${d.dx * .8}px) rotate(${d.dx * .018}deg)`;
    });
    const up = (e) => {
      if (!d) return; const k = d; d = null; if (!k.on) return;
      el.classList.remove('drag6'); el._drag = performance.now();
      const pass = e.type === 'pointerup' && Math.abs(k.dx) > Math.min(110, el.offsetWidth * .28), dir = k.dx < 0 ? 1 : -1;
      if (!pass) { el.style.transform = ''; return; }
      const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
      if (calm) { el.style.transform = ''; go(dir); return; }
      el.animate([{ transform: el.style.transform, opacity: 1 }, { transform: `translateX(${-dir * el.offsetWidth * .9}px) rotate(${-dir * 7}deg)`, opacity: 0 }], { duration: 170, easing: 'ease-in' }).onfinish = () => {
        el.style.transform = ''; go(dir); el.animate([{ transform: `translateX(${dir * 70}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.2,.8,.3,1)' });
      };
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('dragstart', (e) => e.preventDefault());
  };
  /* 띠를 따라 끌며 고르기: 손을 떼면 그 자리 링크로 간다(색 띠) */
  U.dragPick = function (el) {
    let d = null; const as = [...el.children], at = (e) => { const r = el.getBoundingClientRect(); return as[Math.max(0, Math.min(as.length - 1, Math.floor((e.clientX - r.left) / r.width * as.length)))]; };
    const mark = (a) => as.forEach((x) => x.classList.toggle('pick', x === a));
    el.addEventListener('pointerdown', (e) => { if (!e.button) d = { x: e.clientX, on: false }; });
    el.addEventListener('pointermove', (e) => { if (!d) return; if (!d.on) { if (Math.abs(e.clientX - d.x) < 8) return; d.on = true; try { el.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ } } mark(at(e)); });
    el.addEventListener('pointerup', (e) => { if (!d) return; const on = d.on; d = null; if (!on) return; el._drag = performance.now(); const a = at(e); mark(null); L.router.go('explore', a.getAttribute('href'), true); });
    el.addEventListener('pointercancel', () => { d = null; mark(null); });
    el.addEventListener('click', (e) => { if (performance.now() - (el._drag || -999) < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
    el.addEventListener('dragstart', (e) => e.preventDefault());
  };

  /* ---------- 내 플레이리스트: 이 기기(local:…)와 계정(s:번호)을 같은 모양으로 ---------- */
  const SA = () => (window.LetsAuth && window.LetsAuth.token && window.LetsAuth.myPlaylists ? window.LetsAuth : null);
  U.pls = {
    async list() {
      const A = SA(), mine = L.localPl.list().filter((x) => x.items.length || x.id !== 'local:default');
      if (!A) return mine;
      const sv = await A.myPlaylists(true).catch(() => []), full = await Promise.all(sv.slice(0, 24).map((p) => (p.count ? A.playlistItems(p.id).then((r) => r.items || []).catch(() => []) : [])));
      return sv.map((p, i) => ({ id: 's:' + p.id, name: p.name, items: full[i] || [], count: p.count })).concat(mine);
    },
    async get(id) { if (!/^s:/.test(id)) return L.localPl.get(id); const A = SA(); if (!A) return null; const r = await A.playlistItems(id.slice(2)); return { id, name: (r.playlist && r.playlist.name) || '플레이리스트', items: r.items || [] }; },
    async create(name, ids) { const A = SA(); if (!A) return L.localPl.create(name, ids || []); const p = await A.createPlaylist(name); if (ids && ids.length) await A.setPlaylistItems(p.id, ids.slice(0, L.MAX_Q)); return { id: 's:' + p.id, name }; },
    rename: (id, n) => (/^s:/.test(id) ? SA().renamePlaylist(id.slice(2), n) : L.localPl.rename(id, n)),
    remove: (id) => (/^s:/.test(id) ? SA().deletePlaylist(id.slice(2)) : L.localPl.remove(id)),
    drop: (id, t) => (/^s:/.test(id) ? SA().removeFromPlaylist(id.slice(2), t) : L.localPl.removeTrack(id, t)),
    order: (id, ids) => (/^s:/.test(id) ? SA().setPlaylistItems(id.slice(2), ids) : L.localPl.setItems(id, ids)),
    frame: (id) => (/^s:/.test(id) ? 'mypl:' + id.slice(2) : id === 'local:default' ? 'mine' : id),
    src: (id, name) => ({ id: /^s:/.test(id) ? id.slice(2) : id, name }),
  };
  document.addEventListener('lets:open-playlists', (e) => { const id = e.detail && e.detail.id; if (id) L.openAddToPlaylist(id); else L.router.go('me', 'me.html?t=pl', true); });
  U.saveList = async (name, ids) => { const m = await U.pls.create(name, ids).catch(() => null); L.toast(m ? `보관함에 ‘${name}’ 목록을 만들었습니다` : '목록을 만들지 못했습니다'); };

  /* ---------- 앨범 히어로 ---------- */
  U.albumHero = function (k, o) {
    o = o || {}; const a = U.album(k); if (!a) return '';
    const n = a.tracks.length, long = a.title.length > 16, mins = Math.round(a.tracks.reduce((s, t) => s + (t.dur || 0), 0) / 60);
    const meta = [a.year ? a.year + '년' : '', n + '곡', o.list || !mins ? '' : L.fmtLong(mins * 60)].filter(Boolean).join(', ');
    return `<section class="ah6 ${o.list ? 'li' : ''}" ${o.color ? `data-solid style="--c:${o.color};--cf:${o.ink || '#fff'}"` : `style="${U.toneStyle(a.tone)}"`}>
      ${U.lp(a.first, 'main')}<div class="sl">${U.cv(a.first)}</div>
      <div class="in"><h1 class="${long ? 'long' : ''}">${o.list ? `<a href="${U.alHref(k)}" style="color:inherit;text-decoration:none">${esc(a.title)}</a>` : esc(a.title)}</h1><p class="who">${U.albumLink(a)}</p><p class="meta">${meta}</p>
      <div class="act6">${U.pbtn(`data-al-play="${esc(k)}"`, 68, a.title + ' 재생')}${o.acts || ''}</div></div>
      ${o.list ? `<div class="tl">${U.songs(a.tracks.slice(0, 8), { num: 1, cover: false, who: false, cls: 'ls6', name: a.title, ids: a.tracks.map((t) => t.id) })}</div>` : ''}</section>`;
  };

  /* ---------- 작은 메뉴 ---------- */
  let pop = null, popSrc = null;
  function closePop(back) { if (!pop) return; pop.remove(); pop = null; if (popSrc) { popSrc.setAttribute('aria-expanded', 'false'); if (back) popSrc.focus(); } popSrc = null; }
  U.pop = function (src, items) {
    if (popSrc === src) { closePop(); return; }
    closePop();
    pop = document.createElement('div'); pop.className = 'pop6'; pop.setAttribute('role', 'menu');
    pop.innerHTML = items.filter(Boolean).map((it, i) => (it.href ? `<a role="menuitem" href="${it.href}">` : `<button type="button" role="menuitem" data-i="${i}">`) + U.ic(it.icon, 20) + `<span>${it.text}</span>` + (it.href ? '</a>' : '</button>')).join('');
    items = items.filter(Boolean);
    document.body.appendChild(pop); popSrc = src; src.setAttribute('aria-expanded', 'true');
    const z = parseFloat(getComputedStyle(document.body).zoom) || 1, r = src.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    const W = innerWidth / z, H = innerHeight / z, right = r.right / z, bottom = r.bottom / z, topY = r.top / z;
    pop.style.left = Math.max(8, Math.min(W - w - 8, right - w)) + 'px';
    pop.style.top = (bottom + 6 + h > H - 90 && topY - h - 6 > 8 ? topY - h - 6 : Math.min(bottom + 6, Math.max(8, H - h - 8))) + 'px';
    pop.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); const it = b && items[+b.dataset.i]; closePop(); if (it && it.run) it.run(); });
    const f = pop.querySelector('a,button'); if (f) f.focus({ preventScroll: true });
  };
  document.addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.target) && !(popSrc && popSrc.contains(e.target))) closePop(); }, true);
  document.addEventListener('keydown', (e) => {
    if (!pop) return;
    if (e.key === 'Escape') { closePop(true); return; }
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return;
    e.preventDefault(); const a = [...pop.querySelectorAll('a,button')]; a[(a.indexOf(document.activeElement) + d + a.length) % a.length].focus();
  });
  window.addEventListener('scroll', () => closePop(), { passive: true });
  window.addEventListener('lm:route', () => closePop());
  U.setPref = (t, v) => { const A = window.LetsAuth; if (!A) return; return A.setPref(t.id, v, { title: U.name(t), subtitle: U.who(t), tags: L.trackTags(t), url: new URL(L.trackHref(t), location.href).href }); };
  U.songMenu = function (id, src) {
    const t = L.byId[id]; if (!t) return;
    const A = window.LetsAuth, v = A && A.prefValue ? A.prefValue(id) : 0, k = U.keyOf(t);
    const many = k && (groups().get(k) || []).length > 1;
    U.pop(src, [
      { icon: 'heart', text: v === 1 ? '좋아요 취소' : '좋아요', run: async () => { const r = await U.setPref(t, 1); if (r !== null && r !== undefined) L.toast(r === 1 ? '좋아요한 곡에 담았습니다' : '좋아요를 취소했습니다'); } },
      { icon: 'add', text: '플레이리스트에 담기', run: () => L.openAddToPlaylist(id) },
      { icon: 'next', text: '재생목록에 넣기', run: () => { P.add(id); L.toast('재생목록에 넣었습니다'); } },
      { icon: 'album', text: '재생 화면 보기', href: L.trackHref(t) },
      many && { icon: 'browse', text: '앨범 보기', href: U.alHref(k) },
      { icon: 'share', text: '공유하기', run: () => L.share(L.trackShare(t)) },
      { icon: 'flag', text: '신고하기', run: () => L.openReport(id) },
    ]);
  };

  /* ---------- 누르기 ---------- */
  document.addEventListener('click', (e) => {
    const T = e.target; if (!T.closest) return;
    const m = T.closest('[data-menu]');
    if (m) { e.preventDefault(); U.songMenu(m.dataset.menu, m); return; }
    const al = T.closest('[data-al-play]');
    if (al) {
      e.preventDefault(); const k = al.dataset.alPlay, a = U.album(k); if (!a) return;
      if (P.current && U.keyOf(P.current) === k && !al.hasAttribute('data-shuf')) { P.toggle(); return; }
      const ids = a.tracks.map((t) => t.id); U.playIds(al.hasAttribute('data-shuf') ? U.shuffled(ids) : ids); return;
    }
    const th = T.closest('[data-theme]');
    if (th) { const p = L.playlistById(th.dataset.theme); if (p) U.playIds(L.playlistDay(p).map((t) => t.id)); return; }
    const s = T.closest('[data-song]');
    if (s && !T.closest('a[href],[data-re]')) {
      const id = s.dataset.song; if (P.current && P.current.id === id) { P.toggle(); return; }
      const box = s.closest('[data-list]'), li = box && lists.get(box.dataset.list);
      P.play(id, li && li.ids.includes(id) ? li.ids.filter((x) => L.byId[x]) : [id]);
      return;
    }
    const ap = T.closest('[data-acct]');
    if (ap) {
      const A = window.LetsAuth;
      if (!A) { L.toast('로그인 기능을 불러오는 중입니다'); return; }
      if (!A.token) { A.openPanel('login'); return; }
      U.pop(ap, [{ icon: 'lib', text: '내 보관함', href: 'me.html' }, { icon: 'set', text: '설정', href: 'settings.html' }, { icon: 'user', text: '계정 관리', run: () => A.openPanel('account') }, { icon: 'x', text: '로그아웃', run: () => A.logout() }]);
    }
  });
  document.addEventListener('lets:prefs', () => U.repaint()); document.addEventListener('lets:likes', () => U.repaint());

  /* ---------- 셸: 사이드바·머리글·아래 탭 ---------- */
  U.GENRES = ['재즈', '클래식', '앰비언트', '일렉트로닉', '신스팝', '힙합', '포크', '디스코', '옛 노래'];
  function account() {
    const A = window.LetsAuth, u = A && A.token ? (A.user || {}) : null;
    const nm = u ? String(u.nickname || u.name || u.display_name || '').trim() : '';
    document.querySelectorAll('[data-acct]').forEach((b) => {
      b.setAttribute('aria-label', u ? '마이페이지' : '로그인'); b.classList.toggle('in', !!u);
      b.innerHTML = b.classList.contains('row') ? U.ic('user') + `<span>${u ? esc(nm || '마이페이지') : '로그인'}</span>` : (u ? (nm ? `<b>${esc(nm.charAt(0))}</b>` : U.ic('user')) : U.ic('user', 20) + '<span>로그인</span>');
    });
  }
  function mark() {
    const p = location.pathname.split('/').pop() || 'index.html', q = new URLSearchParams(location.search), r = document.documentElement.getAttribute('data-lm-route');
    const g = p === 'genres.html' ? q.get('g') : '';
    const on = { 'explore.html': 'explore.html', 'genres.html': 'genres.html', 'magazine.html': 'magazine.html', 'playlists.html': 'playlists.html', 'frame.html': 'frame.html' }[p];
    document.querySelectorAll('.side6 a:not(.logo6),.tab6 a').forEach((a) => {
      const h = a.getAttribute('href'), hit = a.dataset.g ? a.dataset.g === g : h === on && !(p === 'genres.html' && a.closest('.side6')) && !(p === 'explore.html' && (q.get('q') || q.get('album')) && a.closest('.side6'));
      a.classList.toggle('on', hit); if (hit) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const i = document.getElementById('q6'); if (i && document.activeElement !== i) i.value = (r === 'explore' && q.get('q')) || '';
  }
  window.addEventListener('lm:route', () => { mark(); U.sync(); U.repaint(); });
  const wait = setInterval(() => { const A = window.LetsAuth; if (!A || !A.on) return; clearInterval(wait); A.on('auth', account); account(); U.repaint(); }, 80);
  account();
  const f = document.getElementById('s6');
  if (f) {
    f.addEventListener('submit', (e) => { e.preventDefault(); const v = document.getElementById('q6').value.trim(); if (!v) return; L.router.go('explore', 'explore.html?q=' + encodeURIComponent(v), true); document.getElementById('q6').blur(); });
    let tm; document.getElementById('q6').addEventListener('input', (e) => {      // 검색 화면에서는 입력하는 대로 바뀐다
      if (!L.router || L.router.current() !== 'explore' || !L.qs('q', '')) return;
      clearTimeout(tm); tm = setTimeout(() => window.dispatchEvent(new CustomEvent('lm:q', { detail: e.target.value.trim() })), 250);
    });
  }
  const go = document.getElementById('go6'), top6 = document.querySelector('.page6');
  if (go) { go.addEventListener('click', () => { top6.classList.add('se6'); document.getElementById('q6').focus(); }); document.getElementById('q6').addEventListener('blur', () => setTimeout(() => { if (!L.qs('q', '')) top6.classList.remove('se6'); }, 120)); window.addEventListener('lm:route', () => top6.classList.toggle('se6', !!L.qs('q', ''))); }
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement || {}).tagName;
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); const i = document.getElementById('q6'); if (i) i.focus(); }
    else if (e.code === 'Space' && !/BUTTON|A|SUMMARY/.test(tag) && !(document.activeElement.getAttribute && document.activeElement.getAttribute('role') === 'slider') && P.current) { e.preventDefault(); P.toggle(); }
  });
  /* 새로 들어온 곡 점 */
  const dot = () => { if (window.LMAlert) window.LMAlert.unseen().then((on) => document.querySelectorAll('.bell6').forEach((b) => { b.classList.toggle('dot', on); b.setAttribute('aria-label', on ? '새로 들어온 곡 있음 — 보기' : '새로 들어온 곡 보기'); })); };
  window.addEventListener('lm:new-seen', dot); (window.requestIdleCallback || setTimeout)(dot);
})();
