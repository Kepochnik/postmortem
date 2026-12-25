// What a crawler gets for a link to the site: the page it reads the preview from, and the picture in it.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { codeOf } from '../shared/challenge.ts';

const SITE = 'https://postmortem.example';
const code = codeOf({ h: 'bob_the_poster', n: 'Bob "the <b>" Poster', y: 2026, p: 14_203, v: 8_400_000, l: 61_350, a: 4.3, b: 2417, s: 51, d: 298, t: 'Night Shift Poster', i: '' });

let dir = '';
let server: Server;
let at = '';
before(async () => {
  // a folder of its own with the page's template: the site need not be built, and nothing of it is touched
  dir = await mkdtemp(path.join(tmpdir(), 'postmortem-'));
  await writeFile(path.join(dir, 'index.html'), await readFile(new URL('../web/index.html', import.meta.url), 'utf8'));
  Object.assign(process.env, { WEB_DIST: dir, DATA_DIR: dir, PUBLIC_URL: SITE, YEAR: '2026', PROMO_HANDLE: 'bob_the_poster', PROMO_CHALLENGE: `${SITE}/c/${code}` });
  const { handle } = await import('./app.ts');
  server = createServer(handle);
  await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
  at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
  server.closeAllConnections();
  server.close();
  await rm(dir, { recursive: true, force: true });
});
const get = (p: string, more: RequestInit = {}) => fetch(at + p, { headers: { 'user-agent': 'Twitterbot/1.0', 'accept-encoding': 'identity' }, ...more });
const tagsOf = (html: string) => (name: string) => [...html.matchAll(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`, 'g'))].map((m) => m[1]);

test('the home page can go out under its other addresses, each a page of its own', async () => {
  const home = await (await get('/')).text();
  for (const where of ['og', 'twitter']) assert.deepEqual(tagsOf(home)(where + ':image'), [`${SITE}/og/home.png`]);
  for (const at of ['/2026', '/2026/x']) {
    const html = await (await get(at)).text();
    assert.deepEqual(tagsOf(html)('og:url'), [SITE + at]);
    assert.equal(html.replace(`"${SITE}${at}"`, `"${SITE}/"`), home, at); // and nothing else is different
  }
});

test('a challenge page names whoever sent it, and its picture', async () => {
  const r = await get('/c/' + code);
  const html = await r.text();
  assert.equal(r.status, 200);
  const tag = tagsOf(html);
  assert.deepEqual(tag('twitter:card'), ['summary_large_image']);
  for (const where of ['og', 'twitter']) {
    assert.deepEqual(tag(where + ':title'), ['Can you beat @bob_the_poster? · Postmortem 2026']);
    assert.match(tag(where + ':description')[0], /^Bob &quot;the &lt;b&gt;&quot; Poster posted 14\.2K times in 2026 and was diagnosed as Night Shift Poster\./);
    assert.deepEqual(tag(where + ':image'), [`${SITE}/og/c/${code}.png`]);
  }
  assert.deepEqual(tag('og:url'), [`${SITE}/c/${code}`]);
  assert.doesNotMatch(html, /__[A-Z]+__/); // no placeholder is left
});

test('the same link with a tail is a page of its own, and the tail cannot get out of the tag', async () => {
  const html = await (await get('/c/' + code)).text();
  for (const [tail, said] of [['?2', '?2'], ['?"><b>', '?%22%3E%3Cb%3E'], ['?a=1&b=2', '?a=1&amp;b=2']]) {
    const again = await (await get(`/c/${code}${tail}`)).text();
    assert.ok(again.includes(`"og:url" content="${SITE}/c/${code}${said}"`), tail);
    assert.equal(again.replace(said, ''), html, tail); // and nothing else is different
  }
});

test('the pictures in them are there, and the home page’s also under its old name', async () => {
  const pictures = await Promise.all(
    [`/og/c/${code}.png`, '/og/home.png', '/og.png', '/og/battle.png'].map(async (p) => {
      const r = await get(p);
      const png = Buffer.from(await r.arrayBuffer());
      assert.equal(r.headers.get('content-type'), 'image/png', p);
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], p);
      assert.ok(png.length < 5_000_000, p);
      return png;
    }),
  );
  assert.ok(pictures[1].equals(pictures[2]));
});

test('the pages are told whose challenge to offer', async () => {
  const told = (await (await get('/api/config')).json()) as { promo: string; challenge: string };
  assert.deepEqual([told.promo, told.challenge], ['bob_the_poster', code]);
});

test('robots.txt lets a crawler to both', async () => {
  const closed = [...(await (await get('/robots.txt')).text()).matchAll(/^Disallow: (.*)$/gm)].map((m) => m[1]);
  assert.deepEqual(closed, ['/api/']);
});

test('every answer names its length', async () => {
  for (const p of ['/', '/2026/x', '/battle', '/c/' + code, `/og/c/${code}.png`, '/robots.txt', '/healthz', '/api/config', '/api/nothing', '/og/c/broken.png', `/api/remind.ics?at=${Date.now() + 3_600_000}`]) {
    const whole = await get(p);
    const size = (await whole.arrayBuffer()).byteLength;
    assert.ok(size > 0, p);
    assert.equal(whole.headers.get('content-length'), String(size), p);
    const head = await get(p, { method: 'HEAD' });
    assert.equal(head.status, whole.status, p);
    assert.equal(Number(head.headers.get('content-length')) > 0, true, p);
    assert.equal((await head.arrayBuffer()).byteLength, 0, p);
  }
});
