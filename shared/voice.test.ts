import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Tweet } from './types.ts';
import { examples, readVoice, voicePrompt } from './voice.ts';

const post = (text: string, likes = 1): Tweet => ({
  id: String(Math.random()), t: Date.UTC(2026, 4, 13), text, likes, reposts: 0, replies: 0, quotes: 0, views: 0, bookmarks: 0, kind: 'post', mentions: [], tags: [], links: 0,
});

test('the habits are measured on the posts themselves', () => {
  const v = readVoice([...Array.from({ length: 40 }, (_, i) => post(`i dont think post ${i} matters much ngl`)), ...Array.from({ length: 10 }, (_, i) => post(`Big news number ${i} 🚀🚀.`))]);
  const all = v.habits.join('\n');
  assert.equal(v.n, 50);
  assert.match(all, /small letter in 80% of my posts/);
  assert.match(all, /I write "i" in small letters/);
  assert.match(all, /apostrophes out/);
  assert.match(all, /20% of my posts have an emoji, mostly 🚀/);
  assert.match(all, /Slang I use a lot: ngl/);
  assert.match(all, /I do not use hashtags/);
  assert.match(all, /often open with "i dont"/);
  assert.equal(v.facts[0].label, 'words in a usual post');
  assert.ok(v.facts.length <= 5);
});

test('no posts, no habits', () => {
  assert.deepEqual(readVoice([]), { n: 0, facts: [], habits: [], posts: [] });
  assert.equal(readVoice([post('https://t.co/abc')]).n, 0);
});

test('examples: the best liked first, then some of the everyday ones, none twice', () => {
  const v = readVoice([...Array.from({ length: 30 }, (_, i) => post(`everyday post number ${i}`, 1)), post('the big hit', 500), post('The big hit!', 400)]);
  const ex = examples(v, 10);
  assert.equal(ex.length, 10);
  assert.equal(ex[0], 'the big hit');
  assert.ok(!ex.includes('The big hit!'));
  assert.equal(new Set(ex).size, 10);
  assert.equal(examples(v, 500).length, v.posts.length);
});

test('the prompt carries the habits, the examples and the job', () => {
  const v = readVoice([post('hello there friends', 5), post('@bob see https://t.co/x for more', 1)]);
  const p = voicePrompt(v, { topic: 'coffee.', count: 20, what: 'replies' });
  assert.match(p, /<reply>\nhello there friends\n<\/reply>/);
  assert.match(p, /Write 5 replies about coffee\. Make them/);
  assert.match(p, /measured on 2 replies of mine/);
  assert.ok(!/@bob|t\.co|my posts/.test(p));
  assert.match(voicePrompt(v, { topic: ' ', count: 5, what: 'posts' }), /ask me what to write about/);
});
