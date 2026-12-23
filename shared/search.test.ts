import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Tweet } from './types.ts';
import { SORTS, isEmpty, marks, matches, parseQuery, queryMarks, toCsv } from './search.ts';

const post = (text: string, over: Partial<Tweet> = {}): Tweet => ({
  id: '1', t: Date.UTC(2026, 4, 13, 10), text, likes: 0, reposts: 0, replies: 0, quotes: 0, views: 0, bookmarks: 0, kind: 'post', mentions: [], tags: [], links: 0, ...over,
});
const hit = (q: string, t: Tweet) => matches(t, parseQuery(q));

test('a word finds the words that start with it, in any case', () => {
  assert.ok(hit('airdrop', post('Two Airdrops today')));
  assert.ok(!hit('eth', post('together again')));
  assert.ok(hit('$sol', post('long $SOL')));
  assert.ok(hit('бит', post('мой Биткоин')));
  assert.ok(!hit('иткоин', post('мой Биткоин')));
  assert.ok(hit("don't", post('I don’t know'))); // the curly apostrophe phones type
  assert.ok(hit('世界', post('你好世界')));
});

test('every word must be there, phrases as they stand, and -words must not', () => {
  assert.ok(hit('gm market', post('the market says gm')));
  assert.ok(!hit('gm market', post('gm everyone')));
  assert.ok(hit('"buy the dip"', post('we buy  the\ndip')));
  assert.ok(!hit('"buy the dip"', post('buy a dip')));
  assert.ok(!hit('gm -market', post('the market says gm')));
  assert.ok(!hit('gm -"the market"', post('the market says gm')));
  assert.ok(hit('c++ (a|b)', post('c++ and (a|b)'))); // signs are signs, not patterns
});

test('people and likes', () => {
  assert.ok(hit('@naval', post('agreed', { to: 'naval' })));
  assert.ok(hit('@nav', post('agreed', { mentions: ['Naval'] })));
  assert.ok(!hit('@naval', post('naval said it')));
  assert.ok(hit('min:10 gm', post('gm', { likes: 10 })));
  assert.ok(!hit('min:10 gm', post('gm', { likes: 9 })));
  assert.ok(isEmpty(parseQuery('  ')) && isEmpty(parseQuery('@')) && isEmpty(parseQuery('-')) && isEmpty(parseQuery('"')));
  assert.ok(!isEmpty(parseQuery('min:10')));
});

test('what was found is marked once', () => {
  const s = 'gm gm market';
  const q = parseQuery('gm mark "gm market"');
  assert.deepEqual(marks(s, queryMarks(q)).map(([a, b]) => s.slice(a, b)), ['gm', 'gm market']);
  assert.deepEqual(marks('nothing', queryMarks(q)), []);
});

test('sorting', () => {
  const a = post('a', { t: 1, likes: 5, views: 10 });
  const b = post('b', { t: 2, likes: 1, views: 90 });
  const by = (k: keyof typeof SORTS) => [a, b].sort(SORTS[k]).map((t) => t.text).join('');
  assert.deepEqual([by('new'), by('old'), by('likes'), by('views')], ['ba', 'ab', 'ab', 'ba']);
});

test('the table opens in Excel and runs nothing there', () => {
  const csv = toCsv([post('=SUM(1,2)', { likes: 3 }), post('he said "hi",\nthen left')], 'me');
  assert.ok(csv.startsWith('\uFEFFDate (UTC),Kind,Text'));
  assert.ok(csv.includes('2026-05-13 10:00,post," =SUM(1,2)",3,'));
  assert.ok(csv.includes('"he said ""hi"",\nthen left"'));
  assert.ok(csv.includes('https://x.com/me/status/1'));
  // the archive has no replies and no views, and a table that said 0 would be wrong
  assert.ok(csv.includes('" =SUM(1,2)",3,0,,,https'));
  assert.ok(toCsv([post('seen', { views: 90 })], 'me').includes('post,seen,0,0,0,90,https'));
});
