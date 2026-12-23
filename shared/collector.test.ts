// The bookmark, run on a fake x.com. Checks that posts and people's pictures make it from the bookmark to
// the report on both kinds of X page (the classic one and the new one rolled out in late 2026), that
// answers in parts are read, and that the bookmark waits as long as X asks when X limits reading.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { addRun, datasetFromPage } from './xpage.ts';
import { buildRecap } from './stats.ts';

const SRC = readFileSync(new URL('../web/src/collector.js', import.meta.url), 'utf8').replace('__SITE__', 'http://localhost:8790').replace('__YEAR__', '2026');

const pic = (id: string, size = 'normal') => `https://pbs.twimg.com/profile_images/${id}/p_${size}.jpg`;

// ---- the classic page: fields under `legacy`, name and handle under `core` ----
const person = (handle: string, id: string) => ({
  __typename: 'User',
  rest_id: id,
  avatar: { image_url: pic(id) },
  core: { name: handle, screen_name: handle },
  legacy: { followers_count: 10, description: '' },
});
const post = (id: string, author: object, text: string, over: object = {}) => ({
  __typename: 'Tweet',
  rest_id: id,
  core: { user_results: { result: author } },
  legacy: { created_at: 'Wed May 13 10:00:00 +0000 2026', full_text: text, favorite_count: 1, entities: { user_mentions: [], hashtags: [], urls: [] }, ...over },
  views: { count: '100' },
});
const me = person('kepo', '1');
const timeline = {
  data: { user: { result: { timeline: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries: [
    { entryId: 'profile-conversation-1', content: { items: [
      { item: { itemContent: { tweet_results: { result: post('10', person('Polymarket', '2'), 'odds?') } } } },
      { item: { itemContent: { tweet_results: { result: post('11', me, '@Polymarket yes', { in_reply_to_status_id_str: '10', in_reply_to_screen_name: 'Polymarket' }) } } } },
    ] } },
    { entryId: 'tweet-12', content: { itemContent: { tweet_results: { result: post('12', me, 'thanks @Drawn_Only', { entities: { user_mentions: [{ screen_name: 'Drawn_Only' }], hashtags: [], urls: [] } }) } } } },
  ] }] } } } } },
};

// ---- the new page: text and time under `details`, numbers under `counts`; the picture somewhere ----
const xUser = (handle: string, id: string, extra: object = {}) => ({
  __typename: 'User',
  rest_id: id,
  core: { screen_name: handle, name: handle, created_at_ms: Date.UTC(2015, 2, 1) },
  profile_image: { image_url: pic(id) }, // wherever X keeps it, the bookmark finds it
  ...extra,
});
const xPost = (id: string, author: object, text: string, over: object = {}, when = Date.UTC(2026, 4, 13, 10)) => ({
  __typename: 'Tweet',
  rest_id: id,
  core: { user_results: { result: author } },
  details: { full_text: text, created_at_ms: when, hashtag_entities: [] },
  counts: { favorite_count: 3, retweet_count: 1, reply_count: 0, quote_count: 0, bookmark_count: 2 },
  views: { count: '250' },
  url_entities: [],
  mention_entities: [],
  ...over,
});
const xMe = xUser('kepo', '1');
const poly = xUser('Polymarket', '2');
const item = (id: string, result: object) => ({ entry_id: 'tweet-' + id, content: { __typename: 'TimelineTimelineItem', content: { tweet_results: { result } } } });
const xEntries = [
  { entry_id: 'profile-conversation-1', content: { __typename: 'TimelineTimelineModule', items: [
    { item: { content: { tweet_results: { result: xPost('10', poly, 'odds?') } } } },
    { item: { content: { tweet_results: { result: { __typename: 'TweetWithVisibilityResults', tweet: xPost('11', xMe, '@Polymarket yes', { reply: { in_reply_to_status_id_str: '10', in_reply_to_screen_name: 'Polymarket' } }) } } } } },
  ] } },
  item('12', xPost('12', xMe, 'thanks @Drawn_Only #gm', { mention_entities: [{ screen_name: 'Drawn_Only' }], url_entities: [{ url: 'https://t.co/x' }], details: { full_text: 'thanks @Drawn_Only #gm', created_at_ms: Date.UTC(2026, 4, 12), hashtag_entities: [{ text: 'gm' }] } })),
  item('13', xPost('13', xMe, 'agreed', { reply_to_results: { rest_id: '99' }, reply_to_user_results: { result: xUser('Amy_X', '9') } })),
  item('14', xPost('14', xMe, 'RT @Polymarket: big news', { retweeted_tweet_results: { result: xPost('15', poly, 'big news') } })),
  item('16', xPost('16', xMe, 'hm', { quoted_tweet_results: { result: xPost('17', xUser('Bob', '8'), 'quoted') } })),
  item('18', xPost('18', xMe, 'last year', {}, Date.UTC(2025, 11, 1))),
];
const xTimeline = (entries: object[]) => ({
  data: { user: { result: { __typename: 'User', rest_id: '1', profile_user_replies_timeline: { timeline: { instructions: [{ __typename: 'TimelineAddEntries', entries }] } } } } },
});

// The page as X draws it: pictures inside links to profiles, a box marked with the handle,
// and a picture painted as a background.
const attrs = (a: Record<string, string>) => (n: string) => a[n] ?? null;
const anc = (o: { link?: string; box?: string }) => (sel: string) =>
  sel.startsWith('[data-testid') ? (o.box ? { getAttribute: attrs({ 'data-testid': o.box }) } : null) : sel.startsWith('a[') && o.link ? { getAttribute: attrs({ href: o.link }) } : null;
const PAGE = {
  imgs: [
    { getAttribute: attrs({ src: pic('3', 'bigger') }), closest: anc({ link: '/Drawn_Only' }) },
    { getAttribute: attrs({ src: pic('4') }), closest: anc({ box: 'UserAvatar-Container-Boxed_One' }) },
    { getAttribute: attrs({ src: pic('5') }), closest: anc({ link: '/explore' }) }, // not a person
    { getAttribute: attrs({ src: pic('6') }), closest: anc({ link: '/Someone/status/1' }) }, // not a profile link
  ],
  bg: [{ getAttribute: attrs({ style: `background-image: url("${pic('7', 'x96')}");` }), closest: anc({ link: '/Bg_Person' }) }],
};

interface Run {
  status?: number;
  body?: object | string;
  headers?: Record<string, string>;
  retry?: { clicks: number };
  page?: boolean;
  win?: Record<string, unknown>;
}
function runBookmark(o: Run = {}) {
  const made: any[] = [];
  let tick: (() => void) | null = null;
  let blob: Blob | null = null;
  let copied = '';
  const clock = { now: Date.now() };
  const FakeDate = class extends Date {};
  (FakeDate as any).now = () => clock.now;
  const node = () => ({ style: {}, textContent: '', append() {}, appendChild() {}, remove() {}, click() {}, onclick: null as any });
  const retryBtn = { textContent: 'Retry', click: () => o.retry && o.retry.clicks++ };
  const page = o.page === false ? { imgs: [], bg: [] } : PAGE;
  const window: any = {
    fetch: () =>
      Promise.resolve({
        status: o.status ?? 200,
        headers: { get: (h: string) => o.headers?.[h] ?? null },
        clone: () => ({ text: () => Promise.resolve(typeof o.body === 'string' ? o.body : JSON.stringify(o.body ?? timeline)) }),
      }),
    scrollTo() {},
    open: () => null,
    addEventListener() {},
    prompt() {},
    ...o.win,
  };
  function FakeXHR(this: any) {
    this.ls = [];
  }
  FakeXHR.prototype = {
    open() {},
    addEventListener(this: any, ev: string, f: () => void) {
      if (ev === 'load') this.ls.push(f);
    },
  };
  const ctx: any = {
    window,
    navigator: { clipboard: { writeText: (t: string) => ((copied = t), Promise.resolve()) } },
    location: { hostname: 'x.com', pathname: '/kepo/with_replies' },
    document: {
      createElement: () => {
        const e = node();
        made.push(e);
        return e;
      },
      body: { appendChild() {} },
      documentElement: { scrollHeight: 1 },
      querySelector: () => null,
      querySelectorAll: (sel: string) =>
        sel.startsWith('img[src*="/profile_images/"]') ? page.imgs : sel.startsWith('[style*="profile_images"]') ? page.bg : sel.includes('role="button"') && o.retry ? [retryBtn] : [],
    },
    XMLHttpRequest: FakeXHR,
    URL: { createObjectURL: (b: Blob) => ((blob = b), 'blob:x') },
    Blob,
    alert() {},
    setInterval: (f: () => void) => ((tick = f), 1),
    clearInterval() {},
    setTimeout() {},
    Date: FakeDate,
  };
  vm.runInNewContext(SRC, ctx);
  const find = (re: RegExp) => made.find((e) => re.test(e.textContent));
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return {
    clock,
    load: async (url: string) => {
      await window.fetch(new URL(url)); // X may pass a URL object, not a string
      await settle();
    },
    // an answer that arrives through XMLHttpRequest, already parsed (responseType 'json')
    xhr: (url: string, response: object) => {
      const x = new (FakeXHR as any)();
      x.open('GET', url);
      Object.assign(x, { status: 200, responseType: 'json', response, getResponseHeader: () => null });
      for (const f of x.ls) f.call(x);
    },
    tick: (n = 1) => {
      for (let i = 0; i < n; i++) tick!();
    },
    save: async () => {
      find(/^or save it as a file$/).onclick();
      return JSON.parse(await blob!.text());
    },
    diagnostics: async () => {
      find(/^copy diagnostics$/).onclick();
      await settle();
      return JSON.parse(copied);
    },
    text: (re: RegExp) => find(re)?.textContent as string | undefined,
  };
}

test('classic page: posts, and pictures of the people you talk to', async () => {
  const b = runBookmark();
  await b.load('https://x.com/i/api/graphql/abc/UserTweetsAndReplies?variables=1');
  b.tick(8); // the panel starts counting once the scrolling starts
  // kepo and Polymarket from the data; Drawn_Only, Boxed_One and Bg_Person from the page
  assert.equal(b.text(/posts collected/), 'posts collected · pictures of 5 people');
  const payload = await b.save();
  assert.equal(payload.v, 3);
  assert.equal(payload.tweets.length, 2);
  assert.equal(payload.faces.polymarket, pic('2'));
  assert.equal(payload.faces.drawn_only, pic('3', 'bigger'));
  assert.equal(payload.faces.bg_person, pic('7', 'x96'));
  assert.equal(payload.faces.explore, undefined);
  const data = addRun(null, datasetFromPage(payload, 2026));
  const r = buildRecap(data);
  assert.deepEqual(r.people.map((p) => p.handle).sort(), ['drawn_only', 'polymarket']);
  assert.equal(r.faces.polymarket, pic('2', '200x200'));
  assert.equal(r.faces.drawn_only, pic('3', '200x200'));
  assert.equal(data.faces!.kepo, undefined); // only people the posts talk to are kept
  const d = await b.diagnostics();
  assert.deepEqual(d.ops.UserTweetsAndReplies, { n: 1, s: { 200: 1 }, via: 'f', posts: 3 });
  assert.deepEqual([d.seen, d.kept, d.imgs, d.linked, d.user], [3, 2, 4, 2, 'classic']);
  assert.deepEqual(d.faces, { data: 2, page: 3 });
  assert.equal(JSON.stringify(d).includes('kepo'), false); // no names in it
});

test('new page: posts under details, the profile from the page itself, answers read as JSON', async () => {
  const profile = xUser('kepo', '1', { relationship_counts: { followers: 1234, following: 56 }, profile_bio: { description: 'secret bio' }, verification: { is_blue_verified: true } });
  // the first screen of data, carried inside the page the way the new X does it
  const $R = { tsr: [{ kind: 'Result.Ok', value: JSON.stringify({ data: { user_result_by_screen_name: { result: profile } } }) }] };
  const b = runBookmark({ body: xTimeline(xEntries), page: false, win: { $R } });
  await b.load('https://api.x.com/graphql/abc/UserRepliesTimeline?variables=1');
  b.xhr('https://api.x.com/graphql/def/userHoverCardBodyQuery', { data: { user: { result: xUser('Cat_Q', '7') } } });
  b.tick(8);
  // kepo, Polymarket, Amy_X, Bob (quoted) and Cat_Q (hover card), all from the data
  assert.equal(b.text(/posts collected/), 'posts collected · pictures of 5 people');
  const payload = await b.save();
  assert.deepEqual(payload.tweets.map((t: any) => t.id), ['11', '12', '13', '14', '16']);
  assert.equal(payload.user.pic, pic('1'));
  assert.equal(payload.user.verified, true);
  const data = addRun(null, datasetFromPage(payload, 2026));
  const byId = Object.fromEntries(data.tweets.map((t) => [t.id, t]));
  assert.deepEqual(Object.keys(byId).sort(), ['11', '12', '13', '16']); // the repost is not yours
  assert.deepEqual([byId['11'].kind, byId['11'].to, byId['11'].likes, byId['11'].views, byId['11'].bookmarks], ['reply', 'Polymarket', 3, 250, 2]);
  assert.equal(byId['11'].t, Date.UTC(2026, 4, 13, 10));
  assert.deepEqual([byId['12'].kind, byId['12'].mentions, byId['12'].tags, byId['12'].links], ['post', ['Drawn_Only'], ['gm'], 1]);
  assert.deepEqual([byId['13'].kind, byId['13'].to], ['reply', 'Amy_X']);
  assert.equal(byId['16'].kind, 'quote');
  const u = data.user;
  assert.deepEqual([u.handle, u.followers, u.following, u.bio, u.verified, u.joined], ['kepo', 1234, 56, 'secret bio', true, '2015-03-01T00:00:00.000Z']);
  assert.equal(u.avatar, pic('1', '400x400'));
  const r = buildRecap(data);
  assert.deepEqual(r.people.map((p) => p.handle).sort(), ['amy_x', 'drawn_only', 'polymarket']);
  assert.deepEqual(Object.keys(data.faces!).sort(), ['amy_x', 'polymarket']); // Bob and Cat_Q are not talked to
  const d = await b.diagnostics();
  assert.equal(d.ops.UserRepliesTimeline.via, 'f');
  assert.equal(d.ops.userHoverCardBodyQuery.via, 'x');
  assert.deepEqual([d.ssr, d.user, d.older], [1, 'new', 1]);
  assert.ok(d.shapes.post.details && d.shapes.me.relationship_counts);
  const text = JSON.stringify(d);
  for (const secret of ['kepo', 'secret', 'Amy_X', 'odds']) assert.equal(text.includes(secret), false, secret);
});

test('an answer in parts is read part by part', async () => {
  const part = (o: object) => `\r\n---\r\ncontent-type: application/json\r\n\r\n${JSON.stringify(o)}`;
  const first = xTimeline([item('12', xPost('12', xMe, 'one'))]);
  const later = { incremental: [{ path: ['data'], data: xTimeline([item('13', xPost('13', xMe, 'two'))]).data }], hasNext: false };
  const b = runBookmark({ body: part({ ...first, hasNext: true }) + part(later) + '\r\n-----\r\n', page: false });
  await b.load('https://api.x.com/graphql/abc/UserRepliesTimeline');
  b.tick(8);
  assert.deepEqual((await b.save()).tweets.map((t: any) => t.id), ['12', '13']);
  assert.equal((await b.diagnostics()).ops.UserRepliesTimeline.parts, 1);
});

const limited = (seconds: number, extra: Run = {}) => {
  const retry = { clicks: 0 };
  const now = Date.now();
  const b = runBookmark({ status: 429, body: { errors: [{ code: 88, message: 'Rate limit exceeded' }] }, headers: { 'x-rate-limit-remaining': '0', 'x-rate-limit-reset': String(Math.floor(now / 1000) + seconds) }, retry, page: false, ...extra });
  b.clock.now = now;
  return { b, retry };
};

test('when X says when it lets you read again, the bookmark waits until then and carries on', async () => {
  const { b, retry } = limited(600);
  await b.load('https://api.x.com/graphql/abc/UserRepliesTimeline');
  b.tick(8);
  assert.match(b.text(/paused loading/)!, /until \S+.* we carry on by ourselves then/);
  b.clock.now += 5 * 60_000;
  b.tick();
  assert.equal(retry.clicks, 0); // too early
  b.clock.now += 5 * 60_000 + 10_000; // past the time X gave
  b.tick();
  assert.equal(retry.clicks, 1);
  assert.equal(b.text(/^Stop and build my report$/), 'Stop and build my report'); // ten minutes idle, but that was X's wait
  const d = await b.diagnostics();
  assert.equal(d.ops.UserRepliesTimeline.left, 0);
});

test('a pause of hours ends the run with a time to come back', async () => {
  const { b } = limited(3 * 3600);
  await b.load('https://api.x.com/graphql/abc/UserRepliesTimeline');
  b.tick(8);
  assert.equal(b.text(/^Open my report$/), 'Open my report');
  assert.match(b.text(/paused loading/)!, /until \S+.*, so come back after that/);
});

test('when X does not say, the bookmark presses Retry less and less often', async () => {
  const retry = { clicks: 0 };
  const b = runBookmark({ status: 429, body: { errors: [{ code: 88 }] }, retry, page: false });
  await b.load('https://x.com/i/api/graphql/abc/UserTweetsAndReplies?variables=1');
  b.tick(8);
  assert.match(b.text(/stopped loading/)!, /trying again in 60s/);
  b.clock.now += 61_000;
  b.tick();
  assert.equal(retry.clicks, 1);
  b.clock.now += 61_000;
  b.tick();
  assert.equal(retry.clicks, 1); // the next wait is two minutes
  b.clock.now += 60_000;
  b.tick();
  assert.equal(retry.clicks, 2);
  b.clock.now += 400_000; // past the usual four idle minutes, but X is still erroring: keep waiting
  b.tick();
  assert.equal(b.text(/^Stop and build my report$/), 'Stop and build my report');
});

test('when X says only a couple of requests are left, the bookmark pauses until the limit resets', async () => {
  const now = Date.now();
  const b = runBookmark({ body: xTimeline([item('12', xPost('12', xMe, 'one'))]), headers: { 'x-rate-limit-remaining': '1', 'x-rate-limit-reset': String(Math.floor(now / 1000) + 240) }, page: false });
  b.clock.now = now;
  await b.load('https://api.x.com/graphql/abc/UserRepliesTimeline');
  b.tick(8);
  assert.match(b.text(/couple more requests/)!, /so we are pausing till then/);
});

test('pressing the bookmark again adds to the report', () => {
  const tw = (id: string, views: number, to?: string) => ({ id, t: Date.UTC(2026, 4, Number(id)), text: 'x', likes: 1, reposts: 0, replies: 0, quotes: 0, views, bookmarks: 0, kind: to ? 'reply' : 'post', to, mentions: [], tags: [], links: 0 }) as any;
  const user = { handle: 'kepo', name: 'kepo', bio: '', avatar: 'https://pbs.twimg.com/a.jpg', followers: 5, following: 1, verified: false, joined: '', lifetimePosts: 10 };
  const old = { user, tweets: [tw('1', 10, 'bob'), tw('2', 20)], year: 2026, fetchedAt: 1, partial: false, demo: false };
  const run = { user: { ...user, avatar: '', followers: 7 }, tweets: [tw('2', 25), tw('3', 5, 'amy')], year: 2026, fetchedAt: 2, partial: true, demo: false, source: 'bookmark' as const, faces: { amy: 'https://pbs.twimg.com/amy.jpg', bob: 'https://pbs.twimg.com/bob.jpg', zed: 'https://pbs.twimg.com/z.jpg' } };
  const d = addRun(old, run);
  assert.deepEqual(d.tweets.map((t) => t.id), ['3', '2', '1']);
  assert.equal(d.tweets.find((t) => t.id === '2')!.views, 25); // the newer count wins
  assert.equal(d.partial, false); // the first run already reached the start of the year
  assert.equal(d.user.avatar, user.avatar); // an empty field does not wipe a known one
  assert.equal(d.user.followers, 7);
  assert.deepEqual(Object.keys(d.faces!).sort(), ['amy', 'bob']);
  // another person, or an archive, starts over
  assert.equal(addRun({ ...old, user: { ...user, handle: 'other' } }, run).tweets.length, 2);
  assert.equal(addRun({ ...old, source: 'archive', tweets: old.tweets.map((t) => ({ ...t, views: 0 })) }, run).tweets.length, 2);
});
