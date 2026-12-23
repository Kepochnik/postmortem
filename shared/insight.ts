// What the visitor's own numbers say about their posts: when they do best, what the good ones have in
// common, and which old ones are worth another go. Every post is held against the usual of its own time, so
// an account that grew is not judged by its early days.
import type { Tweet } from './types.ts';

// Views say more than likes, but the X archive has none: likes then.
export type Measure = 'views' | 'likes';
export const measureOf = (ts: Tweet[]): Measure => (ts.length && ts.filter((t) => t.views > 0).length >= ts.length * 0.6 ? 'views' : 'likes');

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
};

// How each post did against the usual of its time, in doublings: 0 is the usual, 1 twice as much, -1 half.
// The usual is the median of the forty posts around it. One lucky hit must not carry a whole hour, so
// anything past sixteen times counts as sixteen.
export interface Scored {
  t: Tweet;
  usual: number;
  lift: number;
}
export function score(tweets: Tweet[], m: Measure): Scored[] {
  const ts = [...tweets].sort((a, b) => a.t - b.t);
  const v = ts.map((t) => t[m]);
  const ease = m === 'views' ? Math.max(10, median(v) * 0.1) : 1; // tells 0 likes from 1 without making it infinite
  return ts.map((t, i) => {
    const from = Math.max(0, Math.min(i - 20, ts.length - 41));
    const around = v.slice(from, from + 41);
    around.splice(i - from, 1);
    const usual = median(around.length >= 5 ? around : v);
    return { t, usual, lift: Math.max(-4, Math.min(4, Math.log2((v[i] + ease) / (usual + ease)))) };
  });
}

// ---------- when ----------
export interface Cell {
  n: number; // posts sent then
  lift: number; // how they did, as a factor: 1 is the usual
}
export interface Slot extends Cell {
  day: number; // 0 is Monday
  hour: number;
}
export interface Times {
  cells: Cell[][]; // seven days from Monday, 24 hours each
  days: Cell[];
  hours: Cell[];
  top: Slot[]; // the best hours of the week, up to three, apart from each other
}
// Few posts prove little, so an hour is pulled toward the usual the fewer it has: four posts of its own weigh
// as much as four ordinary ones.
const HOLD = 4;
const factor = (sum: number, w: number, hold = HOLD) => 2 ** (sum / (w + hold));

export function bestTimes(scored: Scored[], at: (t: number) => { day: number; hour: number }): Times {
  const n = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  const sum = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  for (const s of scored) {
    const { day, hour } = at(s.t.t);
    n[day][hour]++;
    sum[day][hour] += s.lift;
  }
  // an hour borrows half of the hours next to it, and a quarter of the same hour on the days next to it
  const cells = n.map((row, d) =>
    row.map((_, h): Cell => {
      let w = 0;
      let s = 0;
      const add = (dd: number, hh: number, k: number) => {
        // past midnight the next hour belongs to the next day
        const day = (dd + Math.floor(hh / 24) + 7) % 7;
        const hour = (hh + 24) % 24;
        w += n[day][hour] * k;
        s += sum[day][hour] * k;
      };
      add(d, h, 1);
      add(d, h - 1, 0.5);
      add(d, h + 1, 0.5);
      add(d - 1, h, 0.25);
      add(d + 1, h, 0.25);
      return { n: n[d][h], lift: factor(s, w) };
    }),
  );
  const total = (list: [number, number][]): Cell => {
    const c = list.reduce((a, [k]) => a + k, 0);
    return { n: c, lift: factor(list.reduce((a, [, s]) => a + s, 0), c, HOLD * 2) };
  };
  const days = n.map((row, d) => total(row.map((k, h) => [k, sum[d][h]])));
  const hours = Array.from({ length: 24 }, (_, h) => total(n.map((row, d) => [row[h], sum[d][h]])));

  const near = (d: number, h: number) => n[d][h] + n[(d + (h ? 0 : 6)) % 7][(h + 23) % 24] + n[(d + (h === 23 ? 1 : 0)) % 7][(h + 1) % 24];
  const own = (d: number, h: number) => factor(sum[d][h], n[d][h]); // without what it borrowed: the neighbour of a good hour is not one itself
  const enough = Math.max(4, (scored.length / 168) * 1.2);
  const all: Slot[] = [];
  cells.forEach((row, day) => row.forEach((c, hour) => c.n >= 2 && c.lift >= 1.12 && own(day, hour) >= 1.12 && near(day, hour) >= enough && all.push({ day, hour, ...c })));
  all.sort((a, b) => b.lift - a.lift || b.n - a.n);
  const top: Slot[] = [];
  for (const s of all) {
    const apart = top.every((o) => {
      const gap = Math.abs(o.day * 24 + o.hour - (s.day * 24 + s.hour));
      return Math.min(gap, 168 - gap) >= 3;
    });
    if (apart) top.push(s);
    if (top.length === 3) break;
  }
  return { cells, days, hours, top };
}

// ---------- what ----------
export const wordCount = (s: string) => s.replace(/https?:\/\/\S+/g, ' ').replace(/^(@\w+\s+)+/, '').split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x)).length;
// A picture or a video. Reports saved before it was kept show it by a t.co link in the text that is not
// among the post's links.
export const hasMedia = (t: Tweet) => t.media ?? (t.text.match(/https:\/\/t\.co\/\w+/g) ?? []).length > t.links;

const TRAITS: [string, (t: Tweet, words: number) => boolean][] = [
  ['A picture or a video', (t) => hasMedia(t)],
  ['A question', (t) => /\?/.test(t.text.replace(/https?:\/\/\S+/g, ''))],
  ['A link', (t) => t.links > 0 && t.kind !== 'quote'],
  ['Quoting someone', (t) => t.kind === 'quote'],
  ['Naming someone', (t) => t.mentions.length > 0],
  ['A number', (t) => /\d/.test(t.text.replace(/https?:\/\/\S+/g, ''))],
  ['An emoji', (t) => /\p{Extended_Pictographic}/u.test(t.text)],
  ['Under 8 words', (_, w) => w < 8],
  ['Over 40 words', (_, w) => w > 40],
  ['Several paragraphs', (t) => /\S\s*\n\s*\S/.test(t.text.trim())],
];
export interface Trait {
  name: string;
  n: number; // posts that have it
  lift: number; // against the posts that do not, as a factor
}
// What the posts that have something do against those that do not, the best first. A trait needs a dozen
// posts on each side to be told at all.
export function whatWorks(scored: Scored[], min = 12): Trait[] {
  const words = scored.map((s) => wordCount(s.t.text));
  const out: Trait[] = [];
  for (const [name, has] of TRAITS) {
    const on: number[] = [];
    const off: number[] = [];
    scored.forEach((s, i) => (has(s.t, words[i]) ? on : off).push(s.lift));
    if (on.length < min || off.length < min) continue;
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    const few = Math.min(on.length, off.length);
    out.push({ name, n: on.length, lift: 2 ** ((mean(on) - mean(off)) * (few / (few + 10))) });
  }
  return out.sort((a, b) => b.lift - a.lift);
}

// ---------- again ----------
// Posts tied to their day would look odd a year later.
const DATED = /\b(today|tonight|tomorrow|yesterday|this (morning|evening|week|weekend|month)|right now|just (now|launched|dropped|released|announced)|breaking|live now|gm|gn|good (morning|night)|happy (birthday|new year)|merry christmas|giveaway)\b/i;

export interface Again extends Scored {
  times: number; // how many times the usual it did
}
// The visitor's own posts, at least two months old, that did far better than the usual of their time and say
// nothing that ties them to a day. The same words posted more than once count once, by their best run.
export function worthAgain(scored: Scored[], m: Measure, now: number, limit = 60): Again[] {
  const best = new Map<string, Again>();
  for (const s of scored) {
    const text = s.t.text.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
    if (s.t.kind !== 'post' || now - s.t.t < 60 * 86_400_000 || s.t.likes < 3 || s.lift < 1 || text.length < 12) continue;
    if (/^@/.test(text) || DATED.test(text)) continue;
    const key = text.toLowerCase();
    const a: Again = { ...s, times: (s.t[m] + 1) / (s.usual + 1) };
    const old = best.get(key);
    if (!old || a.lift > old.lift) best.set(key, a);
  }
  // far over the usual, and by enough people to mean something
  const rank = (a: Again) => a.lift + Math.log2(1 + a.t.likes) / 2;
  return [...best.values()].sort((a, b) => rank(b) - rank(a)).slice(0, limit);
}
