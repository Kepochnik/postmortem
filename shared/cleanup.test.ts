import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Tweet } from './types.ts';
import { GROUPS, splitWords, sweep, type GroupId } from './cleanup.ts';

const NOW = Date.UTC(2026, 11, 20);
const post = (text: string, over: Partial<Tweet> = {}): Tweet => ({
  id: '1', t: Date.UTC(2025, 4, 13, 12), text, likes: 1, reposts: 0, replies: 0, quotes: 0, views: 0, bookmarks: 0, kind: 'post', mentions: [], tags: [], links: 0, ...over,
});
const hour = (t: number) => new Date(t).getUTCHours();
const groups = (t: Tweet, own: string[] = []) => {
  const r = sweep([t], NOW, hour, own);
  return GROUPS.map((g) => g.id).filter((id) => r[id].length) as GroupId[];
};

test('each kind of post lands in its group', () => {
  assert.deepEqual(groups(post('what the fuck is this')), ['rude']);
  assert.deepEqual(groups(post('пиздец какой-то')), ['rude']);
  assert.deepEqual(groups(post('the election is a circus')), ['politics']);
  assert.deepEqual(groups(post('BTC will hit $150k soon')), ['calls']);
  assert.deepEqual(groups(post('$SOL 500 by EOY')), ['calls']);
  assert.deepEqual(groups(post('use my code KEP10 at checkout')), ['promo']);
  assert.deepEqual(groups(post('like & rt to win')), ['promo']);
  assert.deepEqual(groups(post('a calm post about bread')), []);
});

test('parts of longer words, links and handles are left alone', () => {
  assert.deepEqual(groups(post('a class on assessing the Scunthorpe electorate')), []);
  assert.deepEqual(groups(post('read https://x.com/fuck/trump')), []);
  assert.deepEqual(groups(post('@trumpfan thanks for that', { kind: 'reply', to: 'trumpfan' })), []);
});

test('quiet and late posts, without the replies', () => {
  assert.deepEqual(groups(post('nobody saw it', { likes: 0 })), ['quiet']);
  assert.deepEqual(groups(post('nobody saw it', { likes: 0, kind: 'reply' })), []);
  assert.deepEqual(groups(post('just sent', { likes: 0, t: NOW - 3_600_000 })), []); // too fresh to judge
  assert.deepEqual(groups(post('still up', { t: Date.UTC(2025, 4, 13, 3) })), ['late']);
});

test('own words', () => {
  assert.deepEqual(splitWords(' Acme Corp, bob ,, x\nOld Job'), ['Acme Corp', 'bob', 'Old Job']);
  assert.deepEqual(groups(post('my years at acme corp'), splitWords('Acme Corp')), ['own']);
  assert.deepEqual(groups(post('acme'), splitWords('Acme Corp')), []);
});
