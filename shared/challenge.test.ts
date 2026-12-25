import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { type Challenge, TITLES, challengeCode, codeOf, codesIn, fighterOf, ownChallenge, readChallenge } from './challenge.ts';
import { buildRecap } from './stats.ts';
import { demoDataset } from './demo.ts';
import { battle } from './battle.ts';

const FACE = 'https://pbs.twimg.com/profile_images/1512345678901234567/aB3_dE-9_400x400.jpg';
const bob: Challenge = { h: 'bob_the_poster', n: 'Bob', y: 2026, p: 14_203, v: 8_400_000, l: 61_350, a: 4.3, b: 2417, s: 51, d: 298, t: 'Night Shift Poster', i: FACE };
// a link of the first kind, the way the site made them until 24 December 2026
const first = (o: object) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

test('a challenge survives the trip through a link', () => {
  const r = buildRecap(demoDataset('alice', 2026, Date.UTC(2026, 11, 9)));
  const code = challengeCode(r);
  assert.match(code, /^alice-[A-Za-z0-9_-]+$/);
  const c = readChallenge(code)!;
  assert.equal(c.h, 'alice');
  assert.equal(c.p, r.posts);
  assert.equal(c.t, r.archetype.name);
  const res = battle(r, fighterOf(c));
  assert.ok(res.rounds.every((x) => x.win === 'tie')); // the same numbers draw every round
});

test('nothing changes on the way, whatever the name, the picture and the numbers are', () => {
  const pictures = [
    '',
    FACE,
    FACE.replace('_400x400.jpg', '_normal.jpeg'),
    FACE.replace('_400x400.jpg', '.png'),
    'https://pbs.twimg.com/profile_images/378800000123456789/0a1b2c3d4e5f60718293a4b5c6d7e8f9_bigger.png',
    'https://pbs.twimg.com/profile_images/12/my.old_photo_mini.gif',
    'https://pbs.twimg.com/profile_images/007/x_normal.JPG',
    'https://abs.twimg.com/sticky/default_profile_images/default_profile_400x400.png',
  ];
  for (const i of pictures) assert.deepEqual(readChallenge(codeOf({ ...bob, i })), { ...bob, i });
  for (const n of ['bob_the_poster', 'Боб Постер', 'ボブ 🎄👩‍👩‍👧', 'a "quoted" <b> name']) assert.deepEqual(readChallenge(codeOf({ ...bob, n })), { ...bob, n });
  for (const t of [...TITLES, 'Moon Accountant', '']) assert.deepEqual(readChallenge(codeOf({ ...bob, t })), { ...bob, t });
  const none = { ...bob, h: 'b', n: 'b', p: 0, v: 0, l: 0, a: 0, b: 0, s: 0, d: 0, i: '' };
  assert.deepEqual(readChallenge(codeOf(none)), none);
  const lots = { ...bob, p: 9e6, v: 1e12, l: 3e10, a: 123_456.7, b: 8e6, s: 366, d: 366 };
  assert.deepEqual(readChallenge(codeOf(lots)), lots);
});

test('a link is short enough for X to take its picture', () => {
  assert.ok(codeOf(bob).length < 75, `${codeOf(bob).length} characters`);
  // no part of the picture's address may pass 255, not even with the longest name and address
  const long = { ...bob, h: 'fifteen_letters', n: '語'.repeat(40), t: 'x'.repeat(40), i: 'https://abs.twimg.com/' + 'a'.repeat(400) };
  assert.ok(codeOf(long).length < 240, `${codeOf(long).length} characters`);
  assert.equal(readChallenge(codeOf(long))!.i, '');
  assert.equal(readChallenge(codeOf(long))!.n, '語'.repeat(20));
});

test('the diagnoses of the report are all on the list a link counts on', async () => {
  const fun = await readFile(new URL('./fun.ts', import.meta.url), 'utf8');
  const said = [...fun.slice(fun.indexOf('archetypeFor'), fun.indexOf('awardsFor')).matchAll(/^\s+\[.*?, '([^']+)', |\{ name: '([^']+)', line/gm)].map((m) => m[1] ?? m[2]);
  assert.ok(said.length > 20);
  assert.deepEqual(said.filter((x) => !TITLES.includes(x)), []);
  assert.equal(new Set(TITLES).size, TITLES.length);
});

test('the links of the first kind still open', () => {
  assert.deepEqual(readChallenge(first(bob)), bob);
  assert.deepEqual(readChallenge(first({ ...bob, h: 'x', n: '~~~???ÿÿÿ' })), { ...bob, h: 'x', n: '~~~???ÿÿÿ' });
  const text = `mine https://xpostmortem.vercel.app/c/${first(bob)} and hers https://xpostmortem.vercel.app/c/${codeOf({ ...bob, h: 'alice' })}, or https://t.co/aB3dE`;
  const found = codesIn(text);
  assert.deepEqual(found.codes.map((c) => readChallenge(c)!.h), ['bob_the_poster', 'alice']);
  assert.deepEqual(found.short, ['https://t.co/aB3dE']);
});

test('a site offers only the challenge of its own account, and only this year’s', () => {
  const code = codeOf(bob);
  for (const link of [code, ` ${code}\n`, `https://postmortem.example/c/${code}`, `postmortem.example/c/${code}/?2`]) assert.equal(ownChallenge(link, 'Bob_The_Poster', 2026), code, link);
  for (const [link, handle, year] of [['', 'bob_the_poster', 2026], [code, 'alice', 2026], [code, 'bob_the_poster', 2027], [code.slice(0, -1), 'bob_the_poster', 2026]] as const) assert.equal(ownChallenge(link, handle, year), '');
});

test('a broken or forged link is turned away', () => {
  assert.equal(readChallenge('not-a-code'), null);
  assert.equal(readChallenge('bob-AAAAAAAAAAAAAAAAAAAAAAAAAAAA'), null);
  assert.equal(readChallenge(first({ h: 'a b', y: 2026, n: 'padding to pass length' })), null);
  const odd = readChallenge(first({ h: 'bob', y: 2026, p: -5, v: 'x', i: 'javascript:alert(1)', n: '<b>' }))!;
  assert.equal(odd.p, 0);
  assert.equal(odd.v, 0);
  assert.equal(odd.i, '');
  assert.equal(odd.n, '<b>'); // the page escapes it when showing it
  assert.equal(readChallenge(codeOf({ ...bob, i: 'https://evil.example/x.png' }))!.i, '');
  // every shortened link, and every link with one letter changed or with someone else's name in front
  const code = codeOf(bob);
  for (let i = 1; i < 30; i++) assert.equal(readChallenge(code.slice(0, -i)), null);
  for (let i = bob.h.length + 1; i < code.length - 1; i++) assert.equal(readChallenge(code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1)), null);
  assert.equal(readChallenge(code.replace('bob', 'rob')), null);
});
