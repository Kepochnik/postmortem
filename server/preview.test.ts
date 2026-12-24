// What a crawler gets for a challenge link: the page it reads the preview from, and the picture in it.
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
  Object.assign(process.env, { WEB_DIST: dir, DATA_DIR: dir, PUBLIC_URL: SITE });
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

test('a challenge page names whoever sent it, and its picture', async () => {
  const r = await get('/c/' + code);
  const html = await r.text();
  assert.equal(r.status, 200);
  const tag = (name: string) => [...html.matchAll(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`, 'g'))].map((m) => m[1]);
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

test('the picture in it is there', async () => {
  const r = await get(`/og/c/${code}.png`);
  const png = Buffer.from(await r.arrayBuffer());
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok(png.length < 5_000_000);
});

test('robots.txt lets a crawler to both', async () => {
  const closed = [...(await (await get('/robots.txt')).text()).matchAll(/^Disallow: (.*)$/gm)].map((m) => m[1]);
  assert.deepEqual(closed, ['/api/']);
});

test('every answer names its length', async () => {
  for (const p of ['/', '/battle', '/c/' + code, `/og/c/${code}.png`, '/robots.txt', '/healthz', '/api/config', '/api/nothing', '/og/c/broken.png', `/api/remind.ics?at=${Date.now() + 3_600_000}`]) {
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
