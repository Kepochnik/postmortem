import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datasetFromArchive, mapArchiveTweet, parseYtd, readArchive, yearOf, yearsIn } from './archive.ts';
import { buildRecap } from './stats.ts';

const row = (over: object) => ({ tweet: { id_str: String(Math.random()), created_at: 'Wed May 13 10:00:00 +0000 2026', full_text: 'hello &amp; goodbye', favorite_count: '7', retweet_count: '2', entities: { user_mentions: [], hashtags: [], urls: [] }, ...over } });
const file = (rows: object[]) => 'window.YTD.tweets.part0 = ' + JSON.stringify(rows);

test('archive files parse and map', () => {
  assert.equal(parseYtd('window.YTD.account.part0 = [{"account":{"username":"me"}}]')[0].account.username, 'me');
  const t = mapArchiveTweet(row({}), 'me')!;
  assert.equal(t.text, 'hello & goodbye');
  assert.equal(t.likes, 7);
  assert.equal(t.kind, 'post');
  assert.equal(mapArchiveTweet(row({ full_text: 'RT @a: hi' }), 'me'), null);
  assert.equal(mapArchiveTweet(row({ in_reply_to_status_id_str: '1', in_reply_to_screen_name: 'bob' }), 'me')!.kind, 'reply');
  assert.equal(mapArchiveTweet(row({ in_reply_to_status_id_str: '1', in_reply_to_screen_name: 'Me' }), 'me')!.kind, 'post');
  assert.equal(mapArchiveTweet(row({ entities: { urls: [{ expanded_url: 'https://x.com/a/status/123' }] } }), 'me')!.kind, 'quote');
});

test('archive becomes a recap for one year only', () => {
  const d = datasetFromArchive(
    {
      tweets: [file([row({}), row({ in_reply_to_status_id_str: '1', in_reply_to_screen_name: 'bob' }), row({ created_at: 'Wed May 13 10:00:00 +0000 2024' })])],
      account: 'window.YTD.account.part0 = [{"account":{"username":"me","accountDisplayName":"Me","createdAt":"2020-01-01T00:00:00.000Z"}}]',
    },
    2026,
  );
  assert.equal(d.user.handle, 'me');
  assert.equal(d.tweets.length, 2);
  assert.equal(d.user.lifetimePosts, 3);
  const r = buildRecap(d);
  assert.equal(r.posts, 2);
  assert.equal(r.likes, 14);
  assert.equal(r.views, 0);
});

test('long posts get their whole text back', () => {
  const full = 'A long story about the year, told in more than two hundred and eighty characters. '.repeat(6).trim();
  const cut = full.slice(0, 270) + '… https://t.co/abc';
  const notes = [
    // the same opening sent on another day must not be taken for it
    { noteTweet: { noteTweetId: '9', createdAt: '2026-02-01T10:00:00.000Z', core: { text: full + ' Another day', urls: [], mentions: [], hashtags: [], cashtags: [] } } },
    { noteTweet: { noteTweetId: '8', createdAt: '2026-05-13T10:00:01.000Z', core: { text: full, urls: [{ expandedUrl: 'https://a.dev' }], mentions: [{ screenName: 'bob' }], hashtags: [{ text: 'story' }], cashtags: [] } } },
  ];
  const a = readArchive({
    tweets: [file([row({ id_str: '5', full_text: `@ann ${cut}`, in_reply_to_status_id_str: '1', in_reply_to_screen_name: 'ann' }), row({ id_str: '6', full_text: 'short one' })])],
    notes: ['window.YTD.note_tweet.part0 = ' + JSON.stringify(notes)],
  });
  const long = a.tweets.find((t) => t.id === '5')!;
  assert.equal(long.text, `@ann ${full}`); // the handle the reply opens with stays
  assert.deepEqual(long.mentions, ['bob']);
  assert.deepEqual(long.tags, ['story']);
  assert.equal(long.links, 1);
  assert.equal(a.tweets.find((t) => t.id === '6')!.text, 'short one');
});

test('an archive holds every year, and a report takes one', () => {
  const a = readArchive({
    tweets: [file([row({ id_str: '1' }), row({ id_str: '2', created_at: 'Mon May 13 10:00:00 +0000 2024' }), row({ id_str: '3', created_at: 'Tue Dec 31 23:30:00 +0000 2024' }), row({ id_str: '3' })])],
  });
  assert.equal(a.tweets.length, 3); // the same post twice counts once
  assert.deepEqual(yearsIn(a.tweets), [{ year: 2026, posts: 1 }, { year: 2024, posts: 2 }]);
  assert.deepEqual(yearsIn(a.tweets, 120), [{ year: 2026, posts: 1 }, { year: 2025, posts: 1 }, { year: 2024, posts: 1 }]); // already the new year there
  assert.equal(yearOf(a, 2024).tweets.length, 2);
  assert.equal(yearOf(a, 2024).year, 2024);
  assert.equal(mapArchiveTweet(row({ entities: { media: [{ url: 'x' }] } }), 'me')!.media, true);
});
