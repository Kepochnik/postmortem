// Shared data shapes. The server stores compact tweets and builds a Recap from them on request
// (the viewer's time zone changes the clock and calendar cards, so the recap itself is not cached).

export interface XUser {
  handle: string;
  name: string;
  bio: string;
  avatar: string; // remote URL, proxied through /api/avatar
  followers: number;
  following: number;
  verified: boolean;
  joined: string; // ISO date
  lifetimePosts: number;
}

export interface Tweet {
  id: string;
  t: number; // unix ms
  text: string;
  likes: number;
  reposts: number;
  replies: number;
  quotes: number;
  views: number;
  bookmarks: number;
  kind: 'post' | 'reply' | 'quote';
  to?: string; // handle replied to
  mentions: string[];
  tags: string[];
  links: number;
  media?: boolean; // has a picture or a video; missing in reports saved before it was kept
}

export interface Dataset {
  user: XUser;
  tweets: Tweet[];
  year: number;
  fetchedAt: number;
  partial: boolean; // the tweet cap was hit: only the most recent part of the year was read
  past?: boolean; // a year before the one the site is about, opened from an X archive
  demo: boolean;
  faces?: Record<string, string>; // lowercase handle -> profile picture address, for the people the posts talk to
  // where the posts came from; older saved reports do not say. analytics: X Analytics files alone, the
  // year in `analytics` and in `tweets` only the recent posts its post file lists (or none)
  source?: 'bookmark' | 'archive' | 'analytics';
  reach?: number; // views for the year typed in from X Analytics, for posts that came without views (the archive)
  analytics?: DayStat[]; // the days of an X Analytics file the visitor added, oldest first
}

// One day of the overview X Analytics exports: what X counted for the account that day.
export interface DayStat {
  date: string; // 2026-12-22
  views: number; // impressions
  likes: number;
  engagements: number;
  bookmarks: number;
  shares: number;
  follows: number; // new followers
  unfollows: number;
  replies: number;
  reposts: number;
  visits: number; // profile visits
  posts: number; // posts created (X does not count replies here)
  videoViews: number;
  mediaViews: number;
}

export interface AiTake {
  nickname: string; // 2-4 words
  roast: string; // 2-3 sentences
  cause: string; // "cause of death", one line
  forecast: string; // one line about next year
}

export interface TopPost {
  id: string;
  text: string;
  likes: number;
  views: number;
  replies: number;
  reposts: number;
  bookmarks?: number; // missing in reports saved before it was kept
  date: number;
  kind?: Tweet['kind'];
  to?: string; // handle replied to
}

export interface Axis {
  key: string;
  left: string;
  right: string;
  letter: string;
  lean: number; // 0 = fully left, 1 = fully right
}

export type Flavor = 'crypto' | 'ai' | 'general';

export interface Recap {
  year: number;
  tz?: number; // minutes added to UTC for the clock and calendar cards; missing in older stored recaps
  user: XUser;
  demo: boolean;
  partial: boolean;
  past?: boolean; // a year before the one the site is about
  since: number; // earliest tweet read (ms)
  posts: number;
  originals: number;
  replies: number;
  quotes: number;
  likes: number;
  reposts: number;
  repliesGot: number;
  views: number;
  reachTyped?: boolean; // views is the yearly total from X Analytics (its file, or typed in), not a sum over the posts
  analytics?: { follows: number; unfollows: number; visits: number; from: number; to: number }; // from the X Analytics file, for its days in the year (from, to: day of year)
  // Made from X Analytics files alone: the year comes from its daily numbers, which count posts but not
  // replies, and the posts with their words and hours only from the weeks X lists them for, from `from`
  // to `to` (ms). count is 0 when only the overview file came.
  recent?: { from: number; to: number; count: number };
  bookmarks: number;
  words: number;
  avgLikes: number;
  medianViews: number;
  top: TopPost[]; // by likes, up to 5
  mostViewed: TopPost | null;
  ratio: TopPost | null; // more replies than likes
  longest: { words: number; text: string } | null;
  months: number[]; // 12, posts
  monthLikes: number[];
  bestMonth: number;
  weekdays: number[]; // 7, Monday first
  hours: number[]; // 24, viewer's local time
  peakHour: number;
  nightShare: number; // 0..1, posts between 00:00 and 05:00
  days: number[]; // posts per day of year
  dayViews?: number[]; // views per day of year, all zero when the source had no views (the X archive)
  activeDays: number;
  streak: number;
  silence: number; // longest gap in days
  busiest: { day: number; count: number } | null; // day of year index
  people: { handle: string; count: number }[]; // up to 20, most talked to first
  faces: Record<string, string>; // profile pictures of those people, when the source had them
  hashtags: { tag: string; count: number }[];
  cashtags: { tag: string; count: number }[];
  wordsTop: { word: string; count: number }[];
  questions: number;
  shouts: number; // ALL CAPS posts
  linkShare: number;
  avgWords: number;
  flavor: Flavor;
  cryptoShare: number;
  aiShare: number;
  gm: number;
  flavorFacts: { label: string; value: string }[];
  axes: Axis[];
  code: string;
  archetype: { name: string; line: string };
  awards: { name: string; value: string; line: string }[];
  jokes: Record<string, string>;
  ai: AiTake | null;
  // the smaller facts
  span: number; // days covered by what was read
  first: TopPost | null; // earliest post read
  firstAt: number; // its minutes after midnight, viewer's time
  likeBuckets: { label: string; count: number }[]; // how many posts got 0, 1, 2, 3-5... likes
  last: TopPost | null; // latest post read
  burst: { day: number; hour: number; count: number; minutes: number[] } | null; // busiest clock hour, viewer's local time
  latest: TopPost | null; // the post sent closest to 5 AM after midnight
  latestAt: number; // minutes after midnight of that post
  earliest: TopPost | null; // the post sent closest to 5 AM after it
  earliestAt: number;
  zeroLikes: number; // posts nobody liked
  medianLikes: number;
  topTenShare: number; // share of all likes earned by the ten best posts
  bestReply: TopPost | null;
  bestReplyBeat: number; // share of all posts with fewer likes than the best reply
  bestLikesMonth: number; // month with the most likes per post, -1 when no month has enough posts
  emoji: { e: string; count: number }[];
  emojiPosts: number; // posts with at least one emoji
  catchphrase: { text: string; count: number } | null; // most repeated whole post
  vocabSize: number; // different words used
  linked: number; // posts with a link
  nightPosts: number; // posts between midnight and 5 AM
}

// What a battle needs from each side: a full report, or the numbers a challenge link carries.
export interface Fighter {
  year: number;
  user: { handle: string; name: string };
  posts: number;
  views: number;
  likes: number;
  avgLikes: number;
  top: { likes: number }[];
  streak: number;
  activeDays: number;
}

export interface BattleRound {
  id: string;
  name: string;
  a: string; // as printed
  b: string;
  va: number; // the numbers themselves, for the bars
  vb: number;
  win: 'a' | 'b' | 'tie';
}
export interface Battle {
  rounds: BattleRound[];
  a: number; // rounds taken
  b: number;
  win: 'a' | 'b' | 'tie';
  verdict: string;
  line: string; // how the two differ
}

export interface SiteConfig {
  year: number;
  promo: string; // X handle to promote, without @
  challenge?: string; // the code of that account's challenge, which the page of the battles offers; empty for none
  repo?: string; // address of the site's code, linked from the pages; empty for no link
  host: string; // shown on images, may be empty
  demo: boolean;
  xLogin: boolean;
  wallets: { chain: string; address: string }[];
}
