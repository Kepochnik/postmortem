import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRecap, num, readCount } from './stats.ts';
import { demoDataset } from './demo.ts';
import { battle } from './battle.ts';
import type { Dataset, Tweet } from './types.ts';

const tw = (over: Partial<Tweet>): Tweet => ({
  id: String(Math.random()), t: Date.UTC(2026, 4, 10, 12), text: 'hello world', likes: 1, reposts: 0, replies: 0, quotes: 0, views: 10, bookmarks: 0,
  kind: 'post', mentions: [], tags: [], links: 0, ...over,
});
const data = (tweets: Tweet[]): Dataset => ({
  user: { handle: 'tester', name: 'Tester', bio: '', avatar: '', followers: 1, following: 1, verified: false, joined: '', lifetimePosts: 1 },
  tweets, year: 2026, fetchedAt: Date.UTC(2026, 11, 9), partial: false, demo: false,
});

test('num formats like a timeline', () => {
  assert.equal(num(999), '999');
  assert.equal(num(12_345), '12.3K');
  assert.equal(num(3_000_000), '3M');
  assert.equal(num(999_400), '999K');
  assert.equal(num(999_900), '1M');
  assert.equal(num(999_900_000), '1B');
});

test('counts kinds, totals and people', () => {
  const r = buildRecap(
    data([
      tw({ likes: 10, views: 100 }),
      tw({ kind: 'reply', to: 'naval', text: '@naval this', likes: 2 }),
      tw({ kind: 'reply', to: 'naval', text: '@naval source?' }),
      tw({ kind: 'quote', text: 'gm $BTC to the moon' }),
    ]),
  );
  assert.equal(r.posts, 4);
  assert.deepEqual([r.originals, r.replies, r.quotes], [1, 2, 1]);
  assert.equal(r.likes, 14);
  assert.equal(r.people[0].handle, 'naval');
  assert.equal(r.people[0].count, 2);
  assert.equal(r.questions, 1);
  assert.equal(r.gm, 1);
  assert.equal(r.cashtags[0].tag, '$BTC');
  assert.equal(r.top[0].likes, 10);
  // views by day add up to the views, all on May 10 (day 129 of the year)
  assert.equal(r.views, 130);
  assert.equal(r.dayViews!.reduce((a, b) => a + b, 0), r.views);
  assert.equal(r.dayViews![129], 130);
});

test('a reach typed in from X Analytics', () => {
  for (const [s, n] of [['12.4M', 12_400_000], ['12,4M', 12_400_000], ['845K', 845_000], ['12,400,000', 12_400_000], ['12 400 000', 12_400_000], ['1.2b', 1_200_000_000], ['5070', 5070]] as const)
    assert.equal(readCount(s), n, s);
  for (const s of ['', 'abc', '12.4M views', '1,234.5', '-5']) assert.equal(readCount(s), 0, s);
  // the typed total stands in only when the posts came without views
  const arch = { ...data([tw({ views: 0 }), tw({ views: 0 })]), reach: 9_000 };
  assert.deepEqual([buildRecap(arch).views, buildRecap(arch).reachTyped], [9_000, true]);
  const seen = { ...data([tw({ views: 40 })]), reach: 9_000 };
  assert.deepEqual([buildRecap(seen).views, buildRecap(seen).reachTyped], [40, false]);
});

test('time zone moves the hour and the day', () => {
  const t = Date.UTC(2026, 2, 1, 23, 30);
  const utc = buildRecap(data([tw({ t })]), 0);
  const plus3 = buildRecap(data([tw({ t })]), 180);
  assert.equal(utc.peakHour, 23);
  assert.equal(plus3.peakHour, 2);
  assert.equal(plus3.busiest?.day, utc.busiest!.day + 1);
  assert.equal(plus3.nightShare, 1);
});

test('streak and silence', () => {
  const day = (d: number) => tw({ t: Date.UTC(2026, 0, d, 12) });
  const r = buildRecap(data([day(1), day(2), day(3), day(10)]));
  assert.equal(r.streak, 3);
  assert.equal(r.activeDays, 4);
  assert.ok(r.silence >= 300); // nothing after January 10 until the fetch date
});

test('posts outside the year are ignored', () => {
  const r = buildRecap(data([tw({}), tw({ t: Date.UTC(2025, 5, 1) })]));
  assert.equal(r.posts, 1);
});

test('the smaller facts', () => {
  const at = (h: number, m: number, d = 3) => Date.UTC(2026, 2, d, h, m);
  const r = buildRecap(
    data([
      tw({ t: at(22, 1), likes: 0, text: 'yeah' }),
      tw({ t: at(22, 14), likes: 0, text: 'Yeah!' }),
      tw({ t: at(22, 40), likes: 0, text: 'yeah.' }),
      tw({ t: at(3, 51, 4), likes: 5, kind: 'reply', to: 'naval', text: '@naval so true 🔥🔥' }),
      tw({ t: at(7, 5, 5), likes: 50, text: 'gm 🔥' }),
    ]),
  );
  assert.equal(r.burst?.count, 3);
  assert.equal(r.burst?.hour, 22);
  assert.deepEqual(r.burst?.minutes, [1, 14, 40]);
  assert.equal(r.latestAt, 3 * 60 + 51); // after midnight counts as the same night
  assert.equal(r.earliestAt, 7 * 60 + 5);
  assert.equal(r.zeroLikes, 3);
  assert.equal(r.bestReply?.to, 'naval');
  assert.equal(r.bestReplyBeat, 0.6);
  assert.deepEqual(r.catchphrase, { text: 'yeah', count: 3 });
  assert.deepEqual(r.emoji[0], { e: '🔥', count: 3 });
  assert.equal(r.emojiPosts, 2);
  assert.equal(r.span, 3);
  assert.equal(r.first?.text, 'yeah');
  assert.deepEqual(r.likeBuckets.map((b) => b.count), [3, 0, 0, 1, 0, 1]);
  assert.equal(r.likeBuckets[5].label, '11–50');
});

test('demo year is stable and battle has seven rounds', () => {
  const a = buildRecap(demoDataset('alice', 2026, Date.UTC(2026, 11, 9)));
  const a2 = buildRecap(demoDataset('alice', 2026, Date.UTC(2026, 11, 9)));
  const b = buildRecap(demoDataset('bob', 2026, Date.UTC(2026, 11, 9)));
  assert.equal(a.posts, a2.posts);
  assert.equal(a.archetype.name, a2.archetype.name);
  const res = battle(a, b);
  assert.equal(res.rounds.length, 7);
  assert.ok(res.a + res.b <= 7);
  assert.equal(a.code.length, 4);
});
