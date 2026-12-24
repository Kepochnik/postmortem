import { test } from 'node:test';
import assert from 'node:assert/strict';
import { battle, cup } from './battle.ts';
import type { Fighter } from './types.ts';

const who = (handle: string, o: Partial<Fighter> & { hit?: number } = {}): Fighter => ({
  year: 2026,
  user: { handle, name: handle },
  posts: 100,
  views: 100_000,
  likes: 1_000,
  avgLikes: 10,
  top: [{ likes: o.hit ?? 100 }],
  streak: 10,
  activeDays: 60,
  ...o,
});

test('a small account can take a battle off a big one, and that is an upset', () => {
  const big = who('big', { views: 90_000_000, likes: 900_000, posts: 300, hit: 40_000, streak: 12, activeDays: 150 });
  const small = who('small', { views: 1_000_000, likes: 40_000, posts: 2_100, hit: 900, streak: 200, activeDays: 340 });
  const r = battle(small, big);
  assert.deepEqual(r.rounds.map((x) => x.id), ['views', 'posts', 'likes', 'heat', 'hit', 'streak', 'days']);
  assert.equal(`${r.a}:${r.b}`, '4:3');
  assert.equal(r.win, 'a');
  assert.equal(r.verdict, 'An upset');
  assert.equal(r.line, '@small had 90 times fewer views and still took it');
  // the same battle seen from the other side
  const back = battle(big, small);
  assert.equal(back.win, 'b');
  assert.equal(back.line, r.line);
});

test('numbers that read the same are a tie, and empty rounds are left out', () => {
  const r = battle(who('a', { likes: 1_210_000, streak: 0 }), who('b', { likes: 1_214_000, streak: 0 }));
  assert.equal(r.rounds.find((x) => x.id === 'likes')!.win, 'tie');
  assert.ok(!r.rounds.some((x) => x.id === 'streak'));
});

test('a report with no views is not beaten on views', () => {
  const r = battle(who('a', { views: 0, avgLikes: 12 }), who('b', { views: 5_000_000 }));
  assert.deepEqual(r.rounds.map((x) => x.id), ['posts', 'likes', 'avg', 'hit', 'streak', 'days']);
  assert.equal(r.rounds.find((x) => x.id === 'avg')!.win, 'a');
});

test('the verdict follows the score', () => {
  const low = who('low', { views: 50_000, posts: 10, likes: 100, hit: 5, streak: 1, activeDays: 5 });
  const sweep = battle(who('top'), low);
  assert.equal(sweep.b, 0);
  assert.equal(sweep.verdict, 'A clean sweep');
  assert.equal(sweep.line, '@low did not get a single round');
  assert.equal(sweep.rounds.find((x) => x.id === 'streak')!.b, '1 day');
  const same = battle(who('a'), who('b'));
  assert.equal(same.win, 'tie');
  assert.equal(same.verdict, 'A draw');
  // more posts against more likes per view
  const split = battle(who('a', { posts: 900, activeDays: 200, streak: 50 }), who('b', { likes: 2_000, hit: 200 }));
  assert.equal(`${split.a}:${split.b}`, '3:3');
  assert.equal(split.line, '@a posts more, @b gets more out of every view');
});

test('a cup is everyone against everyone', () => {
  const list = [who('mid', { posts: 200, activeDays: 90, streak: 20 }), who('last', { posts: 20, activeDays: 9, streak: 2, likes: 10, hit: 1 }), who('best', { posts: 900, activeDays: 300, streak: 90, likes: 9_000, hit: 800, views: 200_000 })];
  const t = cup(list);
  assert.deepEqual(t.map((x) => x.f.user.handle), ['best', 'mid', 'last']);
  assert.deepEqual(t.map((x) => x.won), [2, 1, 0]);
  assert.equal(t[0].i, 2);
  assert.deepEqual(cup([]), []);
});
