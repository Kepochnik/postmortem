// Postmortem server: static site + JSON API as one request handler. server/index.ts runs it as a plain
// Node server (a VPS, Docker, any Node host); server/vercel.ts runs it as a Vercel function, where the
// static files and the showcase answers are served by Vercel itself (scripts/build-vercel.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AiTake, Dataset, SiteConfig } from '../shared/types.ts';
import { type Challenge, codeOf, codesIn, ownChallenge, readChallenge } from '../shared/challenge.ts';
import { EMBED, OEMBED, embedToken, facesToFind, oembedName, parentFace } from '../shared/faces.ts';
import { type PublicPost, T_CO, postFromOembed, withLinks } from '../shared/post.ts';
import { TOOLS, toolOf, toolTitle } from '../shared/tools.ts';
import { buildRecap, num } from '../shared/stats.ts';
import { demoDataset } from '../shared/demo.ts';
import { reminderIcs } from '../shared/remind.ts';
import { type Picture, pictureAt } from './picture.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
// In the Vercel bundle the data and the page template sit next to the function file.
const bundled = process.env.POSTMORTEM_BUNDLE === '1';
const root = bundled ? here : path.join(here, '..');
const env = process.env;
const now = new Date();
export const cfg = {
  port: Number(env.PORT) || 8790,
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
  // In January people still want last year's report.
  year: Number(env.YEAR) || (now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear()),
  ai: !!(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) && env.AI !== '0',
  aiModel: env.AI_MODEL || 'claude-opus-5-5',
  promo: (env.PROMO_HANDLE || 'kepochnik').replace(/^@/, ''),
  // That account's challenge link: with it the page of the battles offers a battle against it.
  challenge: env.PROMO_CHALLENGE || '',
  // Where the code can be read, linked from the site ('none' for no link).
  repo: env.REPO_URL || 'https://github.com/Kepochnik/postmortem',
  dataDir: path.resolve(env.DATA_DIR || path.join(root, 'data')),
  webDist: path.resolve(env.WEB_DIST || path.join(root, bundled ? 'web' : 'web/dist')),
  // Reports kept on the server (the showcase) are told in their owner's time, minutes east of UTC.
  showcaseTz: Number(env.SHOWCASE_TZ ?? 120) || 0,
  trustProxy: env.TRUST_PROXY === '1' || !!env.VERCEL,
  newPerHour: Number(env.NEW_PER_HOUR) || 6,
  parallel: Number(env.PARALLEL) || 3,
  xClientId: env.X_CLIENT_ID || '',
  xClientSecret: env.X_CLIENT_SECRET || '',
};
const wallets = (
  [
    ['EVM', env.WALLET_EVM],
    ['Solana', env.WALLET_SOL],
    ['Bitcoin', env.WALLET_BTC],
    ['TON', env.WALLET_TON],
  ] as const
)
  .filter((w) => w[1])
  .map(([chain, address]) => ({ chain, address: address!.trim() }));
// The site reads nothing from X by itself: visitors bring their own posts (archive or the collector
// bookmark) and those stay in their browser. DEMO=1 serves made-up accounts for layout checks.
export const demo = env.DEMO === '1';
const HANDLE = /^[A-Za-z0-9_]{1,15}$/;

// Sent with every answer. The last one tells the browser what may happen on a page: only this site's own
// script runs, so code hidden in a post or in a file someone was given stays text, and the page can ask
// nobody but this site and unavatar.io. The pictures of people come from X's image hosts.
// (scripts/verify-live.ts checks that the live site sends the same.)
export const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https://*.twimg.com",
    "connect-src 'self' https://unavatar.io",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
};

// ---------- cache ----------
interface Entry {
  data: Dataset;
  ai: AiTake | null;
}
const mem = new Map<string, Entry>();
const cacheFile = (h: string) => path.join(cfg.dataDir, 'cache', `${h}-${cfg.year}.json`);

async function loadEntry(h: string): Promise<Entry | null> {
  const hit = mem.get(h);
  if (hit) return hit;
  if (demo) return null;
  try {
    const e = JSON.parse(await readFile(cacheFile(h), 'utf8')) as Entry;
    if (!e.data.demo) {
      remember(h, e);
      return e;
    }
  } catch {}
  return null;
}
function remember(h: string, e: Entry) {
  mem.delete(h);
  mem.set(h, e);
  while (mem.size > 300) mem.delete(mem.keys().next().value!);
}
async function saveEntry(h: string, e: Entry) {
  remember(h, e);
  if (e.data.demo) return;
  await mkdir(path.dirname(cacheFile(h)), { recursive: true });
  const tmp = cacheFile(h) + '.tmp';
  await writeFile(tmp, JSON.stringify(e));
  await rename(tmp, cacheFile(h));
}

// ---------- the wall: every opened file, newest first ----------
interface WallItem {
  handle: string;
  name: string;
  title: string;
  posts: number;
  at: number;
}
let wall: WallItem[] = [];
let opened = 0;
const wallFile = () => path.join(cfg.dataDir, 'wall.json');
async function loadWall() {
  if (demo) {
    // Demo mode shows what the wall looks like with a few well-known handles.
    for (const h of ['levelsio', 'naval', 'paulg', 'karpathy', 'sama', 'balajis', 'pmarca', 'elonmusk']) {
      const data = demoDataset(h, cfg.year);
      data.user.avatar = `https://unavatar.io/x/${h}?fallback=false`;
      remember(h, { data, ai: null });
      noteWall(data, null);
    }
    return;
  }
  try {
    const j = JSON.parse(await readFile(wallFile(), 'utf8'));
    wall = j.wall ?? [];
    opened = j.opened ?? wall.length;
  } catch {}
}
function noteWall(data: Dataset, ai: AiTake | null) {
  const r = buildRecap(data, 0, ai);
  const h = data.user.handle.toLowerCase();
  if (!wall.some((w) => w.handle.toLowerCase() === h)) opened++;
  wall = [{ handle: data.user.handle, name: data.user.name, title: ai?.nickname || r.archetype.name, posts: r.posts, at: Date.now() }, ...wall.filter((w) => w.handle.toLowerCase() !== h)].slice(0, 60);
  if (!demo) void mkdir(cfg.dataDir, { recursive: true }).then(() => writeFile(wallFile(), JSON.stringify({ wall, opened }))).catch(() => {});
}

let started: Promise<void> | null = null;
export const init = () => (started ??= loadWall());

// ---------- jobs ----------
interface Job {
  got: number;
  queued: boolean;
  error?: { code: string; message: string };
  at: number;
}
const jobs = new Map<string, Job>();
let running = 0;
const waiting: (() => void)[] = [];

async function slot<T>(job: Job, fn: () => Promise<T>): Promise<T> {
  if (running >= cfg.parallel) {
    job.queued = true;
    await new Promise<void>((r) => waiting.push(r));
    job.queued = false;
  }
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

function startJob(h: string) {
  const job: Job = { got: 0, queued: false, at: Date.now() };
  jobs.set(h, job);
  void slot(job, async () => {
    let data: Dataset;
    if (demo) {
      data = demoDataset(h, cfg.year);
      // Demo numbers are made up, but the face can be real: it makes the cards honest to look at.
      if (!data.user.avatar) data.user.avatar = `https://unavatar.io/x/${h}?fallback=false`;
      // A short fake wait so the loading screen can be seen and tested.
      for (let i = 1; i <= 6; i++) {
        await new Promise((r) => setTimeout(r, 350));
        job.got = Math.round((data.tweets.length * i) / 6);
      }
    } else throw new Error('no source');
    const ai = cfg.ai ? await (await import('./ai.ts')).aiTake(data, buildRecap(data), cfg.aiModel) : null;
    await saveEntry(h, { data, ai });
    noteWall(data, ai);
    jobs.delete(h);
  }).catch((e) => {
    console.error(`[job ${h}]`, e);
    job.error = { code: 'internal', message: 'Something broke on our side, so try again' };
    job.at = Date.now();
  });
  return job;
}

// ---------- rate limits ----------
const starts = new Map<string, number[]>();
function allow(ip: string): boolean {
  if (demo) return true;
  return within(starts, ip, cfg.newPerHour);
}
// At most `max` asks an hour from one address.
function within(book: Map<string, number[]>, ip: string, max: number): boolean {
  const hourAgo = Date.now() - 3_600_000;
  const list = (book.get(ip) ?? []).filter((t) => t > hourAgo);
  if (list.length >= max) return false;
  list.push(Date.now());
  if (book.size > 10_000) book.clear();
  book.set(ip, list);
  return true;
}
setInterval(() => {
  const hourAgo = Date.now() - 3_600_000;
  for (const book of [starts, faceAsks, nameAsks, imageAsks, postAsks, linkAsks]) for (const [ip, list] of book) if (!list.some((t) => t > hourAgo)) book.delete(ip);
  for (const [h, j] of jobs) if (j.error && Date.now() - j.at > 60_000) jobs.delete(h);
  for (const [s, v] of oauth) if (Date.now() - v.at > 600_000) oauth.delete(s);
}, 60_000).unref();

// ---------- http helpers ----------
const ipOf = (req: IncomingMessage) =>
  (cfg.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || 'unknown';

// The address the visitor reached us at, for links that must be absolute (link previews).
function originOf(req: IncomingMessage): string {
  if (cfg.publicUrl) return cfg.publicUrl;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || 'http';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  return `${proto}://${host}`;
}
const hostOf = (origin: string) => (URL.canParse(origin) ? new URL(origin).host : origin);

// Every answer names its length, as a plain file from the CDN does, so that whoever makes link previews gets
// a challenge's page and picture the same way as those of the home page.
function send(res: ServerResponse, code: number, headers: Record<string, string>, body: string | Uint8Array) {
  const bytes = typeof body === 'string' ? Buffer.from(body) : body;
  res.writeHead(code, { ...headers, 'content-length': String(bytes.byteLength) });
  res.end(bytes);
}
const json = (res: ServerResponse, code: number, body: unknown, cache = 'no-store') =>
  send(res, code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache }, JSON.stringify(body));
const text = (res: ServerResponse, code: number, body: string) => send(res, code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }, body);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// Fills the page's placeholders: the site address for link previews and the promoted account.
export const fillPage = (html: string, origin: string) => html.replaceAll('__ORIGIN__', esc(origin)).replaceAll('__PROMO__', esc(cfg.promo));

// The page with a title, a description, an address and a picture of its own, for link previews.
interface Head {
  title?: string;
  about?: string;
  url?: string;
  picture?: string;
}
function withHead(html: string, h: Head): string {
  // (the new text goes in through a function, so a name with a $ in it stays as it is)
  const put = (re: RegExp, v: string | undefined) => v && (html = html.replace(re, (_, open: string) => open + esc(v)));
  put(/(<title>)[^<]*/, h.title);
  put(/((?:name|property)="(?:og|twitter):title" content=")[^"]*/g, h.title);
  put(/((?:name|property)="(?:og:|twitter:)?description" content=")[^"]*/g, h.about);
  put(/(property="og:url" content=")[^"]*/, h.url);
  put(/((?:property|name)="(?:og|twitter):image" content=")[^"]*/g, h.picture);
  return html;
}
// The home page has other addresses too. X keeps the picture it took from an address for about a week, so after a
// change of look a link to the site can go out under one X has not met. (/2026/x stands in a post and has to stay.)
export const homes = [`${cfg.year}`, `${cfg.year}/x`];
export const homePage = (html: string, origin: string, at: string) => withHead(html, { url: `${origin}/${at}` });
export const toolPage = (html: string, origin: string, id?: string) => {
  const t = toolOf(id);
  return withHead(html, { title: toolTitle(t), about: t.about, url: `${origin}/tools/${t.id}`, picture: `${origin}/og/tools/${t.id}.png` });
};
export const battlePage = (html: string, origin: string) =>
  withHead(html, {
    title: `Whose ${cfg.year} on X was bigger? · Postmortem`,
    about: 'Make your year on X, send a friend the link and go seven rounds. Followers do not count, so a small account can take a big one.',
    url: `${origin}/battle`,
    picture: `${origin}/og/battle.png`,
  });
// `tail` is what the link was asked for with, like ?2: X keeps what it made of an address, so a link that got
// no preview can go out once more with a tail, and its page may not send X back to the address without one.
export const challengePage = (html: string, origin: string, ch: Challenge, tail = '') =>
  withHead(html, {
    title: `Can you beat @${ch.h}? · Postmortem ${ch.y}`,
    about: `${ch.n} posted ${num(ch.p)} times in ${ch.y}${ch.t ? ` and was diagnosed as ${ch.t}` : ''}. Make your own report and the two of you go seven rounds.`,
    url: `${origin}/c/${codeOf(ch)}${tail}`,
    picture: `${origin}/og/c/${codeOf(ch)}.png`,
  });

async function page(req: IncomingMessage, res: ServerResponse, pathname: string, tail: string) {
  let html: string;
  try {
    html = await readFile(path.join(cfg.webDist, 'index.html'), 'utf8');
  } catch {
    return text(res, 503, 'The site is not built yet. Run: npm run build');
  }
  const origin = originOf(req);
  html = fillPage(html, origin);
  const parts = pathname.split('/').filter(Boolean).map((p) => p.replace(/^@/, ''));
  const ch = parts[0] === 'c' && parts.length === 2 ? readChallenge(parts[1]) : null;
  if (parts[0] === 'tools') html = toolPage(html, origin, parts[1]);
  else if (parts[0] === 'battle') html = battlePage(html, origin);
  else if (ch) html = challengePage(html, origin, ch, tail);
  else if (homes.includes(parts.join('/'))) html = homePage(html, origin, parts.join('/'));
  else if (parts[0] === 'vs' && HANDLE.test(parts[1] ?? '') && HANDLE.test(parts[2] ?? '')) html = withHead(html, { title: `@${parts[1]} vs @${parts[2]} · Postmortem ${cfg.year}` });
  else if (parts.length === 1 && parts[0] !== 'me' && HANDLE.test(parts[0])) html = withHead(html, { title: `@${parts[0]} · Postmortem ${cfg.year}` });
  // A challenge's page is the same for everyone, and the CDN drops its copies on every deploy: whoever comes
  // second, X included, is answered at once.
  send(res, 200, { 'content-type': MIME['.html'], 'cache-control': ch ? 'public, max-age=0, s-maxage=86400, must-revalidate' : 'no-cache' }, html);
}
// Files from the built site. A missing file is a 404, not the page: browsers ask for odd files.
async function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<boolean> {
  if (!path.extname(pathname) || pathname === '/index.html') return false; // the page goes through page() for its placeholders
  const file = path.join(cfg.webDist, path.normalize(pathname));
  if (!file.startsWith(cfg.webDist + path.sep)) return false;
  const s = await stat(file).catch(() => null);
  const found = s?.isFile() ? { type: MIME[path.extname(file)] ?? 'application/octet-stream', body: await readFile(file) } : await madeFile(pathname, originOf(req));
  if (!found) {
    text(res, 404, 'Not found');
    return true;
  }
  send(res, 200, { 'content-type': found.type, 'cache-control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600' }, found.body);
  return true;
}

// Files the Vercel build writes into the site (scripts/build-vercel.ts), made on the fly when the site
// runs as a plain server.
// (Kept by address as well: without PUBLIC_URL the address is the one a request names, and one visitor's
// must not end up in the bookmark another one reads.)
const made = new Map<string, { type: string; body: Buffer | string }>();
async function madeFile(pathname: string, origin: string): Promise<{ type: string; body: Buffer | string } | null> {
  const key = `${origin} ${pathname}`;
  const hit = made.get(key);
  if (hit) return hit;
  let out: { type: string; body: Buffer | string } | null = null;
  const tool = TOOLS.find((t) => pathname === `/og/tools/${t.id}.png`);
  if (tool) out = { type: MIME['.png'], body: await (await import('./og.ts')).toolCard(tool, cfg.year, hostOf(origin)) };
  else if (pathname === '/og/home.png' || pathname === '/og.png') out = { type: MIME['.png'], body: await (await import('./og.ts')).siteCard(cfg.year) };
  else if (pathname === '/og/battle.png') out = { type: MIME['.png'], body: await (await import('./og.ts')).battleCard(cfg.year) };
  else if (pathname === '/apple-touch-icon.png') out = { type: MIME['.png'], body: await (await import('./og.ts')).touchIcon() };
  else if (pathname === '/bookmark.js') out = { type: MIME['.txt'], body: await bookmarkSource(origin) };
  else if (pathname === '/robots.txt') out = { type: MIME['.txt'], body: robots() };
  if (!out?.body.length) return null;
  if (made.size > 100) made.delete(made.keys().next().value!);
  made.set(key, out);
  return out;
}

// The bookmark's code as people can read it: the same file that goes into the bookmark, with the
// site address filled in.
export async function bookmarkSource(origin: string): Promise<string> {
  const src = await readFile(path.join(root, bundled ? 'bookmark.js' : 'web/src/collector.js'), 'utf8').catch(() => '');
  return src.replace('__SITE__', origin).replace('__YEAR__', String(cfg.year));
}
// Link-preview robots (X's included) must be able to fetch /og/, so only the API is closed.
export const robots = () => `User-agent: *\nAllow: /\nDisallow: /api/\n`;

// ---------- avatar proxy (keeps the canvas exportable) ----------
const avatars = new Map<string, Picture>();
const SHOWN = /(\.twimg\.com|^unavatar\.io)$/; // the made-up accounts of DEMO=1 take theirs from unavatar.io
export async function avatarOf(h: string): Promise<Picture | null> {
  const e = await loadEntry(h);
  const url = e?.data.user.avatar;
  if (!url) return null;
  const hit = avatars.get(url);
  if (hit) return hit;
  const pic = await pictureAt(url, SHOWN);
  if (!pic) return null;
  if (avatars.size > 300) avatars.delete(avatars.keys().next().value!);
  avatars.set(url, pic);
  return pic;
}
async function avatar(res: ServerResponse, h: string) {
  const a = await avatarOf(h);
  if (!a) return json(res, 404, { error: 'no avatar' });
  send(res, 200, { 'content-type': a.type, 'cache-control': 'public, max-age=86400' }, a.body);
}

// A profile picture by address, for reports built in the visitor's browser. X image hosts only.
const imageAsks = new Map<string, number[]>();
async function image(req: IncomingMessage, res: ServerResponse, address: string) {
  if (!within(imageAsks, ipOf(req), 120)) return json(res, 429, { error: 'limit' });
  const pic = await pictureAt(address);
  if (!pic) return json(res, 404, { error: 'no image' });
  send(res, 200, { 'content-type': pic.type, 'cache-control': 'public, max-age=86400' }, pic.body);
}

// ---------- pictures for the circle ----------
// The browser sends one person's handle and up to three numbers of the visitor's replies to them; we ask
// X's public embed service for those posts, which come with the post replied to and its author's picture.
// X lets only its own pages ask that service from a browser, hence this stop. Nothing else is sent,
// and a picture once found is kept for everyone for three days. Since December 2026 the service refuses
// asks without a signature only X's own script makes, so browsers now find pictures on unavatar.io (see
// shared/faces.ts); this stays for the showcase and in case X opens the service again.
const faceCache = new Map<string, { pic: string; at: number }>();
const faceAsks = new Map<string, number[]>();
async function face(req: IncomingMessage, res: ServerResponse, url: URL) {
  const h = (url.searchParams.get('h') || '').toLowerCase();
  const ids = (url.searchParams.get('id') || '').split(',').filter((x) => /^\d{5,20}$/.test(x)).slice(0, 3);
  if (!HANDLE.test(h) || !ids.length) return json(res, 400, { error: 'bad request' });
  const hit = faceCache.get(h);
  if (hit && Date.now() - hit.at < 3 * 86_400_000) return json(res, 200, { pic: hit.pic });
  if (!within(faceAsks, ipOf(req), 60)) return json(res, 429, { error: 'limit' });
  const pic = await askFace(h, ids);
  if (!pic) return json(res, pic === null ? 502 : 404, { error: pic === null ? 'x did not answer' : 'no picture' });
  if (faceCache.size > 5000) faceCache.delete(faceCache.keys().next().value!);
  faceCache.set(h, { pic, at: Date.now() });
  json(res, 200, { pic });
}

// The picture of `h` from up to three replies to them: false when X has none, null when X did not answer
// properly (so "no picture" is not certain).
async function askFace(h: string, ids: string[]): Promise<string | false | null> {
  let unsure = false;
  for (const id of ids) {
    const r = await fetch(`${EMBED}?id=${id}&lang=en&token=${embedToken(id)}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    // 403 is the refusal without X's signature: it says nothing about the picture
    if (!r || r.status === 403 || r.status === 429 || r.status >= 500) {
      unsure = true;
      continue;
    }
    const pic = parentFace(r.ok ? await r.json().catch(() => null) : null, h);
    if (pic) return pic;
  }
  return unsure ? null : false;
}

// ---------- the visitor's own name, for a report made from X Analytics files ----------
// Those files carry no name. The browser sends the handle and up to three numbers of the visitor's own
// posts; X's oEmbed service names each post's author, and the name is taken only when that author is
// the handle sent. X lets no other page ask that service from a browser, hence this stop. A name once
// found is kept for three days.
const nameCache = new Map<string, { name: string; at: number }>();
const nameAsks = new Map<string, number[]>();
async function ownName(req: IncomingMessage, res: ServerResponse, url: URL) {
  const h = (url.searchParams.get('h') || '').toLowerCase();
  const ids = (url.searchParams.get('id') || '').split(',').filter((x) => /^\d{5,20}$/.test(x)).slice(0, 3);
  if (!HANDLE.test(h) || !ids.length) return json(res, 400, { error: 'bad request' });
  const hit = nameCache.get(h);
  if (hit && Date.now() - hit.at < 3 * 86_400_000) return json(res, 200, { name: hit.name });
  if (!within(nameAsks, ipOf(req), 30)) return json(res, 429, { error: 'limit' });
  let unsure = false;
  for (const id of ids) {
    const post = `https://x.com/${h}/status/${id}`;
    const r = await fetch(`${OEMBED}?url=${encodeURIComponent(post)}&omit_script=1&dnt=1`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!r || r.status === 429 || r.status >= 500) {
      unsure = true;
      continue;
    }
    const name = oembedName(r.ok ? await r.json().catch(() => null) : null, h);
    if (!name) continue;
    if (nameCache.size > 5000) nameCache.delete(nameCache.keys().next().value!);
    nameCache.set(h, { name, at: Date.now() });
    return json(res, 200, { name });
  }
  json(res, unsure ? 502 : 404, { error: unsure ? 'x did not answer' : 'no name' });
}

// ---------- a public post by its number, for "Post to picture" ----------
// The browser sends the number out of the link that was pasted. X's oEmbed service gives the text, the
// author and the day, and t.co says where the links in the text lead. A post is kept for an hour here and
// for a day by Vercel's CDN, so a post that many people paste is asked for once.
const postCache = new Map<string, { post: PublicPost; at: number }>();
const postAsks = new Map<string, number[]>();
async function publicPost(req: IncomingMessage, res: ServerResponse, url: URL) {
  const id = url.searchParams.get('id') || '';
  if (!/^\d{1,20}$/.test(id)) return json(res, 400, { error: 'bad request' });
  const hit = postCache.get(id);
  let post = hit && Date.now() - hit.at < 3_600_000 ? hit.post : null;
  if (!post) {
    if (!within(postAsks, ipOf(req), 60)) return json(res, 429, { error: 'limit' });
    const ask = `${OEMBED}?url=${encodeURIComponent('https://twitter.com/i/status/' + id)}&omit_script=1&dnt=1&hide_thread=1`;
    const r = await fetch(ask, { signal: AbortSignal.timeout(8000) }).catch(() => null);
    // 404: no such post, 403: its account is private
    if (r && (r.status === 404 || r.status === 403)) return json(res, 404, { error: 'no post' });
    const got = r?.ok ? postFromOembed(await r.json().catch(() => null), id) : null;
    if (!got) return json(res, 502, { error: 'x did not answer' });
    const to: Record<string, string> = {};
    await Promise.all(
      [...new Set(got.text.match(T_CO) ?? [])].slice(0, 5).map(async (link) => {
        const at = await fetch(link, { redirect: 'manual', signal: AbortSignal.timeout(4000) }).catch(() => null);
        const where = at?.headers.get('location') ?? '';
        if (/^https?:\/\//i.test(where)) to[link] = where;
      }),
    );
    post = withLinks(got, to);
    if (postCache.size > 2000) postCache.delete(postCache.keys().next().value!);
    postCache.set(id, { post, at: Date.now() });
  }
  json(res, 200, post, 'public, max-age=3600, s-maxage=86400');
}

// ---------- where one of X's short links leads, for the table of the battles ----------
// In a post X turns every link into a t.co one, and that is what people copy out of replies. The browser
// sends such a link, t.co says where it leads, and the answer is the challenge in that address, if there is
// one: any other address is not told, so this cannot be used to look links up.
const linkAsks = new Map<string, number[]>();
async function shortLink(req: IncomingMessage, res: ServerResponse, url: URL) {
  const u = url.searchParams.get('u') || '';
  if (!/^https?:\/\/t\.co\/[A-Za-z0-9]{1,20}$/.test(u)) return json(res, 400, { error: 'bad request' });
  if (!within(linkAsks, ipOf(req), 180)) return json(res, 429, { error: 'limit' });
  const r = await fetch(u.replace(/^http:/, 'https:'), { redirect: 'manual', signal: AbortSignal.timeout(5000) }).catch(() => null);
  const code = codesIn(r?.headers.get('location') ?? '').codes[0];
  if (!code) return json(res, r ? 404 : 502, { error: r ? 'no challenge' : 'x did not answer' });
  json(res, 200, { code }, 'public, max-age=86400, s-maxage=604800');
}

// The showcase reports were kept before the circle had pictures. Their circles get them here, the way a
// visitor's own report does in the browser, and they are saved with the report, so each is looked up once.
// Run by the Vercel build and by the plain server at start; returns how many pictures it found.
export async function showcaseFaces(): Promise<number> {
  let found = 0;
  for (const h of showcase()) {
    const e = await loadEntry(h);
    if (!e || e.data.demo) continue;
    const todo = facesToFind(e.data, buildRecap(e.data, cfg.showcaseTz, e.ai).people.slice(0, 11).map((p) => p.handle));
    if (!todo.length) continue;
    const faces: Record<string, string> = { ...e.data.faces };
    for (let i = 0; i < todo.length; i += 3)
      await Promise.all(
        todo.slice(i, i + 3).map(async ({ h: who, ids }) => {
          const got = await askFace(who, ids);
          if (got === null) return; // ask again next time
          faces[who] = got || '';
          if (got) found++;
        }),
      );
    await saveEntry(h, { ...e, data: { ...e.data, faces } });
  }
  return found;
}

// ---------- link pictures for challenges ----------
const ogCache = new Map<string, Buffer>();
async function challengePicture(res: ServerResponse, code: string) {
  const ch = readChallenge(code);
  if (!ch) return text(res, 404, 'Not found');
  let png = ogCache.get(code);
  if (!png) {
    png = await (await import('./og.ts')).challengeCard(ch);
    if (ogCache.size > 300) ogCache.delete(ogCache.keys().next().value!);
    ogCache.set(code, png);
  }
  // The code is the content, so the picture never changes: let browsers and the CDN keep it.
  send(res, 200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400, s-maxage=31536000, immutable' }, png);
}

// ---------- sign in with X (optional, only finds the visitor's own handle) ----------
const oauth = new Map<string, { verifier: string; at: number }>();
const b64 = (b: Buffer) => b.toString('base64url');
const redirectUri = (req: IncomingMessage) => `${originOf(req)}/auth/x/callback`;

function xLogin(req: IncomingMessage, res: ServerResponse) {
  const state = b64(randomBytes(16));
  const verifier = b64(randomBytes(32));
  oauth.set(state, { verifier, at: Date.now() });
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.xClientId,
    redirect_uri: redirectUri(req),
    scope: 'users.read tweet.read',
    state,
    code_challenge: b64(createHash('sha256').update(verifier).digest()),
    code_challenge_method: 'S256',
  });
  res.writeHead(302, { location: `https://x.com/i/oauth2/authorize?${q}` });
  res.end();
}

async function xCallback(req: IncomingMessage, res: ServerResponse, url: URL) {
  const pending = oauth.get(url.searchParams.get('state') || '');
  const code = url.searchParams.get('code');
  const fail = () => {
    res.writeHead(302, { location: '/?login=failed' });
    res.end();
  };
  if (!pending || !code) return fail();
  oauth.delete(url.searchParams.get('state')!);
  try {
    const tok = await fetch('https://api.x.com/2/oauth2/token', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: 'Basic ' + Buffer.from(`${cfg.xClientId}:${cfg.xClientSecret}`).toString('base64'),
      },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(req), code_verifier: pending.verifier, client_id: cfg.xClientId }),
    }).then((r) => r.json() as Promise<any>);
    const me = await fetch('https://api.x.com/2/users/me', { headers: { authorization: `Bearer ${tok.access_token}` } }).then((r) => r.json() as Promise<any>);
    const h = String(me?.data?.username || '');
    if (!HANDLE.test(h)) return fail();
    res.writeHead(302, { location: `/${h}` });
    res.end();
  } catch {
    fail();
  }
}

// ---------- answers the Vercel build also writes out as files ----------
export function configBody(): SiteConfig {
  const host = URL.canParse(cfg.publicUrl) ? new URL(cfg.publicUrl).host : '';
  return { year: cfg.year, promo: cfg.promo, challenge: ownChallenge(cfg.challenge, cfg.promo, cfg.year), repo: cfg.repo, host, demo, xLogin: !!(cfg.xClientId && cfg.xClientSecret), wallets };
}
export const wallBody = () => ({ opened, wall: wall.slice(0, 24) });

// The report for a handle the server keeps (the showcase), or null.
export async function recapBody(raw: string, tz: number): Promise<unknown> {
  const h = raw.toLowerCase();
  const entry = await loadEntry(h);
  if (!entry) return null;
  if (entry.data.tweets.length === 0) return { status: 'error', code: 'empty', message: `@${entry.data.user.handle} did not post anything in ${cfg.year}, which is a clean bill of health` };
  // A real account is told in its owner's time; made-up ones in the visitor's.
  return { status: 'ready', recap: buildRecap(entry.data, entry.data.demo ? tz : cfg.showcaseTz, entry.ai) };
}
export const showcase = () => wall.map((w) => w.handle.toLowerCase()).filter((h) => HANDLE.test(h));

// ---------- "Remind me tomorrow": the calendar file for Apple and Outlook ----------
// The page works out when (shared/remind.ts); only that time comes here. Safari on a phone opens a
// text/calendar answer as "Add to Calendar", which a file made in the page cannot do.
function remindFile(req: IncomingMessage, res: ServerResponse, url: URL) {
  const at = Number(url.searchParams.get('at'));
  const now = Date.now();
  if (!Number.isFinite(at) || at < now - 3_600_000 || at > now + 8 * 86_400_000) return text(res, 400, 'Bad time');
  const origin = originOf(req);
  const body = reminderIcs({ at: Math.round(at / 60_000) * 60_000, now, site: `${origin}/#archive`, uid: `${randomBytes(9).toString('hex')}@${hostOf(origin)}` });
  send(res, 200, { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="postmortem-reminder.ics"', 'cache-control': 'no-store' }, body);
}

// ---------- routes ----------
async function recap(req: IncomingMessage, res: ServerResponse, raw: string, url: URL) {
  if (!HANDLE.test(raw)) return json(res, 400, { status: 'error', code: 'handle', message: 'That does not look like an X handle' });
  const h = raw.toLowerCase();
  const tz = Math.max(-840, Math.min(840, Number(url.searchParams.get('tz')) || 0));
  const body = await recapBody(h, tz);
  if (body) return json(res, 200, body);
  if (!demo) return json(res, 200, { status: 'error', code: 'unknown', message: 'That report was never opened here, but you can make your own for free' });
  let job = jobs.get(h);
  if (job?.error) {
    jobs.delete(h);
    return json(res, 200, { status: 'error', ...job.error });
  }
  if (!job) {
    if (!allow(ipOf(req))) return json(res, 429, { status: 'error', code: 'limit', message: 'Too many new accounts from you this hour, so come back a bit later' });
    job = startJob(h);
  }
  json(res, 200, { status: 'loading', got: job.got, queued: job.queued });
}

export async function handle(req: IncomingMessage, res: ServerResponse) {
  try {
    await init();
    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    const url = new URL(req.url || '/', 'http://x');
    let p: string;
    try {
      p = decodeURIComponent(url.pathname);
    } catch {
      return text(res, 400, 'Bad address');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' });
    if (p === '/api/config') return json(res, 200, configBody());
    let m = p.match(/^\/api\/recap\/@?([^/]+)$/);
    if (m) return await recap(req, res, m[1], url);
    if (p === '/api/wall') return json(res, 200, wallBody());
    m = p.match(/^\/api\/avatar\/([A-Za-z0-9_]{1,15})$/);
    if (m) return await avatar(res, m[1].toLowerCase());
    if (p === '/api/img') return await image(req, res, url.searchParams.get('u') || '');
    if (p === '/api/face') return await face(req, res, url);
    if (p === '/api/name') return await ownName(req, res, url);
    if (p === '/api/post') return await publicPost(req, res, url);
    if (p === '/api/link') return await shortLink(req, res, url);
    if (p === '/api/remind.ics') return remindFile(req, res, url);
    if (p.startsWith('/api/')) return json(res, 404, { error: 'not found' });
    m = p.match(/^\/og\/c\/([A-Za-z0-9_-]{20,1200})\.png$/);
    if (m) return await challengePicture(res, m[1]);
    if (p === '/auth/x/login' && cfg.xClientId) return xLogin(req, res);
    if (p === '/auth/x/callback' && cfg.xClientId) return await xCallback(req, res, url);
    if (p === '/healthz') return json(res, 200, { ok: true });
    if (await serveStatic(req, res, p)) return;
    await page(req, res, p, url.search);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { status: 'error', code: 'internal', message: 'Something broke on our side' });
    else res.end();
  }
}
