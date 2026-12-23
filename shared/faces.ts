// Pictures and names of people on X, with no sign-in and nothing spent from the visitor's reading limit.
// - Pictures come from unavatar.io by handle, asked by the visitor's own browser: its JSON answer is the
//   address of the picture on X's image host. Its free plan allows 25 asks a day from one address.
// - A name comes from X's oEmbed service (publish.twitter.com), asked by our server, since X lets no
//   other page ask it from a browser: for one of the visitor's own posts it names the post's author.
// X's embed service (EMBED) gave both until December 2026, when it began to refuse any ask without a
// signature that only X's own embed script makes, and we do not forge that. The showcase reports keep
// the pictures it found before.

import type { Dataset } from './types.ts';

export const EMBED = 'https://cdn.syndication.twimg.com/tweet-result';
export const OEMBED = 'https://publish.twitter.com/oembed';
const PIC = /^https:\/\/pbs\.twimg\.com\/profile_images\/[^\s"'<>]+$/;

// The embed service wanted a token made from the post's number, the way X's own embed script makes it.
export const embedToken = (id: string) => ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');

// Whom to look up: people in the circle with no picture yet, each with up to three of the visitor's
// newest replies to them. An empty string in faces means we looked and nobody had one.
export function facesToFind(data: Dataset, people: string[]): { h: string; ids: string[] }[] {
  const out: { h: string; ids: string[] }[] = [];
  for (const raw of people) {
    const h = raw.toLowerCase();
    if (data.faces?.[h] !== undefined) continue;
    const ids = data.tweets
      .filter((t) => t.kind === 'reply' && t.to?.toLowerCase() === h && /^\d{5,20}$/.test(t.id))
      .sort((a, b) => b.t - a.t)
      .slice(0, 3)
      .map((t) => t.id);
    if (ids.length) out.push({ h, ids });
  }
  return out;
}

// From the embed service's answer about a reply: the picture of whoever wrote the post it answers, if
// that is the person we are after.
export function parentFace(j: any, h: string): string {
  const u = j?.parent?.user;
  const pic = String(u?.profile_image_url_https ?? '');
  if (!u || String(u.screen_name ?? '').toLowerCase() !== h.toLowerCase() || !PIC.test(pic)) return '';
  return pic.replace(/_(normal|bigger|mini|x96)\.(\w+)$/, '_200x200.$2');
}

// The address in unavatar.io's JSON answer, when it is a picture on X's image host ('' otherwise).
export function unavatarPic(j: any): string {
  const pic = String(j?.url ?? '');
  return PIC.test(pic) ? pic : '';
}

// The name in X's oEmbed answer about a post, when the post's author is the person we are after.
export function oembedName(j: any, h: string): string {
  const m = /^https:\/\/(?:x|twitter)\.com\/(\w{1,15})\/?$/i.exec(String(j?.author_url ?? ''));
  if (!m || m[1].toLowerCase() !== h.toLowerCase()) return '';
  return String(j?.author_name ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
}
