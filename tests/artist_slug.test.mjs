/* 아티스트 슬러그·묶음 판정 — assets/ui6.js 의 순수 구간을 떼어 검사한다.
   실행: node --test tests/artist_slug.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lines = readFileSync(new URL('../assets/ui6.js', import.meta.url), 'utf8').split('\n');
const pure = lines.slice(lines.findIndex((l) => l.includes('artist-slug-pure:start')) + 1, lines.findIndex((l) => l.includes('artist-slug-pure:end'))).join('\n');
const { artistSlug, artistNameOk, artistNamesOf, artistHref } = new Function(
  pure + '; return { artistSlug, artistNameOk, artistNamesOf, artistHref };'
)();

test('슬러그: 소문자·구두점 정리·유니코드 글자 유지', () => {
  assert.equal(artistSlug('DJefferSongs'), 'djeffersongs');
  assert.equal(artistSlug('La Machine de la Mort'), 'la-machine-de-la-mort');
  assert.equal(artistSlug("Mike Sain't Louis"), 'mike-sain-t-louis');
  assert.equal(artistSlug('léo472'), 'léo472');
  assert.equal(artistSlug('김일구, 김영자'), '김일구-김영자');
  assert.equal(artistSlug('  trim  me  '), 'trim-me');
  assert.equal(artistSlug('Mystified'), artistSlug('mystified'));
  assert.equal(artistSlug('V.A.'), 'v-a');
  assert.equal(artistSlug('#'), '');
  assert.equal(artistSlug(''), '');
  assert.equal(artistSlug(null), '');
});

test('묶음 이름은 아티스트가 아니다', () => {
  for (const b of ['Various Artists', 'various artists', 'Various', 'VA', 'V/A', 'V.A.', 'v/a', 'AI Songs', 'AI 음악', 'Various Artists (Kazoomzoom)', 'Various Artists of USC']) {
    assert.equal(artistNameOk(b), false, b);
  }
  for (const n of ['Various Hamsters', 'Kevin MacLeod', 'DJefferSongs', '김일구']) {
    assert.equal(artistNameOk(n), true, n);
  }
});

test('아티스트 이름은 creators(없으면 artist)에서 나온다', () => {
  assert.deepEqual(artistNamesOf({ creators: ['Fritz Kreisler', 'Carl Lamson'], artist: 'Fritz Kreisler · Carl Lamson' }), ['Fritz Kreisler', 'Carl Lamson']);
  assert.deepEqual(artistNamesOf({ creators: [], artist: 'Toscanini · La Scala Orchestra' }), ['Toscanini · La Scala Orchestra']);
  assert.deepEqual(artistNamesOf({ creators: ['Nafta'], artist: 'Nafta · Nafta' }), ['Nafta']);
  assert.deepEqual(artistNamesOf({}), []);
});

test('아티스트 링크 주소 — 묶음은 링크하지 않는다', () => {
  assert.equal(artistHref('김일구'), 'artist.html?a=' + encodeURIComponent('김일구'));
  assert.equal(artistHref('Various Artists'), '');
  assert.equal(artistHref(''), '');
});
