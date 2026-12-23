// Reads the files of an X data archive ("Download an archive of your data") into a Dataset.
// Everything here runs in the visitor's browser: the archive never reaches the server.
// The archive has no view, reply or bookmark counts, so those stay at zero.

import type { Dataset, Tweet, XUser } from './types.ts';

// Archive files are JavaScript: `window.YTD.tweets.part0 = [ ... ]`.
export function parseYtd(text: string): any[] {
  const at = text.indexOf('=');
  const body = (at >= 0 && at < 200 ? text.slice(at + 1) : text).trim().replace(/;$/, '');
  const j = JSON.parse(body);
  return Array.isArray(j) ? j : [];
}

const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const STATUS = /^https?:\/\/(www\.|mobile\.)?(twitter|x)\.com\/[^/]+\/status\/\d+/i;

export function mapArchiveTweet(row: any, self: string): Tweet | null {
  const x = row?.tweet ?? row;
  if (!x) return null;
  const text = unescape(String(x.full_text ?? x.text ?? ''));
  if (/^RT @/.test(text)) return null;
  const t = Date.parse(x.created_at);
  if (!Number.isFinite(t)) return null;
  const e = x.entities ?? {};
  const urls: any[] = Array.isArray(e.urls) ? e.urls : [];
  const to = x.in_reply_to_screen_name ? String(x.in_reply_to_screen_name) : undefined;
  const reply = !!(x.in_reply_to_status_id_str || x.in_reply_to_user_id_str) && to?.toLowerCase() !== self.toLowerCase();
  const quote = urls.some((u) => STATUS.test(String(u?.expanded_url ?? '')));
  return {
    id: String(x.id_str ?? x.id ?? ''),
    t,
    text,
    likes: Number(x.favorite_count) || 0,
    reposts: Number(x.retweet_count) || 0,
    replies: 0,
    quotes: 0,
    views: 0,
    bookmarks: 0,
    kind: reply ? 'reply' : quote ? 'quote' : 'post',
    to: reply ? to : undefined,
    mentions: Array.isArray(e.user_mentions) ? e.user_mentions.map((m: any) => String(m?.screen_name ?? '')).filter(Boolean) : [],
    tags: Array.isArray(e.hashtags) ? e.hashtags.map((h: any) => String(h?.text ?? '')).filter(Boolean) : [],
    links: urls.length,
    ...(e.media?.length ? { media: true } : {}),
  };
}

export interface ArchiveParts {
  tweets: string[]; // contents of tweets.js and tweets-partN.js
  notes?: string[]; // contents of note-tweet.js: the whole text of long posts, which tweets.js cuts at 280 characters
  account?: string;
  profile?: string;
  followers?: number;
  following?: number;
}

// The words a post opens with, without the handles of a reply and the links.
const opening = (s: string) => s.replace(/^(@\w+\s+)+/, '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);

// Gives the long posts their whole text. X keeps it in a file of its own under another number, so the two
// are matched by their opening words among posts sent within a minute of each other.
function addNotes(tweets: Tweet[], notes: any[]) {
  const cut = new Map<string, Tweet[]>();
  for (const t of tweets) {
    if (t.text.length < 100) continue;
    const k = opening(t.text);
    cut.set(k, [...(cut.get(k) ?? []), t]);
  }
  for (const row of notes) {
    const n = row?.noteTweet;
    const full = String(n?.core?.text ?? '');
    const at = Date.parse(n?.createdAt);
    const apart = (t: Tweet) => Math.abs(t.t - at);
    const t = (cut.get(opening(full)) ?? []).filter((x) => apart(x) < 60_000).sort((a, b) => apart(a) - apart(b))[0];
    if (!t || full.length <= t.text.replace(/https?:\/\/\S+/g, '').trim().length) continue;
    const lead = full.startsWith('@') ? '' : (/^(@\w+\s+)+/.exec(t.text)?.[0] ?? '');
    t.text = lead + full;
    const more = (list: any, key: string) => (Array.isArray(list) ? list.map((x) => String(x?.[key] ?? '')).filter(Boolean) : []);
    t.mentions = [...new Set([...t.mentions, ...more(n.core.mentions, 'screenName')])];
    t.tags = [...new Set([...t.tags, ...more(n.core.hashtags, 'text')])];
    t.links = Math.max(t.links, more(n.core.urls, 'expandedUrl').length);
  }
}

// Whose archive it is and every post in it, of all years, newest first.
export interface Archive {
  user: XUser;
  tweets: Tweet[];
}
export function readArchive(parts: ArchiveParts): Archive {
  const acc = parts.account ? parseYtd(parts.account)[0]?.account : null;
  const prof = parts.profile ? parseYtd(parts.profile)[0]?.profile : null;
  const handle = String(acc?.username ?? '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 15) || 'you';
  const byId = new Map<string, Tweet>();
  let lifetime = 0;
  for (const file of parts.tweets) {
    for (const row of parseYtd(file)) {
      lifetime++;
      const t = mapArchiveTweet(row, handle);
      if (t && !byId.has(t.id)) byId.set(t.id, t);
    }
  }
  const tweets = [...byId.values()].sort((a, b) => b.t - a.t);
  for (const file of parts.notes ?? []) addNotes(tweets, parseYtd(file));
  const user: XUser = {
    handle,
    name: String(acc?.accountDisplayName ?? handle),
    bio: String(prof?.description?.bio ?? ''),
    avatar: '',
    followers: parts.followers ?? 0,
    following: parts.following ?? 0,
    verified: false,
    joined: acc?.createdAt ? new Date(acc.createdAt).toISOString() : '',
    lifetimePosts: lifetime,
  };
  return { user, tweets };
}

// One year of the archive, the way a report takes it.
export function yearOf(a: Archive, year: number): Dataset {
  const from = Date.UTC(year, 0, 1) - 14 * 3600_000; // a little slack for the viewer's time zone
  const to = Date.UTC(year + 1, 0, 1) + 14 * 3600_000;
  return { user: a.user, tweets: a.tweets.filter((t) => t.t >= from && t.t < to), year, fetchedAt: Date.now(), partial: false, demo: false, source: 'archive' };
}
export const datasetFromArchive = (parts: ArchiveParts, year: number): Dataset => yearOf(readArchive(parts), year);

// How many posts each year holds, the newest year first. tz: minutes to add to UTC for the viewer's time.
export function yearsIn(tweets: Tweet[], tz = 0): { year: number; posts: number }[] {
  const n = new Map<number, number>();
  for (const t of tweets) {
    const y = new Date(t.t + tz * 60_000).getUTCFullYear();
    n.set(y, (n.get(y) ?? 0) + 1);
  }
  return [...n.entries()].map(([year, posts]) => ({ year, posts })).sort((a, b) => b.year - a.year);
}
