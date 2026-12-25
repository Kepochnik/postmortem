// A challenge travels inside the link: the sender's headline numbers and nothing else, so the
// site needs no database and the friend's report still never leaves their browser.
//
// The link reads /c/<handle>-<the rest, packed into bytes>, about 100 characters in all. The first links held
// the same things as JSON and ran to 300, and X opened such a page but never asked for its picture. They are
// out there and still open: readChallenge reads both kinds, and the server names the short address for either.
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

function toB64url(b: number[]): string {
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s: string): Uint8Array {
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0));
}

// ---------- how a link is packed ----------
const PACKING = 1; // the first byte says which way, so that the next one can differ
const FIRST_YEAR = 2006;
// The diagnoses of fun.ts go as a number. Links already sent count on the order, so a new one is added at the
// end; one that is not here travels in words.
export const TITLES = [
  'The Lurker', 'GM Farmer', 'Reply Guy', 'One-Hit Wonder', 'Night Shift Poster', 'Ticker Evangelist', 'Prompt Whisperer', 'Caps Lock Prophet',
  'Quote Sniper', 'Link Dealer', 'Thread Architect', 'The Metronome', 'Weekend Warrior', 'Professional Asker', 'Posting Machine', 'Main Character',
  'Chronically Online', 'Timeline Regular', 'Certified Poster', 'One-Day Wonder', 'The Great Filter', 'Follower Magnet',
];
// A profile picture is <number>/<name><size>.<type> in one folder: a number for the size and the type, then
// the other two. The order of both lists is in the links as well. Any other X address travels as it is.
const FACES = 'https://pbs.twimg.com/profile_images/';
const FACE = /^([1-9]\d{0,18})\/([^/]+?)(_400x400|_normal|_bigger|_mini|_200x200|_x96|)\.(jpg|jpeg|png|webp|gif)$/;
const SIZES = ['_400x400', '_normal', '_bigger', '_mini', '_200x200', '_x96', ''];
const TYPES = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
const NO_FACE = 0;
const OTHER_FACE = 1;
const FIRST_FACE = 2;
// The most bytes a text may take, so that the link stays short whatever stands in it.
const NAME = 60;
const ADDRESS = 100;

// A changed or a missing character gives another sum, and the link is turned away.
function sum(h: string, b: ArrayLike<number>, to: number): number {
  let x = 0;
  for (const ch of h) x = (x * 31 + ch.charCodeAt(0)) & 255;
  for (let i = 0; i < to; i++) x = (x * 31 + b[i]) & 255;
  return x;
}
// As much of a text as fits, whole characters only.
function fitting(s: string, most: number): Uint8Array {
  const enc = new TextEncoder();
  const all = [...s];
  let t = enc.encode(s);
  while (t.length > most) {
    all.pop();
    t = enc.encode(all.join(''));
  }
  return t;
}

export function codeOf(c: Challenge): string {
  const b = [PACKING];
  // seven bits of the number to a byte, the eighth says that more follow
  const put = (v: number | bigint) => {
    let n = BigInt(v);
    for (; n > 127n; n >>= 7n) b.push(Number(n & 127n) | 128);
    b.push(Number(n));
  };
  const words = (s: string, most: number) => {
    const t = fitting(s, most);
    put(t.length);
    b.push(...t);
  };
  for (const v of [c.y - FIRST_YEAR, c.p, c.v, c.l, c.a * 10, c.b, c.s, c.d]) put(Math.min(Math.max(Math.round(v) || 0, 0), 1e12));
  const title = TITLES.indexOf(c.t);
  put(title + 1);
  if (title < 0) words(c.t, NAME);
  words(c.n === c.h ? '' : c.n, NAME);
  const face = c.i.startsWith(FACES) ? FACE.exec(c.i.slice(FACES.length)) : null;
  if (face && face[2].length <= ADDRESS / 2) {
    put(FIRST_FACE + SIZES.indexOf(face[3]) * TYPES.length + TYPES.indexOf(face[4]));
    put(BigInt(face[1]));
    words(face[2], ADDRESS);
  } else if (c.i && c.i.length <= ADDRESS) {
    put(OTHER_FACE);
    words(c.i, ADDRESS);
  } else put(NO_FACE);
  b.push(sum(c.h, b, b.length));
  return `${c.h}-${toB64url(b)}`;
}

// Throws on anything codeOf did not make.
function unpack(h: string, rest: string): Challenge {
  const b = fromB64url(rest);
  const end = b.length - 1; // the sum stands last
  if (b[0] !== PACKING || b[end] !== sum(h, b, end)) throw new Error('not a challenge');
  let at = 1;
  const big = () => {
    let n = 0n;
    for (let shift = 0n; shift < 70n && at < end; shift += 7n) {
      const x = b[at++];
      n |= BigInt(x & 127) << shift;
      if (x < 128) return n;
    }
    throw new Error('cut short');
  };
  const get = () => Number(big());
  const words = () => {
    const size = get();
    if (at + size > end) throw new Error('cut short');
    at += size;
    return new TextDecoder().decode(b.subarray(at - size, at));
  };
  const [y, p, v, l, a, best, s, d] = Array.from({ length: 8 }, get);
  const title = get();
  const t = title ? (TITLES[title - 1] ?? '') : words();
  const n = words() || h;
  const kind = get();
  let i = '';
  if (kind === OTHER_FACE) i = words();
  else if (kind >= FIRST_FACE) {
    const size = SIZES[Math.floor((kind - FIRST_FACE) / TYPES.length)] ?? '';
    i = `${FACES}${big()}/${words()}${size}.${TYPES[(kind - FIRST_FACE) % TYPES.length]}`;
  }
  return { h, n, y: y + FIRST_YEAR, p, v, l, a: a / 10, b: best, s, d, t, i };
}

export const challengeCode = (r: Recap): string =>
  codeOf({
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
  });

// Anything can be typed into a link, so every field is checked and bounded.
export function readChallenge(code: string): Challenge | null {
  if (!/^[A-Za-z0-9_-]{20,1200}$/.test(code)) return null;
  // The old kind is {"h":"... in base64, where no - can come among the first 16 letters.
  const short = /^([A-Za-z0-9_]{1,15})-(.+)$/.exec(code);
  let j: any;
  try {
    j = short ? unpack(short[1], short[2]) : JSON.parse(new TextDecoder().decode(fromB64url(code)));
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

// The challenge a site is set up with: the link of its own account, whole or the code alone. Anything else is
// nothing, so that a slip in the settings puts neither a stranger nor last year on the page.
export function ownChallenge(link: string, handle: string, year: number): string {
  const code = link.trim().replace(/^.*\/c\//, '').replace(/[/?#].*$/, '');
  const ch = readChallenge(code);
  return ch && ch.h.toLowerCase() === handle.toLowerCase() && ch.y === year ? code : '';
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
