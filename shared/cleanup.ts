// Old posts the visitor may not want up any more, found by their words in the visitor's own browser. The
// lists only point at posts worth a second look, and whether one goes is up to the visitor, on X.
import type { Tweet } from './types.ts';
import { marks, term } from './search.ts';

export type GroupId = 'rude' | 'politics' | 'calls' | 'promo' | 'quiet' | 'late' | 'own';
export const GROUPS: { id: GroupId; name: string; about: string }[] = [
  { id: 'rude', name: 'Swearing and insults', about: 'Words a new boss or a client would notice first' },
  { id: 'politics', name: 'Politics', about: 'Names and topics people still fight about years later' },
  { id: 'calls', name: 'Calls and promises', about: 'Price targets, guaranteed wins and other things the market had a say in' },
  { id: 'promo', name: 'Promos and referral links', about: 'Codes, giveaways and "retweet and follow", most of them long over' },
  { id: 'quiet', name: 'Zero likes', about: 'Your own posts and quotes that nobody liked, a week old or more' },
  { id: 'late', name: 'After 1 AM', about: 'Posts and quotes sent between 1 and 5 AM your time' },
  { id: 'own', name: 'Your own words', about: 'A name, an old job, a project you left' },
];

// A pattern that has to stand as words of its own.
const words = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list.replace(/\s*\n\s*/g, '')})(?![\\p{L}\\p{N}_])`, 'giu');

const FIND: Partial<Record<GroupId, RegExp[]>> = {
  rude: [
    words(`f+u+c+k\\p{L}*|motherf\\p{L}+|wtf|stfu|gtfo|kys|sh[i1]t\\p{L}*|bullsh\\p{L}+|b[i1]tch\\p{L}*|assh[o0]le\\p{L}*|dumbass|jackass|bastards?|cunts?|d[i1]ckheads?|
      pricks?|twats?|wank\\p{L}*|douche\\p{L}*|whores?|sluts?|retard\\p{L}*|fag(?:g?ot)?s?|nigg\\p{L}+|idiots?|morons?|losers?|pathetic|shut up|kill yourself|
      puta\\p{L}*|mierda|joder|cabr[oó]n\\p{L}*|pendejo\\p{L}*`),
    words(`бля\\p{L}*|ху[йеяи]\\p{L}*|пизд\\p{L}*|[её]б\\p{L}*|за[её]б\\p{L}*|муда\\p{L}*|сук[аи]|дебил\\p{L}*|идиот\\p{L}*`),
  ],
  politics: [
    words(`trump\\p{L}*|biden|kamala|obama|hillary|maga|republicans?|democrats?|gop|liberals?|leftists?|right[- ]wing|left[- ]wing|woke|feminis\\p{L}+|abortions?|
      immigrants?|immigration|gun control|putin|zelensky|netanyahu|hamas|israel\\p{L}*|palestin\\p{L}+|gaza|ukrain\\p{L}+|russia\\p{L}*|brexit|elections?|
      anti-?vax\\p{L}*|communis\\p{L}+|fascis\\p{L}+|nazis?`),
  ],
  calls: [
    words(`to the moon|guaranteed|can(?:['’]?t|not) (?:lose|go wrong|go (?:any )?lower)|easy (?:money|\\d+x)|free money|buy the dip|buy now|(?:next|easily|potential|at least) \\d{1,4}x|
      \\d{2,4}x (?:gem|from here|incoming|potential|minimum|easily)|1000?x|generational (?:wealth|entry|buy)|last chance to (?:buy|get in)|price targets?|
      (?:will|going to|gonna) (?:hit|reach|flip) \\$?\\d[\\d.,]*[kmb]?|(?:will|gonna) (?:moon|pump)|\\$?\\d[\\d.,]*[kmb]? (?:by (?:eoy|eom|the end of|q[1-4]|20\\d\\d)|eoy|incoming)|
      undervalued|mark my words|screenshot this|nfa|(?:not )?financial advice`),
  ],
  promo: [
    words(`ref(?:erral)? (?:link|code)s?|refcode|use my (?:code|link|ref)|my ref(?:erral)?|sign ?up (?:with|using|via|through) my|promo ?codes?|discount codes?|coupon codes?|giveaways?|give away|
      whitelist|wl spots?|(?:rt|retweet|repost|like)(?: this)? ?(?:and|&|\\+|,) ?(?:rt|retweet|repost|follow)|follow ?(?:and|&|\\+|,) ?(?:rt|retweet|repost|like)|tag (?:\\d+|two|three|your) friends?|
      drop your (?:wallet|address|evm|sol|handle)s?|link in (?:my )?bio|dm me (?:for|to)|sponsored|paid partnership`),
    /#(?:ad|sponsored)\b/gi,
  ],
};

export const splitWords = (raw: string) => raw.split(/[,\n]+/).map((s) => s.trim()).filter((s) => s.length > 1).slice(0, 40);

// What to mark in the posts of a group.
export const groupMarks = (id: GroupId, own: string[] = []): RegExp[] => (id === 'own' ? own.map(term) : (FIND[id] ?? []));

// Every group's posts, newest first. hourOf: the visitor's local hour of a moment.
export function sweep(tweets: Tweet[], now: number, hourOf: (t: number) => number, own: string[] = []): Record<GroupId, Tweet[]> {
  const out = Object.fromEntries(GROUPS.map((g) => [g.id, [] as Tweet[]])) as Record<GroupId, Tweet[]>;
  const mine = groupMarks('own', own);
  for (const t of [...tweets].sort((a, b) => b.t - a.t)) {
    // the handle a reply opens with and the letters of a link are not the visitor's words
    const text = t.text.replace(/https?:\/\/\S+/g, ' ').replace(/^(@\w+\s+)+/, '');
    for (const id of ['rude', 'politics', 'calls', 'promo'] as const) if (marks(text, FIND[id]!).length) out[id].push(t);
    if (mine.length && marks(t.text, mine).length) out.own.push(t);
    if (t.kind === 'reply') continue;
    if (t.likes === 0 && now - t.t > 7 * 86_400_000) out.quiet.push(t);
    const h = hourOf(t.t);
    if (h >= 1 && h < 5) out.late.push(t);
  }
  return out;
}
