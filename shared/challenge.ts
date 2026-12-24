// A challenge travels inside the link: the sender's headline numbers and nothing else, so the
// site needs no database and the friend's report still never leaves their browser.
import type { Fighter, Recap } from './types.ts';

export interface Challenge {
  h: string; // handle
  n: string; // display name
  y: number; // year
  p: number; // posts
  v: number; // views
  l: number; // likes
  a: number; // likes per post
  b: number; // likes on the best post
  s: number; // longest streak
  d: number; // active days
  t: string; // diagnosis
  i: string; // profile picture, an X image address or empty
}

const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const PIC = /^https:\/\/[a-z0-9.-]+\.twimg\.com\/[^\s"'<>]+$/i;

function toB64url(s: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

export function challengeCode(r: Recap): string {
  const c: Challenge = {
    h: r.user.handle,
    n: r.user.name.slice(0, 40),
    y: r.year,
    p: r.posts,
    v: r.views,
    l: r.likes,
    a: Math.round(r.avgLikes * 10) / 10,
    b: r.top[0]?.likes ?? 0,
    s: r.streak,
    d: r.activeDays,
    t: (r.ai?.nickname || r.archetype.name).slice(0, 40),
    i: PIC.test(r.user.avatar) ? r.user.avatar : '',
  };
  return toB64url(JSON.stringify(c));
}

// Anything can be typed into a link, so every field is checked and bounded.
export function readChallenge(code: string): Challenge | null {
  if (!/^[A-Za-z0-9_-]{20,1200}$/.test(code)) return null;
  let j: any;
  try {
    j = JSON.parse(fromB64url(code));
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object' || !HANDLE.test(String(j.h))) return null;
  const n = (v: unknown) => {
    const x = Number(v);
    return Number.isFinite(x) && x >= 0 ? Math.min(x, 1e12) : 0;
  };
  const y = Math.round(n(j.y));
  if (y < 2006 || y > 2100) return null;
  const str = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, '').slice(0, max);
  return {
    h: String(j.h),
    n: str(j.n, 40) || String(j.h),
    y,
    p: Math.round(n(j.p)),
    v: Math.round(n(j.v)),
    l: Math.round(n(j.l)),
    a: n(j.a),
    b: Math.round(n(j.b)),
    s: Math.round(n(j.s)),
    d: Math.round(n(j.d)),
    t: str(j.t, 40),
    i: PIC.test(String(j.i ?? '')) ? String(j.i) : '',
  };
}

// The challenges in a text someone pasted: the codes in links to this site, and X's own short links, which
// may lead to one.
export function codesIn(text: string): { codes: string[]; short: string[] } {
  const codes = [...text.matchAll(/\/c\/([A-Za-z0-9_-]{20,1200})/g)].map((m) => m[1]).filter((c) => readChallenge(c));
  const short = text.match(/https?:\/\/t\.co\/[A-Za-z0-9]{1,20}/g) ?? [];
  return { codes: [...new Set(codes)].slice(0, 60), short: [...new Set(short)].slice(0, 60) };
}

export const fighterOf = (c: Challenge): Fighter => ({
  year: c.y,
  user: { handle: c.h, name: c.n },
  posts: c.p,
  views: c.v,
  likes: c.l,
  avgLikes: c.a,
  top: [{ likes: c.b }],
  streak: c.s,
  activeDays: c.d,
});
