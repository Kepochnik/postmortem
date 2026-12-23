// Turns what the collector bookmark gathered on x.com into a Dataset.
// The collector sends X's own objects almost untouched, so every guess about their shape lives
// here, where it can be fixed without asking anyone to reinstall the bookmark.

import type { Dataset, Tweet, XUser } from './types.ts';

// X serves two kinds of page. The classic one sends `legacy` objects. The new one (late 2026) sends its
// own shape, which the bookmark passes on trimmed as `relay` (posts) and `raw` (the profile).
export interface PagePayload {
  pm: 'data';
  v: number;
  year: number;
  handle: string;
  user: { id?: string; legacy?: any; core?: any; avatar?: any; verified?: boolean; pic?: string; raw?: any } | null;
  tweets: { id: string; user?: string; legacy?: any; relay?: any; views?: any; note?: string | null; rt?: boolean }[];
  partial?: boolean;
  faces?: Record<string, string>; // screen name -> profile picture, for people the posts reply to or mention
}

export const isPagePayload = (j: any): j is PagePayload => !!j && j.pm === 'data' && Array.isArray(j.tweets) && typeof j.handle === 'string';

const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const n = (v: unknown) => Number(v) || 0;

// The first screen name inside an object: a mention, or the user a post replies to, in either shape.
function nameIn(o: any, d = 0): string {
  if (!o || typeof o !== 'object' || d > 3) return '';
  if (typeof o.screen_name === 'string') return o.screen_name;
  if (typeof o.core?.screen_name === 'string') return o.core.screen_name;
  for (const v of Object.values(o)) {
    const s = nameIn(v, d + 1);
    if (s) return s;
  }
  return '';
}

// The first value under one of these names, looking level by level (the shallowest wins).
function pick(o: any, names: string[], kind: 'number' | 'string'): any {
  let level = [o];
  for (let d = 0; d < 4 && level.length; d++) {
    const next: any[] = [];
    for (const x of level) {
      if (!x || typeof x !== 'object') continue;
      for (const k of names) {
        const v = x[k];
        if (kind === 'string' ? typeof v === 'string' : typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v))) return v;
      }
      for (const v of Object.values(x)) if (v && typeof v === 'object' && !Array.isArray(v)) next.push(v);
    }
    level = next;
  }
  return undefined;
}

// Where the new page keeps the view count is not certain yet, so the likely places are all tried.
function viewsOf(r: any): number {
  for (const o of [r.views, r.counts, r.view_count_info, r]) {
    if (!o || typeof o !== 'object') continue;
    for (const k of ['count', 'view_count', 'views_count', 'views', 'impression_count']) {
      const v = n(o[k] && typeof o[k] === 'object' ? o[k].count : o[k]);
      if (v) return v;
    }
  }
  return 0;
}

// A post as the new X page sends it: text and time under `details`, numbers under `counts`, the reply
// under `reply` or `reply_to_*`, mentions and links at the top level.
function mapRelayTweet(row: PagePayload['tweets'][number], self: string): Tweet | null {
  const r = row.relay;
  const d = r.details ?? {};
  if (row.rt || r.retweeted_tweet_results?.result) return null;
  const long = r.note_tweet?.note_tweet_results?.result?.text ?? d.note_tweet?.note_tweet_results?.result?.text ?? row.note;
  const text = unescape(String(long || d.full_text || ''));
  if (/^RT @/.test(text)) return null;
  const t = Number(d.created_at_ms) || Date.parse(String(d.created_at ?? ''));
  if (!Number.isFinite(t) || t <= 0) return null;
  if (row.user && row.user.toLowerCase() !== self.toLowerCase()) return null;
  const c = r.counts ?? {};
  const to = String(r.reply?.in_reply_to_screen_name || nameIn(r.reply_to_user_results) || '') || undefined;
  const replyId = r.reply?.in_reply_to_status_id_str || r.reply_to_results?.rest_id || r.reply_to_results?.result?.rest_id;
  const reply = !!replyId && to?.toLowerCase() !== self.toLowerCase();
  const list = (...xs: any[]): any[] => xs.find(Array.isArray) ?? [];
  return {
    id: String(row.id),
    t,
    text,
    likes: n(c.favorite_count ?? c.like_count),
    reposts: n(c.retweet_count ?? c.repost_count),
    replies: n(c.reply_count),
    quotes: n(c.quote_count),
    views: viewsOf(r),
    bookmarks: n(c.bookmark_count),
    kind: reply ? 'reply' : r.quoted_tweet_results?.result || r.is_quote_status || d.is_quote_status ? 'quote' : 'post',
    to: reply ? to : undefined,
    mentions: list(r.mention_entities, d.mention_entities, r.entities?.user_mentions).map((m) => nameIn(m)).filter(Boolean),
    tags: list(d.hashtag_entities, r.hashtag_entities, r.entities?.hashtags).map((h) => String(h?.text ?? h?.tag ?? '')).filter(Boolean),
    links: list(r.url_entities, d.url_entities, r.entities?.urls).length,
  };
}

export function mapPageTweet(row: PagePayload['tweets'][number], self: string): Tweet | null {
  if (row?.relay) return mapRelayTweet(row, self);
  const x = row?.legacy;
  if (!x || row.rt) return null;
  const text = unescape(String(row.note || x.full_text || ''));
  if (/^RT @/.test(text)) return null;
  const t = Date.parse(x.created_at);
  if (!Number.isFinite(t)) return null;
  if (row.user && row.user.toLowerCase() !== self.toLowerCase()) return null;
  const e = x.entities ?? {};
  const to = x.in_reply_to_screen_name ? String(x.in_reply_to_screen_name) : undefined;
  const reply = !!x.in_reply_to_status_id_str && to?.toLowerCase() !== self.toLowerCase();
  return {
    id: String(row.id),
    t,
    text,
    likes: Number(x.favorite_count) || 0,
    reposts: Number(x.retweet_count) || 0,
    replies: Number(x.reply_count) || 0,
    quotes: Number(x.quote_count) || 0,
    views: Number(row.views?.count) || 0,
    bookmarks: Number(x.bookmark_count) || 0,
    kind: reply ? 'reply' : x.is_quote_status ? 'quote' : 'post',
    to: reply ? to : undefined,
    mentions: Array.isArray(e.user_mentions) ? e.user_mentions.map((m: any) => String(m?.screen_name ?? '')).filter(Boolean) : [],
    tags: Array.isArray(e.hashtags) ? e.hashtags.map((h: any) => String(h?.text ?? '')).filter(Boolean) : [],
    links: Array.isArray(e.urls) ? e.urls.length : 0,
    ...(e.media?.length ? { media: true } : {}),
  };
}

// A handle holds letters, digits and underscores. Anything else in its place is somebody's file made up to
// look like the bookmark's, and stays out.
const plain = (s: unknown) => String(s ?? '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 15);

export function datasetFromPage(p: PagePayload, year: number): Dataset {
  const handle = plain(p.handle) || 'you';
  const from = Date.UTC(year, 0, 1) - 14 * 3600_000;
  const to = Date.UTC(year + 1, 0, 1) + 14 * 3600_000;
  const seen = new Set<string>();
  const tweets: Tweet[] = [];
  for (const row of p.tweets) {
    const t = mapPageTweet(row, handle);
    if (!t || t.t < from || t.t >= to || seen.has(t.id)) continue;
    seen.add(t.id);
    tweets.push(t);
  }
  tweets.sort((a, b) => b.t - a.t);
  const L = p.user?.legacy ?? {};
  const C = p.user?.core ?? {};
  const R = p.user?.raw ?? {}; // the profile as the new page sends it
  const pic = String(L.profile_image_url_https || p.user?.avatar?.image_url || p.user?.pic || '');
  const joined = Number(C.created_at_ms) || Date.parse(L.created_at || C.created_at || '');
  const user: XUser = {
    handle: plain(L.screen_name || C.screen_name) || handle,
    name: String(L.name || C.name || handle),
    bio: String(L.description ?? pick(R, ['description'], 'string') ?? ''),
    avatar: /^https:\/\/[a-z0-9.-]+\.twimg\.com\//i.test(pic) ? pic.replace(/_(normal|bigger|x96|200x200)\./, '_400x400.') : '',
    followers: n(L.followers_count ?? pick(R, ['followers_count', 'followers'], 'number')),
    following: n(L.friends_count ?? pick(R, ['friends_count', 'following_count', 'following'], 'number')),
    verified: !!p.user?.verified,
    joined: Number.isFinite(joined) && joined > 0 ? new Date(joined).toISOString() : '',
    lifetimePosts: n(L.statuses_count ?? pick(R, ['statuses_count', 'tweets_count', 'posts_count'], 'number')) || tweets.length,
  };
  const faces: Record<string, string> = {};
  for (const [k, v] of Object.entries(p.faces ?? {})) {
    const h = String(k).toLowerCase();
    const u = String(v);
    if (/^[a-z0-9_]{1,15}$/.test(h) && /^https:\/\/[a-z0-9.-]+\.twimg\.com\/[^\s"'<>]+$/i.test(u)) faces[h] = facePic(u);
  }
  return { user, tweets, year, fetchedAt: Date.now(), partial: !!p.partial, demo: false, faces, source: 'bookmark' };
}

// X serves each picture in several sizes; the circle wants 200 px whichever one the page had.
export const facePic = (u: string) => u.replace(/_(normal|bigger|mini|x96|reasonably_small|200x200|400x400)\.(\w+)$/, '_200x200.$2');

// Pictures are kept only for the people the posts reply to or mention.
export function keepTalkedTo(faces: Record<string, string>, tweets: Tweet[]): Record<string, string> {
  const want = new Set<string>();
  for (const t of tweets) {
    if (t.to) want.add(t.to.toLowerCase());
    for (const m of t.mentions) want.add(m.toLowerCase());
  }
  const out: Record<string, string> = {};
  for (const [h, u] of Object.entries(faces)) if (want.has(h)) out[h] = u;
  return out;
}

// Pressing the bookmark again adds to the saved report instead of replacing it: every post from both
// runs stays, the newer counts win, and so do the newer pictures. An archive report is replaced, since
// it has no view counts to mix with.
export function addRun(prev: Dataset | null, next: Dataset): Dataset {
  const fromBookmark = (d: Dataset) => d.source === 'bookmark' || (!d.source && d.tweets.some((t) => t.views > 0));
  const same =
    !!prev && !prev.demo && fromBookmark(prev) && fromBookmark(next) && prev.year === next.year && prev.user.handle.toLowerCase() === next.user.handle.toLowerCase();
  if (!same) return { ...next, faces: keepTalkedTo(next.faces ?? {}, next.tweets) };
  const byId = new Map<string, Tweet>();
  for (const t of prev!.tweets) byId.set(t.id, t);
  for (const t of next.tweets) byId.set(t.id, t);
  const tweets = [...byId.values()].sort((a, b) => b.t - a.t);
  const user: XUser = { ...prev!.user };
  for (const [k, v] of Object.entries(next.user)) if (v) (user as any)[k] = v;
  return {
    ...next,
    user,
    tweets,
    partial: prev!.partial && next.partial,
    faces: keepTalkedTo({ ...(prev!.faces ?? {}), ...(next.faces ?? {}) }, tweets),
    ...(next.analytics ?? prev!.analytics ? { analytics: next.analytics ?? prev!.analytics } : {}),
  };
}
