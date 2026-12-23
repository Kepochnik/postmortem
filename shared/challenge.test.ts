import { test } from 'node:test';
import assert from 'node:assert/strict';
import { challengeCode, fighterOf, readChallenge } from './challenge.ts';
import { buildRecap } from './stats.ts';
import { demoDataset } from './demo.ts';
import { battle } from './fun.ts';

test('a challenge survives the trip through a link', () => {
  const r = buildRecap(demoDataset('alice', 2026, Date.UTC(2026, 11, 9)));
  const code = challengeCode(r);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  const c = readChallenge(code)!;
  assert.equal(c.h, 'alice');
  assert.equal(c.p, r.posts);
  assert.equal(c.t, r.archetype.name);
  const res = battle(r, fighterOf(c));
  // the same numbers draw every round, except likes per post, which the link rounds to one decimal
  assert.ok(res.rounds.every((x) => x.win === 'tie' || x.name === 'Likes per post'));
});

test('a broken or forged link is turned away', () => {
  assert.equal(readChallenge('not-a-code'), null);
  const code = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(readChallenge(code({ h: 'a b', y: 2026, n: 'padding to pass length' })), null);
  const odd = readChallenge(code({ h: 'bob', y: 2026, p: -5, v: 'x', i: 'javascript:alert(1)', n: '<b>' }))!;
  assert.equal(odd.p, 0);
  assert.equal(odd.v, 0);
  assert.equal(odd.i, '');
  assert.equal(odd.n, '<b>'); // the page escapes it when showing it
});
