import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datasetFromPage, isPagePayload, mapPageTweet } from './xpage.ts';
import { buildRecap } from './stats.ts';

const row = (id: string, over: object = {}, extra: object = {}) => ({
  id, user: 'me',
  legacy: { created_at: 'Wed May 13 10:00:00 +0000 2026', full_text: 'hello &amp; goodbye', favorite_count: 7, retweet_count: 2, reply_count: 3, quote_count: 1, bookmark_count: 4, entities: { user_mentions: [], hashtags: [], urls: [] }, ...over },
  views: { count: '1500' }, ...extra,
});

test('collector rows map to tweets', () => {
  const t = mapPageTweet(row('1'), 'me')!;
  assert.deepEqual([t.text, t.likes, t.replies, t.views, t.bookmarks, t.kind], ['hello & goodbye', 7, 3, 1500, 4, 'post']);
  assert.equal(mapPageTweet(row('2', {}, { rt: true }), 'me'), null);
  assert.equal(mapPageTweet(row('3', {}, { user: 'someone' }), 'me'), null);
  assert.equal(mapPageTweet(row('4', { in_reply_to_status_id_str: '9', in_reply_to_screen_name: 'bob' }), 'me')!.kind, 'reply');
  assert.equal(mapPageTweet(row('5', { is_quote_status: true }), 'me')!.kind, 'quote');
  assert.equal(mapPageTweet(row('6', {}, { note: 'the long version' }), 'me')!.text, 'the long version');
});

test('collector payload becomes a recap', () => {
  const p = { pm: 'data', v: 1, year: 2026, handle: 'me', partial: false,
    user: { legacy: { screen_name: 'Me', name: 'Me Myself', followers_count: 12, friends_count: 3, statuses_count: 900, profile_image_url_https: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg', created_at: 'Mon Mar 02 09:00:00 +0000 2020' } },
    tweets: [row('1'), row('1'), row('2', { created_at: 'Wed May 13 10:00:00 +0000 2024' })] };
  assert.ok(isPagePayload(p));
  assert.ok(!isPagePayload({ tweets: [] }));
  const d = datasetFromPage(p as any, 2026);
  assert.equal(d.tweets.length, 1);
  assert.equal(d.user.handle, 'Me');
  assert.equal(d.user.avatar, 'https://pbs.twimg.com/profile_images/1/a_400x400.jpg');
  assert.equal(buildRecap(d).views, 1500);
});

test('a file made up to look like the bookmark\'s brings no code in the handle and no strange pictures', () => {
  const bad = '<img src=x onerror=alert(1)>';
  const p = { pm: 'data', v: 1, year: 2026, handle: bad, partial: false,
    user: { legacy: { screen_name: bad, name: 'Me', profile_image_url_https: 'https://example.com/a.jpg' } },
    tweets: [row('1', {}, { user: undefined })], faces: { bob: 'https://example.com/b.jpg', [bad]: 'https://pbs.twimg.com/c.jpg' } };
  const d = datasetFromPage(p as any, 2026);
  assert.match(d.user.handle, /^[A-Za-z0-9_]{1,15}$/);
  assert.equal(d.user.avatar, '');
  assert.deepEqual(d.faces, {});
  // with nothing left of it, the name the bookmark read off the page stands in
  assert.equal(datasetFromPage({ ...p, handle: 'me', user: { legacy: { screen_name: '<>' } } } as any, 2026).user.handle, 'me');
});