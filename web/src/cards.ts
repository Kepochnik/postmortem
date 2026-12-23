// The story cards. Black, white and one red; one typeface; every card is built around a
// different shape made of the person's own numbers.
import type { Recap, TopPost } from '../../shared/types.ts';
import { MON, MONTHS, WEEKDAYS, clockLabel, dayToDate, headline, hourLabel, num } from '../../shared/stats.ts';
import {
  CW, type Ctx2, FONT, H, INK, type K, L, MIST, RED, type Seg, T, type Theme, W, WHITE,
  chrome, circleOf, cleanPost, clamp, counted, disc, face, fade, fitPara, fitSize, outBack, outCubic, outExpo, para, pop, prog, rect, rise, rr, say, sayHeight, settled, short, snowSay, snowText, text, widthOf,
} from './kit.ts';
import { type Line, type PostBox, cutLines, drawLines, drawPost as drawAs, icon, postBox, postDay, postText, wrapPost, xCount, xMark } from './post.ts';
import { STILL, WINTER, capCircle, capRect, drift, flakes, hashOf, lights } from './snow.ts';

export interface Card {
  id: string;
  label: string;
  th: Theme;
  dur: number;
  guess?: { correct: number };
  boom?: number; // moment of the reveal, for the sound
  draw: (k: K) => void;
}

const TOP = 250; // top of the first line of content
const CAP = 0.727;

// The sentence a card opens with; returns the y where it ends.
function head(k: K, at: number, segs: Seg[], size = 124, y = TOP): number {
  const o = { size, weight: 800, color: k.th.fg, maxLines: 4, balance: true };
  const h = sayHeight(k.c, segs, CW, o);
  rise(k, at, () => say(k.c, segs, L, y, CW, o));
  snowSay(k.c, segs, L, y, CW, o, settled(k, at + 0.3)); // after the numbers in it have counted up
  return y + h;
}

// Something drawn once what it lies on has settled, fading in.
function later(k: K, at: number, fn: () => void) {
  const a = settled(k, at);
  if (a <= 0) return;
  k.c.save();
  k.c.globalAlpha *= a;
  fn();
  k.c.restore();
}

// Where the remark at the foot of a card starts (its little bar), or the card's height without one.
const jokeTop = (k: K, s: string) => (s ? H - 236 - sayHeight(k.c, [[s]], CW - 40, { size: 42, weight: 500, lh: 1.32, maxLines: 3 }) - 46 : H);

// The remark at the foot of a card, anchored to the bottom.
function joke(k: K, at: number, s: string) {
  if (!s) return;
  const o = { size: 42, weight: 500, lh: 1.32, maxLines: 3, color: fade(k.th.fg, 0.86) };
  const y = H - 236 - sayHeight(k.c, [[s]], CW - 40, o);
  rise(k, at, () => {
    rr(k.c, L, y - 46, 64, 8, 4, k.th.acc);
    para(k.c, s, L, y, CW - 40, o);
  }, 30);
}

// Small label over a value.
function stat(k: K, at: number, x: number, y: number, w: number, label: string, value: string, color?: string, size = 78) {
  rise(k, at, () => {
    text(k.c, label, x, y, { size: 28, weight: 600, color: fade(k.th.fg, 0.62) });
    text(k.c, value, x, y + 22, { size, color: color ?? k.th.fg, maxW: w - 24, top: true });
  }, 30);
  snowText(k.c, value, x, y + 22, { size, maxW: w - 24, top: true, color: color ?? k.th.fg }, settled(k, at));
}

function seeded(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  };
}

const nice = (v: number) => {
  if (v < 30) return Math.max(1, Math.round(v));
  const step = v < 200 ? 5 : v < 2000 ? 10 : 50;
  return Math.round(v / step) * step + Math.round((v % 7) - 3);
};

export const DAY = 86_400_000;
export const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

// Days of the year that hold no data: before the first post read (when the reader stopped
// early) and after today (when the year is still going).
export function readRange(r: Recap): [number, number] {
  const tz = (r.tz ?? 0) * 60_000;
  const y0 = Date.UTC(r.year, 0, 1);
  const from = r.partial ? Math.max(0, Math.floor((r.since + tz - y0) / DAY)) : 0;
  const now = Date.now() + tz;
  const to = new Date(now).getUTCFullYear() === r.year ? Math.floor((now - y0) / DAY) : r.days.length - 1;
  return [from, to];
}

// The bars of the volume wave: a bar a week across the year, or a bar a day for a short stretch.
export function waveOf(r: Recap) {
  type Bar = { v: number; state: 'on' | 'zero' | 'off' };
  const d0 = r.days.findIndex((v) => v > 0);
  let d1 = r.days.length - 1;
  while (d1 > 0 && !r.days[d1]) d1--;
  const out = { bars: [] as Bar[], ticks: [] as [number, string][], peak: -1, unit: 'week' as 'week' | 'day' };
  if (d0 < 0) return out;
  if (d1 - d0 < 60) {
    out.unit = 'day';
    for (let d = d0; d <= d1; d++) out.bars.push({ v: r.days[d], state: r.days[d] ? 'on' : 'zero' });
    out.ticks = [[0, dayToDate(r.year, d0)], [d1 - d0, dayToDate(r.year, d1)]];
  } else {
    const [from, to] = readRange(r);
    for (let w = 0; w * 7 < r.days.length; w++) {
      const a = w * 7;
      const b = Math.min(r.days.length, a + 7);
      let v = 0;
      for (let d = a; d < b; d++) v += r.days[d];
      out.bars.push({ v, state: v ? 'on' : b - 1 < from || a > to ? 'off' : 'zero' });
    }
    for (let m = 0; m < 12; m++) out.ticks.push([(Date.UTC(r.year, m, 1) - Date.UTC(r.year, 0, 1)) / DAY / 7, MON[m]]);
  }
  out.bars.forEach((b, i) => {
    if (out.peak < 0 || b.v > out.bars[out.peak].v) out.peak = i;
  });
  return out;
}

// Places dots along a line so none overlap: each goes as close to the line as it can.
function swarm(xs: number[], d: number): number[] {
  const ys: number[] = [];
  xs.forEach((x, i) => {
    const near: [number, number][] = [];
    for (let j = 0; j < i; j++) {
      const dx = Math.abs(x - xs[j]);
      if (dx < d) {
        const dy = Math.sqrt(d * d - dx * dx);
        near.push([ys[j] - dy, ys[j] + dy]);
      }
    }
    const free = (y: number) => near.every(([a, b]) => y <= a + 1e-6 || y >= b - 1e-6);
    if (free(0)) return ys.push(0);
    const spots = near.flatMap(([a, b]) => [a, b]).filter(free).sort((p, q) => Math.abs(p) - Math.abs(q) || (i % 2 ? q - p : p - q));
    ys.push(spots[0] ?? 0);
  });
  return ys;
}

// An answer of a guess card. Before the answer all look the same; after it the right one
// fills in, a wrong pick turns red and the rest step back.
function option(k: K, i: number, correct: number, x: number, y: number, w: number, h: number, at: number, body: (fg: string, bg: string) => void) {
  k.hits[i] = { x, y, w, h };
  rise(k, at, () => {
    const c = k.c;
    const answered = k.answer !== null;
    const right = answered && i === correct;
    const wrong = answered && i === k.answer && !right;
    const rad = Math.min(h / 2, 44);
    const light = k.th.bg !== INK;
    c.save();
    if (right || wrong) {
      rr(c, x, y, w, h, rad, right ? k.th.fg : RED);
      body(right ? k.th.bg : INK, right ? k.th.fg : RED);
      const mx = x + w - 84;
      const my = y + Math.min(h / 2, 70);
      c.strokeStyle = right ? k.th.bg : INK;
      c.lineWidth = 9;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      if (right) {
        c.moveTo(mx - 24, my + 2);
        c.lineTo(mx - 6, my + 20);
        c.lineTo(mx + 26, my - 18);
      } else {
        c.moveTo(mx - 18, my - 18);
        c.lineTo(mx + 18, my + 18);
        c.moveTo(mx + 18, my - 18);
        c.lineTo(mx - 18, my + 18);
      }
      c.stroke();
    } else {
      if (answered) c.globalAlpha *= 0.35;
      rr(c, x, y, w, h, rad, light ? WHITE : fade(WHITE, 0.1));
      body(k.th.fg, light ? WHITE : k.th.bg);
    }
    capRect(c, x, y, w, h, rad, 20 + i);
    c.restore();
  }, 40);
}

const nb = (s: string) => s.replace(/ /g, '\u00a0'); // keeps a date or a time on one line

// A post of the report's owner, drawn the way X shows it.
const drawPost = (k: K, p: TopPost, b: PostBox, x: number, y: number, w: number) => drawAs(k.c, k.r.user, k.portrait, p, b, x, y, w, { tz: k.r.tz });

// A post inside a guess option: the head of the post and its first lines.
function miniPost(k: K, p: TopPost, x: number, y: number, w: number, fg: string, bg: string, lines: number) {
  const { c, r } = k;
  const pad = 34;
  const av = 60;
  const acc = bg === RED ? fg : RED;
  const dim = fade(fg, 0.56);
  c.save();
  c.beginPath();
  c.arc(x + pad + av / 2, y + pad + av / 2, av / 2, 0, Math.PI * 2);
  c.clip();
  c.drawImage(k.portrait(), x + pad, y + pad, av, av);
  c.restore();
  const nx = x + pad + av + 18;
  let right = x + w - pad - 40; // the X mark, or the tick once answered
  if (k.answer !== null) {
    // the likes, left of the tick
    const v = xCount(p.likes);
    const vw = widthOf(c, v, { size: 30, weight: 700, track: 0 });
    const end = x + w - 136;
    text(c, v, end, y + pad + 41, { size: 30, weight: 700, color: acc, align: 'right', track: 0 });
    icon(c, 'like', end - vw - 42, y + pad + 15, 34, acc, true);
    right = end - vw - 60;
  } else xMark(c, x + w - pad - 34, y + pad + 13, 34, fg);
  const room = right - nx - 16;
  text(c, short(r.user.name.trim() || r.user.handle, 24), nx, y + pad + 26, { size: 30, weight: 700, color: fg, maxW: room, track: 0 });
  text(c, `@${r.user.handle} · ${postDay(p.date, r.tz, false)}`, nx, y + pad + 60, { size: 26, weight: 500, color: dim, maxW: room, track: 0 });
  const size = 38;
  const iw = w - pad * 2;
  let ls: Line[] = wrapPost(c, postText(p), iw, size).filter((l) => l !== null);
  if (ls.length > lines) ls = cutLines(c, ls, (q) => q.length <= lines, iw, size);
  drawLines(c, ls, x + pad, y + pad + av + 16, size, fg, acc);
}

export function buildCards(r: Recap): Card[] {
  const cards: Card[] = [];
  const rnd = seeded(r.user.handle.toLowerCase());
  const j = r.jokes;
  const plus = r.partial ? '+' : '';
  const title = r.ai?.nickname || r.archetype.name;
  const first = r.user.name.trim().split(/\s+/)[0] || r.user.handle;
  const d0first = r.days.findIndex((v) => v > 0);
  // From X Analytics files alone the year comes in daily numbers, and the posts only from `since` on:
  // the cards that need the year's posts (the replies, the people, day one) stay out, and the ones
  // made of the recent posts say so.
  const rc = r.recent;
  const since = rc?.count ? dayToDate(r.year, Math.floor((rc.from + (r.tz ?? 0) * 60_000 - Date.UTC(r.year, 0, 1)) / DAY)) : '';

  // ---------- cover ----------
  cards.push({
    id: 'cover', label: 'Postmortem', th: T.dark, dur: 6, boom: 0.3,
    draw(k) {
      const { c } = k;
      chrome(k, this.label);
      const cx = W / 2;
      const cy = 730;
      const p = outCubic(prog(k.t, 0, 1.2));
      for (let i = 0; i < 6; i++) {
        const R = 320 + (i + ((k.t * 0.22) % 1)) * 96;
        disc(c, cx, cy, R * p, fade(WHITE, 0.2 * (1 - (R - 320) / 580)), 3);
      }
      const a = k.live ? k.t * 0.8 - 1.2 : -0.7;
      disc(c, cx + Math.cos(a) * 372 * p, cy + Math.sin(a) * 372 * p, 18, RED);
      // in winter a string of lights hangs across the top, lit one after another
      if (WINTER) rise(k, 0.2, () => lights(c, 0, W, 214, 62, k.snowT ?? STILL), -40, 0.8);
      face(k, 0.15, cx, cy, 290 * (1 + k.pulse * 0.01), WHITE);
      const yo = { size: 196, weight: 800, color: WHITE };
      const ys: Seg[] = [['Your '], [String(r.year), RED], [' on X']];
      rise(k, 0.55, () => say(c, ys, L, 1200, CW, yo));
      snowSay(c, ys, L, 1200, CW, yo, settled(k, 0.55));
      rise(k, 0.9, () => text(c, `${short(first, 18)}, ${rc ? 'we went through your numbers' : 'we read all of it'}`, L, 1648, { size: 46, weight: 500, color: fade(WHITE, 0.7), maxW: CW }));
    },
  });

  // ---------- guess: posts ----------
  if (r.posts >= 30) {
    const mult = [0.3, 0.55, 1.6, 2.4, 3.5].sort(() => rnd() - 0.5).slice(0, 3);
    const opts = [...new Set([r.posts, ...mult.map((m) => nice(r.posts * m))])];
    while (opts.length < 4) opts.push(nice(r.posts * (4 + opts.length)));
    const order = opts.slice(0, 4).sort(() => rnd() - 0.5);
    const correct = order.indexOf(r.posts);
    cards.push({
      id: 'guess-posts', label: 'First, a question', th: T.light, dur: 0, guess: { correct },
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.1, [[rc ? 'How many posts did you write in ' : 'How many times did you post in '], [String(r.year) + '?', RED]], 118);
        const y0 = Math.max(end + 110, 760);
        order.forEach((v, i) => {
          const y = y0 + i * 178;
          option(k, i, correct, L, y, CW, 150, 0.45 + i * 0.07, (fg) => text(c, v.toLocaleString('en-US'), L + 56, y + 75 + 30, { size: 84, color: fg }));
        });
        const line = k.answer === null ? (rc ? 'Tap your guess, replies not counted' : 'Tap your guess') : k.answer === correct ? 'Correct, you know exactly what you did' : `Not quite, it was ${r.posts.toLocaleString('en-US')}${plus}${rc ? ' without the replies' : ''}`;
        rise(k, k.answer === null ? 1.1 : 0, () => text(c, line, L, y0 + 4 * 178 + 60, { size: 42, weight: 600, color: fade(INK, k.answer === null ? 0.55 : 1), maxW: CW }), 20);
      },
    });
  }

  // ---------- volume: the year as a sound wave, one bar a week ----------
  {
    const s = r.posts.toLocaleString('en-US') + plus;
    const wave = waveOf(r);
    const n = wave.bars.length;
    const max = Math.max(1, ...wave.bars.map((b) => b.v));
    cards.push({
      id: 'volume', label: 'Volume', th: T.red, dur: 7, boom: 0.35,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const o = { size: 430, weight: 900 };
        const size = fitSize(c, s, CW, o);
        pop(k, 0.3, L + 200, TOP + size * 0.36, () => text(c, Math.round(counted(k, 0.3, r.posts)).toLocaleString('en-US') + plus, L - size * 0.03, TOP, { ...o, size, color: INK, top: true }), 0.6, 0.9);
        snowText(c, s, L - size * 0.03, TOP, { ...o, size, color: INK, top: true }, settled(k, 0.4));
        const y1 = TOP + size * CAP + 56;
        rise(k, 0.8, () => text(c, `posts in ${r.year}`, L, y1, { size: 112, color: WHITE, top: true, maxW: CW }));
        if (!n) return joke(k, 2.2, j.volume);
        // the wave: bars grow out of a centre line, left to right
        const top = y1 + 112 * CAP + 72;
        const bottom = 1180;
        const yc = (top + bottom) / 2;
        const slot = CW / n;
        const bw = Math.max(5, Math.min(24, slot * 0.6));
        wave.bars.forEach((b, i) => {
          const g = outBack(prog(k.t, 0.95 + (i / n) * 0.9, 0.5));
          if (g <= 0) return;
          const peak = i === wave.peak;
          const full = b.state === 'on' ? Math.max(bw, (bottom - top) * (b.v / max)) : bw;
          const h = full * g * (peak ? 1 + k.pulse * 0.04 : 1);
          const x = L + i * slot + (slot - bw) / 2;
          rr(c, x, yc - h / 2, bw, h, bw / 2, peak ? WHITE : b.state === 'on' ? INK : fade(INK, b.state === 'zero' ? 0.32 : 0.14));
        });
        rise(k, 1.5, () => {
          wave.ticks.forEach(([i, label], q) => {
            const last = q === wave.ticks.length - 1 && wave.unit === 'day';
            const x = last ? L + (i + 1) * slot - (slot - bw) / 2 : L + i * slot + (slot - bw) / 2;
            text(c, label, x, bottom + 54, { size: 24, weight: 700, color: fade(INK, 0.62), align: last ? 'right' : 'left', track: 0 });
          });
          text(c, wave.unit === 'day' ? 'Each bar is a day' : 'Each bar is a week', L, bottom + 112, { size: 28, weight: 600, color: fade(INK, 0.7), track: 0 });
          const pv = num(max);
          const vw = widthOf(c, pv, { size: 28, weight: 800, track: 0 });
          text(c, pv, W - L, bottom + 112, { size: 28, weight: 800, color: WHITE, align: 'right', track: 0 });
          text(c, wave.unit === 'day' ? 'Busiest day  ' : 'Busiest week  ', W - L - vw, bottom + 112, { size: 28, weight: 600, color: fade(INK, 0.7), align: 'right', track: 0 });
        }, 20);
        if (rc) stat(k, 1.8, L, 1400, 460, 'Active days', num(r.activeDays));
        else stat(k, 1.8, L, 1400, 460, 'Words typed', num(r.words));
        stat(k, 1.9, L + 460, 1400, 460, 'Per active day', (r.posts / Math.max(1, r.activeDays)).toFixed(1));
        joke(k, 2.3, j.volume);
      },
    });
  }

  // ---------- day one: the first post of the year ----------
  if (!rc && !r.partial && r.first && d0first >= 0) {
    const fp = r.first;
    cards.push({
      id: 'first', label: 'Day one', th: T.dark, dur: 7.5, boom: 0.5,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.1, [['Your year opened on '], [nb(dayToDate(r.year, d0first)), RED], [' at ' + nb(clockLabel(r.firstAt))]], 112);
        const b = postBox(c, fp, CW, 460, 60);
        const y0 = end + 80 + Math.max(0, 1380 - end - 80 - b.h) * 0.42;
        pop(k, 0.6, W / 2, y0 + b.h / 2, () => drawPost(k, fp, b, L, y0, CW), 0.6, 0.92);
        if (y0 + b.h < 1440) joke(k, 1.8, j.first);
      },
    });
  }

  // ---------- split: three bands as tall as their share ----------
  if (!rc) {
    const parts = [
      { name: 'Original posts', n: r.originals, word: 'was all you' },
      { name: 'Replies', n: r.replies, word: 'was replies' },
      { name: 'Quotes', n: r.quotes, word: 'was quotes' },
    ].sort((a, b) => b.n - a.n);
    const lead = parts[0];
    const total = r.posts || 1;
    const pct = Math.round((lead.n / total) * 100);
    const live = parts.filter((p) => p.n > 0);
    cards.push({
      id: 'split', label: 'Composition', th: T.light, dur: 7, boom: 0.3,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.15, [[Math.round(counted(k, 0.15, pct)) + '%', RED], [` of it ${lead.word}`]], 150);
        const y0 = end + 90;
        const full = 1450 - y0;
        const MIN = 112;
        const spare = full - MIN * live.length;
        const fills = [INK, RED, MIST];
        const p = outExpo(prog(k.t, 0.7, 1.0));
        c.save();
        c.beginPath();
        c.roundRect(L, y0, CW, full * p, 44);
        c.clip();
        let y = y0;
        live.forEach((part, i) => {
          const h = MIN + spare * (part.n / total);
          rect(c, L, y, CW, h + 1, fills[i]);
          const fg = i === 0 ? WHITE : INK;
          const mid = y + h / 2;
          text(c, part.name, L + 44, mid + 17, { size: 48, weight: 700, color: fg });
          text(c, Math.round((part.n / total) * 100) + '%', W - L - 44, mid + 17, { size: 48, color: fg, align: 'right' });
          if (h > 250) text(c, part.n.toLocaleString('en-US') + ' posts', L + 44, mid + 66, { size: 30, weight: 600, color: fade(fg, 0.6) });
          y += h;
        });
        c.restore();
        later(k, 0.9, () => capRect(c, L, y0, CW, full, 44, 91));
        joke(k, 1.9, j.split);
      },
    });
  }

  // ---------- clock: the day as a dial ----------
  if (!rc || rc.count >= 30) cards.push({
    id: 'clock', label: 'The hours', th: T.dark, dur: 7.5, boom: 0.3,
    draw(k) {
      const { c } = k;
      chrome(k, this.label);
      head(k, 0.15, [[rc ? 'Lately you post most at ' : 'You post most at '], [hourLabel(r.peakHour).replace(' ', '\u00A0'), RED]], 150);
      const cx = W / 2;
      const cy = 1020;
      const R = 196;
      const max = Math.max(1, ...r.hours);
      c.lineCap = 'round';
      r.hours.forEach((v, h) => {
        const g = outBack(prog(k.t, 0.8 + h * 0.03, 0.55));
        if (g <= 0) return;
        const a = (-90 + h * 15) * (Math.PI / 180);
        const peak = h === r.peakHour;
        const len = (6 + (v / max) * 236) * g * (peak ? 1 + k.pulse * 0.04 : 1);
        c.strokeStyle = peak ? RED : fade(WHITE, 0.92);
        c.lineWidth = 30;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * (R + 16), cy + Math.sin(a) * (R + 16));
        c.lineTo(cx + Math.cos(a) * (R + 16 + len), cy + Math.sin(a) * (R + 16 + len));
        c.stroke();
      });
      rise(k, 0.9, () => {
        const o = { size: 24, weight: 600, color: fade(WHITE, 0.5), align: 'center' as const };
        text(c, '12 AM', cx, cy - R + 44, o);
        text(c, '12 PM', cx, cy + R - 26, o);
        text(c, '6 AM', cx + R - 50, cy + 9, o);
        text(c, '6 PM', cx - R + 50, cy + 9, o);
        const night = Math.round(r.nightShare * 100) >= 1;
        text(c, night ? Math.round(counted(k, 0.9, r.nightShare * 100)) + '%' : num(counted(k, 0.9, r.hours[r.peakHour])), cx, cy + 26, { size: 96, color: WHITE, align: 'center', maxW: 250 });
        text(c, night ? 'after midnight' : 'posts in that hour', cx, cy + 66, { size: 26, weight: 600, color: fade(WHITE, 0.62), align: 'center' });
      }, 0);
      rise(k, 1.8, () => text(c, `Favourite day: ${WEEKDAYS[r.weekdays.indexOf(Math.max(...r.weekdays))]}`, L, 1500, { size: 30, weight: 600, color: fade(WHITE, 0.62) }), 20);
      joke(k, 2.3, j.clock);
    },
  });

  // ---------- the wildest hour: every post of it on a 60-minute line ----------
  const bu = r.burst;
  if (!rc && bu && bu.count >= 10) {
    const h12 = bu.hour % 12 === 0 ? 12 : bu.hour % 12;
    const next = (bu.hour + 1) % 12 === 0 ? 12 : (bu.hour + 1) % 12;
    const secs = Math.round(3600 / bu.count);
    // Posts sent in the same minute spread evenly across it, then settle around the line
    // as close to it as they fit.
    const perMin = new Map<number, number>();
    for (const m of bu.minutes) perMin.set(m, (perMin.get(m) ?? 0) + 1);
    const rush = Math.max(...perMin.values());
    const rushMin = [...perMin.entries()].find(([, v]) => v === rush)![0];
    const seen = new Map<number, number>();
    const pts = [...bu.minutes].sort((a, b) => a - b).map((m) => {
      const n = seen.get(m) ?? 0;
      seen.set(m, n + 1);
      return { x: ((m + (n + 0.5) / perMin.get(m)!) / 60) * CW, hot: rush >= 3 && m === rushMin };
    });
    const ROOM = 240; // half the height the swarm may take
    let rad = 28;
    let ys = swarm(pts.map((p) => p.x), rad * 2 + 5);
    while (rad > 5 && Math.max(...ys.map(Math.abs)) + rad > ROOM) {
      rad -= 1;
      ys = swarm(pts.map((p) => p.x), rad * 2 + 4);
    }
    const reach = Math.max(90, Math.max(...ys.map(Math.abs)) + rad + 40);
    cards.push({
      id: 'burst', label: 'The wildest hour', th: T.red, dur: 8, boom: 0.3,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        rise(k, 0.1, () => text(c, `${dayToDate(r.year, bu.day)}, ${hourLabel(bu.hour)}`, L, TOP, { size: 48, weight: 700, color: INK, top: true }));
        const end = head(k, 0.25, [[`${Math.round(counted(k, 0.25, bu.count, 0.9))} posts`, WHITE], [' in a single hour']], 140, TOP + 100);
        const yc = Math.max(end + 70 + reach, (end + 1220) / 2);
        rise(k, 0.7, () => {
          rect(c, L, yc - 1.5, CW, 3, fade(INK, 0.35));
          [0, 15, 30, 45, 60].forEach((m, i) => {
            const x = L + (m / 60) * CW;
            rect(c, x - 1, yc - reach + 30, 2, reach * 2 - 60, fade(INK, 0.2));
            const label = m === 60 ? `${next}:00` : `${h12}:${String(m).padStart(2, '0')}`;
            text(c, label, x, yc + reach + 24, { size: 30, weight: 700, color: fade(INK, 0.75), align: i === 0 ? 'left' : i === 4 ? 'right' : 'center', track: 0 });
          });
        }, 20);
        const every = 1.7 / pts.length;
        pts.forEach((p, n) => {
          const g = outBack(prog(k.t, 0.9 + n * every, 0.35));
          if (g <= 0) return;
          disc(c, L + p.x, yc + ys[n], rad * g, p.hot ? WHITE : INK);
        });
        if (rush >= 3) {
          const hx = clamp(L + ((rushMin + 0.5) / 60) * CW, L + 150, W - L - 150);
          rise(k, 2.7, () => text(c, `${rush} in one minute`, hx, yc - reach + 8, { size: 30, weight: 800, color: WHITE, align: 'center', track: 0 }), 14);
        }
        stat(k, 2.4, L, 1300, 460, 'One post every', secs < 90 ? `${secs} seconds` : `${Math.round(secs / 60)} minutes`, WHITE);
        stat(k, 2.5, L + 460, 1300, 460, 'Posts that day', num(r.days[bu.day] ?? bu.count), WHITE);
        joke(k, 2.9, j.burst);
      },
    });
  }

  // ---------- bedtime: the latest post of the night ----------
  if (!rc && r.posts >= 30 && r.latest) {
    const lp = r.latest;
    const [hm, ap] = clockLabel(r.latestAt).split(' ');
    cards.push({
      id: 'latest', label: 'Bedtime', th: T.dark, dur: 8.5, boom: 0.45,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.1, [['The latest you were still posting:']], 84);
        const o = { size: 400, weight: 900 };
        const size = Math.min(340, fitSize(c, hm, CW - 230, o));
        const y = end + 70;
        pop(k, 0.45, L + 300, y + size * 0.36, () => {
          text(c, hm, L - size * 0.03, y, { ...o, size, color: RED, top: true });
          text(c, ap, L - size * 0.03 + widthOf(c, hm, { ...o, size }) + 28, y + size * CAP, { size: 110, color: WHITE });
        }, 0.6, 0.86);
        snowText(c, hm, L - size * 0.03, y, { ...o, size, color: RED, top: true }, settled(k, 0.45));
        const y2 = y + size * CAP + 90;
        stat(k, 1.1, L, y2, 460, 'Earliest start', clockLabel(r.earliestAt));
        stat(k, 1.2, L + 460, y2, 460, 'Posts after midnight', num(r.nightPosts));
        const b = postBox(c, lp, CW, 150, 44);
        const y3 = y2 + 22 + 78 * CAP + 86;
        rise(k, 1.5, () => drawPost(k, lp, b, L, y3, CW));
        if (y3 + b.h < 1500) joke(k, 2.2, j.latest);
      },
    });
  }

  // ---------- calendar: every day of the year ----------
  const d0 = r.days.findIndex((v) => v > 0);
  let d1 = r.days.length - 1;
  while (d1 > 0 && !r.days[d1]) d1--;
  const wd = (d: number) => (new Date(Date.UTC(r.year, 0, 1 + d)).getUTCDay() + 6) % 7;
  const weeks = d0 >= 0 && d1 - d0 < 120 ? { from: d0 - wd(d0), rows: Math.ceil((d1 - d0 + wd(d0) + 1) / 7) } : null;
  const [rf, rt] = readRange(r);
  const act = r.days.filter((v) => v > 0).sort((a, b) => a - b);
  const q90 = Math.max(1, act[Math.floor(act.length * 0.9)] ?? 1); // a day this busy gets the full dot
  const hotDay = r.busiest?.day ?? -1;
  const hotMonth = hotDay >= 0 ? new Date(Date.UTC(r.year, 0, 1 + hotDay)).getUTCMonth() : -1;
  cards.push({
    id: 'calendar', label: 'Attendance', th: T.light, dur: 7.5, boom: 0.3,
    draw(k) {
      const { c } = k;
      chrome(k, this.label);
      const end = head(k, 0.15, [[String(Math.round(counted(k, 0.15, r.activeDays))), RED], [' days with a post']], weeks ? 150 : 132);
      if (weeks) {
        // A short stretch: a calendar page, one row a week, Monday first.
        const { from, rows } = weeks;
        const max = Math.max(1, ...r.days);
        const cell = CW / 7;
        const y0 = end + 150;
        const rowH = Math.min(cell, (1190 - y0) / rows);
        const sq = Math.min(cell, rowH) - 12;
        rise(k, 0.6, () => 'MTWTFSS'.split('').forEach((d, i) => text(c, d, L + i * cell + sq / 2, y0 - 34, { size: 28, weight: 700, color: fade(INK, 0.5), align: 'center' })), 20);
        for (let i = 0; i < rows * 7; i++) {
          const day = from + i;
          const g = outBack(prog(k.t, 0.7 + i * 0.012, 0.4));
          if (g <= 0) continue;
          const v = r.days[day] ?? 0;
          const read = day >= d0 && day <= d1;
          const hot = r.busiest?.day === day;
          const x = L + (i % 7) * cell;
          const y = y0 + Math.floor(i / 7) * rowH;
          const s = sq * g;
          const fill = hot ? RED : !read ? 'transparent' : v ? fade(INK, 0.3 + 0.7 * Math.sqrt(v / max)) : fade(INK, 0.07);
          if (read || hot) rr(c, x + (sq - s) / 2, y + (sq - s) / 2, s, s, Math.min(22, s * 0.22), fill);
          else rr(c, x + (sq - s) / 2, y + (sq - s) / 2, s, s, Math.min(22, s * 0.22), fade(INK, 0.12), 2);
          if (sq >= 64 && g > 0.9) {
            const date = new Date(Date.UTC(r.year, 0, 1 + day)).getUTCDate();
            const dark = hot || (read && v > 0 && 0.3 + 0.7 * Math.sqrt(v / max) > 0.5);
            text(c, String(date), x + 18, y + 40, { size: Math.min(30, sq * 0.26), weight: 700, color: dark ? WHITE : fade(INK, read ? 0.55 : 0.25) });
          }
        }
        stat(k, 1.7, L, 1270, 310, 'Longest streak', plural(r.streak, 'day'));
        stat(k, 1.8, L + 310, 1270, 310, 'Most in a day', r.busiest ? `${r.busiest.count}` : '0');
        stat(k, 1.9, L + 620, 1270, 300, 'Wildest day', r.busiest ? dayToDate(r.year, r.busiest.day) : 'None', RED);
        joke(k, 2.4, j.calendar);
        return;
      }
      // The whole year: twelve small calendar pages, Monday first, a dot a day as big as the
      // day was busy. Days with nothing read (not yet come, or before the reading started) fade.
      const gx = 30;
      const gy = 24;
      const labH = 42;
      const bw = (CW - gx * 3) / 4;
      const y0 = end + 72;
      const cell = Math.min(bw / 7, (1236 - y0 - 2 * gy - 3 * labH) / 18);
      const rMax = cell * 0.43;
      const rMin = cell * 0.2;
      let day = 0;
      for (let m = 0; m < 12; m++) {
        const len = new Date(Date.UTC(r.year, m + 1, 0)).getUTCDate();
        const off = wd(day);
        const bx = L + (m % 4) * (bw + gx) + (bw - cell * 7) / 2;
        const by = y0 + Math.floor(m / 4) * (labH + cell * 6 + gy);
        const p = prog(k.t, 0.7 + m * 0.06, 0.5);
        if (p > 0) {
          const g = outBack(p);
          c.save();
          c.globalAlpha *= clamp(p * 2);
          text(c, MON[m], bx + cell / 2 - rMax, by + 24, { size: 26, weight: 700, color: m === hotMonth ? RED : fade(INK, 0.62), track: 0 });
          for (let d = 0; d < len; d++) {
            const di = day + d;
            const cx = bx + ((off + d) % 7) * cell + cell / 2;
            const cy = by + labH + Math.floor((off + d) / 7) * cell + cell / 2;
            const v = r.days[di] ?? 0;
            if (di === hotDay) disc(c, cx, cy, (rMax + 2) * g, RED);
            else if (v) disc(c, cx, cy, (rMin + (rMax - rMin) * Math.min(1, Math.sqrt(v / q90))) * g, INK);
            else disc(c, cx, cy, Math.max(2.5, cell * 0.09), fade(INK, di < rf || di > rt ? 0.08 : 0.24));
          }
          c.restore();
        }
        day += len;
      }
      stat(k, 1.7, L, 1300, 310, 'Longest streak', plural(r.streak, 'day'));
      stat(k, 1.8, L + 310, 1300, 310, 'Longest silence', plural(r.silence, 'day'));
      stat(k, 1.9, L + 620, 1300, 300, 'Wildest day', r.busiest ? dayToDate(r.year, r.busiest.day) : 'None', RED);
      joke(k, 2.4, j.calendar);
    },
  });

  // ---------- months: twelve rows (only when the posts cover a few months) ----------
  // From X Analytics files the volume and the calendar already give the posts by week and by day, so
  // here the months are counted in the likes that came in
  const mv = rc ? r.monthLikes : r.months;
  const mBest = mv.indexOf(Math.max(...mv));
  if (mv.filter((v) => v > 0).length >= 3) cards.push({
    id: 'months', label: 'Seasons', th: T.red, dur: 7, boom: 0.3,
    draw(k) {
      const { c } = k;
      chrome(k, this.label);
      const end = head(k, 0.15, [[MONTHS[mBest], WHITE], [rc ? ' brought you the most likes' : ' was your loudest month']], 128);
      // twelve bars on their tracks, a little air between the seasons, the counts in a column
      const y0 = end + 84;
      const gapQ = 24;
      const rowH = Math.min(76, (1470 - y0 - gapQ * 3) / 12);
      const bh = Math.max(22, rowH - 22);
      const max = Math.max(1, ...mv);
      const x0 = L + 96;
      const full = CW - 96 - 140;
      const firstOf = (m: number) => Math.floor((Date.UTC(r.year, m, 1) - Date.UTC(r.year, 0, 1)) / DAY);
      mv.forEach((v, m) => {
        const at = 0.8 + m * 0.05;
        const g = outExpo(prog(k.t, at, 0.7));
        if (prog(k.t, at, 0.3) <= 0) return;
        const y = y0 + m * rowH + Math.floor(m / 3) * gapQ;
        const best = m === mBest;
        const unread = !v && (firstOf(m + 1) - 1 < rf || firstOf(m) > rt);
        c.save();
        c.globalAlpha *= clamp(prog(k.t, at, 0.3));
        text(c, MON[m], L, y + bh / 2 + 11, { size: 30, weight: 700, color: best ? WHITE : fade(INK, unread ? 0.4 : 1), track: 0 });
        rr(c, x0, y, full, bh, bh / 2, fade(INK, unread ? 0.06 : 0.13));
        if (v) rr(c, x0, y, Math.max(bh, full * (v / max)) * g, bh, bh / 2, best ? WHITE : INK);
        text(c, v ? num(Math.round(v * g)) : unread ? '' : '0', W - L, y + bh / 2 + 11, { size: 30, weight: best ? 800 : 700, color: best ? WHITE : fade(INK, 0.72), align: 'right', track: 0 });
        c.restore();
      });
      joke(k, 2.1, rc ? `${num(mv[mBest])} likes that month, so something you said landed` : j.months);
    },
  });

  // ---------- reach: circles inside circles ----------
  {
    const seen = r.views > 0; // an X archive has no view counts: lead with likes instead
    const items: [string, number][] = seen
      ? [['Views', r.views], ['Likes', r.likes], ['Reposts', r.reposts]]
      : [['Likes', r.likes], ['Reposts', r.reposts], ['Best post', r.top[0]?.likes ?? 0]];
    cards.push({
      id: 'reach', label: 'Reach', th: T.dark, dur: 7.5, boom: 0.35,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        head(k, 0.15, [[seen ? 'Seen ' : 'Liked '], [num(counted(k, 0.15, items[0][1], 1.3)), RED], [' times']], 150);
        const cx = W / 2;
        const base = 1330;
        const R = 335;
        const r2 = clamp(R * Math.sqrt(items[1][1] / Math.max(1, items[0][1])), 70, R - 60);
        const r3 = clamp(R * Math.sqrt(items[2][1] / Math.max(1, items[0][1])), 26, r2 - 22);
        const fills = [WHITE, RED, INK];
        [R, r2, r3].forEach((rad, i) => {
          const g = outBack(prog(k.t, 0.7 + i * 0.25, 0.7));
          disc(c, cx, base - rad * g, rad * g * (i === 0 ? 1 + k.pulse * 0.006 : 1), fills[i]);
          later(k, 0.7 + i * 0.25, () => capCircle(c, cx, base - rad, rad, 30 + i));
        });
        items.forEach(([label, v], i) => {
          const x = L + i * (CW / 3);
          rise(k, 1.3 + i * 0.1, () => {
            disc(c, x + 13, 1404, 13, fills[i]);
            if (i === 2) disc(c, x + 13, 1404, 11.5, WHITE, 3);
            text(c, label, x + 40, 1414, { size: 28, weight: 600, color: fade(WHITE, 0.62) });
            text(c, num(v), x, 1436, { size: 70, color: WHITE, top: true, maxW: CW / 3 - 20 });
          }, 30);
        });
        joke(k, 2.1, j.reach);
      },
    });
  }

  // ---------- audience: the views of every day, from the X Analytics file the person added ----------
  if (r.analytics && r.dayViews?.some((v) => v > 0)) {
    const an = r.analytics;
    const dv = r.dayViews;
    let best = an.from;
    for (let d = an.from; d <= an.to; d++) if (dv[d] > dv[best]) best = d;
    const max = dv[best];
    const n = an.to - an.from + 1;
    const net = an.follows - an.unfollows;
    const since = an.from === 0 ? 'on January 1' : `on ${dayToDate(r.year, an.from)}`;
    const line =
      net > 0 ? `${net.toLocaleString('en-US')} more people follow you than ${since}`
      : net < 0 ? `${(-net).toLocaleString('en-US')} fewer people follow you than ${since}`
      : `As many people left as came, to the person`;
    const ticks: [number, string][] = [];
    for (let m = 0; m < 12; m++) {
      const d = Math.round((Date.UTC(r.year, m, 1) - Date.UTC(r.year, 0, 1)) / DAY);
      if (d >= an.from && d <= an.to - 10) ticks.push([d - an.from, MON[m]]);
    }
    cards.push({
      id: 'audience', label: 'Audience', th: T.light, dur: 8, boom: 0.45,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.1, [['On '], [nb(dayToDate(r.year, best)), RED], [' you were seen '], [num(counted(k, 0.1, max, 1.2)), RED], [' times']], 120);
        // a bar a day, as tall as the square root of its views, so the quiet days still show
        const top = Math.max(end + 130, 700);
        const bottom = 1150;
        const slot = CW / n;
        const bw = Math.max(1.6, slot * 0.72);
        const shown = L + CW * outCubic(prog(k.t, 0.5, 1.3));
        for (let i = 0; i < n; i++) {
          const x = L + i * slot;
          if (x > shown) break;
          const d = an.from + i;
          const h = Math.max(3, (bottom - top) * Math.sqrt(dv[d] / max));
          rect(c, x, bottom - h, bw, h, d === best ? RED : fade(INK, 0.86));
        }
        // the best day: a dot on its top and its date beside it
        const bx = L + (best - an.from) * slot + bw / 2;
        const label = `${dayToDate(r.year, best)} · ${num(max)}`;
        const lo = { size: 30, weight: 800, track: 0 };
        const pw = widthOf(c, label, lo) + 44;
        const right = bx + 30 + pw <= W - L;
        const px = right ? bx + 30 : bx - 30 - pw;
        pop(k, 1.45, bx, top, () => {
          disc(c, bx, top, 13, RED);
          rr(c, px, top - 30, pw, 60, 30, INK);
          text(c, label, px + 22, top + 11, { ...lo, color: WHITE });
        }, 0.5, 0.9);
        later(k, 1.45, () => capRect(c, px, top - 30, pw, 60, 30, 71, 9));
        rise(k, 1.6, () => {
          for (const [i, m] of ticks) text(c, m, L + i * slot, bottom + 54, { size: 24, weight: 700, color: fade(INK, 0.62), track: 0 });
          text(c, 'Each bar is a day, from X Analytics', L, bottom + 112, { size: 28, weight: 600, color: fade(INK, 0.7), track: 0 });
          const tv = num(r.views);
          const tw = widthOf(c, tv, { size: 28, weight: 800, track: 0 });
          text(c, tv, W - L, bottom + 112, { size: 28, weight: 800, color: RED, align: 'right', track: 0 });
          text(c, 'In all  ', W - L - tw, bottom + 112, { size: 28, weight: 600, color: fade(INK, 0.7), align: 'right', track: 0 });
        }, 20);
        const w3 = CW / 3;
        stat(k, 1.9, L, 1420, w3, 'New followers', '+' + an.follows.toLocaleString('en-US'), RED);
        stat(k, 2.0, L + w3, 1420, w3, 'Unfollows', an.unfollows.toLocaleString('en-US'));
        stat(k, 2.1, L + w3 * 2, 1420, w3, 'Profile visits', num(an.visits));
        joke(k, 2.5, line);
      },
    });
  }

  // ---------- likes per post: how many posts got 0, 1, 2... ----------
  if (!rc && r.posts >= 30) {
    const bk = r.likeBuckets;
    const zeroPct = Math.round((r.zeroLikes / r.posts) * 100);
    const lead = zeroPct >= 10;
    const most = Math.max(1, ...bk.map((b) => b.count));
    cards.push({
      id: 'likes', label: 'The silence', th: T.red, dur: 8, boom: 0.3,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = lead
          ? head(k, 0.15, [[num(Math.round(counted(k, 0.15, r.zeroLikes))), WHITE], [' posts got zero likes']], 128)
          : head(k, 0.15, [['Half your posts got '], [`${num(r.medianLikes)} likes`, WHITE], [' or more']], 128);
        const base = 1150;
        const top = end + 150;
        const gap = 14;
        const bw = (CW - gap * (bk.length - 1)) / bk.length;
        bk.forEach((b, i) => {
          const x = L + i * (bw + gap);
          const at = 0.7 + i * 0.07;
          const g = outExpo(prog(k.t, at, 0.8));
          const h = Math.max(b.count ? 12 : 4, (base - top) * (b.count / most)) * g;
          const hot = lead ? i === 0 : false;
          rr(c, x, base - h, bw, h, Math.min(18, bw / 2), hot ? WHITE : b.count ? INK : fade(INK, 0.25));
          // in winter the bars wear snow, so the counts stand a little higher
          const cap = WINTER && (base - top) * (b.count / most) >= 24 ? Math.min(14, bw * 0.14) : 0;
          if (cap) later(k, at + 0.1, () => capRect(c, x, base - h, bw, h, Math.min(18, bw / 2), 100 + i, cap));
          if (g > 0.6) text(c, num(b.count), x + bw / 2, base - h - 20 - cap, { size: 30, weight: 700, color: hot ? WHITE : INK, align: 'center', maxW: bw + gap });
          rise(k, at, () => text(c, b.label, x + bw / 2, base + 52, { size: 28, weight: 700, color: fade(INK, 0.75), align: 'center', maxW: bw + gap - 4 }), 10);
        });
        rise(k, 1.4, () => text(c, 'Likes on a post', L, base + 104, { size: 28, weight: 600, color: fade(INK, 0.6) }), 10);
        stat(k, 1.8, L, 1340, 460, 'Median post', `${num(r.medianLikes)} like${r.medianLikes === 1 ? '' : 's'}`);
        stat(k, 1.9, L + 460, 1340, 460, 'Top 10 posts earned', `${Math.round(r.topTenShare * 100)}% of likes`, WHITE);
        joke(k, 2.3, j.ghosted);
      },
    });
  }

  // ---------- guess: top post ----------
  const tops = r.top.filter((p) => cleanPost(p.text).length > 8).slice(0, 3);
  if (tops.length === 3 && tops[0].likes > tops[1].likes) {
    const order = [...tops].sort(() => rnd() - 0.5);
    const correct = order.indexOf(tops[0]);
    cards.push({
      id: 'guess-top', label: 'Second question', th: T.light, dur: 0, guess: { correct },
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.1, [['Which one hit '], ['hardest?', RED]], 124);
        const y0 = Math.max(end + 80, 540);
        order.forEach((p, i) => {
          const y = y0 + i * 316;
          option(k, i, correct, L, y, CW, 290, 0.45 + i * 0.08, (fg, bg) => miniPost(k, p, L, y, CW, fg, bg, 3));
        });
        const line = k.answer === null ? 'Tap your guess' : k.answer === correct ? 'Correct, tap to go on' : 'Not that one, tap to go on';
        rise(k, k.answer === null ? 1.1 : 0, () => text(c, line, L, y0 + 3 * 316 + 64, { size: 42, weight: 600, color: fade(INK, k.answer === null ? 0.55 : 1) }), 20);
      },
    });
  }

  // ---------- top post: shown as the post it was ----------
  if (r.top[0]) {
    const p = r.top[0];
    cards.push({
      id: 'top', label: rc ? `Best since ${since}` : 'Post of the year', th: T.dark, dur: 9, boom: 0.6,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.1, [[rc ? `Since ${nb(since)} your biggest post got ` : 'Your biggest post got '], [num(counted(k, 0.1, p.likes)), RED], [' likes']], 104);
        const b = postBox(c, p, CW, 500, 60);
        const y0 = end + 80 + Math.max(0, 1380 - end - 80 - b.h) * 0.42;
        pop(k, 0.6, W / 2, y0 + b.h / 2, () => drawPost(k, p, b, L, y0, CW), 0.6, 0.92);
        if (y0 + b.h < 1440) joke(k, 1.8, j.top);
      },
    });
  }

  // ---------- the best reply ----------
  const br = r.bestReply;
  if (br && br.likes >= 3 && r.replies >= 20 && br.id !== r.top[0]?.id && r.bestReplyBeat >= 0.5) {
    cards.push({
      id: 'reply', label: 'Best reply', th: T.red, dur: 8, boom: 0.6,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.1, [['Your best reply beat '], [Math.round(counted(k, 0.1, r.bestReplyBeat * 100)) + '%', WHITE], [' of everything you posted']], 104);
        const b = postBox(c, br, CW, 400, 60);
        const y0 = end + 80 + Math.max(0, 1380 - end - 80 - b.h) * 0.42;
        pop(k, 0.6, W / 2, y0 + b.h / 2, () => drawPost(k, br, b, L, y0, CW), 0.6, 0.92);
        if (y0 + b.h < 1440) joke(k, 1.8, j.bestReply);
      },
    });
  }

  // ---------- circle: you in the middle, the people you talk to around you ----------
  if (r.people.length >= 4) {
    const ring = r.people.slice(0, 11); // everyone the circle shows
    const rows = Math.ceil(ring.length / 2);
    cards.push({
      id: 'circle', label: 'Your people', th: T.light, dur: 8, boom: 0.7,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.1, [['Your inner '], ['circle', RED]], 132);
        // the circle gets whatever height the list of names and the remark leave, so a small circle is drawn bigger
        const pitch = 60;
        const room = jokeTop(k, j.people) - 70 - (end + 56) - 36 - (rows - 1) * pitch - 50;
        const s = Math.max(0.66, Math.min(1, room / 862));
        const reach = 431 * s; // how far circleOf reaches at this scale
        const cy = end + 56 + reach;
        circleOf(c, W / 2, cy, s, k.portrait(), r.people, k.who, false, k.t, k.live ? k.t * 0.05 : 0);
        // every face by name, numbered as on the circle, the first half on the left
        const gap = 24;
        const colW = (CW - gap) / 2;
        const y0 = cy + reach + 36;
        const o = { size: 28, weight: 700, track: 0 };
        ring.forEach((p, i) => {
          const x = L + Math.floor(i / rows) * (colW + gap);
          const y = y0 + (i % rows) * pitch;
          rise(k, 1.5 + i * 0.05, () => {
            rr(c, x, y, colW, 50, 25, WHITE);
            capRect(c, x, y, colW, 50, 25, 60 + i, 9);
            disc(c, x + 25, y + 25, 17, i === 0 ? RED : INK);
            text(c, String(i + 1), x + 25, y + 33, { size: 22, weight: 800, color: WHITE, align: 'center', track: 0 });
            const cnt = num(p.count);
            const cw = widthOf(c, cnt, o);
            text(c, '@' + p.handle, x + 54, y + 35, { ...o, color: INK, maxW: colW - 54 - cw - 36 });
            text(c, cnt, x + colW - 20, y + 35, { ...o, color: i === 0 ? RED : fade(INK, 0.5), align: 'right' });
          }, 16);
        });
        // the remark only when the list leaves it room
        if (y0 + (rows - 1) * pitch + 50 + 70 <= jokeTop(k, j.people) + 1) joke(k, 2.3, j.people);
      },
    });
  }

  // ---------- people (a short list, when there are too few for a circle) ----------
  if (r.people.length === 3) {
    const list = r.people.slice(0, 5);
    cards.push({
      id: 'people', label: 'Your people', th: T.light, dur: 7.5,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.1, [['You could not stop replying to '], ['@' + list[0].handle, RED]], 100);
        const y0 = end + 84;
        const rowH = Math.min(152, (1480 - y0) / list.length);
        list.forEach((p, i) => {
          const y = y0 + i * rowH;
          const at = 0.6 + i * 0.1;
          rise(k, at, () => {
            disc(c, L + 44, y + 44, 49, i === 0 ? RED : INK);
            c.save();
            c.beginPath();
            c.arc(L + 44, y + 44, 44, 0, Math.PI * 2);
            c.clip();
            c.drawImage(k.who(p.handle), L, y, 88, 88);
            c.restore();
            capCircle(c, L + 44, y + 44, 49, 40 + i);
            text(c, '@' + p.handle, L + 116, y + 62, { size: 52, color: INK, maxW: 600 });
            text(c, String(p.count), W - L, y + 62, { size: 52, color: i === 0 ? RED : INK, align: 'right' });
            rr(c, L + 116, y + 86, CW - 116, 8, 4, fade(INK, 0.1));
            rr(c, L + 116, y + 86, Math.max(8, (CW - 116) * (p.count / list[0].count) * outExpo(prog(k.t, at, 0.9))), 8, 4, i === 0 ? RED : INK);
          }, 30);
        });
        joke(k, 1.7, j.people);
      },
    });
  }

  // ---------- words ----------
  if (r.wordsTop.length >= 4 && (!rc || rc.count >= 60)) {
    const list = r.wordsTop.slice(0, 5);
    const tags = r.cashtags.length >= 2 ? r.cashtags.map((t) => t.tag) : r.hashtags.map((t) => '#' + t.tag);
    cards.push({
      id: 'words', label: 'Vocabulary', th: T.red, dur: 7, boom: 0.25,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        rise(k, 0.1, () => text(c, rc ? `Your word since ${since}` : 'Your word of the year', L, TOP, { size: 44, weight: 600, color: fade(INK, 0.75), top: true }));
        const o = { size: 340, weight: 900 };
        const size = fitSize(c, list[0].word, CW, o);
        pop(k, 0.3, L + 240, TOP + 90 + size * 0.36, () => text(c, list[0].word, L - size * 0.03, TOP + 96, { ...o, size, color: WHITE, top: true }), 0.6, 0.9);
        let y = TOP + 96 + size * CAP + (/[gjpqy]/.test(list[0].word) ? size * 0.24 : 60);
        rise(k, 0.8, () => text(c, `typed ${Math.round(counted(k, 0.8, list[0].count))} times`, L, y, { size: 48, weight: 700, color: INK, top: true }));
        y += 150;
        list.slice(1).forEach((w, i) => {
          const yy = y + i * 116;
          rise(k, 1.0 + i * 0.1, () => {
            rect(c, L, yy - 26, CW, 2, fade(INK, 0.25));
            text(c, w.word, L, yy, { size: 76, color: INK, top: true, maxW: 640 });
            text(c, String(w.count), W - L, yy, { size: 76, color: fade(INK, 0.5), top: true, align: 'right' });
          }, 30);
          snowText(c, w.word, L, yy, { size: 76, color: INK, top: true, maxW: 640 }, settled(k, 1.0 + i * 0.1));
        });
        if (tags.length && y + 4 * 116 < 1400) rise(k, 1.5, () => text(c, short(tags.slice(0, 5).join('   '), 52), L, y + 4 * 116 + 20, { size: 32, weight: 600, color: fade(INK, 0.75), top: true }), 20);
        joke(k, 1.9, j.words);
      },
    });
  }

  // ---------- habits: the post you kept sending, the emoji you kept using ----------
  const cp = r.catchphrase;
  const emo = r.emoji.filter((e) => e.count >= 3).slice(0, 4);
  if (!rc && (cp || emo.length >= 2)) {
    cards.push({
      id: 'habits', label: 'Habits', th: T.light, dur: 8, boom: 0.4,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        let y = 0;
        if (cp) {
          const end = head(k, 0.1, [['You sent '], [`“${short(cp.text, 24)}”`, RED], [' as a whole post '], [nb(`${cp.count} times`)]], 104);
          const show = Math.min(cp.count, emo.length >= 2 ? 4 : 6);
          const bo = { size: 52, weight: 700 };
          const bw = Math.min(CW, widthOf(c, short(cp.text, 24), bo) + 88);
          y = end + 90;
          for (let i = 0; i < show; i++) {
            const x = L + (i % 2) * 46;
            const yy = y;
            pop(k, 0.6 + i * 0.14, x + bw / 2, yy + 50, () => {
              rr(c, x, yy, bw, 100, 50, i === show - 1 ? RED : INK);
              text(c, short(cp.text, 24), x + 44, yy + 69, { ...bo, color: i === show - 1 ? INK : WHITE, maxW: bw - 88 });
              capRect(c, x, yy, bw, 100, 50, 50 + i, 13);
            }, 0.4, 0.6);
            y += 118;
          }
          if (cp.count > show) rise(k, 0.6 + show * 0.14, () => text(c, `and ${cp.count - show} more`, L, y + 36, { size: 34, weight: 600, color: fade(INK, 0.55) }), 10);
          y += 110;
        } else {
          y = head(k, 0.1, [['Your emoji of the year']], 124) + 110;
        }
        if (emo.length >= 2) {
          rise(k, 1.4, () => text(c, 'Most used emoji', L, y, { size: 32, weight: 600, color: fade(INK, 0.62), top: true }), 20);
          const cw = CW / 4;
          emo.forEach((e, i) => {
            pop(k, 1.5 + i * 0.12, L + i * cw + 70, y + 140, () => {
              c.font = `110px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
              c.textAlign = 'left';
              c.fillText(e.e, L + i * cw, y + 180);
              text(c, `${e.count}×`, L + i * cw + 4, y + 250, { size: 40, color: i === 0 ? RED : INK });
            }, 0.5, 0.6);
          });
        }
        joke(k, 2.3, j.habits);
      },
    });
  }

  // ---------- flavour ----------
  if (!rc && r.flavor !== 'general' && r.flavorFacts.length >= 4) {
    const crypto = r.flavor === 'crypto';
    cards.push({
      id: 'flavor', label: crypto ? 'Onchain record' : 'Model exposure', th: T.dark, dur: 7.5, boom: 0.2,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.15, crypto ? [['Onchain '], ['brain', RED]] : [['Terminally '], ['prompted', RED]], 170);
        const y0 = end + 90;
        const tw = (CW - 30) / 2;
        const th = Math.min(330, (1450 - y0 - 30) / 2);
        r.flavorFacts.slice(0, 4).forEach((f, i) => {
          const x = L + (i % 2) * (tw + 30);
          const y = y0 + Math.floor(i / 2) * (th + 30);
          pop(k, 0.7 + i * 0.1, x + tw / 2, y + th / 2, () => {
            rr(c, x, y, tw, th, 40, i === 0 ? RED : fade(WHITE, 0.09));
            const fg = i === 0 ? INK : WHITE;
            text(c, f.value, x + 36, y + 46, { size: 104, color: fg, maxW: tw - 72, top: true });
            para(c, f.label, x + 36, y + th - 118, tw - 72, { size: 30, weight: 600, color: fade(fg, i === 0 ? 0.8 : 0.62), maxLines: 2, lh: 1.25 });
            capRect(c, x, y, tw, th, 40, 70 + i);
          }, 0.5, 0.9);
        });
        joke(k, 1.8, j.flavor);
      },
    });
  }

  // ---------- type (the first letter needs the replies, which X Analytics does not list) ----------
  if (!rc) cards.push({
    id: 'type', label: 'Your posting type', th: T.light, dur: 7.5, boom: 0.8,
    draw(k) {
      const { c } = k;
      chrome(k, this.label);
      rise(k, 0.1, () => text(c, 'Your posting type', L, TOP, { size: 44, weight: 600, color: fade(INK, 0.62), top: true }));
      const gap = 24;
      const box = (CW - gap * 3) / 4;
      [...r.code].slice(0, 4).forEach((ch, i) => {
        const x = L + i * (box + gap);
        const y = TOP + 96;
        pop(k, 0.25 + i * 0.16, x + box / 2, y + box / 2, () => {
          rr(c, x, y, box, box, 44, i === 0 ? RED : INK);
          text(c, ch, x + box / 2, y + box / 2 + 58, { size: 160, weight: 900, color: i === 0 ? INK : WHITE, align: 'center', track: 0 });
          capRect(c, x, y, box, box, 44, 80 + i);
        }, 0.5, 0.7);
      });
      const y0 = TOP + 96 + box + 150;
      r.axes.forEach((a, i) => {
        const y = y0 + i * 172;
        const at = 1.1 + i * 0.12;
        rise(k, at, () => {
          const right = a.lean >= 0.5;
          text(c, a.left, L, y, { size: 46, weight: 700, color: fade(INK, right ? 0.3 : 1) });
          text(c, a.right, W - L, y, { size: 46, weight: 700, color: fade(INK, right ? 1 : 0.3), align: 'right' });
          rr(c, L, y + 36, CW, 12, 6, fade(INK, 0.1));
          const kx = L + 24 + (CW - 48) * (0.5 + (clamp(a.lean, 0.06, 0.94) - 0.5) * outExpo(prog(k.t, at, 0.9)));
          rr(c, Math.min(kx, W / 2), y + 36, Math.abs(kx - W / 2), 12, 6, INK);
          disc(c, kx, y + 42, 24, RED);
        }, 30);
      });
      joke(k, 2.0, j.type);
    },
  });

  // ---------- awards ----------
  if (r.awards.length >= 3) {
    const list = r.awards.slice(0, 5);
    cards.push({
      id: 'awards', label: 'Evidence', th: T.dark, dur: 8,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const end = head(k, 0.15, [['The '], ['evidence', RED]], 170);
        const y0 = end + 120;
        const rowH = Math.min(232, (1690 - y0) / list.length);
        list.forEach((a, i) => {
          const y = y0 + i * rowH;
          rise(k, 0.6 + i * 0.12, () => {
            if (i) rect(c, L, y - 34, CW, 2, fade(WHITE, 0.16));
            text(c, a.value, L, y, { size: 76, color: RED, maxW: 290, top: true });
            text(c, a.name, L + 320, y, { size: 50, color: WHITE, maxW: 600, top: true });
            para(c, a.line, L + 320, y + 62, 600, { size: 32, weight: 500, color: fade(WHITE, 0.7), maxLines: 2, lh: 1.3 });
          }, 30);
          snowText(c, a.value, L, y, { size: 76, color: RED, maxW: 290, top: true }, settled(k, 0.6 + i * 0.12));
        });
      },
    });
  }

  // ---------- autopsy ----------
  {
    const cause = r.ai?.cause || j.cause;
    // three lines that read as one paragraph, so here they get their full stops
    const notes = r.ai?.roast || [(rc && j.notes) || r.archetype.line, j.pace, j.likes].map((s) => (/[.!?]$/.test(s) ? s : s + '.')).join(' ');
    const forecast = r.ai?.forecast || j.forecast;
    cards.push({
      id: 'autopsy', label: 'The autopsy', th: T.light, dur: 11, boom: 0.4,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        const lab = { size: 34, weight: 600, color: fade(INK, 0.62), top: true };
        rise(k, 0.1, () => text(c, 'Cause of death (of your free time)', L, TOP, lab));
        const co = { size: 116, weight: 800, lh: 1.02 };
        const cs = fitPara(c, cause, CW, 360, co, 56);
        const ch = sayHeight(c, [[cause]], CW, { ...co, size: cs, maxLines: 4 });
        rise(k, 0.35, () => para(c, cause, L, TOP + 76, CW, { ...co, size: cs, color: RED, maxLines: 4 }));
        snowSay(c, [[cause]], L, TOP + 76, CW, { ...co, size: cs, color: RED, maxLines: 4 }, settled(k, 0.35));
        const y1 = TOP + 76 + ch + 110;
        rise(k, 1.1, () => text(c, "Examiner's notes", L, y1, lab));
        const no = { size: 54, weight: 500, lh: 1.3 };
        const room = 1340 - (y1 + 70);
        const ns = fitPara(c, notes, CW, room, no, 34);
        rise(k, 1.3, () => para(c, notes, L, y1 + 70, CW, { ...no, size: ns, color: INK, maxLines: Math.max(2, Math.floor(room / (ns * 1.3))) }));
        rise(k, 2.3, () => {
          const fo = { size: 46, weight: 600, lh: 1.26 };
          const fs = fitPara(c, forecast, CW - 88, 170, fo, 28);
          const fh = sayHeight(c, [[forecast]], CW - 88, { ...fo, size: fs, maxLines: 4 });
          const top = 1680 - fh - 144;
          rr(c, L, top, CW, fh + 144, 44, INK);
          text(c, 'Prognosis', L + 44, top + 40, { ...lab, size: 30, color: fade(WHITE, 0.62) });
          para(c, forecast, L + 44, top + 98, CW - 88, { ...fo, size: fs, color: WHITE, maxLines: 4 });
          capRect(c, L, top, CW, fh + 144, 44, 90);
        });
      },
    });
  }

  // ---------- diagnosis ----------
  {
    const words = title.split(/\s+/);
    const lines: string[] = [];
    // Up to three lines, long words alone.
    for (const w of words) {
      const last = lines[lines.length - 1];
      if (words.length > 3 && last && (last + ' ' + w).length <= 9) lines[lines.length - 1] = last + ' ' + w;
      else lines.push(w);
    }
    while (lines.length > 3) lines.splice(lines.length - 2, 2, lines[lines.length - 2] + ' ' + lines[lines.length - 1]);
    const sub = r.ai ? `${r.archetype.line} (clinical term: ${r.archetype.name})` : r.archetype.line;
    cards.push({
      id: 'title', label: 'The diagnosis', th: T.red, dur: 8, boom: 0.9,
      draw(k) {
        const { c } = k;
        chrome(k, this.label);
        face(k, 0.15, L + 190, 470, 190 * (1 + k.pulse * 0.012), INK);
        rise(k, 0.6, () => text(c, `${short(first, 14)} was found to be`, L, 760, { size: 54, weight: 600, color: INK, top: true, maxW: CW }));
        const o = { size: 300, weight: 900 };
        const size = Math.min(300, 600 / lines.length, ...lines.map((ln) => fitSize(c, ln, CW, o)));
        lines.forEach((ln, i) => {
          const y = 850 + i * size * 0.94;
          pop(k, 0.85 + i * 0.16, L + 300, y + size * 0.36, () => text(c, ln, L - size * 0.03, y, { ...o, size, color: WHITE, top: true }), 0.5, 0.88);
        });
        joke(k, 1.9, sub);
      },
    });
  }

  // ---------- winter: a drift along the foot of every card and snow falling over it ----------
  // (the summary is the share picture, which has its own)
  if (WINTER)
    for (const card of cards) {
      const draw = card.draw;
      const seed = hashOf(card.id) % 1000;
      card.draw = (k) => {
        draw.call(card, k);
        drift(k.c, W, H, seed, 88);
        flakes(k.c, W, H, k.snowT ?? STILL, seed);
      };
    }

  // ---------- summary: the share picture, in the style the person picks ----------
  cards.push({
    id: 'summary', label: 'Summary', th: T.dark, dur: 0,
    draw(k) {
      const { c } = k;
      // As a still (shared on its own or closing the video) the card is the tall picture itself.
      const pic = k.pic?.(!k.live);
      if (!k.live && pic) return void c.drawImage(pic, 0, 0, W, H);
      rect(c, 0, 0, W, H, INK);
      if (!pic) return;
      // With the buttons beside the card (a wide screen) the picture takes all of it, a wide one
      // across the middle.
      if (k.full) {
        const fw = pic.width > pic.height;
        const ph = fw ? (W * pic.height) / pic.width : H;
        return void pop(k, 0.02, W / 2, H / 2, () => c.drawImage(pic, 0, (H - ph) / 2, W, ph), 0.4, 0.96);
      }
      // On screen it stands above the style buttons and the share buttons, a little smaller.
      // (smaller and higher when the reach button takes a row under it, see .pfinal.roomy)
      // A wide one goes across the middle of the same room.
      const s = k.roomy ? 0.645 : 0.685;
      const top = k.roomy ? 136 : 150;
      const wide = pic.width > pic.height;
      const pw = wide ? W - 128 : W * s;
      const ph = wide ? (pw * pic.height) / pic.width : H * s;
      const px = (W - pw) / 2;
      const py = wide ? top + (H * s - ph) / 2 : top;
      const rad = wide ? 26 : 34;
      pop(k, 0.02, W / 2, py + ph / 2, () => {
        c.save();
        c.beginPath();
        c.roundRect(px, py, pw, ph, rad);
        c.clip();
        c.drawImage(pic, px, py, pw, ph);
        c.restore();
        rr(c, px, py, pw, ph, rad, fade(WHITE, 0.18), 2);
      }, 0.4, 0.94);
    },
  });

  return cards;
}
