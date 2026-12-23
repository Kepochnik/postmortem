import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postFromOembed, postId, sentAt, shownLink, withLinks } from './post.ts';

const answer = (p: string, day = 'March 21, 2026') => ({
  author_name: 'Some &amp; One',
  author_url: 'https://x.com/someone',
  html: `<blockquote class="twitter-tweet" data-dnt="true"><p lang="en" dir="ltr">${p}</p>&mdash; Some One (@someone) <a href="https://x.com/someone/status/20?ref_src=x">${day}</a></blockquote>\n`,
});

test('a post is found in whatever people paste', () => {
  assert.equal(postId('https://x.com/a/status/1460323737035677698?s=20&t=abc'), '1460323737035677698');
  assert.equal(postId(' https://mobile.twitter.com/a/statuses/20#x '), '20');
  assert.equal(postId('look at https://fixupx.com/a/status/123/photo/1 please'), '123');
  assert.equal(postId('1460323737035677698'), '1460323737035677698');
  assert.equal(postId('https://x.com/a'), '');
  assert.equal(postId('hello'), '');
});

test("the time a post was sent is in its number, but not in the oldest ones", () => {
  assert.equal(new Date(sentAt('1460323737035677698')).toISOString().slice(0, 19), '2021-11-15T19:08:05');
  assert.equal(sentAt('20'), 0);
});

test('text, lines, signs and pictures', () => {
  const p = postFromOembed(answer('one<br>two &amp; <a href="https://x.com/hashtag/x">#x</a> it&#39;s &lt;3 <a href="https://t.co/pic">pic.twitter.com/abc</a>'), '1460323737035677698')!;
  assert.equal(p.text, "one\ntwo & #x it's <3");
  assert.equal(p.name, 'Some & One');
  assert.equal(p.handle, 'someone');
  assert.ok(p.media && !p.dayOnly && !p.cut);
  const old = postFromOembed(answer('just setting up my twttr', 'March 21, 2006'), '20')!;
  assert.ok(old.dayOnly);
  assert.equal(new Date(old.t).toISOString().slice(0, 10), '2006-03-21');
  assert.ok(postFromOembed(answer('w'.repeat(275) + '…'), '1460323737035677698')!.cut);
  assert.equal(postFromOembed({ html: '<p>x</p>', author_url: 'https://evil.example/someone' }, '20'), null);
  assert.equal(postFromOembed(null, '20'), null);
});

test('a line break the service lost before a link or a name comes back', () => {
  const a = (s: string) => `<a href="https://x.com/x?ref_src=x">${s}</a>`;
  const text = (html: string) => postFromOembed(answer(html), '1460323737035677698')!.text;
  assert.equal(text(`AI for free${a('https://t.co/aa')}<br><br>save it rn`), 'AI for free\n\nhttps://t.co/aa\n\nsave it rn');
  assert.equal(text(`you should follow:${a('@bob')} ${a('@ann')}`), 'you should follow:\n@bob @ann');
  assert.equal(text(`бесплатно${a('https://t.co/aa')}`), 'бесплатно\nhttps://t.co/aa');
  // and what was typed that way stays
  for (const s of [`.${a('@bob')} said (${a('@ann')}) 1.${a('@cid')} "${a('https://t.co/aa')}" 👉${a('https://t.co/bb')}`, `詳しくは${a('https://t.co/aa')}`, `one<br>${a('#tag')}`])
    assert.equal(text(s), s.replace(/<br>/g, '\n').replace(/<[^>]*>/g, ''));
});

test('short links turn into the addresses X shows', () => {
  assert.equal(shownLink('https://www.github.com/Kepochnik/'), 'github.com/Kepochnik');
  assert.equal(shownLink('https://github.com/Kepochnik/postmortem/blob/main/README.md'), 'github.com/Kepochnik/postm…');
  const p = postFromOembed(answer('read https://t.co/aa first https://t.co/bb'), '1460323737035677698')!;
  const q = withLinks(p, { 'https://t.co/aa': 'https://a.dev/x', 'https://t.co/bb': 'https://twitter.com/z/status/9' });
  assert.equal(q.text, 'read a.dev/x first'); // the post quoted at the end is not a link
  assert.deepEqual(q.links, ['a.dev/x']);
  assert.equal(withLinks(p, {}).text, 'read first'); // a link that did not answer goes with its space
});
