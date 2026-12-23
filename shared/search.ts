// Searching the visitor's own posts, in their browser. A word finds the words that start with it (airdrop
// finds airdrops, eth leaves "together" alone), "words in quotes" are looked for as they stand, -word leaves
// posts out, @name finds the posts to or about someone, and min:50 those with at least 50 likes.
import type { Tweet } from './types.ts';

export interface Query {
  has: RegExp[]; // every one of them must be there
  not: RegExp[]; // and none of these
  who: string[]; // the start of a handle, in lower case
  min: number; // likes
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/['’‘]/g, "['’‘]").replace(/\s+/g, '\\s+');
// Writing without spaces between words has no word starts to hold on to.
const SOLID = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
export const term = (s: string) => new RegExp((/^[\p{L}\p{N}]/u.test(s) && !SOLID.test(s) ? '(?<![\\p{L}\\p{N}_])' : '') + esc(s), 'giu');

export function parseQuery(raw: string): Query {
  const q: Query = { has: [], not: [], who: [], min: 0 };
  for (const m of raw.matchAll(/(-?)(?:["“]([^"”]*)["”]?|(\S+))/g)) {
    const off = m[1] === '-';
    const phrase = m[2]?.trim();
    const word = m[3] ?? '';
    const min = /^min:(\d+)$/i.exec(word);
    if (min) q.min = Number(min[1]);
    else if (!off && /^@\w*$/.test(word)) {
      if (word.length > 1) q.who.push(word.slice(1).toLowerCase());
    } else if (phrase || word.replace(/^-+/, '')) (off ? q.not : q.has).push(term(phrase || word));
  }
  return q;
}

export const isEmpty = (q: Query) => !q.has.length && !q.not.length && !q.who.length && !q.min;

const found = (re: RegExp, s: string) => ((re.lastIndex = 0), re.test(s));
export function matches(t: Tweet, q: Query): boolean {
  if (t.likes < q.min) return false;
  if (!q.has.every((re) => found(re, t.text)) || q.not.some((re) => found(re, t.text))) return false;
  return q.who.every((w) => t.to?.toLowerCase().startsWith(w) || t.mentions.some((m) => m.toLowerCase().startsWith(w)));
}

// The parts of a text that patterns found, in order and without overlaps, to be marked in it.
export function marks(text: string, res: RegExp[]): [number, number][] {
  const all: [number, number][] = [];
  for (const re of res) {
    const g = re.global ? re : new RegExp(re.source, re.flags + 'g');
    for (const m of text.matchAll(g)) if (m[0]) all.push([m.index, m.index + m[0].length]);
  }
  all.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const out: [number, number][] = [];
  for (const [a, b] of all) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
export const queryMarks = (q: Query) => [...q.has, ...q.who.map((w) => new RegExp('@' + w + '\\w*', 'gi'))];

export type Sort = 'new' | 'old' | 'likes' | 'views';
export const SORTS: Record<Sort, (a: Tweet, b: Tweet) => number> = {
  new: (a, b) => b.t - a.t,
  old: (a, b) => a.t - b.t,
  likes: (a, b) => b.likes - a.likes || b.t - a.t,
  views: (a, b) => b.views - a.views || b.likes - a.likes || b.t - a.t,
};

export const postUrl = (handle: string, id: string) => `https://x.com/${handle}/status/${id}`;

// A table for Excel or Google Sheets. The mark at the start tells Excel the text is UTF-8, and a text that
// opens with a sign Excel takes for a formula gets a space in front. The archive knows neither the views nor
// the replies of a post, so for a post without either those two are left empty.
export function toCsv(tweets: Tweet[], handle: string): string {
  const cell = (v: string | number) => {
    const s = typeof v === 'number' ? String(v) : v.replace(/^(?=[=+\-@\t])/, ' ');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows: (string | number)[][] = [['Date (UTC)', 'Kind', 'Text', 'Likes', 'Reposts', 'Replies', 'Views', 'Link']];
  for (const t of tweets) rows.push([new Date(t.t).toISOString().slice(0, 16).replace('T', ' '), t.kind, t.text, t.likes, t.reposts, t.views || t.replies ? t.replies : '', t.views || '', postUrl(handle, t.id)]);
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
