// Made-up year for any handle. Used when no data key is configured, so the whole site can be
// seen and tested for free. Deterministic: the same handle always gets the same year.
import type { Dataset, Tweet } from './types.ts';

function rng(seedStr: string) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const CRYPTO = [
  'gm. charts look terrible, vibes immaculate',
  'gm to everyone except the dev who moved the TGE again',
  'farming points on $HYPE until my wrists give out',
  'the airdrop was 40 dollars. I spent 300 on gas. this is fine',
  'rotated from $SOL to $ETH at the exact wrong moment, as is tradition',
  '$BTC does not care about your feelings or your leverage',
  'onchain volume is back and so is my worst behavior',
  'new L2 just dropped. it is the same L2',
  'not selling. cannot sell. forgot the seed phrase',
  'perps are a tax on people who think they are early',
  'still early. said that in 2021 too',
  'memecoin season ended while I was reading the docs',
  'what if the real airdrop was the points we farmed along the way?',
  'bullish on $ENA, bearish on my ability to hold anything for a week',
  'what I check before touching any new protocol:\n\n1. who funded it\n2. whether the team is public\n3. what the points are actually for\n4. the unlock schedule\n\nskip one and you are the exit liquidity',
];
const AI = [
  'spent 4 hours writing a prompt to save 20 minutes',
  'Claude wrote the whole thing and I took the credit in standup',
  'every agent demo works until you ask it to do the second step',
  'AGI is two years away, same as last year, same as next year',
  'new model dropped, benchmarks up, my job still weirdly here',
  'vibe coding is great until the vibe is a production incident',
  'the eval passed. the eval was wrong. the model knew',
  'context window got bigger. my attention span did not',
  'asked GPT to review my code. it apologized to me',
  'prompt engineering is just writing clearly with extra steps',
  'my agents are talking to each other and I have not been invited',
  'is anyone actually using MCP in prod or are we all just posting about it?',
  'my whole AI setup this year:\n\n→ one chat model for drafts\n→ one agent for the boring tickets\n→ a notes app for the prompts that worked\n\nno, I will not be sharing the prompts',
];
const GENERAL = [
  'coffee number three and the day has not started',
  'why is every meeting an email and every email a meeting?',
  'I have nothing to add but I am going to post anyway',
  'the algorithm showed me this at 2am and now it is my whole personality',
  'hot take: it was fine. everything was fine. log off',
  'reading the replies was a mistake, as always',
  'I AM BEGGING THIS APP TO SHOW ME SOMETHING ELSE',
  'new year same drafts folder',
  'went outside today. would not recommend, no dark mode',
  'someone explain to me why this went viral',
  'unpopular opinion that is actually extremely popular: weekends should be longer',
  'this could have been a group chat message',
  'thread: 14 things I learned this year that you did not ask about. First, sleep matters more than anyone admits and I say this as someone who posts at night. Second, nobody reads past the second point of a thread, which is why the good stuff is always at the end where it is safe.',
  'today so far:\n\n- coffee\n- one meeting that should have been an email\n- this post\n\nproductive day honestly',
];
const REPLY = ['this', 'huge if true', 'source?', 'you were so close to getting it', 'we are so back', 'saving this', 'respectfully, no', 'lol', 'say more?', 'counterpoint: nah', 'needed this today', 'unfollow (affectionate)', '😭😭', 'lol 😂', 'real 🫡', 'this 👀'];
const PEOPLE = ['elonmusk', 'naval', 'pmarca', 'sama', 'balajis', 'levelsio', 'cobie', 'karpathy', 'paulg', 'vitalikbuterin', 'swyx', 'dril'];
const TAGS = ['buildinpublic', 'crypto', 'ai', 'airdrop', 'gm', 'opensource'];

export function demoDataset(handle: string, year: number, now = Date.now()): Dataset {
  const r = rng(handle.toLowerCase());
  const kindRoll = r();
  const kind = kindRoll < 0.4 ? 'crypto' : kindRoll < 0.7 ? 'ai' : 'general';
  const pool = kind === 'crypto' ? [...CRYPTO, ...CRYPTO, ...GENERAL] : kind === 'ai' ? [...AI, ...AI, ...GENERAL] : [...GENERAL, ...GENERAL, ...AI.slice(0, 3)];
  const total = Math.round(250 + r() ** 2 * 2600);
  const followers = Math.round(300 * 10 ** (r() * 2.6));
  const replyBias = 0.15 + r() * 0.6;
  const nightOwl = r() < 0.35;
  const peak = nightOwl ? 23 + Math.floor(r() * 4) : 9 + Math.floor(r() * 11);
  const start = Date.UTC(year, 0, 1);
  const end = Math.min(now, Date.UTC(year + 1, 0, 1) - 1);
  const friends = [...PEOPLE].sort(() => r() - 0.5).slice(0, 7);
  const hot = Math.floor(r() * 12);
  const quietFrom = start + r() * (end - start) * 0.8;
  const quietLen = (6 + r() * 20) * 86_400_000;

  const tweets: Tweet[] = [];
  for (let i = 0; i < total; i++) {
    let t = start + r() * (end - start);
    if (r() < 0.25) t = Date.UTC(year, hot, 1) + r() * 28 * 86_400_000;
    if (t > quietFrom && t < quietFrom + quietLen) continue;
    if (t > end) continue;
    const d = new Date(t);
    const h = (peak + Math.round((r() + r() + r() - 1.5) * 7) + 24) % 24;
    d.setUTCHours(h, Math.floor(r() * 60));
    const roll = r();
    const k: Tweet['kind'] = roll < replyBias ? 'reply' : roll < replyBias + 0.1 ? 'quote' : 'post';
    const to = k === 'reply' ? friends[Math.floor(r() ** 2 * friends.length)] : undefined;
    let text = k === 'reply' && r() < 0.6 ? REPLY[Math.floor(r() * REPLY.length)] : pool[Math.floor(r() * pool.length)];
    if (k === 'reply') text = `@${to} ${text}`;
    const viral = r() < 0.012 ? 30 + r() * 200 : 1;
    const views = Math.round((followers * (0.05 + r() * 0.5) + 20) * viral * (k === 'reply' ? 0.25 : 1));
    const likes = Math.round(views * (0.004 + r() * 0.03));
    const ratioed = r() < 0.004;
    tweets.push({
      id: String(1_900_000_000_000 + i),
      t: d.getTime(),
      text,
      likes,
      reposts: Math.round(likes * (0.05 + r() * 0.15)),
      replies: ratioed ? likes * 3 + 25 : Math.round(likes * (0.03 + r() * 0.12)),
      quotes: Math.round(likes * r() * 0.03),
      views,
      bookmarks: Math.round(likes * r() * 0.2),
      kind: k,
      to,
      mentions: r() < 0.08 ? [friends[Math.floor(r() * friends.length)]] : [],
      tags: r() < 0.06 ? [TAGS[Math.floor(r() * TAGS.length)]] : [],
      links: r() < 0.12 ? 1 : 0,
      ...(k !== 'reply' && i % 6 === 0 ? { media: true } : {}),
    });
  }
  // one reply spree: a few dozen posts inside a single hour, as heavy posters have
  const spreeAt = start + Math.floor(r() * Math.max(1, (end - start) / 3_600_000)) * 3_600_000;
  const spree = 20 + Math.floor(r() * 60);
  for (let i = 0; i < spree && spreeAt < end; i++) {
    const to = friends[Math.floor(r() * friends.length)];
    const likes = Math.round(r() * 6);
    tweets.push({
      id: String(1_950_000_000_000 + i),
      t: spreeAt + Math.floor(r() * 3_600_000),
      text: `@${to} ${REPLY[Math.floor(r() * REPLY.length)]}`,
      likes,
      reposts: 0,
      replies: Math.round(r() * 2),
      quotes: 0,
      views: Math.round(40 + r() * 400),
      bookmarks: 0,
      kind: 'reply',
      to,
      mentions: [],
      tags: [],
      links: 0,
    });
  }
  tweets.sort((a, b) => b.t - a.t);
  return {
    user: {
      handle,
      name: handle.replace(/[_\d]+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase()) || handle,
      bio: 'A made-up account until a data key is connected',
      avatar: '',
      followers,
      following: Math.round(200 + r() * 1500),
      verified: r() < 0.4,
      joined: new Date(Date.UTC(2010 + Math.floor(r() * 14), Math.floor(r() * 12), 1)).toISOString(),
      lifetimePosts: total * (2 + Math.floor(r() * 8)),
    },
    tweets,
    year,
    fetchedAt: now,
    partial: false,
    demo: true,
  };
}
