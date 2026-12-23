// How the visitor writes, measured on their own posts, and a prompt that teaches it to a chat model. Built in
// the browser: the posts go to an AI only when the visitor pastes the prompt there.
import type { Tweet } from './types.ts';
import { wordCount } from './insight.ts';

export interface Voice {
  n: number; // posts it was measured on
  facts: { value: string; label: string }[]; // the habits as short figures, for the page
  habits: string[]; // the same and more in the first person, for the prompt
  posts: string[]; // what the examples are taken from, the best first
}

const own = (s: string) => s.replace(/https?:\/\/\S+/g, '').replace(/^(@\w+\s+)+/, '').replace(/[ \t]+/g, ' ').trim();
const pct = (v: number) => Math.round(v * 100) + '%';
const at = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
const top = (list: string[]) => {
  const m = new Map<string, number>();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

const SLANG = 'gm gn lfg ngl tbh imo idk lol lmao lmfao fr ser anon wen based rn u ur smh iykyk nfa dyor btw kinda gonna wanna bro fam'.split(' ');
const BARE = /\b(dont|cant|wont|im|ive|thats|doesnt|didnt|isnt|youre|wasnt|theyre)\b/gi;
const NEAT = /\b(don['’]t|can['’]t|won['’]t|I['’]m|I['’]ve|that['’]s|doesn['’]t|didn['’]t|isn['’]t|you['’]re|wasn['’]t|they['’]re)\b/gi;
const PLAIN = new Set('the a an and or but if so of to in on at for with from by as is are was be been it its this that these those i you he she we they my your me not no do have has will can just'.split(' '));

export function readVoice(tweets: Tweet[]): Voice {
  const texts = [...tweets].sort((a, b) => b.likes - a.likes || b.t - a.t).map((t) => own(t.text)).filter((s) => /[\p{L}\p{N}]/u.test(s));
  const n = texts.length;
  if (!n) return { n: 0, facts: [], habits: [], posts: [] };
  const share = (f: (s: string) => boolean, of = texts) => (of.length ? of.filter(f).length / of.length : 0);
  const words = texts.map(wordCount).sort((a, b) => a - b);
  const half = at(words, 0.5);
  const most = Math.max(half + 1, at(words, 0.8));
  const facts: Voice['facts'] = [{ value: String(half), label: half === 1 ? 'word in a usual post' : 'words in a usual post' }];
  const habits = [`My posts usually run about ${half} word${half === 1 ? '' : 's'}, and four out of five stay under ${most + 1}`];

  // letters
  const cased = texts.filter((s) => /^\p{L}/u.test(s) && s[0].toLowerCase() !== s[0].toUpperCase());
  if (cased.length >= n * 0.4) {
    const low = share((s) => s[0] === s[0].toLowerCase(), cased);
    facts.push({ value: pct(low), label: 'start with a small letter' });
    habits.push(low >= 0.5 ? `I start with a small letter in ${pct(low)} of my posts` : `I start with a capital letter in ${pct(1 - low)} of my posts`);
  }
  const all = texts.join('\n');
  const count = (re: RegExp) => (all.match(re) ?? []).length;
  const i = count(/(?<![\p{L}\p{N}'’])i(?![\p{L}\p{N}])/gu);
  const I = count(/(?<![\p{L}\p{N}'’])I(?![\p{L}\p{N}])/gu);
  if (i >= 5 && i > I) habits.push('I write "i" in small letters');
  const bare = count(BARE);
  if (bare >= 5 && bare > count(NEAT)) habits.push('I leave apostrophes out: dont, cant, im');

  // how a post ends
  const dot = share((s) => /[^.]\.$/.test(s));
  const open = share((s) => /[\p{L}\p{N}]$/u.test(s));
  facts.push({ value: pct(dot), label: 'end with a full stop' });
  habits.push(open >= 0.5 ? `${pct(open)} of my posts end without any punctuation` : dot >= 0.4 ? `I end ${pct(dot)} of my posts with a full stop` : `Only ${pct(dot)} of my posts end with a full stop`);
  const ask = share((s) => s.includes('?'));
  if (ask >= 0.05) habits.push(`${pct(ask)} of my posts ask something`);
  const loud = share((s) => s.includes('!'));
  habits.push(loud < 0.04 ? 'I almost never use exclamation marks' : `${pct(loud)} of my posts have an exclamation mark`);

  // layout
  const lines = share((s) => /\n\s*\S/.test(s));
  if (lines >= 0.08) habits.push(`${pct(lines)} of my posts are broken into short paragraphs`);
  else habits.push('I write in one paragraph');
  const list = share((s) => /^\s*(?:[-•→*]|\d+[.)])\s+\S/mu.test(s));
  if (list >= 0.05) habits.push(`${pct(list)} of my posts have a list in them`);

  // emoji and tags
  const emo = texts.flatMap((s) => s.match(/\p{Extended_Pictographic}/gu) ?? []);
  const withEmo = share((s) => /\p{Extended_Pictographic}/u.test(s));
  const fav = top(emo).filter(([, k]) => k > 1).slice(0, 5).map(([e]) => e);
  facts.push({ value: withEmo < 0.02 ? 'None' : pct(withEmo), label: withEmo < 0.02 ? 'of your posts lean on emoji' : `have an emoji${fav.length ? `, mostly ${fav.slice(0, 3).join(' ')}` : ''}` });
  habits.push(withEmo < 0.02 ? 'I do not use emoji' : `${pct(withEmo)} of my posts have an emoji${fav.length ? `, mostly ${fav.join(' ')}` : ''}`);
  const tags = share((s) => /(?<![\w&])#\p{L}/u.test(s));
  habits.push(tags < 0.03 ? 'I do not use hashtags' : `${pct(tags)} of my posts have a hashtag`);

  // a post sent many times counts once from here on
  const seen = new Set<string>();
  const once = texts.filter((s) => {
    const k = s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 60);
    return !seen.has(k) && !!seen.add(k);
  });

  // the words that keep coming back
  const least = Math.max(3, Math.round(once.length * 0.006));
  const low = once.map((s) => s.toLowerCase().replace(/[^\p{L}\p{N}'’$@#\s]/gu, ' ').split(/\s+/).filter(Boolean));
  const said = top(low.flatMap((w) => [...new Set(w)])).filter(([, k]) => k >= least);
  const slang = said.filter(([w]) => SLANG.includes(w)).slice(0, 8).map(([w]) => w);
  if (slang.length) habits.push(`Slang I use a lot: ${slang.join(', ')}`);
  const mine = said.filter(([w]) => w.length >= 4 && !PLAIN.has(w) && !SLANG.includes(w) && !/^[@#$\d]/.test(w) && !COMMON.has(w.replace(/['’]/g, ''))).slice(0, 6);
  if (mine.length) {
    facts.push({ value: mine[0][0], label: `the word you keep coming back to, in ${mine[0][1].toLocaleString('en-US')} posts` });
    habits.push(`Words I keep coming back to: ${mine.map(([w]) => w).join(', ')}`);
  }
  const starts = top(low.filter((w) => w.length > 2).map((w) => w.slice(0, 2).join(' '))).filter(([, k]) => k >= Math.max(3, once.length * 0.012)).slice(0, 4);
  if (starts.length) habits.push(`I often open with ${starts.map(([w]) => `"${w}"`).join(', ')}`);
  const pairs: string[] = [];
  for (const w of low) for (let q = 0; q + 3 <= w.length; q++) if (!w.slice(q, q + 3).every((x) => PLAIN.has(x))) pairs.push(w.slice(q, q + 3).join(' '));
  // "i respect it" says nothing new next to "and i respect"
  const phrases: string[] = [];
  const halves = (p: string) => [p.split(' ').slice(0, 2).join(' '), p.split(' ').slice(1).join(' ')];
  for (const [p, k] of top(pairs)) {
    if (k < Math.max(4, once.length * 0.005) || phrases.length === 5) break;
    if (!phrases.some((q) => halves(q).some((x) => halves(p).includes(x)))) phrases.push(p);
  }
  if (phrases.length) habits.push(`Phrases of mine that come back: ${phrases.map((p) => `"${p}"`).join(', ')}`);

  return { n, facts, habits, posts: once.filter((s) => wordCount(s) >= 2 && s.length <= 1500) };
}
const COMMON = new Set(
  `about after again also always another around back because been before being better between both came cant could didnt does doesnt doing done dont down each else even ever every
  everyone everything find first from gets getting give goes going good have havent hell here into isnt itll its ive just keep know last least less like literally little long look made make
  makes many maybe more most much must need never next nothing okay only other over people please pretty probably real really right said same seems shes should since some someone something
  still such sure take than thank thanks that thats their them then there theres these they theyre thing things think this those though through time today tomorrow took trying under until
  used using very wait want wants wasnt week well went were what whats when where which while will with without wont work would wouldnt year years yeah yesterday youll your youre youve`
    .split(/\s+/),
);

// Half of the examples are the best liked, and the rest are spread over the others, so the everyday tone
// comes through along with the hits.
export function examples(v: Voice, count: number): string[] {
  const best = v.posts.slice(0, Math.ceil(count / 2));
  const rest = v.posts.slice(best.length);
  const more = Math.min(count - best.length, rest.length);
  for (let q = 0; q < more; q++) best.push(rest[Math.floor(((q + 0.5) * rest.length) / more)]);
  return best;
}

export function voicePrompt(v: Voice, o: { topic: string; count: number; what: 'posts' | 'replies' }): string {
  const ex = examples(v, o.count);
  const one = o.what === 'posts' ? 'post' : 'reply';
  return `Write ${o.what} for X in my voice. Below are my writing habits, measured on ${v.n.toLocaleString('en-US')} ${v.n === 1 ? one : o.what} of mine, and ${ex.length} real ones to learn from.

How I write:
${v.habits.map((s) => '- ' + s.replace(/my posts/g, `my ${o.what}`).replace(/^My posts/, `My ${o.what}`)).join('\n')}

<examples>
${ex.map((s) => `<${one}>\n${s}\n</${one}>`).join('\n')}
</examples>

When you write as me:
- Keep to these habits, the length and the small letters included, even where a style guide would not
- Take the way the examples sound and leave their content alone
- Do not make up facts, numbers or things that happened to me, and leave a [gap] where I should fill one in
- No hashtags, emoji or stock phrases unless my own ${o.what} have them
- Write in the language my ${o.what} are in

${o.topic.trim() ? `Write 5 ${o.what} about ${o.topic.trim().replace(/[.\s]+$/, '')}. Make them different from each other, and number them.` : `Tell me in one line how my voice sounds to you, then ask me what to write about.`}
`;
}
