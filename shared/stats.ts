// Turns a year of tweets into the numbers the cards show. Pure functions, no I/O.
import type { AiTake, Axis, Dataset, Flavor, Recap, TopPost, Tweet } from './types.ts';
import { archetypeFor, awardsFor, jokesFor } from './fun.ts';
import { dayOfYear, daysOfYear } from './analytics.ts';

const DAY = 86_400_000;

const STOP = new Set(
  `the a an and or but if then so than that this these those is are was were be been being am i you he she it we they me my your his her its our their
  to of in on at for with from by as about into over after before up down out off not no yes do does did done have has had will would can could should may might must
  just like get got one all any some more most much many very really too also only even still now here there what which who whom when where why how
  im its dont cant wont didnt isnt thats youre ive ill theyre weve doesnt wasnt arent lol amp rt via new going go make made want need know think see say said time people thing things way day today
  been than them us back good well being because while every own same other each few between both such make makes take year years`.split(/\s+/),
);

const CRYPTO =
  /\b(btc|bitcoin|eth|ethereum|sol|solana|crypto|airdrop|airdrops|defi|onchain|on-chain|memecoin|memecoins|altcoin|alts|wagmi|ngmi|hodl|rug|rugged|staking|perps|perp|dex|cex|nft|nfts|token|tokens|tge|mainnet|testnet|points|farming|degen|binance|bybit|hyperliquid|stablecoin|usdt|usdc|l2|bullish|bearish|pump|dump|gm)\b/i;
const AI =
  /\b(ai|llm|llms|gpt|chatgpt|claude|gemini|grok|openai|anthropic|agents?|agentic|prompt|prompts|prompting|model|models|inference|fine-?tun\w*|tokens? per|agi|asi|copilot|cursor|vibe ?cod\w*|mcp|rag|diffusion|transformer|benchmark|evals?)\b/i;

export const num = (n: number): string => {
  const a = Math.abs(n);
  // (999,950 is 1M and not 1000K)
  if (a >= 999.5e6) return trim(n / 1e9) + 'B';
  if (a >= 999.5e3) return trim(n / 1e6) + 'M';
  if (a >= 1e4) return trim(n / 1e3) + 'K';
  return Math.round(n).toLocaleString('en-US');
};
const trim = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, ''));

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MON = MONTHS.map((m) => m.slice(0, 3).toUpperCase());
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;

export function dayToDate(year: number, day: number): string {
  const d = new Date(Date.UTC(year, 0, 1 + day));
  return `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}`;
}

const topPost = (t: Tweet): TopPost => ({
  id: t.id,
  text: t.text,
  likes: t.likes,
  views: t.views,
  replies: t.replies,
  reposts: t.reposts,
  bookmarks: t.bookmarks,
  date: t.t,
  kind: t.kind,
  ...(t.to ? { to: t.to } : {}),
});

function countTop<K extends string>(items: string[], limit: number, key: K): ({ count: number } & Record<K, string>)[] {
  const m = new Map<string, number>();
  for (const it of items) m.set(it, (m.get(it) ?? 0) + 1);
  return [...m.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([v, count]) => ({ [key]: v, count }) as { count: number } & Record<K, string>);
}

// tzOffset: minutes to add to UTC to get the viewer's local time (e.g. +180 for UTC+3).
export function buildRecap(data: Dataset, tzOffset = 0, ai: AiTake | null = null): Recap {
  const { user, year } = data;
  const shift = tzOffset * 60_000;
  const yearStart = Date.UTC(year, 0, 1);
  const daysInYear = Math.round((Date.UTC(year + 1, 0, 1) - yearStart) / DAY);
  const tweets = data.tweets.filter((t) => {
    const d = Math.floor((t.t + shift - yearStart) / DAY);
    return d >= 0 && d < daysInYear;
  });

  const months = Array(12).fill(0) as number[];
  const monthLikes = Array(12).fill(0) as number[];
  const weekdays = Array(7).fill(0) as number[];
  const hours = Array(24).fill(0) as number[];
  const days = Array(daysInYear).fill(0) as number[];
  const dayViews = Array(daysInYear).fill(0) as number[];
  let likes = 0, reposts = 0, repliesGot = 0, views = 0, bookmarks = 0, words = 0;
  let originals = 0, replies = 0, quotes = 0, questions = 0, shouts = 0, withLinks = 0;
  let crypto = 0, aiCount = 0, gm = 0;
  const people: string[] = [];
  const tags: string[] = [];
  const cash: string[] = [];
  const vocab: string[] = [];
  let longest: Recap['longest'] = null;

  for (const t of tweets) {
    const local = new Date(t.t + shift);
    const m = local.getUTCMonth();
    months[m]++;
    monthLikes[m] += t.likes;
    weekdays[(local.getUTCDay() + 6) % 7]++;
    hours[local.getUTCHours()]++;
    const di = Math.floor((t.t + shift - yearStart) / DAY);
    days[di]++;
    dayViews[di] += t.views;
    likes += t.likes;
    reposts += t.reposts;
    repliesGot += t.replies;
    views += t.views;
    bookmarks += t.bookmarks;
    if (t.kind === 'reply') replies++;
    else if (t.kind === 'quote') quotes++;
    else originals++;

    const clean = t.text.replace(/https?:\/\/\S+/g, ' ').replace(/^(@\w+\s+)+/, '');
    const w = clean.split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x));
    words += w.length;
    if (!longest || w.length > longest.words) longest = { words: w.length, text: clean.trim() };
    if (clean.includes('?')) questions++;
    const letters = clean.replace(/[^\p{L}]/gu, '');
    if (letters.length >= 12 && letters === letters.toUpperCase()) shouts++;
    if (t.links > 0) withLinks++;
    if (CRYPTO.test(clean) || /\$[A-Za-z]{2,8}\b/.test(clean)) crypto++;
    if (AI.test(clean)) aiCount++;
    if (/^\s*gm\b/i.test(clean)) gm++;

    if (t.to && t.to.toLowerCase() !== user.handle.toLowerCase()) people.push(t.to.toLowerCase());
    for (const mn of t.mentions) {
      const h = mn.toLowerCase();
      if (h !== user.handle.toLowerCase() && h !== t.to?.toLowerCase()) people.push(h);
    }
    for (const h of t.tags) tags.push(h.toLowerCase());
    for (const c of clean.match(/\$[A-Za-z]{2,8}\b/g) ?? []) cash.push(c.toUpperCase());
    for (const raw of w) {
      const x = raw.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').replace(/[’']/g, '');
      if (x.length >= 3 && x.length <= 18 && !STOP.has(x) && !raw.startsWith('@') && !raw.startsWith('$') && !raw.startsWith('#')) vocab.push(x);
    }
  }

  // the posts read one by one: all of the year's, or from X Analytics files alone only the last weeks
  const read = tweets.length;
  let posts = read;
  // The X archive keeps no views. The days of an X Analytics file stand in for them, and say what the
  // posts cannot (follows, profile visits); without the file, a yearly total typed in from it does.
  const fromFile = daysOfYear(data.analytics, year).filter((d) => {
    const i = dayOfYear(d.date, year);
    return i >= 0 && i < daysInYear;
  });
  let analytics: Recap['analytics'];
  if (fromFile.length) {
    const sum = (f: (d: (typeof fromFile)[number]) => number) => fromFile.reduce((a, d) => a + f(d), 0);
    views = sum((d) => d.views);
    dayViews.fill(0);
    for (const d of fromFile) dayViews[dayOfYear(d.date, year)] = d.views;
    if (!repliesGot) repliesGot = sum((d) => d.replies);
    if (!bookmarks) bookmarks = sum((d) => d.bookmarks);
    const at = fromFile.map((d) => dayOfYear(d.date, year));
    analytics = { follows: sum((d) => d.follows), unfollows: sum((d) => d.unfollows), visits: sum((d) => d.visits), from: Math.min(...at), to: Math.max(...at) };
  }
  // X Analytics files alone: the year is told by the days, which count the posts written but not the
  // replies (X leaves them out of Create Post), and the likes, reposts and replies that came in that
  // day, old posts' too. The posts file only lends its recent posts to the hours, words and the best one.
  const only = data.source === 'analytics' && !!analytics;
  if (only) {
    for (const list of [days, months, monthLikes, weekdays]) list.fill(0);
    likes = reposts = repliesGot = bookmarks = 0;
    for (const d of fromFile) {
      const on = new Date(d.date + 'T00:00:00Z');
      days[dayOfYear(d.date, year)] = d.posts;
      months[on.getUTCMonth()] += d.posts;
      monthLikes[on.getUTCMonth()] += d.likes;
      weekdays[(on.getUTCDay() + 6) % 7] += d.posts;
      likes += d.likes;
      reposts += d.reposts;
      repliesGot += d.replies;
      bookmarks += d.bookmarks;
    }
    posts = days.reduce((a, b) => a + b, 0);
    originals = posts;
    replies = quotes = 0;
  }
  const typed = !fromFile.length && views === 0 && (data.reach ?? 0) > 0;
  if (typed) views = data.reach!;
  const reachTyped = !!fromFile.length || typed;
  const byLikes = [...tweets].sort((a, b) => b.likes - a.likes || b.views - a.views);
  const byViews = [...tweets].sort((a, b) => b.views - a.views);
  const sortedViews = tweets.map((t) => t.views).sort((a, b) => a - b);
  const ratioT = tweets
    .filter((t) => t.replies > t.likes && t.replies >= 10)
    .sort((a, b) => b.replies - b.likes - (a.replies - a.likes))[0];

  let streak = 0, run = 0, silence = 0, gap = 0, activeDays = 0;
  let busiest: Recap['busiest'] = null;
  // the days the data covers: to the day it was read, or to the last day of the X Analytics file
  const lastDay = only ? analytics!.to : Math.min(daysInYear - 1, Math.floor((data.fetchedAt + shift - yearStart) / DAY));
  const firstDay = only ? analytics!.from : data.partial && tweets.length ? days.findIndex((c) => c > 0) : 0;
  for (let d = 0; d <= lastDay; d++) {
    const c = days[d];
    if (c > 0) {
      activeDays++;
      run++;
      streak = Math.max(streak, run);
      gap = 0;
      if (!busiest || c > busiest.count) busiest = { day: d, count: c };
    } else {
      run = 0;
      if (d >= firstDay) {
        gap++;
        silence = Math.max(silence, gap);
      }
    }
  }

  const peakHour = hours.indexOf(Math.max(...hours));
  const night = hours.slice(0, 5).reduce((a, b) => a + b, 0);
  const bestMonth = months.indexOf(Math.max(...months));
  const share = (n: number) => (read ? n / read : 0);
  const cryptoShare = share(crypto);
  const aiShare = share(aiCount);
  const flavor: Flavor = cryptoShare >= 0.12 && cryptoShare >= aiShare ? 'crypto' : aiShare >= 0.12 ? 'ai' : 'general';
  const cashtags = countTop(cash, 5, 'tag');

  const flavorFacts: Recap['flavorFacts'] = [];
  if (flavor === 'crypto') {
    flavorFacts.push({ label: 'posts about crypto', value: Math.round(cryptoShare * 100) + '%' });
    flavorFacts.push({ label: 'times you opened with gm', value: num(gm) });
    const named = new Set(cash).size;
    flavorFacts.push({ label: named === 1 ? 'ticker named' : 'different tickers named', value: num(named) });
    if (cashtags[0]) flavorFacts.push({ label: 'most shilled ticker', value: cashtags[0].tag });
  } else if (flavor === 'ai') {
    const said = (re: RegExp) => tweets.filter((t) => re.test(t.text)).length;
    flavorFacts.push({ label: 'posts about AI', value: Math.round(aiShare * 100) + '%' });
    flavorFacts.push({ label: 'posts mentioning agents', value: num(said(/\bagent(s|ic)?\b/i)) });
    flavorFacts.push({ label: 'posts mentioning AGI', value: num(said(/\bagi\b/i)) });
    flavorFacts.push({ label: 'posts naming a model', value: num(said(/\b(gpt|claude|gemini|grok|llama)\b/i)) });
  }

  const avgWords = read ? words / read : 0;
  const week = weekdays.reduce((a, b) => a + b, 0);
  const weekend = week ? (weekdays[5] + weekdays[6]) / week : 0;
  const sorted = [...months].sort((a, b) => b - a);
  const burst = posts ? (sorted[0] + sorted[1]) / posts : 0;
  const nightLean = share(hours.slice(20).reduce((a, b) => a + b, 0) + night);
  const axes: Axis[] = [
    axis('voice', 'Poster', 'Replier', 'P', 'R', share(replies)),
    axis('clock', 'Day', 'Night', 'D', 'N', Math.min(1, nightLean * 1.6)),
    axis('length', 'Short', 'Long', 'S', 'L', Math.min(1, avgWords / 32)),
    axis('rhythm', 'Steady', 'Bursty', 'T', 'B', Math.min(1, Math.max(0, (burst - 1 / 6) / 0.4))),
  ];

  const base = {
    year,
    tz: tzOffset,
    user,
    demo: data.demo,
    partial: data.partial,
    ...(data.past ? { past: true } : {}),
    since: tweets.length ? Math.min(...tweets.map((t) => t.t)) : yearStart,
    posts,
    originals,
    replies,
    quotes,
    likes,
    reposts,
    repliesGot,
    views,
    reachTyped,
    ...(analytics ? { analytics } : {}),
    bookmarks,
    words,
    avgLikes: posts ? likes / posts : 0,
    medianViews: sortedViews.length ? sortedViews[Math.floor(sortedViews.length / 2)] : 0,
    top: byLikes.slice(0, 5).map(topPost),
    mostViewed: byViews[0] ? topPost(byViews[0]) : null,
    ratio: ratioT ? topPost(ratioT) : null,
    longest,
    months,
    monthLikes,
    bestMonth,
    weekdays,
    hours,
    peakHour,
    nightShare: share(night),
    days,
    dayViews,
    activeDays,
    streak,
    silence,
    busiest,
    // the posts file cuts the handles replies open with, so the people found in it would be a guess
    people: only ? [] : countTop(people, 20, 'handle'),
    hashtags: countTop(tags, 5, 'tag'),
    cashtags,
    wordsTop: countTop(vocab, 8, 'word'),
    questions,
    shouts,
    linkShare: share(withLinks),
    avgWords,
    flavor,
    cryptoShare,
    aiShare,
    gm,
    flavorFacts,
    axes,
    code: axes.map((a) => a.letter).join(''),
    weekendShare: weekend,
  };
  const faces: Record<string, string> = {};
  for (const p of base.people) if (data.faces?.[p.handle]) faces[p.handle] = data.faces[p.handle];
  const full: RecapBase = { ...base, faces, ...smallFacts(tweets, shift, yearStart, likes, withLinks, night, vocab) };
  if (only) {
    full.span = analytics!.to - analytics!.from + 1; // what was read is the days of the file
    full.recent = read ? { from: Math.min(...tweets.map((t) => t.t)), to: Math.max(...tweets.map((t) => t.t)), count: read } : { from: 0, to: 0, count: 0 };
  }
  const archetype = archetypeFor(full);
  return { ...full, archetype, awards: awardsFor(full), jokes: jokesFor(full), ai };
}

// The smaller facts: the wildest hour, the latest night, the posts nobody liked, the habits.
function smallFacts(tweets: Tweet[], shift: number, yearStart: number, likes: number, linked: number, nightPosts: number, vocab: string[]) {
  const chrono = [...tweets].sort((a, b) => a.t - b.t);
  const firstT = chrono[0];
  const lastT = chrono[chrono.length - 1];
  const dayOf = (t: Tweet) => Math.floor((t.t + shift) / DAY);
  const span = firstT ? dayOf(lastT) - dayOf(firstT) + 1 : 0; // calendar days, viewer's time

  // the clock hour with the most posts
  const hourly = new Map<number, Tweet[]>();
  for (const t of chrono) {
    const key = Math.floor((t.t + shift) / 3_600_000);
    const list = hourly.get(key);
    if (list) list.push(t);
    else hourly.set(key, [t]);
  }
  let burst: Recap['burst'] = null;
  for (const [key, list] of hourly)
    if (!burst || list.length > burst.count)
      burst = {
        day: Math.floor((key * 3_600_000 - yearStart) / DAY),
        hour: key % 24,
        count: list.length,
        minutes: list.map((t) => new Date(t.t + shift).getUTCMinutes()),
      };

  // the night: a posting day runs from 5 AM to 5 AM
  const mins = (t: Tweet) => {
    const d = new Date(t.t + shift);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  };
  const late = (t: Tweet) => (mins(t) - 300 + 1440) % 1440;
  let latestT: Tweet | undefined;
  let earliestT: Tweet | undefined;
  for (const t of chrono) {
    if (!latestT || late(t) > late(latestT)) latestT = t;
    if (!earliestT || late(t) < late(earliestT)) earliestT = t;
  }

  // likes
  const byLikes = chrono.map((t) => t.likes).sort((a, b) => b - a);
  const zeroLikes = byLikes.filter((v) => v === 0).length;
  const medianLikes = byLikes.length ? byLikes[Math.floor(byLikes.length / 2)] : 0;
  const topTenShare = likes ? byLikes.slice(0, 10).reduce((a, b) => a + b, 0) / likes : 0;
  const best = chrono.filter((t) => t.kind === 'reply').sort((a, b) => b.likes - a.likes || b.views - a.views)[0];
  const bestReply = best && best.likes > 0 ? best : undefined;
  const bestReplyBeat = bestReply && chrono.length ? chrono.filter((t) => t.likes < bestReply.likes).length / chrono.length : 0;

  // the month that earned most per post, among months with enough posts to count
  const per = Array.from({ length: 12 }, () => [0, 0]);
  for (const t of chrono) {
    const m = new Date(t.t + shift).getUTCMonth();
    per[m][0]++;
    per[m][1] += t.likes;
  }
  const enough = Math.max(5, chrono.length * 0.04);
  let bestLikesMonth = -1;
  per.forEach(([n, l], m) => {
    if (n >= enough && (bestLikesMonth < 0 || l / n > per[bestLikesMonth][1] / per[bestLikesMonth][0])) bestLikesMonth = m;
  });

  // habits
  const emo: string[] = [];
  let emojiPosts = 0;
  const said = new Map<string, number>();
  for (const t of chrono) {
    const clean = t.text.replace(/https?:\/\/\S+/g, ' ').replace(/^(@\w+\s+)+/, '');
    const found = clean.match(/\p{Extended_Pictographic}/gu);
    if (found) {
      emojiPosts++;
      emo.push(...found);
    }
    const whole = clean.toLowerCase().replace(/[\s.!?,]+$/g, '').replace(/\s+/g, ' ').trim();
    if (whole.length >= 2 && whole.length <= 40 && /\p{L}/u.test(whole)) said.set(whole, (said.get(whole) ?? 0) + 1);
  }
  const top = [...said.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0];

  return {
    span,
    first: firstT ? topPost(firstT) : null,
    firstAt: firstT ? mins(firstT) : 0,
    likeBuckets: buckets(byLikes),
    last: lastT ? topPost(lastT) : null,
    burst,
    latest: latestT ? topPost(latestT) : null,
    latestAt: latestT ? mins(latestT) : 0,
    earliest: earliestT ? topPost(earliestT) : null,
    earliestAt: earliestT ? mins(earliestT) : 0,
    zeroLikes,
    medianLikes,
    topTenShare,
    bestReply: bestReply ? topPost(bestReply) : null,
    bestReplyBeat,
    bestLikesMonth,
    emoji: countTop(emo, 5, 'e'),
    emojiPosts,
    catchphrase: top && top[1] >= 3 ? { text: top[0], count: top[1] } : null,
    vocabSize: new Set(vocab).size,
    linked,
    nightPosts,
  };
}

// Posts by likes received: 0, 1, 2, 3-5, 6-10... Empty groups at the top end are dropped.
function buckets(likes: number[]) {
  const edges = [0, 1, 2, 3, 6, 11, 51, 101, 501, 1001, 5001];
  const label = (i: number) => {
    const a = edges[i];
    const b = edges[i + 1] - 1;
    if (i === edges.length - 1) return `${num(a)}+`;
    return a === b ? String(a) : `${num(a)}–${num(b)}`;
  };
  const out = edges.map((_, i) => ({ label: label(i), count: 0 }));
  for (const v of likes) {
    let i = edges.length - 1;
    while (v < edges[i]) i--;
    out[i].count++;
  }
  while (out.length > 6 && out[out.length - 1].count === 0) out.pop();
  return out;
}

function axis(key: string, left: string, right: string, l: string, r: string, lean: number): Axis {
  return { key, left, right, letter: lean >= 0.5 ? r : l, lean };
}

export type RecapBase = Omit<Recap, 'archetype' | 'awards' | 'jokes' | 'ai'> & { weekendShare: number };

// Minutes after midnight as a clock reading: 291 -> '4:51 AM'.
export const clockLabel = (m: number) => {
  const h = Math.floor(m / 60) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

// The second headline number: views, or words when the source has no view counts (an X archive).
// A count typed by hand, as X Analytics shows it or as people write it: "12.4M", "12,4M", "845K",
// "12,400,000", "12 400 000". 0 when it is not one.
export function readCount(raw: string): number {
  const m = raw.replace(/[\s '’]/g, '').match(/^(\d[\d.,]*)([kmb])?$/i);
  if (!m) return 0;
  const mult = ({ k: 1e3, m: 1e6, b: 1e9 } as Record<string, number>)[(m[2] ?? '').toLowerCase()] ?? 1;
  // thousands grouped by commas or dots only without a letter; with one, the comma is a decimal point
  const s = mult === 1 && /^\d{1,3}([.,]\d{3})+$/.test(m[1]) ? m[1].replace(/[.,]/g, '') : m[1].replace(/,/g, '.');
  if ((s.match(/\./g) ?? []).length > 1) return 0;
  const n = Math.round(parseFloat(s) * mult);
  return Number.isFinite(n) && n > 0 && n < 1e12 ? n : 0;
}

export const headline =(r: { views: number; words: number }): [string, string] => (r.views > 0 ? ['Views', num(r.views)] : ['Words', num(r.words)]);
