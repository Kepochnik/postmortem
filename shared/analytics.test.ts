import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyticsKind, csvRows, dayOfYear, daysOfYear, mergeDays, parseAnalytics, parsePosts, peakDay, readDay, topDays } from './analytics.ts';
import { buildRecap } from './stats.ts';
import type { Dataset, DayStat, Tweet } from './types.ts';

// The overview file as X Analytics exports it: newest day first, dates in quotes with commas in them.
const FILE =
  '\uFEFFDate,Impressions,Likes,Engagements,Bookmarks,Shares,New follows,Unfollows,Replies,Reposts,Profile visits,Create Post,Video views,Media views\r\n' +
  '"Tue, Dec 22, 2026",210,1,3,0,0,0,0,0,0,1,0,2,4\r\n' +
  '"Sat, Jan 10, 2026",350000,420,1100,150,30,40,4,90,15,310,2,1800,9000\r\n' +
  '"Thu, Jan 1, 2026",4000,12,25,3,0,6,10,2,0,11,0,0,300\r\n' +
  '"Wed, Dec 31, 2025",41000,120,200,9,4,7,9,40,6,33,1,5,16000\r\n';

test('reads the cells of a CSV file', () => {
  assert.deepEqual(csvRows('a,"b, c",d\r\n"say ""hi""",2,\n\n'), [['a', 'b, c', 'd'], ['say "hi"', '2', '']]);
  assert.deepEqual(csvRows('Date;Impressions\n2026-01-02;5'), [['Date', 'Impressions'], ['2026-01-02', '5']]);
});

test('reads days as X and others write them', () => {
  assert.equal(readDay('Tue, Dec 22, 2026'), '2026-12-22');
  assert.equal(readDay('December 3, 2026'), '2026-12-03');
  assert.equal(readDay('3 Dec 2026'), '2026-12-03');
  assert.equal(readDay('2026-02-05'), '2026-02-05');
  assert.equal(readDay('2026-02-05T00:00:00.000Z'), '2026-02-05');
  assert.equal(readDay('12/22/2026'), '2026-12-22');
  for (const s of ['', 'Feb 30, 2026', 'yesterday', '13/01/2026']) assert.equal(readDay(s), null, s);
});

test('reads the overview file from X Analytics', () => {
  const days = parseAnalytics(FILE);
  assert.deepEqual(days.map((d) => d.date), ['2025-12-31', '2026-01-01', '2026-01-10', '2026-12-22']);
  const jan10 = days[2];
  assert.deepEqual(
    [jan10.views, jan10.likes, jan10.bookmarks, jan10.follows, jan10.unfollows, jan10.replies, jan10.reposts, jan10.visits, jan10.posts, jan10.videoViews],
    [350000, 420, 150, 40, 4, 90, 15, 310, 2, 1800],
  );
  assert.deepEqual(daysOfYear(days, 2026).map((d) => d.date), ['2026-01-01', '2026-01-10', '2026-12-22']);
  assert.equal(dayOfYear('2026-01-10', 2026), 9);
  assert.equal(dayOfYear('2026-12-31', 2026), 364);
});

test('says what is wrong with a file that is not the overview', () => {
  assert.throws(() => parseAnalytics('Post id,Date,Post text,Impressions\n1,2026-01-02,hi,5'), /one by one/);
  assert.throws(() => parseAnalytics('name,email\nx,y'), /does not look like an export from X Analytics/);
  assert.throws(() => parseAnalytics('Date,Impressions\nsoon,5'), /no days/);
});

test('a second file adds its days, and its numbers stand where both have the day', () => {
  const a = parseAnalytics('Date,Impressions\n2026-01-01,5\n2026-01-02,6');
  const b = parseAnalytics('Date,Impressions,Likes\n2026-01-02,60,1\n2026-01-03,7,0');
  assert.deepEqual(mergeDays(a, b).map((d) => [d.date, d.views]), [['2026-01-01', 5], ['2026-01-02', 60], ['2026-01-03', 7]]);
});

const tw = (over: Partial<Tweet>): Tweet => ({
  id: String(Math.random()), t: Date.UTC(2026, 4, 10, 12), text: 'hello world', likes: 1, reposts: 0, replies: 0, quotes: 0, views: 0, bookmarks: 0,
  kind: 'post', mentions: [], tags: [], links: 0, ...over,
});
const archive = (over: Partial<Dataset> = {}): Dataset => ({
  user: { handle: 'tester', name: 'Tester', bio: '', avatar: '', followers: 1, following: 1, verified: false, joined: '', lifetimePosts: 1 },
  tweets: [tw({}), tw({ likes: 3 })], year: 2026, fetchedAt: Date.UTC(2026, 11, 22), partial: false, demo: false, source: 'archive', ...over,
});

test('the file gives an archive report its views, day by day, and the follows', () => {
  const r = buildRecap(archive({ analytics: parseAnalytics(FILE), reach: 1 }));
  assert.equal(r.views, 210 + 350000 + 4000); // the days of 2026 only, and the typed total gives way
  assert.equal(r.reachTyped, true);
  assert.equal(r.dayViews![9], 350000);
  assert.equal(r.dayViews!.reduce((a, b) => a + b, 0), r.views);
  assert.deepEqual(r.analytics, { follows: 46, unfollows: 14, visits: 322, from: 0, to: 355 });
  assert.equal(r.bookmarks, 153); // the archive has none of its own
  assert.equal(r.likes, 4); // likes stay those of the posts
  // without the file the report is as before
  const bare = buildRecap(archive());
  assert.deepEqual([bare.views, bare.reachTyped, bare.analytics], [0, false, undefined]);
});

test('a file with none of the year adds nothing', () => {
  const r = buildRecap(archive({ analytics: parseAnalytics('Date,Impressions\n"Wed, Dec 31, 2025",41000') }));
  assert.deepEqual([r.views, r.reachTyped, r.analytics], [0, false, undefined]);
});

// ---------- the posts file, and a report from X Analytics files alone ----------

// A post's number as X makes it: the time is in its top bits.
const sf = (t: number) => String((BigInt(t) - 1288834974657n) << 22n);
const T1 = Date.UTC(2026, 11, 20, 15, 30);
const T2 = Date.UTC(2026, 11, 21, 2, 10);
const T3 = Date.UTC(2026, 9, 16, 9, 0);
const HEAD = 'Post id,Date,Post text,Post Link,Impressions,Likes,Engagements,Bookmarks,Shares,New follows,Replies,Reposts,Profile visits,Detail Expands,URL Clicks,Hashtag Clicks,Permalink Clicks,Media views,Video views\r\n';
const row = (t: number, text: string, views: number, likes: number) =>
  `${sf(t)},"Sun, Dec 20, 2026","${text.replace(/"/g, '""')}",https://x.com/Tester/status/${sf(t)},${views},${likes},5,3,0,0,4,2,1,0,0,0,0,,\r\n`;

test('tells the overview from the posts file by its header', () => {
  assert.equal(analyticsKind(FILE), 'days');
  assert.equal(analyticsKind(HEAD + row(T1, 'hi', 1, 1)), 'posts');
  assert.equal(analyticsKind('name,email\nx,y'), null);
});

test('reads the posts file: the time from the number, whose posts from the links, a post twice counts once', () => {
  const a = HEAD + row(T1, 'gm, shipping the thing today #build https://t.co/x', 1234, 12) + row(T2, 'they are right about this @someone and "nobody" else', 59, 0) + 'abc,x,y,z,1\r\n';
  const b = HEAD + row(T1, 'gm, shipping the thing today #build https://t.co/x', 1300, 15) + row(T3, 'the first one listed', 84, 1);
  const { handle, tweets } = parsePosts([a, b]);
  assert.equal(handle, 'Tester');
  assert.deepEqual(tweets.map((t) => t.t), [T3, T1, T2]);
  const [, first, second] = tweets;
  assert.deepEqual([first.views, first.likes, first.bookmarks, first.replies, first.reposts, first.kind, first.tags, first.links], [1300, 15, 3, 4, 2, 'post', ['build'], 1]);
  assert.deepEqual([second.text, second.mentions], ['they are right about this @someone and "nobody" else', ['someone']]);
  assert.throws(() => parsePosts(['name,email\nx,y']), /does not look like an export from X Analytics/);
  assert.throws(() => parsePosts([HEAD]), /no posts/);
});

// A made-up 2026 from the overview: 20 days with a post, 10 quiet ones, then two posts a day to the end
// of March; a thousand views a day and one day of 100K.
const DAYS: DayStat[] = Array.from({ length: 90 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
  views: i === 9 ? 100_000 : 1000, likes: 10, engagements: 20, bookmarks: 1, shares: 0, follows: 5, unfollows: 2,
  replies: 1, reposts: 1, visits: 3, posts: i < 20 ? 1 : i < 30 ? 0 : 2, videoViews: 0, mediaViews: 0,
}));
const fromFiles = (tweets: Tweet[]): Dataset => ({
  user: { handle: 'tester', name: 'tester', bio: '', avatar: '', followers: 0, following: 0, verified: false, joined: '', lifetimePosts: 0 },
  tweets, year: 2026, fetchedAt: Date.UTC(2026, 2, 31, 12), partial: false, demo: false, source: 'analytics',
  analytics: [{ ...DAYS[0], date: '2025-12-31', posts: 9 }, ...DAYS],
});

test('X Analytics files alone make the year from the days, and the posts file only lends its recent posts', () => {
  const recent = Array.from({ length: 40 }, (_, i) => tw({ t: Date.UTC(2026, 2, 1 + (i % 28), 14), text: `@someone shipping update ${i}`, likes: i, views: 50, mentions: ['someone'] }));
  const r = buildRecap(fromFiles(recent));
  assert.equal(r.posts, 140); // the days' Create Post, not the 40 posts listed
  assert.deepEqual(r.months.slice(0, 3), [22, 56, 62]);
  assert.deepEqual(r.monthLikes.slice(0, 3), [310, 280, 310]);
  assert.deepEqual([r.likes, r.views, r.repliesGot, r.reposts, r.bookmarks], [900, 189_000, 90, 90, 90]);
  assert.deepEqual([r.activeDays, r.streak, r.silence, r.busiest], [80, 60, 10, { day: 30, count: 2 }]);
  assert.deepEqual([r.replies, r.originals, r.span], [0, 140, 90]);
  assert.deepEqual(r.analytics, { follows: 450, unfollows: 180, visits: 270, from: 0, to: 89 });
  assert.deepEqual(r.recent, { from: Date.UTC(2026, 2, 1, 14), to: Date.UTC(2026, 2, 28, 14), count: 40 });
  assert.deepEqual(r.people, []); // the file cuts the handles replies open with, so nobody is guessed
  assert.equal(r.peakHour, 14);
  assert.deepEqual(peakDay(r.dayViews), { day: 9, views: 100_000 });
  assert.deepEqual(topDays(r.dayViews, 3), [{ day: 9, views: 100_000 }, { day: 0, views: 1000 }, { day: 1, views: 1000 }]);
  assert.equal(r.archetype.name, 'One-Day Wonder');
  assert.equal(r.archetype.line, "53% of the year's views came on Jan 10, and the other 89 days are still trying to catch up");
  assert.deepEqual(r.awards.map((a) => [a.name, a.value]), [['Viral Day', '100K'], ['Stalked', '270'], ['Streak', '60']]);
  assert.match(r.jokes.volume, /replies/);
  assert.equal(r.jokes.notes, '450 people hit follow this year and 180 of them thought better of it'); // not the diagnosis again
  // the overview alone: the same year, with no posts to lend
  const bare = buildRecap(fromFiles([]));
  assert.deepEqual([bare.posts, bare.views, bare.recent, bare.wordsTop], [140, 189_000, { from: 0, to: 0, count: 0 }, []]);
});
