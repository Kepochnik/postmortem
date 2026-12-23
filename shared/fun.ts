// Titles, awards and one-liners that work without AI. Everything is picked from the numbers,
// and the pick is stable for a given account (seeded by the handle), so a reload shows the same joke.
// Every line is one plain sentence with no full stop at the end: the cards print them on their own.
import type { BattleRound, Fighter, Recap } from './types.ts';
import { MONTHS, WEEKDAYS, clockLabel, dayToDate, hourLabel, num, type RecapBase } from './stats.ts';
import { peakDay } from './analytics.ts';

function seed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const pick = <T>(r: RecapBase, salt: string, list: T[]): T => list[seed(r.user.handle.toLowerCase() + salt) % list.length];

export function archetypeFor(r: RecapBase): Recap['archetype'] {
  if (r.recent) return archetypeOfDays(r);
  const p = r.posts || 1;
  const replyShare = r.replies / p;
  const topShare = r.likes ? (r.top[0]?.likes ?? 0) / r.likes : 0;
  const pct = (v: number) => Math.round(v * 100);
  const c: [boolean, string, string][] = [
    [r.posts < 40, 'The Lurker', 'You read everything and said almost nothing, which probably makes you the healthiest person here'],
    [r.flavor === 'crypto' && r.gm >= 40, 'GM Farmer', `You said gm ${num(r.gm)} times and the market never said it back`],
    [replyShare >= 0.7, 'Reply Guy', `${pct(replyShare)}% of your posts live under someone else's`],
    [topShare >= 0.45 && r.posts >= 60, 'One-Hit Wonder', 'One post carried the whole year on its back'],
    [r.nightShare >= 0.22, 'Night Shift Poster', 'Your best thinking happens when you should be asleep'],
    [r.flavor === 'crypto' && r.cashtags.length >= 4, 'Ticker Evangelist', 'You never met a ticker you could not post about'],
    [r.flavor === 'ai' && r.aiShare >= 0.35, 'Prompt Whisperer', 'A good part of your timeline is you talking about talking to models'],
    [r.shouts / p >= 0.06, 'Caps Lock Prophet', `${num(r.shouts)} posts in all caps, because volume is a strategy`],
    [r.quotes / p >= 0.25, 'Quote Sniper', 'Why start a conversation when you can dunk on one?'],
    [r.linkShare >= 0.4, 'Link Dealer', `${pct(r.linkShare)}% of your posts carry a link, so you basically run a newsletter now`],
    [r.avgWords >= 34, 'Thread Architect', `Your average post runs ${Math.round(r.avgWords)} words, which on X counts as an essay`],
    [r.streak >= 90, 'The Metronome', `You posted ${r.streak} days in a row, more consistency than anyone asked for`],
    [r.weekendShare >= 0.42, 'Weekend Warrior', `${pct(r.weekendShare)}% of your posts went out on a weekend, which is when you clock in`],
    [r.questions / p >= 0.3, 'Professional Asker', `${pct(r.questions / p)}% of your posts had a question in them`],
    [r.posts >= 3000, 'Posting Machine', `${num(r.posts)} posts in one year, so X should probably be paying you by now`],
    [r.avgLikes >= 500, 'Main Character', `Your average post got ${num(Math.round(r.avgLikes))} likes and people kept coming back for more`],
  ];
  const hit = c.find((x) => x[0]);
  if (hit) return { name: hit[1], line: hit[2] };
  return pick(r, 'arch', [
    { name: 'Chronically Online', line: `You posted on ${r.activeDays} days and never really logged off` },
    { name: 'Timeline Regular', line: `You showed up on ${r.activeDays} days and became part of the furniture` },
    { name: 'Certified Poster', line: 'You show up and post without any gimmick' },
  ]);
}

// From X Analytics files alone the posts of the year are not there to read, so the diagnosis comes
// from what X counted day by day: the views, the follows and the posting days.
function archetypeOfDays(r: RecapBase): Recap['archetype'] {
  const an = r.analytics;
  const peak = peakDay(r.dayViews);
  const share = peak && r.views ? peak.views / r.views : 0;
  const net = an ? an.follows - an.unfollows : 0;
  const pct = (v: number) => Math.round(v * 100);
  const c: [boolean, string, string][] = [
    [!!peak && share >= 0.05, 'One-Day Wonder', `${pct(share)}% of the year's views came on ${peak ? dayToDate(r.year, peak.day) : ''}, and the other ${r.span - 1} days are still trying to catch up`],
    [!!an && net < 0 && an.unfollows >= 50, 'The Great Filter', `${num(-net)} more people left than came, so the ones still here really mean it`],
    [r.streak >= 90, 'The Metronome', `You posted ${r.streak} days in a row, more consistency than anyone asked for`],
    [!!an && an.follows >= 1000, 'Follower Magnet', `${num(an?.follows ?? 0)} people hit follow this year and ${num(an?.unfollows ?? 0)} of them thought better of it`],
    [r.weekendShare >= 0.42, 'Weekend Warrior', `${pct(r.weekendShare)}% of your posts went out on a weekend, which is when you clock in`],
    [r.posts >= 10 && r.views / r.posts >= 20_000, 'Main Character', `X counted ${num(Math.round(r.views / r.posts))} views for every post you wrote`],
    [(r.recent?.count ?? 0) >= 30 && r.nightShare >= 0.22, 'Night Shift Poster', 'Your best thinking happens when you should be asleep'],
  ];
  const hit = c.find((x) => x[0]);
  if (hit) return { name: hit[1], line: hit[2] };
  return pick(r, 'arch', [
    { name: 'Chronically Online', line: `You posted on ${r.activeDays} days and never really logged off` },
    { name: 'Timeline Regular', line: `You showed up on ${r.activeDays} days and became part of the furniture` },
    { name: 'Certified Poster', line: 'You show up and post without any gimmick' },
  ]);
}

export function awardsFor(r: RecapBase): Recap['awards'] {
  const a: Recap['awards'] = [];
  const add = (ok: boolean, name: string, value: string, line: string) => ok && a.push({ name, value, line });
  if (r.recent) {
    // the year in X's daily numbers: the quiet days may have been full of replies, which it leaves out
    const peak = peakDay(r.dayViews);
    const an = r.analytics;
    add(!!peak, 'Viral Day', num(peak?.views ?? 0), `views on ${peak ? dayToDate(r.year, peak.day) : ''} alone`);
    add(!!an && an.visits >= 100, 'Stalked', num(an?.visits ?? 0), 'times someone opened your profile to check who you are');
    add(r.streak >= 7, 'Streak', `${r.streak}`, 'days posting in a row');
    add(r.bookmarks >= 100, 'Saved For Later', num(r.bookmarks), 'bookmarks nobody will reopen');
    add(!!r.busiest && r.busiest.count >= 8, 'Rampage', `${r.busiest?.count ?? 0}`, `posts on ${r.busiest ? dayToDate(r.year, r.busiest.day) : ''}`);
    add(r.activeDays >= 200, 'Regular', `${r.activeDays}`, 'days with at least one post');
    add((r.top[0]?.likes ?? 0) >= 1000, 'Banger', num(r.top[0]?.likes ?? 0), 'likes on a single post');
    return a.slice(0, 6);
  }
  add(r.streak >= 7, 'Streak', `${r.streak}`, 'days posting in a row');
  add(r.silence >= 5, 'Touched Grass', `${r.silence}`, 'days of silence, a personal best');
  add(!!r.busiest && r.busiest.count >= 8, 'Rampage', `${r.busiest?.count ?? 0}`, `posts on ${r.busiest ? dayToDate(r.year, r.busiest.day) : ''}`);
  add(r.nightShare >= 0.08, 'Insomniac', `${Math.round(r.nightShare * 100)}%`, 'posted between midnight and 5 AM');
  add(!!r.ratio, 'Ratioed', num(r.ratio?.replies ?? 0), 'replies under a single post of yours');
  add(r.questions >= 20, 'Curious', num(r.questions), 'questions asked out loud');
  add(r.shouts >= 5, 'Loud', num(r.shouts), 'posts typed entirely in caps');
  add(r.bookmarks >= 100, 'Saved For Later', num(r.bookmarks), 'bookmarks nobody will reopen');
  add((r.longest?.words ?? 0) >= 60, 'Essayist', `${r.longest?.words ?? 0}`, 'words in your longest post');
  add(r.activeDays >= 200, 'Regular', `${r.activeDays}`, 'days with at least one post');
  add(r.gm >= 10, 'gm', num(r.gm), 'mornings announced');
  add((r.top[0]?.likes ?? 0) >= 1000, 'Banger', num(r.top[0]?.likes ?? 0), 'likes on a single post');
  return a.slice(0, 6);
}

export function jokesFor(r: RecapBase): Record<string, string> {
  const novels = r.words / 47_094; // The Great Gatsby
  const perDay = r.posts / Math.max(1, r.activeDays);
  const stadiums = r.views / 90_000;
  const replyPct = Math.round((r.replies / (r.posts || 1)) * 100);
  const hour = r.peakHour;
  // the quiet days: from X Analytics files only those the file covers, not the year still to come
  const quiet = (r.recent ? r.span : r.days.length) - r.activeDays;
  return {
    volume:
      novels >= 1
        ? `${num(r.words)} words, or ${novels.toFixed(1)} Great Gatsbys with fewer parties`
        : r.words >= 5000
          ? `${num(r.words)} words, which is ${Math.round(novels * 100)}% of a Great Gatsby with none of the plot`
          : `${num(r.words)} words all year, which some people say before lunch`,
    // pace and likes go into the autopsy notes, which put the full stops back between sentences
    pace: perDay >= 8 ? `${perDay.toFixed(1)} posts on an average active day is basically a part-time job` : perDay >= 3 ? `${perDay.toFixed(1)} posts on an average active day makes for a solid shift` : 'You post like someone with a life, which is suspicious',
    split:
      replyPct >= 60
        ? "Your timeline is mostly other people's timelines"
        : replyPct <= 15
          ? 'You post and leave the replying to other people'
          : pick(r, 'split', ['A healthy mix of talking and listening, which is rare out here', "You split your time between your own posts and other people's", 'You start fights and you also finish them']),
    clock:
      hour < 5
        ? `Nothing good gets posted at ${hourLabel(hour)}, and you tried anyway`
        : hour < 10
          ? 'Posting before coffee is a bold way to live'
          : hour < 18
            ? 'Your employer thanks you for your focus'
            : 'Dinner can wait, apparently',
    calendar:
      r.partial
        ? `X let us read back ${r.span} days and you posted on ${r.activeDays >= r.span ? 'every one of them' : `${r.activeDays} of them`}`
        : r.silence >= 14
        ? `You once went quiet for ${r.silence} days and we almost filed a missing person report`
        : r.streak >= 30
          ? `${r.streak} days straight without even a Sunday off`
          : `On the other ${quiet} day${quiet === 1 ? '' : 's'} you were presumably thinking about it`,
    months: `${num(r.months[r.bestMonth])} posts that month, so something happened and you had opinions about it`,
    weekday: `${WEEKDAYS[r.weekdays.indexOf(Math.max(...r.weekdays))]} is your day and the rest of the week is rehearsal`,
    reach:
      stadiums >= 1
        ? `Enough to fill Wembley ${stadiums >= 10 ? Math.round(stadiums) : stadiums.toFixed(1)} times, just to watch you type`
        : r.views > 0
          ? `${num(r.views)} views makes for a cozy venue with great acoustics`
          : 'Each of those likes came from someone who could have kept scrolling',
    likes: r.avgLikes >= 100 ? `${num(r.avgLikes)} likes on an average post is honestly annoying` : r.avgLikes >= 5 ? `${r.avgLikes.toFixed(1)} likes per post is honest work` : `${r.avgLikes.toFixed(1)} likes per post means you do it for the love of the game`,
    top: pick(r, 'top', ['You peaked here, which is fine because most people never do', 'Screenshot it, because it may not happen again', 'This one had no business doing these numbers']),
    people: r.people[0] ? `@${r.people[0].handle} heard from you ${r.people[0].count} times and they know it` : 'You did not mention a single person, which makes you a true solo act',
    words: r.wordsTop[0] ? `You said "${r.wordsTop[0].word}" ${r.wordsTop[0].count} times, so it is officially your word now` : 'A vocabulary too varied to rank',
    flavor:
      r.flavor === 'crypto'
        ? pick(r, 'fl', ['Not financial advice, or any other kind of advice really', 'Bullish on posting, results may vary', 'Still early and still posting'])
        : r.flavor === 'ai'
          ? pick(r, 'fl', ['AGI is two years away, same as it was last year', 'Always one prompt away from greatness', 'The models read all of this, by the way'])
          : '',
    type: 'Four letters and more accurate than your horoscope',
    cause: pick(r, 'cause', [
      'Posted through all of it',
      'Refreshed the timeline one time too many',
      `Opened X for one reply and wrote ${num(r.replies)}`,
      'Said "last post, then sleep" and kept posting',
    ]),
    forecast: r.past
      ? pick(r, 'fc', ['And then you did it all again', 'Reader, you kept posting', 'The sequel is already out'])
      : pick(r, 'fc', ['Next year: same account, bolder takes', 'Next year you log off (you will not)', 'Next year: fewer drafts, more bangers']),
    ...smallJokes(r),
    ...(r.recent ? jokesOfDays(r) : {}),
  };
}

// From X Analytics files alone there are no words to count and no replies to read.
function jokesOfDays(r: RecapBase): Record<string, string> {
  const an = r.analytics;
  const magnet = archetypeOfDays(r).name === 'Follower Magnet';
  return {
    // for the autopsy notes in place of the diagnosis line, which the next card gives away anyway
    notes: !an
      ? ''
      : an.follows && !magnet
        ? `${num(an.follows)} people hit follow this year and ${num(an.unfollows)} of them thought better of it`
        : an.visits
          ? `People opened your profile ${num(an.visits)} times to check who you are`
          : '',
    volume: 'That is without the replies, which X leaves out of this count',
    likes: `X counted ${num(r.likes)} likes for you this year, about ${num(Math.round(r.likes / Math.max(1, r.span)))} a day`,
    cause: pick(r, 'cause', [
      'Refreshed the analytics one time too many',
      'Checked the impressions before the messages',
      'Said "last post, then sleep" and kept posting',
      'Posted through all of it',
    ]),
  };
}

// Lines for the cards about the smaller facts.
function smallJokes(r: RecapBase): Record<string, string> {
  const out: Record<string, string> = {};
  const b = r.burst;
  if (b) {
    const h = b.hour;
    out.burst =
      h < 5
        ? 'Everyone else was asleep and you had things to say'
        : h < 9
          ? 'All of this happened before breakfast'
          : h < 18
            ? 'Your manager probably thinks you were in a meeting'
            : `Dinner went cold around post ${Math.ceil(b.count / 2)}`;
  }
  const late = r.latestAt;
  const at = clockLabel(late);
  out.latest =
    late < 300
      ? pick(r, 'late', ['Screen brightness at 3% by then, we assume', `At ${at} the replies were just you and the bots`])
      : late >= 21 * 60
        ? `Offline by ${at.replace(':00', '')}, so your sleep schedule is the most impressive stat here`
        : `Never online after ${at}, so you must be very well rested`;
  const p = r.posts || 1;
  const zero = r.zeroLikes / p;
  out.ghosted =
    zero >= 0.3
      ? 'We read every one of them, so at least someone did'
      : zero >= 0.1
        ? `${Math.round(zero * 100)}% of your posts went out to total silence and you kept going anyway`
        : 'Almost every post got at least one like, so someone has notifications on for you';
  const when = r.past ? 'that year' : 'this year';
  if (r.bestReply) out.bestReply = r.bestReply.to ? `Your best work ${when} happened in @${r.bestReply.to}'s replies` : `Your best work ${when} was a reply`;
  if (r.catchphrase) {
    const t = r.catchphrase.text;
    const n = r.catchphrase.count;
    out.habits = pick(r, 'hab', [`Sometimes “${t}” is all there is to say`, `${n} times you had nothing to add except “${t}”`]);
  } else if (r.emoji[0]) out.habits = `${r.emoji[0].e} ${r.emoji[0].count} times, because words were optional`;
  if (r.first) {
    const day = Math.max(0, r.days.findIndex((v) => v > 0));
    out.first = day === 0 && r.firstAt < 120 ? 'The fireworks were still going' : day <= 2 ? 'Barely a day of rest' : `The year was ${day} days old before you said a word`;
  }
  return out;
}

// Battle: seven rounds, the higher number wins each.
export function battle(a: Fighter, b: Fighter): { rounds: BattleRound[]; a: number; b: number } {
  const rounds: BattleRound[] = [];
  const r = (name: string, va: number, vb: number, fmt: (v: number) => string = num) => {
    rounds.push({ name, a: fmt(va), b: fmt(vb), win: va === vb ? 'tie' : va > vb ? 'a' : 'b' });
  };
  r('Posts', a.posts, b.posts);
  r('Views', a.views, b.views);
  r('Likes', a.likes, b.likes);
  r('Likes per post', a.avgLikes, b.avgLikes, (v) => (v >= 100 ? num(v) : v.toFixed(1)));
  r('Biggest hit', a.top[0]?.likes ?? 0, b.top[0]?.likes ?? 0);
  r('Longest streak', a.streak, b.streak, (v) => `${v}d`);
  r('Active days', a.activeDays, b.activeDays);
  return { rounds, a: rounds.filter((x) => x.win === 'a').length, b: rounds.filter((x) => x.win === 'b').length };
}
