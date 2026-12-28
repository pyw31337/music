/* 렛츠피플 인물 링크 판정 규칙 — assets/ui6.js 의 순수 구간을 떼어 검사한다.
   실행: node --test tests/people_link.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../assets/ui6.js', import.meta.url), 'utf8');
const pure = src.slice(src.indexOf('people-link-pure:start'), src.indexOf('people-link-pure:end'));
const PEOPLE = 'https://pyw31337.github.io/people/';
const { peopleIdOf, peopleHref, peopleDecide } = new Function(
  'PEOPLE', pure + '; return { peopleIdOf, peopleHref, peopleDecide };'
)(PEOPLE);

test('QID와 인물 id만 받아들인다', () => {
  assert.equal(peopleIdOf('Q123'), 'wd-Q123');
  assert.equal(peopleIdOf('wd-Q123'), 'wd-Q123');
  assert.equal(peopleIdOf('p-abc_1'), 'p-abc_1');
  assert.equal(peopleIdOf('Q0'), '');
  assert.equal(peopleIdOf('쇼팽'), '');
  assert.equal(peopleIdOf(''), '');
});

test('ID가 확인될 때만 상세로 간다', () => {
  assert.deepEqual(peopleDecide('wd-Q1', true, []), { kind: 'person', id: 'wd-Q1' });
  assert.equal(peopleDecide('wd-Q1', false, ['wd-Q2']), null);
});

test('이름만이면 1명 상세, 동명이인 검색, 없으면 무링크', () => {
  assert.deepEqual(peopleDecide('', false, ['wd-Q1']), { kind: 'person', id: 'wd-Q1' });
  assert.deepEqual(peopleDecide('', false, ['wd-Q1', 'wd-Q1']), { kind: 'person', id: 'wd-Q1' });
  assert.deepEqual(peopleDecide('', false, ['wd-Q1', 'wd-Q2']), { kind: 'search' });
  assert.equal(peopleDecide('', false, []), null);
});

test('상세·검색 주소', () => {
  assert.equal(peopleHref({ kind: 'person', id: 'wd-Q1' }, '김철수'), PEOPLE + 'person.html?id=wd-Q1');
  assert.equal(peopleHref({ kind: 'search' }, '김철수'), PEOPLE + 'people.html?q=' + encodeURIComponent('김철수'));
  assert.equal(peopleHref(null, '김철수'), '');
});
