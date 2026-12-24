// 좋아요(하트 하나) — 화면에 보이는 값과 서버에 저장되는 값이 같은지 확인한다.
// 공용 SDK 의 setPref 는 '지금 값과 같으면 취소'하는 토글이라, 미리 바꿔 놓고 부르면 반대 값이 저장된다(2026-12-23).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const core = readFileSync(new URL('../assets/core.js', import.meta.url), 'utf8');
const from = core.indexOf('(function initUnifiedLikes() {');
const src = core.slice(from, core.indexOf('\n  })();', from) + 8);

function setup({ token = 't', store = {} } = {}) {
  const on = {}; const server = { prefs: {}, likes: {} }; const net = { fail: false };
  const localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  const A = {
    token, prefs: {}, likes: {},
    on: (e, f) => (on[e] ||= []).push(f), emit: (e, v) => (on[e] || []).forEach((f) => f(v)),
    prefValue: (id) => A.prefs['music:' + id]?.value || 0,
    // 실제 SDK(lets/sdk/lets-auth.js)의 setPref·setLike 와 같은 순서
    async setPref(id, value) {
      const k = 'music:' + id; const before = A.prefValue(id); const next = before === value ? 0 : value;
      if (next) A.prefs[k] = { value: next, tags: [], meta: {} }; else delete A.prefs[k];
      A.emit('prefs', A.prefs); await null;
      if (net.fail) { if (before) A.prefs[k] = { value: before, tags: [], meta: {} }; else delete A.prefs[k]; A.emit('prefs', A.prefs); return null; }
      server.prefs[id] = next; return next;
    },
    async setLike(id, v) {
      const k = 'music:' + id; if (v) A.likes[k] = {}; else delete A.likes[k];
      A.emit('likes', A.likes); await null; server.likes[id] = v ? 1 : 0; return v;
    },
  };
  const document = { addEventListener() {}, dispatchEvent() {} };
  const window = { LetsAuth: A, addEventListener() {} };
  new Function('window', 'document', 'localStorage', 'CustomEvent', 'L', src)(window, document, localStorage, class {}, { byId: {}, trackTags: () => [] });
  const local = (id) => JSON.parse(store['letsmusic.prefs.v1'] || '{}')['music:' + id]?.value || 0;
  return { A, server, net, local, settle: () => new Promise((r) => setTimeout(r, 0)) };
}

test('로그인: 하트를 누를 때마다 좋아요가 켜지고 꺼지며 화면·기기·서버에 같은 값으로 남는다', async () => {
  const { A, server, local, settle } = setup();
  for (const want of [1, 0, 1, 0]) {
    assert.equal(await A.setPref('a', 1), want); await settle();
    assert.deepEqual([A.prefValue('a'), local('a'), server.prefs.a, server.likes.a], [want, want, want, want]);
    assert.equal('music:a' in A.likes, want === 1);
  }
});

test("예전에 '싫어요'로 남긴 곡도 하트를 누르면 좋아요가 된다", async () => {
  const { A, server, local, settle } = setup();
  A.prefs['music:b'] = { value: -1, tags: [], meta: {} };
  assert.equal(await A.setPref('b', 1), 1); await settle();
  assert.deepEqual([A.prefValue('b'), local('b'), server.prefs.b, server.likes.b], [1, 1, 1, 1]);
});

test('서버 저장에 실패하면 누르기 전으로 되돌리고 null 을 돌려준다', async () => {
  const { A, net, local, settle } = setup();
  net.fail = true;
  assert.equal(await A.setPref('a', 1), null); await settle();
  assert.deepEqual([A.prefValue('a'), local('a'), 'music:a' in A.likes], [0, 0, false]);
  net.fail = false; await A.setPref('a', 1); await settle(); net.fail = true;
  assert.equal(await A.setPref('a', 1), null); await settle();
  assert.deepEqual([A.prefValue('a'), local('a'), 'music:a' in A.likes], [1, 1, true]);
});

test('비로그인: 옛 하트 목록은 옮겨 오고, 취소하면 되살아나지 않는다', async () => {
  const store = { lm_likes: '["old"]' };
  const { A, local } = setup({ token: '', store });
  assert.equal(A.prefValue('old'), 1);
  assert.equal(await A.setPref('old', 1), 0);
  assert.deepEqual([A.prefValue('old'), local('old')], [0, 0]);
  assert.equal(setup({ token: '', store }).A.prefValue('old'), 0);
  assert.equal(store.lm_likes, '["old"]');
});
