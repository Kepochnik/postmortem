// Battles: two years on X side by side, round by round, and a cup for a whole crowd of them. The higher
// number takes the round and whoever takes more rounds wins. Followers do not count, and more than half of
// the rounds are open to an account of any size: a streak, the days with a post, how many posts, how many
// likes come out of a thousand views.
import type { Battle, BattleRound, Fighter } from './types.ts';
import { num } from './stats.ts';

const dec = (v: number) => (v >= 100 ? num(Math.round(v)) : v >= 10 ? String(Math.round(v)) : v.toFixed(1));
const days = (v: number) => `${v} day${v === 1 ? '' : 's'}`;
const heat = (f: Fighter) => (f.views > 0 ? (f.likes / f.views) * 1000 : 0);

export function battle(a: Fighter, b: Fighter): Battle {
  const rounds: BattleRound[] = [];
  const add = (id: string, name: string, va: number, vb: number, fmt: (v: number) => string = num) => {
    if (!(va > 0 || vb > 0)) return; // nobody has any: nothing to fight over
    const fa = fmt(va);
    const fb = fmt(vb);
    // numbers that read the same are a tie: nobody wins on 1.2M against 1.2M
    rounds.push({ id, name, a: fa, b: fb, va, vb, win: fa === fb ? 'tie' : va > vb ? 'a' : 'b' });
  };
  // an X archive has no views, and "none" is not a score: without both the rounds about views stay out
  const seen = a.views > 0 && b.views > 0;
  if (seen) add('views', 'Views', a.views, b.views);
  add('posts', 'Posts', a.posts, b.posts);
  add('likes', 'Likes', a.likes, b.likes);
  if (seen) add('heat', 'Likes per 1,000 views', heat(a), heat(b), dec);
  else add('avg', 'Likes per post', a.avgLikes, b.avgLikes, dec);
  add('hit', 'Likes on the best post', a.top[0]?.likes ?? 0, b.top[0]?.likes ?? 0);
  add('streak', 'Longest streak', a.streak, b.streak, days);
  add('days', 'Days with a post', a.activeDays, b.activeDays);

  const na = rounds.filter((r) => r.win === 'a').length;
  const nb = rounds.filter((r) => r.win === 'b').length;
  const win: Battle['win'] = na === nb ? 'tie' : na > nb ? 'a' : 'b';
  return { rounds, a: na, b: nb, win, ...words(a, b, rounds, na, nb, win, seen) };
}

// The verdict, and one line on how the two differ.
function words(a: Fighter, b: Fighter, rounds: BattleRound[], na: number, nb: number, win: Battle['win'], seen: boolean): { verdict: string; line: string } {
  const at = (s: 'a' | 'b') => '@' + (s === 'a' ? a : b).user.handle;
  const took = (id: string) => rounds.find((r) => r.id === id)?.win ?? 'tie';
  const posts = took('posts');
  const heatWin = took(seen ? 'heat' : 'avg');
  if (win === 'tie')
    return {
      verdict: 'A draw',
      line: posts !== 'tie' && heatWin !== 'tie' && posts !== heatWin ? `${at(posts)} posts more, ${at(heatWin)} gets more out of every ${seen ? 'view' : 'post'}` : 'Too close to call, so next year decides',
    };
  const lose = win === 'a' ? 'b' : 'a';
  const [w, l] = win === 'a' ? [a, b] : [b, a];
  const [nw, nl] = win === 'a' ? [na, nb] : [nb, na];
  // the smaller account won: that is the story, whatever the score
  const size = seen ? l.views / w.views : w.likes ? l.likes / w.likes : 0;
  if (size >= 3 && nl > 0) return { verdict: 'An upset', line: `${at(win)} had ${size >= 10 ? Math.round(size) : size.toFixed(1).replace('.0', '')} times fewer ${seen ? 'views' : 'likes'} and still took it` };
  const verdict = nl === 0 ? 'A clean sweep' : nw - nl >= 3 ? 'Not even close' : 'Won on points';
  const line =
    nl === 0 ? `${at(lose)} did not get a single round`
    : posts !== 'tie' && heatWin !== 'tie' && posts !== heatWin ? `${at(posts)} posts more, ${at(heatWin)} gets more out of every ${seen ? 'view' : 'post'}`
    : heatWin === lose ? `${at(lose)} still gets more out of every ${seen ? 'view' : 'post'}`
    : `${at(win)} was ahead in ${nw} of ${rounds.length} rounds`;
  return { verdict, line };
}

export interface Place {
  f: Fighter;
  i: number; // where it stood in the list given
  won: number; // battles won
  rounds: number; // rounds taken over all of them, which settles equal wins
}
// Everyone against everyone. Best first.
export function cup(list: Fighter[]): Place[] {
  const out: Place[] = list.map((f, i) => ({ f, i, won: 0, rounds: 0 }));
  for (let i = 0; i < out.length; i++)
    for (let j = i + 1; j < out.length; j++) {
      const r = battle(out[i].f, out[j].f);
      out[i].rounds += r.a;
      out[j].rounds += r.b;
      if (r.win === 'a') out[i].won++;
      if (r.win === 'b') out[j].won++;
    }
  return out.sort((x, y) => y.won - x.won || y.rounds - x.rounds || y.f.likes - x.f.likes || x.i - y.i);
}
