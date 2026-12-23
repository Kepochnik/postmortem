// Reads the files X Analytics exports. The overview (account_overview_analytics.csv) has a row a day
// with the impressions, likes, follows and the rest that X counted for the account, and no posts: it
// adds to a report made from the archive or the bookmark the views the archive leaves out, the follows
// and the profile visits, or on its own makes a report of the year in daily numbers. The posts file
// (account_analytics_content_<from>_<to>.csv) adds the recent posts to that. Both are read in the
// visitor's browser, like the archive.

import type { DayStat, Tweet } from './types.ts';

const DAY = 86_400_000;
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Which header names mean which number. Only the date and the impressions are needed.
const COLS: [Exclude<keyof DayStat, 'date'>, string[]][] = [
  ['views', ['impressions', 'views']],
  ['likes', ['likes']],
  ['engagements', ['engagements']],
  ['bookmarks', ['bookmarks']],
  ['shares', ['shares']],
  ['follows', ['new follows', 'new followers', 'follows']],
  ['unfollows', ['unfollows']],
  ['replies', ['replies']],
  ['reposts', ['reposts', 'retweets']],
  ['visits', ['profile visits']],
  ['posts', ['create post', 'create posts', 'posts created']],
  ['videoViews', ['video views']],
  ['mediaViews', ['media views']],
];

// The cells of a CSV file. Quotes hold separators ("Tue, Dec 22, 2026") and doubled quotes.
export function csvRows(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, '');
  const firstLine = s.slice(0, s.search(/\r?\n|$/));
  const sep = [',', ';', '\t'].map((c) => [c, firstLine.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const end = () => {
    row.push(cell);
    cell = '';
    if (row.some((x) => x.trim())) rows.push(row);
    row = [];
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') (cell += '"'), i++;
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) row.push(cell), (cell = '');
    else if (c === '\n') end();
    else if (c !== '\r') cell += c;
  }
  end();
  return rows;
}

const iso = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return t.toISOString().slice(0, 10);
};

// A day as X writes it ("Tue, Dec 22, 2026"), or as other exports do, into 2026-12-22.
export function readDay(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(t);
  if (m && MON.includes(m[1].toLowerCase())) return iso(+m[3], MON.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  m = /(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})/.exec(t);
  if (m && MON.includes(m[2].toLowerCase())) return iso(+m[3], MON.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t); // month first, as X writes dates in English
  if (m) return iso(+m[3], +m[1], +m[2]);
  return null;
}

const count = (s: string | undefined) => {
  const v = Number(String(s ?? '').replace(/[\s,\u00a0]/g, ''));
  return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
};

// A column only the posts file has.
const POST_COL = /^(post|tweet) (id|text|link|permalink)$/;
const headOf = (text: string) => (csvRows(text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0])[0] ?? []).map((h) => h.trim().toLowerCase());

// Which of its files X Analytics made, by the header: the days of the overview, the posts, or neither.
export function analyticsKind(text: string): 'days' | 'posts' | null {
  const head = headOf(text);
  if (head.some((h) => POST_COL.test(h))) return 'posts';
  if (head.some((h) => h === 'date' || h === 'day') && head.some((h) => h === 'impressions' || h === 'views')) return 'days';
  return null;
}

// The days in an X Analytics file, oldest first. Throws, in words for the visitor, when the file is
// something else.
export function parseAnalytics(text: string): DayStat[] {
  const rows = csvRows(text);
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const at = (names: string[]) => head.findIndex((h) => names.includes(h));
  const date = at(['date', 'day']);
  const cols = COLS.map(([key, names]) => [key, at(names)] as const);
  // the posts one by one, with a date and impressions of their own: not days, so not this file
  if (head.some((h) => POST_COL.test(h)))
    throw new Error('That file lists your posts one by one, and the report needs the daily overview: in X Analytics pick 1Y on the overview and export that');
  if (date < 0 || cols[0][1] < 0) throw new Error('That file does not look like an export from X Analytics');
  const byDay = new Map<string, DayStat>();
  for (const r of rows.slice(1)) {
    const day = readDay(r[date] ?? '');
    if (!day) continue;
    const d = { date: day } as DayStat;
    for (const [key, i] of cols) d[key] = i < 0 ? 0 : count(r[i]);
    byDay.set(day, d);
  }
  if (!byDay.size) throw new Error('That file from X Analytics has no days in it');
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// Days from two files together; where both have a day, the newer file's numbers stand.
export function mergeDays(old: DayStat[] | undefined, add: DayStat[]): DayStat[] {
  const byDay = new Map((old ?? []).map((d) => [d.date, d]));
  for (const d of add) byDay.set(d.date, d);
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// Where a day falls in the year: 0 for January 1.
export const dayOfYear = (date: string, year: number) => Math.round((Date.parse(date + 'T00:00:00Z') - Date.UTC(year, 0, 1)) / DAY);

export function daysOfYear(days: DayStat[] | undefined, year: number): DayStat[] {
  return (days ?? []).filter((d) => d.date.startsWith(year + '-'));
}

// The day with the most views, as a day of the year; null when no day has any.
export function peakDay(dayViews: number[] | undefined): { day: number; views: number } | null {
  return topDays(dayViews, 1)[0] ?? null;
}

// The n days with the most views, the most first; an earlier day before a later one with as many.
export function topDays(dayViews: number[] | undefined, n: number): { day: number; views: number }[] {
  return (dayViews ?? [])
    .map((views, day) => ({ day, views }))
    .filter((d) => d.views > 0)
    .sort((a, b) => b.views - a.views || a.day - b.day)
    .slice(0, n);
}

// When a post was sent: its number holds the time (X's ids since 2010), or else the day in the file.
function sentAt(id: string, date: string | undefined): number {
  if (id.length >= 16) return Number((BigInt(id) >> 22n) + 1288834974657n);
  const day = readDay(date ?? '');
  return day ? Date.parse(day + 'T12:00:00Z') : 0;
}

// The posts file from X Analytics: a row a post with its text and what it earned, and whose posts they
// are from the links. X lists only the last weeks in it, whatever dates are picked, and takes off the
// @handles a reply opens with, so the replies read as posts and the people answered are lost. Several
// files go in together, a post listed twice counting once. Throws, in words for the visitor, when the
// file is something else.
export function parsePosts(texts: string[]): { handle: string; tweets: Tweet[] } {
  const byId = new Map<string, Tweet>();
  const who = new Map<string, number>();
  for (const text of texts) {
    const rows = csvRows(text);
    const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
    const at = (...names: string[]) => head.findIndex((h) => names.includes(h));
    const id = at('post id', 'tweet id');
    const body = at('post text', 'tweet text');
    const link = at('post link', 'post permalink', 'tweet link', 'tweet permalink');
    const date = at('date', 'time');
    if (id < 0 || body < 0) throw new Error('That file does not look like an export from X Analytics');
    const n = (...names: string[]) => {
      const i = at(...names);
      return (r: string[]) => (i < 0 ? 0 : count(r[i]));
    };
    const views = n('impressions', 'views');
    const likes = n('likes');
    const reposts = n('reposts', 'retweets');
    const replies = n('replies');
    const bookmarks = n('bookmarks');
    for (const r of rows.slice(1)) {
      const pid = (r[id] ?? '').trim();
      const t = /^\d{5,20}$/.test(pid) ? sentAt(pid, r[date]) : 0;
      if (!t) continue;
      const h = /^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/(\w{1,15})\/status/i.exec(r[link] ?? '')?.[1];
      if (h) who.set(h, (who.get(h) ?? 0) + 1);
      const s = (r[body] ?? '').trim();
      byId.set(pid, {
        id: pid, t, text: s, likes: likes(r), reposts: reposts(r), replies: replies(r), quotes: 0, views: views(r), bookmarks: bookmarks(r), kind: 'post',
        mentions: [...s.matchAll(/(?<![\w@])@(\w{1,15})\b/g)].map((m) => m[1]),
        tags: [...s.matchAll(/(?<![\w#])#(\w+)/g)].map((m) => m[1]),
        links: (s.match(/https?:\/\//g) ?? []).length,
      });
    }
  }
  if (!byId.size) throw new Error('That file from X Analytics has no posts in it');
  const handle = [...who.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return { handle, tweets: [...byId.values()].sort((a, b) => a.t - b.t) };
}
