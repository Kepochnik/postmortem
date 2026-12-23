import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Tweet } from './types.ts';
import { bestTimes, hasMedia, measureOf, score, whatWorks, worthAgain } from './insight.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MONDAY = Date.UTC(2026, 0, 5);
const post = (t: number, likes: number, over: Partial<Tweet> = {}): Tweet => ({
  id: String(t), t, text: 'a plain post about work', likes, reposts: 0, replies: 0, quotes: 0, views: 0, bookmarks: 0, kind: 'post', mentions: [], tags: [], links: 0, ...over,
});
const utc = (t: number) => ({ day: (new Date(t).getUTCDay() + 6) % 7, hour: new Date(t).getUTCHours() });

test('views are used when the posts have them', () => {
  assert.equal(measureOf([post(1, 1, { views: 5 }), post(2, 1, { views: 5 }), post(3, 1)]), 'views');
  assert.equal(measureOf([post(1, 1), post(2, 1)]), 'likes');
  assert.equal(measureOf([]), 'likes');
});

test('a post is held against its own time, so a grown account does not drown its early days', () => {
  // 100 posts at 2 likes, then 100 at 200; one of the early ones got 20
  const ts = Array.from({ length: 200 }, (_, i) => post(MONDAY + i * DAY, i < 100 ? 2 : 200));
  ts[50].likes = 20;
  const s = score(ts, 'likes');
  assert.equal(s[50].usual, 2);
  assert.ok(s[50].lift > 2.5);
  assert.ok(Math.abs(s[20].lift) < 0.01 && Math.abs(s[180].lift) < 0.01);
});

test('the best hours of the week, by hour and day, told only with enough posts', () => {
  const ts: Tweet[] = [];
  for (let w = 0; w < 20; w++)
    for (let d = 0; d < 7; d++)
      for (const h of [9, 13, 18]) ts.push(post(MONDAY + (w * 7 + d) * DAY + h * HOUR, d === 1 && h === 18 ? 60 : 10));
  const r = bestTimes(score(ts, 'likes'), utc);
  assert.deepEqual([r.top[0].day, r.top[0].hour, r.top[0].n], [1, 18, 20]);
  assert.ok(r.top[0].lift > 2);
  assert.ok(r.top.every((s) => s.day === 1 && s.hour === 18)); // nothing else stands out
  assert.equal(r.cells[0][9].n, 20);
  assert.ok(Math.abs(r.cells[3][9].lift - 1) < 0.05);
  assert.ok(r.days[1].lift > 1.2 && r.hours[18].lift > r.hours[9].lift);

  // one lucky post at an odd hour is not a best time
  const lucky = bestTimes(score([...ts, post(MONDAY + 3 * DAY + 4 * HOUR, 9000)], 'likes'), utc);
  assert.ok(!lucky.top.some((s) => s.hour === 4));
  assert.deepEqual(bestTimes([], utc).top, []);
});

test('Sunday night and Monday morning are neighbours', () => {
  const ts = [post(MONDAY + 6 * DAY + 23 * HOUR, 50), post(MONDAY + 13 * DAY + 23 * HOUR, 50), ...Array.from({ length: 60 }, (_, i) => post(MONDAY + i * DAY + 12 * HOUR, 5))];
  const r = bestTimes(score(ts, 'likes'), utc);
  assert.ok(r.cells[0][0].lift > 1.2);
  assert.equal(r.cells[0][0].n, 0);
});

test('what the good posts have in common', () => {
  const ts = Array.from({ length: 80 }, (_, i) => post(MONDAY + i * DAY, i % 2 ? 40 : 10, { text: i % 2 ? 'what do you think?' : 'a plain post about work' }));
  const r = whatWorks(score(ts, 'likes'));
  const ask = r.find((x) => x.name === 'A question')!;
  assert.equal(ask.n, 40);
  assert.ok(ask.lift > 2);
  assert.ok(!r.some((x) => x.name === 'A number')); // no post has one, so nothing to say
  assert.equal(whatWorks(score(ts.slice(0, 10), 'likes')).length, 0);
});

test('a picture is known by its flag, or by the link it leaves in the text', () => {
  assert.ok(hasMedia(post(1, 1, { media: true })));
  assert.ok(hasMedia(post(1, 1, { text: 'look https://t.co/abc' })));
  assert.ok(!hasMedia(post(1, 1, { text: 'read https://t.co/abc', links: 1 })));
});

test('old posts worth another go', () => {
  const now = MONDAY + 300 * DAY;
  const ts = Array.from({ length: 100 }, (_, i) => post(MONDAY + i * DAY, 5));
  const good = (at: number, text: string, over: Partial<Tweet> = {}) => ts.push(post(MONDAY + at * DAY + HOUR, 90, { text, ...over }));
  good(10, 'write the ending first, then earn it');
  good(40, 'Write the ending first, then earn it');
  good(20, 'big launch today, come and see');
  good(30, 'thanks for this one', { kind: 'reply', to: 'bob' });
  ts.push(post(now - 5 * DAY, 900, { text: 'a fresh hit from last week' }));
  const r = worthAgain(score(ts, 'likes'), 'likes', now);
  assert.deepEqual(r.map((a) => a.t.text.toLowerCase()), ['write the ending first, then earn it']); // once, and not the dated, the reply or the fresh one
  assert.ok(r[0].times > 10);
});
