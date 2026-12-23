// Pictures and names of people: whom to ask about, and what to take from each service's answer. The
// embed service's shape was checked on 11.12.2026 (tweet-result: parent.user); it has refused asks
// without X's own signature since December 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { embedToken, facesToFind, oembedName, parentFace, unavatarPic } from './faces.ts';
import type { Dataset } from './types.ts';

const reply = (id: string, to: string, day: number) => ({ id, t: Date.UTC(2026, 4, day), text: 'x', likes: 0, reposts: 0, replies: 0, quotes: 0, views: 0, bookmarks: 0, kind: 'reply', to, mentions: [], tags: [], links: 0 }) as any;
const post = (id: string, mentions: string[]) => ({ ...reply(id, '', 1), kind: 'post', to: undefined, mentions });

test('asks only about people with no picture, with their newest replies', () => {
  const data = {
    user: { handle: 'kepo' },
    tweets: [reply('1000001', 'Polymarket', 1), reply('1000004', 'polymarket', 4), reply('1000002', 'polymarket', 2), reply('1000003', 'Polymarket', 3), reply('1000005', 'amy', 5), reply('1000006', 'bob', 6), post('1000007', ['zed'])],
    faces: { bob: 'https://pbs.twimg.com/profile_images/1/b_200x200.jpg', cat: '' },
  } as unknown as Dataset;
  assert.deepEqual(facesToFind(data, ['polymarket', 'amy', 'bob', 'cat', 'zed']), [
    { h: 'polymarket', ids: ['1000004', '1000003', '1000002'] },
    { h: 'amy', ids: ['1000005'] },
  ]);
});

test('takes the picture of the author of the post replied to, and only theirs', () => {
  const answer = {
    in_reply_to_screen_name: 'some_friend',
    user: { screen_name: 'kepo', profile_image_url_https: 'https://pbs.twimg.com/profile_images/9/me_normal.jpg' },
    parent: { user: { screen_name: 'Some_Friend', profile_image_url_https: 'https://pbs.twimg.com/profile_images/7/a_normal.png' } },
  };
  assert.equal(parentFace(answer, 'some_friend'), 'https://pbs.twimg.com/profile_images/7/a_200x200.png');
  assert.equal(parentFace(answer, 'someone_else'), '');
  assert.equal(parentFace({ ...answer, parent: { user: { screen_name: 'some_friend', profile_image_url_https: 'https://evil.example/x.png' } } }, 'some_friend'), '');
  assert.equal(parentFace({ user: answer.user }, 'some_friend'), ''); // not a reply, or the post replied to is gone
  assert.equal(parentFace(null, 'some_friend'), '');
});

// The shapes below are those the live services gave on 22.12.2026.
test('takes a picture from unavatar.io only when it is on X image host', () => {
  assert.equal(unavatarPic({ url: 'https://pbs.twimg.com/profile_images/15/me_400x400.jpg' }), 'https://pbs.twimg.com/profile_images/15/me_400x400.jpg');
  assert.equal(unavatarPic({ url: 'https://evil.example/me.jpg' }), '');
  assert.equal(unavatarPic({ url: null }), '');
  assert.equal(unavatarPic(null), '');
});

test('takes the name from X oEmbed only when the post is by the person asked about', () => {
  const answer = { author_name: '  Kepo  the Great ', author_url: 'https://x.com/Kepo', type: 'rich' };
  assert.equal(oembedName(answer, 'kepo'), 'Kepo the Great');
  assert.equal(oembedName({ ...answer, author_url: 'https://twitter.com/kepo/' }, 'KEPO'), 'Kepo the Great');
  assert.equal(oembedName(answer, 'someone_else'), ''); // someone else's post sent under this handle
  assert.equal(oembedName({ ...answer, author_url: 'https://x.com/kepo/status/1' }, 'kepo'), '');
  assert.equal(oembedName(null, 'kepo'), '');
});

test('the token is letters and digits only, the same every time', () => {
  // The live service answered 200 to tokens made this way (checked 11.12.2026).
  assert.match(embedToken('1460323737035677698'), /^[0-9a-z]+$/);
  assert.equal(embedToken('1460323737035677698'), embedToken('1460323737035677698'));
});
