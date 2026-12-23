import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { X_PICTURES, pictureAt } from './picture.ts';

// A stand-in for the network: what each address answers, and which addresses were asked.
const real = globalThis.fetch;
let asked: string[] = [];
const answers = (by: Record<string, () => Response>) => {
  asked = [];
  globalThis.fetch = (async (u: URL) => {
    asked.push(String(u));
    return by[String(u)]?.() ?? new Response('', { status: 404 });
  }) as unknown as typeof fetch;
};
afterEach(() => {
  globalThis.fetch = real;
});
const file = (type: string, body = 'x', more: Record<string, string> = {}) => () => new Response(body, { headers: { 'content-type': type, ...more } });
const to = (location: string) => () => new Response(null, { status: 302, headers: { location } });
const PIC = 'https://pbs.twimg.com/profile_images/1/a_400x400.jpg';

test('a picture from X is passed on with its type', async () => {
  answers({ [PIC]: file('image/jpeg; charset=binary', 'jpeg') });
  const got = await pictureAt(PIC);
  assert.equal(got?.type, 'image/jpeg');
  assert.equal(String(got?.body), 'jpeg');
});

test('an SVG or a page is never passed on, since it can carry a script', async () => {
  for (const type of ['image/svg+xml', 'IMAGE/SVG+XML', 'text/html', 'image/svg+xml; charset=utf-8', 'application/octet-stream', '']) {
    answers({ [PIC]: file(type, '<svg onload="alert(1)"/>') });
    assert.equal(await pictureAt(PIC), null, type || 'no type');
  }
});

test('other hosts are not even asked', async () => {
  answers({});
  for (const u of ['https://example.com/a.jpg', 'http://pbs.twimg.com/a.jpg', 'https://twimg.com.example.com/a.jpg', 'https://eviltwimg.com/a.jpg', 'https://pbs.twimg.com@example.com/a.jpg', 'file:///etc/passwd', 'not an address', ''])
    assert.equal(await pictureAt(u), null, u);
  assert.deepEqual(asked, []);
});

test('a redirect is followed on the same hosts and nowhere else', async () => {
  const big = 'https://abs.twimg.com/big.png';
  answers({ [PIC]: to(big), [big]: file('image/png') });
  assert.equal((await pictureAt(PIC))?.type, 'image/png');
  answers({ [PIC]: to('http://169.254.169.254/latest/meta-data/'), 'http://169.254.169.254/latest/meta-data/': file('image/png') });
  assert.equal(await pictureAt(PIC), null);
  assert.deepEqual(asked, [PIC]);
  answers({ [PIC]: to(PIC) });
  assert.equal(await pictureAt(PIC), null, 'a circle of redirects ends');
  assert.equal(asked.length, 4);
});

test('a picture over the size asked for is left out, whether or not it says so', async () => {
  answers({ [PIC]: file('image/png', 'x'.repeat(11)) });
  assert.equal(await pictureAt(PIC, X_PICTURES, 10), null);
  answers({ [PIC]: file('image/png', 'x', { 'content-length': '11' }) });
  assert.equal(await pictureAt(PIC, X_PICTURES, 10), null);
  answers({ [PIC]: file('image/png', 'x'.repeat(10)) });
  assert.equal((await pictureAt(PIC, X_PICTURES, 10))?.body.length, 10);
});
