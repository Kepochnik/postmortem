// The story cards. Every one is a New Year thing made of the person's own numbers: balloons, an alarm
// clock, a knitted year, a care label. Black, white and one red, one typeface.
import type { Recap, TopPost } from '../../shared/types.ts';
import { MON, MONTHS, WEEKDAYS, clockLabel, dayToDate, hourLabel, num } from '../../shared/stats.ts';
import {
  type Ctx2, FINAL, FONT, H, INK, type K, RED, type Seg, T, type Theme, W, WHITE,
  aroundWords, cleanPost, clamp, counted, disc, fade, fitPara, outBack, outCubic, outExpo, para, pop, prog, rect, rise, rr, say, sayHeight, short, text, widthOf,
} from './kit.ts';
import { type PostBox, drawPost as drawAs, postBox } from './post.ts';
import { STILL, flakes, hashOf } from './snow.ts';
import {
  type Yarn, art, backdrop, drawFoil, firework, foilFit, foilRow, foilWidth, ground, hookOf, knit, ledge, lifted, metaOf, ornament, pixels, put, roundFace, thread,
} from './art.ts';

export interface Card {
  id: string;
  label: string;
  th: Theme;
  dur: number;
  guess?: { correct: number };
  boom?: number; // moment of the reveal, for the sound
  bare?: boolean; // stands without the drift and the line at its foot (the share picture has its own)
  draw: (k: K) => void;
}

const CAP = 0.727;
const X0 = 64; // side margin
const FULL = W - X0 * 2;
const MID = W / 2;
const SNOW = 1758; // things stand here, sunk a little into the drift
const FLOOR = 1672; // text ends above this

// The studio the things stand in: one colour with light on it, and snow falling behind them.
function field(k: K, bg: string, cx = 0.5, cy = 0.4, snow = 1) {
  backdrop(k.c, W, H, bg, cx, cy);
  snowing(k, snow);
}
const snowing = (k: K, density = 1) => density && flakes(k.c, W, H, k.snowT ?? STILL, 11 + k.i * 37, density);

// Words that rise into place.
const words = (k: K, at: number, s: string, x: number, y: number, o: Parameters<typeof text>[4]) => rise(k, at, () => text(k.c, s, x, y, o));
// A block of big type, its top at y; returns its height.
function block(k: K, at: number, segs: Seg[], x: number, y: number, w: number, size: number, o: { align?: CanvasTextAlign; lh?: number; weight?: number; max?: number } = {}): number {
  const p = { size, weight: o.weight ?? 800, color: k.th.fg, align: o.align, lh: o.lh, balance: true, maxLines: o.max ?? 5 };
  rise(k, at, () => say(k.c, segs, x, y, w, p));
  return sayHeight(k.c, segs, w, p);
}
// The remark, in quiet type. With `up` its last line ends at y.
function note(k: K, at: number, said: string, y: number, o: { x?: number; w?: number; size?: number; align?: CanvasTextAlign; up?: boolean; color?: string; max?: number } = {}): number {
  if (!said) return 0;
  const s = said.replace(/(\d%?) (?=(?:AM|PM|posts?|days?|times?|likes?|views?|months?|weeks?|hours?|words?)\b)/g, '$1\u00a0'); // a number stays with its unit
  const p = { size: o.size ?? 44, weight: 500, lh: 1.28, maxLines: o.max ?? 3, balance: true, align: o.align, color: o.color ?? fade(k.th.fg, 0.86) };
  const w = o.w ?? FULL;
  const h = sayHeight(k.c, [[s]], w, p);
  rise(k, at, () => say(k.c, [[s]], o.x ?? (o.align === 'center' ? MID : X0), o.up ? y - h : y, w, p), 26);
  return h;
}

export function seeded(s: string) {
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
export const times = (n: number) => `${num(n)} time${n === 1 ? '' : 's'}`;
const nb = (s: string) => s.replace(/ /g, '\u00a0'); // keeps a date or a time on one line

// One size for the names of a row, what the longest of them needs; a very long one goes smaller alone.
export const rowSize = (c: Ctx2, names: string[], ts: number, maxW: number) =>
  Math.max(ts * 0.74, Math.min(ts, ...names.map((s) => (ts * maxW) / widthOf(c, s, { size: ts, weight: 700 }))));

// How long ago a question was answered: 0 before, FINAL when it was answered on an earlier visit.
function answered() {
  let from: number | null = null;
  return (k: K) => {
    if (k.answer === null) return (from = null), 0;
    if (!k.live) return FINAL;
    if (from === null) from = k.t;
    if (k.t < from) from = -FINAL;
    return k.t - from;
  };
}

// A post of the report's owner as X shows it, on a white card with snow along its top.
function postCard(k: K, at: number, p: TopPost, b: PostBox, x: number, y: number, w: number, rot = 0) {
  pop(k, at, x + w / 2, y + b.h / 2, () => {
    const { c } = k;
    c.save();
    c.translate(x + w / 2, y + b.h / 2);
    c.rotate(rot);
    c.translate(-x - w / 2, -y - b.h / 2);
    lifted(c, x, y, w, b.h, 30, WHITE);
    drawAs(c, k.r.user, k.portrait, p, b, x, y, w, { tz: k.r.tz, snow: false, radius: 30 });
    ledge(c, x, y, w, hashOf(p.id) % 97);
    c.restore();
  }, 0.6, 0.9);
}

// A gift tag with a number on it. Returns nothing; the hole is on the left.
function tag(c: Ctx2, x: number, y: number, w: number, h: number, bg: string, dark: number) {
  const cut = 44;
  c.save();
  c.shadowColor = `rgba(20, 4, 0, ${dark})`;
  c.shadowBlur = 40;
  c.shadowOffsetY = 18;
  c.fillStyle = bg;
  c.beginPath();
  c.moveTo(x + cut, y);
  c.arcTo(x + w, y, x + w, y + h, 22);
  c.arcTo(x + w, y + h, x + cut, y + h, 22);
  c.lineTo(x + cut, y + h);
  c.lineTo(x, y + h * 0.72);
  c.lineTo(x, y + h * 0.28);
  c.closePath();
  // the hole is cut out of it
  c.moveTo(x + 58, y + h / 2);
  c.arc(x + 42, y + h / 2, 14, 0, Math.PI * 2, true);
  c.fill('evenodd');
  c.restore();
}

// A snowflake nine stitches wide, for knitting.
const FLAKE = ['....#....', '.#..#..#.', '..#.#.#..', '...###...', '#########', '...###...', '..#.#.#..', '.#..#..#.', '....#....'];
export const flake9 = (x: number, y: number) => FLAKE[y]?.[x] === '#';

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
  const full = (n: number) => n.toLocaleString('en-US');

  // ---------- cover: the year in balloons, the person where its zero is ----------
  cards.push({
    id: 'cover', label: 'Your year', th: T.dark, dur: 6, boom: 0.3,
    draw(k) {
      const { c, t } = k;
      field(k, INK, 0.5, 0.46);
      const y = String(r.year);
      const cap = 590;
      const base = 1090;
      const tw = foilWidth(y[0], 'red') * cap;
      const R = 222;
      const cx = X0 + tw + 34 + R;
      const p = outBack(prog(t, 0.45, 0.9));
      const drop = (1 - p) * -700;
      ornament(c, cx, base - cap * 0.49 + drop, R * (1 + k.pulse * 0.008), { face: k.portrait(), from: 0, swing: k.live ? Math.sin(t * 1.3) * 0.022 * (1 + 4 * (1 - clamp((t - 0.6) / 2.5))) : 0.012, shadow: 0.4 });
      const air = { t, at: 0.15, live: k.live, each: 0.14 };
      drawFoil(c, foilRow(y[0], X0 - 6, base, cap, 'red'), air);
      drawFoil(c, foilRow(y.slice(2), MID, SNOW, cap, 'red', 'center', 1), { ...air, at: 0.3, bob: 0 });
      words(k, 0.6, 'Your year on X', X0, 250, { size: 100, color: WHITE, maxW: cx - X0 - 60 });
      words(k, 0.8, `${short(first, 18)}, ${rc ? 'we went through your numbers' : 'we read all of it'}`, X0, 320, { size: 42, weight: 500, color: fade(WHITE, 0.72), maxW: cx - X0 - 60 });
    },
  });

  // ---------- guess: a wrapped box with the number in it ----------
  if (r.posts >= 30) {
    const mult = [0.3, 0.55, 1.6, 2.4, 3.5].sort(() => rnd() - 0.5).slice(0, 3);
    const opts = [...new Set([r.posts, ...mult.map((m) => nice(r.posts * m))])];
    while (opts.length < 4) opts.push(nice(r.posts * (4 + opts.length)));
    const order = opts.slice(0, 4).sort(() => rnd() - 0.5);
    const correct = order.indexOf(r.posts);
    const ago = answered();
    cards.push({
      id: 'guess-posts', label: 'What is in the box', th: T.light, dur: 0, guess: { correct },
      draw(k) {
        const { c, t } = k;
        field(k, k.th.bg, 0.5, 0.66);
        const h = block(k, 0.1, [[rc ? 'How many posts did you write in ' : 'How many times did you post in '], [String(r.year) + '?', RED]], X0, 170, FULL, 106);
        const y0 = 170 + h + 84;
        const tw = (FULL - 36) / 2;
        const th = 168;
        const o = ago(k);
        order.forEach((v, i) => {
          const x = X0 + (i % 2) * (tw + 36);
          const y = y0 + Math.floor(i / 2) * (th + 34);
          k.hits[i] = { x, y, w: tw, h: th };
          rise(k, 0.45 + i * 0.07, () => {
            const done = k.answer !== null;
            const right = done && i === correct;
            const wrong = done && i === k.answer && !right;
            c.save();
            if (done && !right && !wrong) c.globalAlpha *= 0.32;
            c.translate(x + tw / 2, y + th / 2);
            c.rotate([-0.014, 0.012, 0.01, -0.012][i]);
            c.translate(-x - tw / 2, -y - th / 2);
            tag(c, x, y, tw, th, right ? RED : wrong ? INK : WHITE, 0.16);
            const s = full(v);
            const fo = { size: 92, weight: 800, color: right || wrong ? WHITE : INK, align: 'center' as const, maxW: tw - 120 };
            text(c, s, x + tw / 2 + 24, y + th / 2 + 33, fo);
            if (wrong) {
              const sw = Math.min(tw - 120, widthOf(c, s, fo));
              rect(c, x + tw / 2 + 24 - sw / 2 - 10, y + th / 2 - 3, sw + 20, 8, RED);
            }
            c.restore();
          }, 40);
        });
        // the box: its lid flies up when the answer is in, and the number comes out
        const m = metaOf('gift-closed');
        const s = 1.02;
        const by = SNOW + 14;
        pop(k, 0.7, MID, by - 200, () => {
          if (!o) {
            const shake = k.live ? Math.sin(t * 22) * 0.012 * Math.max(0, Math.sin(t * 1.7) - 0.7) * 3.3 : 0;
            put(c, 'gift-closed', MID, by, { s, ay: m.base, rot: shake, shadow: 0.25 });
            return;
          }
          const u = outBack(prog(o, 0, 0.7));
          put(c, 'gift-box', MID, by, { s, ay: m.base, shadow: 0.25 });
          const sum = full(r.posts) + plus;
          const cap = Math.min(190, 820 / foilWidth(sum, 'red'));
          c.save();
          c.beginPath();
          c.rect(0, 0, W, by - (m.base - m.mouth) * s + 40 * s);
          c.clip();
          drawFoil(c, foilRow(sum, MID, by - (m.base - m.mouth) * s - 26 + (1 - outCubic(prog(o, 0.1, 0.7))) * 260, cap, 'red', 'center'), { t: o, at: 0.1, live: k.live, each: 0.05 });
          c.restore();
          put(c, 'gift-lid', MID + 170 * u, by - 336 * u, { s: s * 0.94, ay: m.base, rot: 0.34 * u, shadow: 0.25 });
        }, 0.6, 0.8);
      },
    });
  }

  // ---------- volume: the number carries the person off ----------
  {
    const s = full(r.posts) + plus;
    cards.push({
      id: 'volume', label: 'Volume', th: T.red, dur: 7, boom: 0.35,
      draw(k) {
        const { c, t } = k;
        field(k, RED, 0.5, 0.36);
        const big = r.posts >= 10_000; // it takes two rows
        const R = big ? 140 : s.length < 3 ? 170 : 210;
        const drop = big ? 170 : s.length < 3 ? 130 : 210;
        // as tall as leaves room for the ornament and the words under it
        const fit = foilFit(s, W - 90, (1480 - 340 - R - hookOf(R) - drop) * 0.94, 'silver', big ? 2 : 1, 0.16);
        const lead = fit.cap * 0.16;
        const lift = k.live ? Math.sin(t * 1.2) * 9 : 0;
        const top = 150 + fit.cap * 0.12 + lift; // the snow on them stays under the buttons of the player
        const rows = fit.rows.map((row, i) => foilRow(row, MID, top + (i + 1) * fit.cap + i * lead, fit.cap, 'silver', 'center', i));
        const low = top + rows.length * fit.cap + (rows.length - 1) * lead;
        const knot = (big ? Math.max(low + drop, 1010) : low + drop) + lift;
        const cy = knot + 40 + hookOf(R);
        rise(k, 0.7, () => {
          for (const f of rows.flat()) if (!/[.,]/.test(f.ch)) thread(c, f.x + f.w / 2, f.base - f.cap * 0.06, MID, knot, fade(INK, 0.55), 3, (f.x + f.w / 2 - MID) * 0.12);
          ornament(c, MID, cy, R * (1 + k.pulse * 0.006), { face: k.portrait(), tone: 'black', from: knot, string: fade(INK, 0.7), swing: k.live ? Math.sin(t * 1.4) * 0.05 : 0.03, shadow: 0.4 });
        }, 60);
        rows.forEach((row, i) => drawFoil(c, row, { t, at: 0.25 + i * 0.2, live: k.live }));
        const y = Math.max(cy + R + 150, 1480);
        words(k, 0.9, `${r.posts === 1 ? 'post' : 'posts'} in ${r.year}`, MID, y, { size: 116, color: WHITE, align: 'center', maxW: FULL });
        note(k, 1.6, j.volume, y + 44, { align: 'center', color: INK, size: 42, w: 860, max: 2 });
      },
    });
  }

  // ---------- day one: the first leaf of the calendar and the post on it ----------
  if (!rc && !r.partial && r.first && d0first >= 0) {
    const fp = r.first;
    const d = new Date(Date.UTC(r.year, 0, 1 + d0first));
    cards.push({
      id: 'first', label: 'Day one', th: T.dark, dur: 7.5, boom: 0.5,
      draw(k) {
        const { c } = k;
        field(k, INK, 0.34, 0.3);
        const m = metaOf('calendar');
        const s = 0.9;
        const cx = X0 + (m.w * s) / 2 + 4;
        const cy = 160 + (m.h * s) / 2;
        pop(k, 0.15, cx, cy, () => {
          c.save();
          c.translate(cx, cy);
          c.rotate(-0.035);
          put(c, 'calendar', 0, 0, { s });
          const X = (v: number) => (v - m.w / 2) * s;
          const Y = (v: number) => (v - m.h / 2) * s;
          text(c, MONTHS[d.getUTCMonth()], X((m.x0 + m.x1) / 2), Y(m.hy) + 20, { size: 62, color: WHITE, align: 'center', maxW: (m.x1 - m.x0) * s - 60 });
          text(c, String(d.getUTCDate()), X((m.x0 + m.x1) / 2), Y((m.y0 + m.y1) / 2) + 116, { size: 400, weight: 900, color: INK, align: 'center' });
          text(c, `${WEEKDAYS[(d.getUTCDay() + 6) % 7]}, ${clockLabel(r.firstAt)}`, X((m.x0 + m.x1) / 2), Y(m.y1) - 36, { size: 38, weight: 600, color: fade(INK, 0.6), align: 'center' });
          c.restore();
        }, 0.6, 0.86);
        const tx = cx + (m.w * s) / 2 + 48;
        const h = block(k, 0.5, [['The first'], ['\npost'], ['\nof your'], ['\nyear', RED]], tx, 330, W - tx - 40, 88, { lh: 1.04 });
        note(k, 1.5, j.first, 330 + h + 44, { x: tx, w: W - tx - 50, size: 36, max: 4 });
        const top = 160 + m.h * s + 74;
        const b = postBox(c, fp, FULL, FLOOR - 40 - top - 360, 56);
        postCard(k, 0.8, fp, b, X0, top + Math.max(0, (FLOOR - 30 - top - b.h) * 0.4), FULL, 0.008);
      },
    });
  }

  // ---------- split: the care label of the account ----------
  if (!rc) {
    const parts = [
      { name: 'replies', n: r.replies, care: 'Keep away from open threads' },
      { name: 'originals', n: r.originals, care: 'Talks to itself when left alone' },
      { name: 'quotes', n: r.quotes, care: 'Contains traces of other people' },
    ].sort((a, b) => b.n - a.n);
    const total = r.posts || 1;
    // whole per cent that add up to a hundred, nothing real rounded away to 0
    const pct = parts.map((p) => (p.n ? Math.max(1, Math.round((p.n / total) * 100)) : 0));
    pct[0] = 100 - pct[1] - pct[2];
    const live = parts.map((p, i) => ({ ...p, pct: pct[i] })).filter((p) => p.n > 0);
    cards.push({
      id: 'split', label: 'Composition', th: T.dark, dur: 7, boom: 0.3,
      draw(k) {
        const { c } = k;
        // a red jumper: flecks of white all over, snowflakes along the hem and at the neck
        const cw = 27;
        const ch = 21.6;
        const cloth = knit('split', 40, 90, cw, ch, (x, y): Yarn => {
          const hem = y - 69;
          if (y === 5 || hem === -2 || hem === 10) return 'k';
          if (hem >= 0 && hem < 9) return flake9((x + 1) % 11, hem) ? 'w' : 'r';
          if (y < 5) return (x + (y % 2) * 2) % 4 === 0 ? 'w' : 'r';
          return y % 4 === 1 && (x + (y % 8 === 1 ? 0 : 2)) % 4 === 1 ? 'w' : 'r';
        });
        c.drawImage(cloth, 0, 0);
        snowing(k, 0.6);
        const m = metaOf('label');
        const s = 1.22;
        const cx = MID;
        const cy = 142 + (m.h * s) / 2;
        pop(k, 0.15, cx, cy, () => {
          c.save();
          c.translate(cx, cy);
          c.rotate(-0.012);
          put(c, 'label', 0, 0, { s, shadow: 0.55 });
          const lx = -m.w * s * 0.5 + 78;
          const lw = m.w * s - 156;
          let y = -m.h * s * 0.5 + 142;
          text(c, '@' + r.user.handle, lx, y, { size: 44, weight: 700, color: fade(INK, 0.6), maxW: lw });
          y += 132;
          text(c, 'Made of', lx, y, { size: 124, color: INK });
          y += 42;
          live.forEach((p, i) => {
            const size = i === 0 ? 236 : 124;
            y += size * CAP + (i ? 46 : 18);
            const o = { size, weight: 900 };
            const g = Math.round(p.pct * outExpo(prog(k.t, 0.5 + i * 0.15, 0.9)));
            text(c, g + '%', lx - size * 0.03, y, { ...o, color: i === 0 ? RED : INK });
            const nw = widthOf(c, p.pct + '%', o) + 26;
            text(c, p.name, lx + nw, y, { size: i === 0 ? 104 : 84, weight: 800, color: INK, maxW: lw - nw });
          });
          y += 76;
          rect(c, lx, y, lw, 4, INK);
          care(c, lx, y + 50, 96, (lw - 480) / 4);
          y += 50 + 96 + 66;
          for (const line of [live[0].care, 'Do not argue above 30°']) {
            text(c, line, lx, y + 28, { size: 42, weight: 600, color: fade(INK, 0.82), maxW: lw });
            y += 58;
          }
          c.restore();
        }, 0.6, 0.94);
      },
    });
  }

  // ---------- clock: the hours of the day on the dial of an alarm clock ----------
  if (!rc || rc.count >= 30) cards.push({
    id: 'clock', label: 'The hours', th: T.light, dur: 7.5, boom: 0.3,
    draw(k) {
      const { c, t } = k;
      field(k, k.th.bg, 0.5, 0.6);
      const m = metaOf('clock');
      words(k, 0.1, rc ? 'Lately you post most at' : 'You post most at', X0, 226, { size: 76, color: INK, maxW: FULL });
      const peak = hourLabel(r.peakHour).replace(' ', '');
      const cap = Math.min(270, (W - 110) / foilWidth(peak, 'red'));
      drawFoil(c, foilRow(peak, X0 - 8, 300 + cap, cap, 'red'), { t, at: 0.25, live: k.live });
      const s = 1.05;
      const cy = SNOW + 22 - (m.h - m.cy) * s;
      const cx = MID;
      const ring = k.live ? Math.sin(t * 46) * 0.018 * Math.max(0, 1 - Math.abs(t - 1.5) * 3) : 0;
      pop(k, 0.45, cx, cy + 300, () => {
        c.save();
        c.translate(cx, SNOW);
        c.rotate(ring);
        c.translate(-cx, -SNOW);
        put(c, 'clock', cx, cy, { s, ax: m.cx, ay: m.cy, shadow: 0.25 });
        const R = m.r * s;
        const max = Math.max(1, ...r.hours);
        const r0 = R * 0.26;
        r.hours.forEach((v, h) => {
          const g = outCubic(prog(t, 0.8 + h * 0.03, 0.6));
          const a = ((-90 + h * 15) * Math.PI) / 180;
          const w = (Math.PI / 24) * 0.84;
          const out = r0 + (R * 0.74 - r0) * Math.max(v ? 0.05 : 0, v / max) * g; // clear of 6 AM and 6 PM
          if (out <= r0 + 1) return;
          c.fillStyle = h === r.peakHour ? RED : INK;
          c.beginPath();
          c.arc(cx, cy, out, a - w, a + w);
          c.arc(cx, cy, r0, a + w, a - w, true);
          c.closePath();
          c.fill();
        });
        const lo = { size: 27, weight: 700, color: fade(INK, 0.62), align: 'center' as const, track: 0 };
        text(c, '12 AM', cx, cy - R * 0.87, lo);
        text(c, '12 PM', cx, cy + R * 0.935, lo);
        text(c, '6 AM', cx + R * 0.955, cy + 10, { ...lo, align: 'right' });
        text(c, '6 PM', cx - R * 0.955, cy + 10, { ...lo, align: 'left' });
        const night = Math.round(r.nightShare * 100);
        text(c, night >= 1 ? `${night}%` : num(r.hours[r.peakHour]), cx, cy + 12, { size: 62, weight: 900, color: INK, align: 'center', maxW: r0 * 1.7 });
        text(c, night >= 1 ? 'at night' : 'posts', cx, cy + 46, { size: 25, weight: 700, color: fade(INK, 0.7), align: 'center', track: 0 });
        c.restore();
      }, 0.7, 0.8);
      note(k, 1.7, j.clock, 300 + cap + 50, { size: 42, max: 2, w: 860, color: fade(INK, 0.78) });
    },
  });

  // ---------- the wildest hour: a firework, a spark a post, the angle is its minute ----------
  const bu = r.burst;
  if (!rc && bu && bu.count >= 10) {
    const h12 = bu.hour % 12 === 0 ? 12 : bu.hour % 12;
    const secs = Math.round(3600 / bu.count);
    const perMin = new Map<number, number>();
    for (const m of bu.minutes) perMin.set(m, (perMin.get(m) ?? 0) + 1);
    const rush = Math.max(...perMin.values());
    const seen = new Map<number, number>();
    const rr0 = seeded('burst' + r.user.handle);
    const rays = [...bu.minutes].sort((a, b) => a - b).map((m) => {
      const n = seen.get(m) ?? 0;
      seen.set(m, n + 1);
      const a = ((m + (n + 0.5) / perMin.get(m)!) / 60) * Math.PI * 2 - Math.PI / 2;
      return { a, len: 0.62 + 0.38 * rr0(), hot: rush >= 3 && perMin.get(m) === rush };
    });
    cards.push({
      id: 'burst', label: 'The wildest hour', th: T.dark, dur: 8, boom: 0.5,
      draw(k) {
        const { c, t } = k;
        field(k, INK, 0.5, 0.36, 0.45);
        const cy = 640;
        const R = 470;
        // the shell climbs, then opens
        const up = prog(t, 0, 0.5);
        if (up < 1) {
          const y = H - 200 - (H - 200 - cy) * outCubic(up);
          const g = c.createLinearGradient(0, y, 0, y + 260);
          g.addColorStop(0, WHITE);
          g.addColorStop(1, fade(RED, 0));
          c.strokeStyle = g;
          c.lineWidth = 6;
          c.lineCap = 'round';
          c.beginPath();
          c.moveTo(MID, y);
          c.lineTo(MID, y + 260);
          c.stroke();
        }
        firework(c, MID, cy, R * 0.88, rays, k.live ? outExpo(prog(t, 0.5, 1.7)) : 1, k.live ? t : 2.2);
        rise(k, 1.2, () => {
          const o = { size: 32, weight: 700, color: fade(WHITE, 0.66), align: 'center' as const, track: 0 };
          text(c, `${h12}:00`, MID, cy - R - 36, o);
          text(c, `${h12}:30`, MID, cy + R + 60, o);
          text(c, `${h12}:15`, MID + R + 6, cy + 11, { ...o, align: 'right' });
          text(c, `${h12}:45`, MID - R - 6, cy + 11, { ...o, align: 'left' });
        }, 0);
        const y0 = cy + R + 120;
        const h = block(k, 0.7, [[`${Math.round(counted(k, 0.7, bu.count, 0.9))} posts`, RED], ['\nin a single hour']], MID, y0, FULL, 124, { align: 'center' });
        note(k, 1.6, `${dayToDate(r.year, bu.day)}, ${hourLabel(bu.hour)}. ${secs < 90 ? `One every ${secs} seconds` : `One every ${Math.round(secs / 60)} minutes`}. ${j.burst}`, y0 + h + 46, { align: 'center', w: 860, size: 42 });
      },
    });
  }

  // ---------- bedtime: the only window still lit ----------
  if (!rc && r.posts >= 30 && r.latest) {
    const lp = r.latest;
    const [hm, ap] = clockLabel(r.latestAt).split(' ');
    const night = r.latestAt < 300;
    cards.push({
      id: 'latest', label: 'Bedtime', th: T.dark, dur: 8.5, boom: 0.45,
      draw(k) {
        const { c, t } = k;
        rect(c, 0, 0, W, H, INK);
        const m = metaOf('window');
        const s = 0.8;
        const pw = (m.x1 - m.x0) * s;
        const ph = (m.y1 - m.y0) * s;
        const stepX = 372;
        const on = k.live ? clamp((t - 0.35) * 5) * (t < 0.8 && Math.floor(t * 18) % 3 === 0 ? 0.4 : 1) : 1;
        for (let row = 0; row < 3; row++)
          for (let col = 0; col < 3; col++) {
            const x = MID + (col - 1) * stepX;
            const y = 860 + row * 480;
            const lit = row === 0 && col === 1;
            const px = x - (m.w / 2 - m.x0) * s;
            const py = y - (m.h / 2 - m.y0) * s;
            c.save();
            if (lit && on > 0) {
              const g = c.createRadialGradient(x, y, 60, x, y, 520);
              g.addColorStop(0, `rgba(255, 246, 236, ${0.34 * on})`);
              g.addColorStop(1, 'rgba(255, 246, 236, 0)');
              c.fillStyle = g;
              c.fillRect(x - 520, y - 520, 1040, 1040);
            }
            rect(c, px, py, pw, ph, lit ? '#FFF9F1' : '#151518');
            if (lit) {
              c.globalAlpha = 1;
              if (on < 1) rect(c, px, py, pw, ph, `rgba(16, 16, 19, ${1 - on})`);
              c.save();
              c.beginPath();
              c.rect(px, py, pw, ph);
              c.clip();
              roundFace(c, k.portrait(), x, py + ph * 0.66, pw * 0.34, 0.35);
              c.restore();
            } else {
              const g = c.createLinearGradient(px, py, px + pw, py + ph);
              g.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
              g.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
              rect(c, px, py, pw, ph, 'rgba(0, 0, 0, 0)');
              c.fillStyle = g;
              c.fillRect(px, py, pw, ph);
              c.globalAlpha = 0.34;
            }
            put(c, 'window', x, y, { s });
            c.restore();
          }
        words(k, 0.1, night ? 'Everyone else was asleep at' : 'Your latest post went out at', X0, 220, { size: 60, color: WHITE, maxW: FULL });
        const cap = Math.min(270, 720 / foilWidth(hm, 'red'));
        const row = foilRow(hm, X0 - 6, 280 + cap, cap, 'red');
        drawFoil(c, row, { t, at: 0.45, live: k.live });
        words(k, 0.8, ap, X0 + foilWidth(hm, 'red') * cap + 22, 280 + cap, { size: 128, color: WHITE });
        const b = postBox(c, lp, FULL, 150, 44, 34, { counts: false });
        const foot = Math.min(FLOOR - 10, 1180 + b.h + 160);
        const nh = note(k, 1.8, j.latest, foot, { up: true, max: 2 });
        postCard(k, 1.1, lp, b, X0, Math.min(1180, foot - nh - 50 - b.h), FULL, -0.006);
      },
    });
  }

  // ---------- calendar: the year knitted, a row a month, a column of stitches a day ----------
  const d0 = r.days.findIndex((v) => v > 0);
  let d1 = r.days.length - 1;
  while (d1 > 0 && !r.days[d1]) d1--;
  const act = r.days.filter((v) => v > 0).sort((a, b) => a - b);
  const q90 = Math.max(1, act[Math.floor(act.length * 0.9)] ?? 1); // a day this busy gets the full column
  const hotDay = r.busiest?.day ?? -1;
  const dayOf = (m: number) => Math.round((Date.UTC(r.year, m, 1) - Date.UTC(r.year, 0, 1)) / DAY);
  const m0 = d0 < 0 ? 0 : new Date(Date.UTC(r.year, 0, 1 + d0)).getUTCMonth();
  const m1 = new Date(Date.UTC(r.year, 0, 1 + Math.max(0, d1))).getUTCMonth();
  const rows = m1 - m0 < 6 ? Array.from({ length: m1 - m0 + 1 }, (_, i) => m0 + i) : MON.map((_, i) => i);
  cards.push({
    id: 'calendar', label: 'Attendance', th: T.dark, dur: 7.5, boom: 0.3,
    draw(k) {
      const { c } = k;
      const cols = 53;
      const cw = W / cols;
      const ch = 15;
      const n = Math.ceil(H / ch);
      const top = Math.round(632 / ch); // the months start under the label
      const pitch = Math.max(6, Math.min(rows.length > 1 ? 34 : 46, Math.floor((1700 / ch - top) / rows.length)));
      const names = rows.map((m) => pixels(MON[m]));
      const cloth = knit(`year|${r.user.handle}|${r.year}|${r.posts}|${r.activeDays}|${r.tz ?? 0}`, cols, n, cw, ch, (x, y): Yarn => {
        const q = y - top;
        if (q < 0) {
          // a border of diamonds over the months, flecks above it
          if (q === -9 || q === -2) return 'r';
          if (q > -9 && q < -2) {
            const u = Math.abs(((x + 1) % 6) - 3);
            const v = Math.abs(q + 5.5);
            return Math.round(u + v) === 3 || (u === 0 && v < 1) ? 'w' : 'k';
          }
          return q < -10 && x % 6 === 2 && (y + (Math.floor(x / 6) % 2) * 3) % 6 === 2 ? 'w' : 'k';
        }
        const i = Math.floor(q / pitch);
        if (i >= rows.length) return y % 4 === 2 && x % 4 === 1 ? 'w' : 'k';
        const v = q - i * pitch; // 0 at the top of the month
        const tall = pitch - 1;
        const nm = names[i];
        const ny = v - (tall - 5);
        if (x >= 3 && x < 3 + nm.w && ny >= 0 && ny < 5) return nm.on(x - 3, ny) ? 'w' : 'k';
        const day = x - 19;
        const m = rows[i];
        const len = dayOf(m + 1) - dayOf(m);
        if (day < 0 || day >= Math.min(31, len) || v >= tall) return 'k';
        const di = dayOf(m) + day;
        const count = r.days[di] ?? 0;
        if (!count) return 'k';
        const h = Math.max(1, Math.round(tall * Math.min(1, (count / q90) ** 0.8)));
        return v >= tall - h ? (di === hotDay ? 'r' : 'w') : 'k';
      });
      c.drawImage(cloth, 0, 0);
      snowing(k, 0.6);
      // the woven label at the neck, lying on its side
      const m = metaOf('label');
      const s = 0.66;
      const lw = m.h * s;
      const lh = m.w * s;
      const cy = 128 + lh / 2;
      pop(k, 0.2, MID, cy, () => {
        c.save();
        c.translate(MID, cy);
        c.save();
        c.rotate(Math.PI / 2);
        put(c, 'label', 0, 0, { s, shadow: 0.55 });
        c.restore();
        const no = { size: 170, weight: 900 };
        const o = { size: 50, weight: 800, color: INK };
        const nw = widthOf(c, String(r.activeDays), no);
        const tw = Math.max(widthOf(c, 'days with', o), widthOf(c, 'a post', o));
        const x = -(nw + 28 + tw) / 2;
        text(c, String(Math.round(counted(k, 0.3, r.activeDays))), x, 18, { ...no, color: RED });
        text(c, 'days with', x + nw + 28, -44, o);
        text(c, 'a post', x + nw + 28, 18, o);
        const so = { size: 34, weight: 600, color: fade(INK, 0.74), align: 'center' as const, maxW: lw - 130 };
        text(c, `${plural(r.streak, 'day')} in a row at best`, 0, 92, so);
        text(c, `${plural(r.silence, 'day')} of silence at worst`, 0, 138, so);
        c.restore();
      }, 0.6, 0.9);
    },
  });

  // ---------- months: their names, as tall as their share of the year ----------
  // From X Analytics files the volume and the calendar already give the posts by week and by day, so
  // here the months are counted in the likes that came in
  const mv = rc ? r.monthLikes : r.months;
  const mBest = mv.indexOf(Math.max(...mv));
  const shown = mv.map((v, m) => ({ v, m })).filter((x) => x.v > 0);
  if (shown.length >= 3) {
    const sum = shown.reduce((a, x) => a + x.v, 0);
    cards.push({
      id: 'months', label: 'Seasons', th: T.red, dur: 7, boom: 0.3,
      draw(k) {
        const { c, t } = k;
        field(k, RED, 0.5, 0.4);
        const h0 = block(k, 0.1, [[MONTHS[mBest], WHITE], [rc ? ' brought the most likes' : ' was your loudest month']], X0, 150, FULL, 92, { max: 2 });
        const y0 = 150 + h0 + 60;
        const gap = 14;
        const min = 26;
        const room = FLOOR + 6 - y0 - gap * (shown.length - 1) - min * shown.length;
        let y = y0;
        shown.forEach(({ v, m }, i) => {
          const h = min + room * (v / sum);
          const p = outExpo(prog(t, 0.5 + i * 0.06, 0.8));
          if (p > 0) {
            const best = m === mBest;
            const s = MONTHS[m].toUpperCase();
            const o = { size: 200, weight: 900, track: -6, color: best ? WHITE : INK };
            const w = widthOf(c, s, o) - 6;
            c.save();
            c.translate(X0 - 4, y + h);
            c.scale((FULL - 104) / w, ((h * p) / (200 * CAP)) || 0.001);
            text(c, s, 0, 0, o);
            c.restore();
            rise(k, 1.2 + i * 0.05, () => text(c, num(v), X0 + FULL, y + h - 1, { size: 32, weight: 700, color: best ? WHITE : fade(INK, 0.8), align: 'right', track: 0 }), 10);
          }
          y += h + gap;
        });
      },
    });
  }

  // ---------- reach: the whole number in balloons, thousands on thousands, and the person beside it ----------
  {
    const seen = r.views > 0; // an X archive has no view counts: lead with likes instead
    const main = seen ? r.views : r.likes;
    const small: [string, number][] = seen ? [['likes', r.likes], ['reposts', r.reposts]] : [['reposts', r.reposts], ['likes on your best post', r.top[0]?.likes ?? 0]];
    const groups = full(main).split(',').map((g, i, a) => (i < a.length - 1 ? g + ',' : g));
    cards.push({
      id: 'reach', label: 'Reach', th: T.light, dur: 7.5, boom: 0.35,
      draw(k) {
        const { c, t } = k;
        field(k, k.th.bg, 0.5, 0.62);
        words(k, 0.1, seen ? 'Times your posts were seen' : 'Times your posts were liked', X0, 226, { size: 92, color: INK, maxW: FULL });
        let y = 270;
        y += note(k, 1.4, j.reach, y, { color: fade(INK, 0.72), size: 42, max: 2 }) + 40;
        rise(k, 1.6, () => text(c, small.filter(([, v]) => v > 0).map(([l, v]) => `${num(v)} ${l}`).join(', '), X0, y + 32, { size: 44, weight: 700, color: INK, maxW: FULL }), 24);
        y += 32 + 84;
        // the balloons stand in the snow, the first thousands on top
        const lead = 0.06;
        const n = groups.length;
        const cap = Math.min(860, (SNOW - y) / (n + (n - 1) * lead), ...groups.map((g) => (W - 100) / foilWidth(g, 'red')));
        const base = (i: number) => SNOW - (n - 1 - i) * cap * (1 + lead);
        const x = X0 - 12;
        groups.forEach((g, i) => drawFoil(c, foilRow(g, x, base(i), cap, 'red', 'left', i), { t, at: 0.3 + i * 0.22, live: k.live, bob: i === n - 1 ? 0 : 0.5 }));
        // the person: in the gap after the first row, or on top of the pile when there is room
        const end = x + foilWidth(groups[0], 'red') * cap;
        const side = Math.min(cap * 0.47, (W - 44 - end - 36) / 2);
        const over = Math.min(230, (base(0) - cap - y - 10) / 2.42);
        const [bx, by, R] = side >= 100 && side >= over * 0.8 ? [end + 36 + side, base(0) - side + (n === 1 ? 10 : 2), side] : [MID + 60, base(0) - cap - over * 0.93, over];
        if (R >= 90) pop(k, 1.0, bx, by + R, () => ornament(c, bx, by, R * (1 + k.pulse * 0.008), { face: k.portrait(), tone: 'black', shadow: 0.35 }), 0.7, 0.5);
      },
    });
  }

  // ---------- audience: icicles, one a week, from the X Analytics file the person added ----------
  if (r.analytics && r.dayViews?.some((v) => v > 0)) {
    const an = r.analytics;
    const dv = r.dayViews;
    let best = an.from;
    for (let d = an.from; d <= an.to; d++) if (dv[d] > dv[best]) best = d;
    const weeks: { v: number; hot: boolean; d: number }[] = [];
    for (let d = an.from; d <= an.to; d += 7) {
      let v = 0;
      for (let q = d; q < Math.min(d + 7, an.to + 1); q++) v += dv[q];
      weeks.push({ v, hot: best >= d && best < d + 7, d });
    }
    const max = Math.max(...weeks.map((w) => w.v));
    const net = an.follows - an.unfollows;
    const from = an.from === 0 ? 'on January 1' : `on ${dayToDate(r.year, an.from)}`;
    const line =
      net > 0 ? `${full(net)} more people follow you than ${from}`
      : net < 0 ? `${full(-net)} fewer people follow you than ${from}`
      : `As many people left as came, to the person`;
    cards.push({
      id: 'audience', label: 'Audience', th: T.dark, dur: 8, boom: 0.45,
      draw(k) {
        const { c, t } = k;
        field(k, INK, 0.5, 0.2);
        const n = weeks.length;
        const slot = (W + 20) / n;
        weeks.forEach((w, i) => {
          const g = outCubic(prog(t, 0.2 + (i / n) * 0.7, 1.1));
          if (g <= 0) return;
          const name = 'ice-' + 'abc'[(i * 5) % 3];
          const x = -10 + (i + 0.5) * slot;
          const h = (90 + 760 * Math.sqrt(w.v / max)) * g;
          const wd = Math.max(26, slot * 1.5);
          const img = w.hot ? tinted(name) : art(name);
          if (img) c.drawImage(img, x - wd / 2, -14, wd, h + 14);
          else rect(c, x - 3, 0, 6, h, w.hot ? RED : fade(WHITE, 0.5));
        });
        const hot = weeks.findIndex((w) => w.hot);
        const hx = -10 + (hot + 0.5) * slot;
        const tip = 90 + 760 * Math.sqrt(weeks[hot].v / max);
        const lab = `${dayToDate(r.year, best)}, ${num(dv[best])} views`;
        rise(k, 1.3, () => text(c, lab, clamp(hx, 40 + widthOf(c, lab, { size: 38, weight: 800, track: 0 }) / 2, W - 40 - widthOf(c, lab, { size: 38, weight: 800, track: 0 }) / 2), tip + 62, { size: 38, weight: 800, color: RED, align: 'center', track: 0 }), 20);
        const y0 = 1010;
        const h = block(k, 0.5, [[num(r.views), RED], [' views, a week on every icicle']], X0, y0, FULL, 104, { max: 3 });
        const y = y0 + h + 90;
        const cell = FULL / 3;
        ([['new followers', '+' + full(an.follows), RED], ['unfollows', full(an.unfollows), WHITE], ['profile visits', num(an.visits), WHITE]] as [string, string, string][]).forEach(([l, v, col], i) =>
          rise(k, 1.4 + i * 0.1, () => {
            text(c, v, X0 + i * cell, y + 56, { size: 76, weight: 800, color: col, maxW: cell - 26 });
            text(c, l, X0 + i * cell, y + 104, { size: 32, weight: 600, color: fade(WHITE, 0.7) });
          }, 24));
        note(k, 2.0, line, y + 164, { max: 2 });
      },
    });
  }

  // ---------- likes: a giant nought, or how the likes are spread, an ornament for every size of catch ----------
  if (!rc && r.posts >= 30) {
    const zeroPct = Math.round((r.zeroLikes / r.posts) * 100);
    const lead = zeroPct >= 10;
    // the groups that matter: the smallest merge into their neighbours until six are left
    const groups = r.likeBuckets.filter((b) => b.count > 0).map((b) => ({ ...b }));
    const edge = (l: string, end: number) => l.split(/[–+]/).filter(Boolean)[end ? l.split(/[–+]/).filter(Boolean).length - 1 : 0];
    while (groups.length > 6) {
      let q = 0;
      groups.forEach((_, i) => i + 1 < groups.length && groups[i].count + groups[i + 1].count < groups[q].count + groups[q + 1].count && (q = i));
      const [a, b] = [groups[q], groups[q + 1]];
      groups.splice(q, 2, { label: b.label.endsWith('+') ? `${edge(a.label, 0)}+` : `${edge(a.label, 0)}–${edge(b.label, 1)}`, count: a.count + b.count });
    }
    const most = Math.max(1, ...groups.map((b) => b.count));
    // nothing got more than the last group
    const end = groups[groups.length - 1];
    if (end?.label.includes('–')) end.label = `${edge(end.label, 0)}+`;
    // 1,001–5,000 reads as 1K–5K, 51–100 as 50–100
    const tidy = (l: string) => l.replace(/[\d,]+/g, (q) => {
      const v = Number(q.replace(/,/g, ''));
      return v >= 1000 ? `${Math.round(v / 1000)}K` : String(v > 50 && v % 10 === 1 ? v - 1 : v);
    });
    cards.push({
      id: 'likes', label: 'The silence', th: T.red, dur: 8, boom: 0.3,
      draw(k) {
        const { c, t } = k;
        field(k, RED, 0.5, lead ? 0.62 : 0.34);
        if (lead) {
          const h = block(k, 0.1, [[full(Math.round(counted(k, 0.15, r.zeroLikes))) + ' posts', WHITE], [' got this many likes:']], X0, 170, FULL, 112);
          let y = 170 + h + 50;
          y += note(k, 1.5, j.ghosted, y, { color: INK, max: 2 }) + 70;
          const cap = Math.min(1060, SNOW - y, (W - 110) / foilWidth('0', 'silver'));
          drawFoil(c, foilRow('0', MID, SNOW, cap, 'silver', 'center'), { t, at: 0.35, live: k.live, bob: 0 });
          return;
        }
        // hung from the top edge at different lengths, as big as their share of the posts
        const n = groups.length;
        const slot = (W - 40) / n;
        const wire = fade(INK, 0.75);
        const big = { size: 40, weight: 800, track: -0.4 };
        // two rows, the lower one clear of the words of the upper and both clear of the heading
        let max = Math.min(slot * (n > 4 ? 0.95 : 0.6), 196);
        let Rs: number[];
        let row: number[];
        for (; ; max -= 4) {
          Rs = groups.map((b) => Math.max(54, max * Math.sqrt(b.count / most)));
          const up = Math.max(...Rs.filter((_, i) => i % 2 === 0));
          const low = Math.max(0, ...Rs.filter((_, i) => i % 2));
          row = [236 + up, 236 + up * 2 + 122 + low * 1.36];
          if (max < 90 || row[1] + low + 108 < 1086) break;
        }
        const name = (b: { label: string }) => (b.label === '1' ? '1 like' : `${tidy(b.label)} likes`);
        const half = groups.map((b, i) => Math.max(Rs[i], widthOf(c, name(b), big) / 2)); // with its words

        // an even spread, then moved apart: clear of the card's edges, of the next string and of the next in the row
        const next = (i: number) => (i % 2 ? Rs[i + 1] : Rs[i]) + 14;
        const xs = groups.map((_, i) => 20 + (i + 0.5) * slot);
        for (let i = 0; i < n; i++) xs[i] = Math.max(xs[i], 40 + half[i], i ? xs[i - 1] + next(i - 1) : 0, i > 1 ? xs[i - 2] + half[i - 2] + half[i] + 18 : 0);
        for (let i = n - 1; i >= 0; i--) xs[i] = Math.min(xs[i], W - 40 - half[i], i < n - 1 ? xs[i + 1] - next(i) : W, i < n - 2 ? xs[i + 2] - half[i + 2] - half[i] - 18 : W);
        groups.forEach((b, i) => {
          const R = Rs[i];
          const x = xs[i];
          const y = row[i % 2] + Math.sin(i * 2.1) * 12;
          const d = outBack(prog(t, 0.2 + i * 0.1, 0.8));
          if (d <= 0) return;
          const hot = b.count === most;
          ornament(c, x, y - (1 - d) * 700, R, { tone: hot ? 'silver' : 'black', from: 0, string: wire, swing: k.live ? Math.sin(t * 1.3 + i * 1.7) * 0.02 : Math.sin(i * 1.9) * 0.008, shadow: 0.36 });
          rise(k, 0.8 + i * 0.1, () => {
            text(c, name(b), x, y + R + 54, { ...big, color: hot ? WHITE : INK, align: 'center', maxW: slot * 1.7 });
            text(c, plural(b.count, 'post'), x, y + R + 96, { size: 33, weight: 600, color: fade(INK, 0.78), align: 'center', maxW: slot * 1.7, track: 0 });
          }, 16);
        });
        const h = block(k, 0.5, [['Half your posts got '], [`${num(r.medianLikes)} likes`, WHITE], [' or more']], X0, 1150, FULL, 118, { max: 3 });
        note(k, 1.6, `Your ten best posts earned ${Math.round(r.topTenShare * 100)}% of all the likes. ${j.ghosted}`, 1150 + h + 46, { color: INK, max: 3 });
      },
    });
  }

  // ---------- guess: top post ----------
  const tops = r.top.filter((p) => cleanPost(p.text).length > 8).slice(0, 3);
  if (tops.length === 3 && tops[0].likes > tops[1].likes) {
    const order = [...tops].sort(() => rnd() - 0.5);
    const correct = order.indexOf(tops[0]);
    cards.push({
      id: 'guess-top', label: 'Which one', th: T.light, dur: 0, guess: { correct },
      draw(k) {
        const { c } = k;
        field(k, k.th.bg);
        const h = block(k, 0.1, [['Which one got the '], ['most likes?', RED]], X0, 170, FULL, 106, { max: 2 });
        const y0 = 170 + h + 84;
        const gap = 66;
        const room = (FLOOR - 30 - y0 - gap * 2) / 3;
        const boxes = order.map((p) => postBox(c, { ...p, likes: k.answer === null ? 0 : p.likes, views: 0, replies: 0, reposts: 0, bookmarks: 0 }, FULL, room - 220, 50, 36, { date: false, counts: false }));
        const used = boxes.reduce((a, b) => a + b.h, 0) + gap * 2;
        let y = y0 + Math.max(0, FLOOR - 30 - y0 - used) * 0.4;
        order.forEach((p, i) => {
          const b = boxes[i];
          k.hits[i] = { x: X0, y, w: FULL, h: b.h };
          const yy = y;
          rise(k, 0.45 + i * 0.08, () => {
            const done = k.answer !== null;
            const right = done && i === correct;
            const wrong = done && i === k.answer && !right;
            c.save();
            if (done && !right && !wrong) c.globalAlpha *= 0.36;
            lifted(c, X0, yy, FULL, b.h, 30, WHITE, 0.16);
            drawAs(c, r.user, k.portrait, p, b, X0, yy, FULL, { tz: r.tz, snow: false, radius: 30 });
            if (done) {
              // the likes come out on a red or a black corner
              const v = `${num(p.likes)} likes`;
              const o = { size: 40, weight: 800, track: 0 };
              const w = widthOf(c, v, o) + 60;
              if (right || wrong) rr(c, X0 + 3, yy + 3, FULL - 6, b.h - 6, 28, right ? RED : INK, 8);
              lifted(c, X0 + FULL - w - 34, yy + b.h - 40, w, 72, 12, right ? RED : INK, 0.2);
              text(c, v, X0 + FULL - w / 2 - 34, yy + b.h + 11, { ...o, color: WHITE, align: 'center' });
            }
            ledge(c, X0, yy, FULL, i + 3);
            c.restore();
          }, 40);
          y += b.h + gap;
        });
      },
    });
  }

  // ---------- top post: heart balloons take it up ----------
  if (r.top[0]) {
    const p = r.top[0];
    const said = (n: number): Seg[] => [[plural(n, 'like'), RED], [rc ? `, your best since ${nb(since)}` : ' made it your post of the year']];
    let kept: PostBox | null = null;
    // a long post gives way to the words under it
    const fitted = (c: Ctx2, y0: number) => {
      const words = sayHeight(c, said(p.likes), FULL, { size: 92, weight: 800, maxLines: 3 });
      let b = postBox(c, p, FULL, 380, 56);
      for (let room = 340; room >= 140 && y0 + b.h + 84 + words > FLOOR; room -= 40) b = postBox(c, p, FULL, room, 56);
      return b;
    };
    cards.push({
      id: 'top', label: rc ? `Best since ${since}` : 'Post of the year', th: T.dark, dur: 9, boom: 0.6,
      draw(k) {
        const { c, t } = k;
        field(k, INK, 0.5, 0.24);
        const y0 = 800;
        const b = (kept ??= fitted(c, y0));
        const lift = k.live ? Math.sin(t * 1.1) * 10 : 0;
        const top = y0 + Math.max(0, 1310 - y0 - b.h) * 0.5 + lift;
        const hearts: [string, number, number, number, number][] = [
          ['heart-redb', 232, 372, 0.86, 170], ['heart-redc', 852, 356, 0.8, 910], ['heart-silver', 700, 560, 0.5, 700], ['heart-redc', 402, 590, 0.46, 380], ['heart-reda', 540, 268, 0.98, 540],
        ];
        rise(k, 0.5, () => {
          for (const [, x, y, s, to] of hearts) thread(c, x, y + 180 * s + lift, to, top + 6, fade(WHITE, 0.5), 3, (x - to) * 0.2);
        }, 40);
        postCard(k, 0.55, p, b, X0, top, FULL, k.live ? Math.sin(t * 0.9) * 0.006 : 0.004);
        hearts.forEach(([name, x, y, s], i) => {
          const g = outBack(prog(t, 0.2 + i * 0.09, 0.7));
          if (g > 0) put(c, name, x + (k.live ? Math.sin(t * 0.8 + i * 2) * 8 : 0), y + lift + (1 - g) * 500 + (k.live ? Math.sin(t * 1.3 + i) * 8 : 0), { s, rot: (x - 540) * 0.0002, shadow: 0.3, grow: 0.5 + 0.5 * g });
        });
        const y = Math.max(top - lift + b.h + 84, 1330);
        const h = block(k, 0.9, said(Math.round(counted(k, 0.9, p.likes, 1.2))), X0, y, FULL, 92, { max: 3 });
        if (y + h + 150 < FLOOR) note(k, 1.9, j.top, y + h + 36, { max: 2 });
      },
    });
  }

  // ---------- the best reply ----------
  const br = r.bestReply;
  if (br && br.likes >= 3 && r.replies >= 20 && br.id !== r.top[0]?.id && r.bestReplyBeat >= 0.5) {
    cards.push({
      id: 'reply', label: 'Best reply', th: T.red, dur: 8, boom: 0.6,
      draw(k) {
        const { c, t } = k;
        field(k, RED, 0.5, 0.3);
        const s = Math.min(99, Math.floor(r.bestReplyBeat * 100)) + '%';
        words(k, 0.1, 'Your best reply beat', X0, 226, { size: 84, color: INK, maxW: FULL });
        const cap = Math.min(420, (W - 100) / foilWidth(s, 'silver'));
        drawFoil(c, foilRow(s, MID, 300 + cap, cap, 'silver', 'center'), { t, at: 0.3, live: k.live });
        words(k, 0.7, 'of everything you posted', X0, 300 + cap + 122, { size: 84, color: INK, maxW: FULL });
        const top = 300 + cap + 210;
        const b = postBox(c, br, FULL, FLOOR - top - 380 - 130, 54);
        const y = top + Math.max(0, FLOOR - 150 - top - b.h) * 0.4;
        postCard(k, 0.8, br, b, X0, y, FULL, -0.008);
        note(k, 1.9, j.bestReply, Math.max(y + b.h + 46, FLOOR - 130), { max: 2, color: INK });
      },
    });
  }

  // ---------- people: their faces on ornaments, hung on three strings ----------
  if (r.people.length >= 3) {
    const ring = r.people.slice(0, 11);
    const n = ring.length;
    const plan = ({ 3: [3], 4: [3, 1], 5: [3, 2], 6: [3, 3], 7: [3, 4], 8: [3, 3, 2], 9: [3, 3, 3], 10: [3, 4, 3], 11: [3, 4, 4] } as Record<number, number[]>)[n];
    cards.push({
      id: n > 3 ? 'circle' : 'people', label: 'Your people', th: T.light, dur: 8, boom: 0.7,
      draw(k) {
        const { c, t } = k;
        field(k, k.th.bg, 0.5, 0.4);
        const wire = '#26262A';
        let q = 0;
        const one = plan.length === 1;
        const two = plan.length === 2;
        let y = one ? 330 : two ? 150 : 128;
        plan.forEach((m, row) => {
          const big = row === 0;
          const slot = W / m;
          const rad = (i: number) => (big ? (i === 1 ? (one ? 190 : two ? 176 : 152) : one ? 146 : two ? 142 : 122) : m >= 4 ? (two ? 116 : 96) : m === 1 ? 160 : two ? 136 : 108);
          const sag = 46;
          const at = (x: number) => y + sag * 4 * (x / W) * (1 - x / W);
          const g = outCubic(prog(t, 0.1 + row * 0.2, 0.8));
          if (g > 0) {
            c.strokeStyle = wire;
            c.lineWidth = 5;
            c.beginPath();
            c.moveTo(-10, y);
            c.quadraticCurveTo(MID, y + sag * 2, W + 10, y);
            c.stroke();
          }
          let low = 0;
          const ts = rowSize(c, ring.slice(q, q + m).map((p) => '@' + p.handle), big ? 40 : 34, slot - 40);
          // on the top string the closest one hangs in the middle
          const order = big && m === 3 ? [1, 0, 2] : Array.from({ length: m }, (_, i) => i);
          for (let i = 0; i < m; i++) {
            const p = ring[q + order[i]];
            const idx = q + order[i];
            const cx = (i + 0.5) * slot + (big ? (i - 1) * 6 : 0);
            const R = rad(i);
            const y1 = at(cx);
            const cy = y1 + 26 + hookOf(R);
            const d = outBack(prog(t, 0.35 + idx * 0.08, 0.7));
            if (d <= 0) continue;
            c.save();
            c.globalAlpha *= clamp(prog(t, 0.35 + idx * 0.08, 0.2));
            ornament(c, cx, cy - (1 - d) * 160, R, { face: k.who(p.handle), tone: idx === 0 ? 'red' : idx % 3 === 1 ? 'black' : 'silver', from: y1, string: wire, swing: k.live ? Math.sin(t * 1.3 + idx * 1.4) * 0.035 : Math.sin(idx * 2.1) * 0.02, shadow: 0.22 });
            const ty = cy + R + (big ? 58 : 50);
            // a long name at the end of a row leans in from the card's edge
            const o = { size: ts, weight: 700, maxW: slot - 40 };
            const reach = 36 + Math.min(o.maxW, widthOf(c, '@' + p.handle, o)) / 2;
            const tx = clamp(cx, reach, W - reach);
            text(c, '@' + p.handle, tx, ty, { ...o, color: idx === 0 ? RED : INK, align: 'center' });
            text(c, times(p.count), tx, ty + (big ? 42 : 38), { size: Math.min(big ? 34 : 30, ts * 0.95), weight: 600, color: fade(INK, 0.6), align: 'center', track: 0 });
            c.restore();
            low = Math.max(low, ty + (big ? 42 : 38));
          }
          q += m;
          y = low + (two ? 60 : 30);
        });
        const from = Math.max(y + 30, one ? 1210 : two ? 1370 : 1530);
        const h = block(k, 0.7, [[n > 3 ? 'Your inner circle' : 'The people you ', RED], [n > 3 ? '' : 'kept writing to']], MID, from, FULL, 112, { align: 'center', max: 2 });
        if (one || two) note(k, 1.6, j.people, from + h + 44, { align: 'center', w: 860, max: 2 });
      },
    });
  }

  // ---------- words: a stack as wide as the card ----------
  if (r.wordsTop.length >= 4 && r.wordsTop[0].count >= 3 && (!rc || rc.count >= 60)) {
    const list = r.wordsTop.slice(0, 6);
    cards.push({
      id: 'words', label: 'Vocabulary', th: T.red, dur: 7, boom: 0.25,
      draw(k) {
        const { c, t } = k;
        field(k, RED, 0.5, 0.4);
        words(k, 0.1, rc ? `Your words since ${since}` : `Your words of ${r.year}`, X0, 200, { size: 60, weight: 700, color: INK, maxW: FULL });
        const o = { size: 400, weight: 900, track: -12 };
        const wide = FULL - 120;
        const natural = list.map((w) => (400 * CAP * wide) / Math.max(1, widthOf(c, w.word.toUpperCase(), o) - 12));
        const gap = 26;
        const y0 = 256;
        const room = FLOOR - 4 - y0 - gap * (list.length - 1);
        // short words would be too tall at full width: they give way until the stack fits
        let lim = 460;
        const sum = () => natural.reduce((a, h) => a + Math.min(h, lim), 0);
        while (sum() > room && lim > 40) lim -= 4;
        const grow = Math.min(1.25, room / sum());
        let y = y0;
        list.forEach((w, i) => {
          const h = Math.min(natural[i], lim) * (natural[i] > lim ? 1 : grow);
          const size = h / CAP;
          const s = w.word.toUpperCase();
          const yy = y;
          const at = 0.2 + i * 0.09;
          rise(k, at, () => {
            c.save();
            const tw = widthOf(c, s, { size, weight: 900, track: -0.03 * size });
            // widened up to a fifth to reach the edge
            const sx = Math.min(1.2, wide / tw);
            c.translate(X0 - size * 0.03, yy + h);
            c.scale(sx, 1);
            text(c, s, 0, 0, { size, weight: 900, track: -0.03 * size, color: i === 0 ? WHITE : INK });
            c.restore();
            text(c, '×' + num(Math.round(w.count * outExpo(prog(t, at, 1)))), X0 + Math.min(wide, tw * sx) + 16, yy + 32, { size: 40, weight: 800, color: i === 0 ? WHITE : INK, track: 0 });
          }, 60);
          y += h + gap;
        });
      },
    });
  }

  // ---------- habits: the post sent again and again, written out as many times as it was ----------
  const cp = r.catchphrase;
  const emo = r.emoji.filter((e) => e.count >= 3).slice(0, 4);
  if (!rc && (cp || emo.length >= 2)) {
    const EMOJI = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
    cards.push({
      id: 'habits', label: 'Habits', th: T.light, dur: 8, boom: 0.4,
      draw(k) {
        const { c, t } = k;
        field(k, k.th.bg);
        const bottom = 1210;
        if (cp) {
          const s = short(cp.text, 28);
          const n = Math.min(cp.count, 420);
          // as few to a line as they still all fit, each line as wide as the column
          const type = (z: number) => ({ size: z, weight: 900, track: -0.028 * z }); // the same at every size
          const w1 = widthOf(c, s, type(100));
          const wn = w1 + (/\s/.test(s) ? 60 : 27);
          let cols = 0;
          let size = 0;
          let rows = 0;
          do {
            cols++;
            size = Math.min(230, (100 * FULL) / (wn * (cols - 1) + w1));
            rows = Math.ceil(n / cols);
          } while (rows * size * 0.98 > bottom - 160 && cols < 40);
          const lead = Math.min(size * 1.24, (bottom - 160) / rows);
          const w = (wn * size) / 100;
          const pace = Math.min(0.12, 1.4 / n);
          for (let i = 0; i < n; i++) {
            const at = 0.15 + i * pace;
            if (t < at) break;
            text(c, s, X0 + (i % cols) * w, 160 + Math.floor(i / cols) * lead + size * CAP, { ...type(size), color: i === n - 1 ? RED : INK });
          }
          const y = 160 + (rows - 1) * lead + size * CAP + 90;
          const h = block(k, 0.5, [[s.length > 14 ? 'You posted this ' : `You posted “${s}” `], [nb(plural(cp.count, 'time')), RED], [' and nothing else']], X0, Math.max(y, 1000), FULL, 88, { max: 3 });
          let ny = Math.max(y, 1000) + h + 44;
          if (emo.length >= 2) {
            rise(k, 1.4, () => {
              // as large as they fit side by side
              const count = { size: 44, weight: 800 };
              const cells = emo.map((e) => {
                c.font = `92px ${EMOJI}`;
                const ew = c.measureText(e.e).width;
                return { e, ew, w: ew + 12 + widthOf(c, '×' + e.count, count) };
              });
              const gap = 40;
              const z = Math.min(1, FULL / (cells.reduce((a, q) => a + q.w, 0) + gap * (cells.length - 1)));
              c.save();
              c.translate(X0, ny + 86);
              c.scale(z, z);
              for (const { e, ew, w } of cells) {
                c.font = `92px ${EMOJI}`;
                c.textAlign = 'left';
                c.fillStyle = INK;
                c.fillText(e.e, 0, 0);
                text(c, '×' + e.count, ew + 12, -16, { ...count, color: INK });
                c.translate(w + gap, 0);
              }
              c.restore();
            }, 20);
            ny += 150;
          }
          if (ny + 110 < FLOOR) note(k, 1.8, j.habits, ny, { max: 2, color: fade(INK, 0.76) });
        } else {
          // no phrase of their own: the emoji, one for every time it was used
          const all = emo.flatMap((e) => Array<string>(Math.min(e.count, 400)).fill(e.e)).slice(0, 700);
          const cell = Math.min(180, Math.sqrt((FULL * (bottom - 160)) / all.length) * 0.97);
          const cols = Math.max(1, Math.floor(FULL / cell));
          c.font = `${cell * 0.76}px ${EMOJI}`;
          c.textAlign = 'center';
          c.fillStyle = INK;
          const upto = k.live ? Math.floor(all.length * outCubic(prog(t, 0.15, 1.6))) : all.length;
          for (let i = 0; i < upto; i++) c.fillText(all[i], X0 + ((i % cols) + 0.5) * (FULL / cols), 160 + Math.floor(i / cols) * cell + cell * 0.8);
          const y = 160 + Math.ceil(all.length / cols) * cell + 70;
          const h = block(k, 0.6, [['Your emoji, '], ['one for every use', RED]], X0, Math.max(1230, y), FULL, 100, { max: 2 });
          note(k, 1.6, emo.map((e) => `${e.e} ${e.count}`).join('   '), Math.max(1230, y) + h + 50, { size: 54 });
        }
      },
    });
  }

  // ---------- flavour: a white jumper with the record knitted into it ----------
  if (!rc && r.flavor !== 'general' && r.flavorFacts.length >= 4) {
    const onchain = r.flavor === 'crypto';
    const facts = r.flavorFacts.slice(0, 4);
    const COLS = 50;
    // words in stitches: each dot of a letter is sx by 2 of them
    const lay = (w: string, x0: number, x1: number) => {
      const p = pixels(w);
      const sx = p.w * 2 <= x1 - x0 ? 2 : 1;
      const from = Math.round((x0 + x1 - p.w * sx) / 2);
      return { fits: p.w * sx <= x1 - x0, on: (x: number, y: number) => x >= from && y >= 0 && y < 10 && p.on(Math.floor((x - from) / sx), Math.floor(y / 2)) };
    };
    const head = (onchain ? ['ONCHAIN', 'BRAIN'] : ['TERMINALLY', 'PROMPTED']).map((w) => lay(w, 2, COLS - 2));
    const nums = facts.map((f, i) => lay(f.value.toUpperCase(), i % 2 ? 27 : 1, i % 2 ? 49 : 23));
    const rowOf = (i: number) => 46 + Math.floor(i / 2) * 25;
    cards.push({
      id: 'flavor', label: onchain ? 'Onchain record' : 'Model exposure', th: T.light, dur: 7.5, boom: 0.2,
      draw(k) {
        const { c } = k;
        const cw = W / COLS;
        const ch = 17.3;
        const cloth = knit(`flavor|${r.flavor}|${facts.map((f) => f.value).join('|')}`, COLS, 111, cw, ch, (x, y): Yarn => {
          if (y < 6) return y === 5 ? 'r' : (x + y) % 4 === 0 ? 'k' : 'w';
          for (const [i, w] of head.entries()) if (w.on(x, y - 8 - i * 12)) return i ? 'k' : 'r';
          // a border under the name
          const b = y - 35;
          if (b === 0 || b === 6) return 'r';
          if (b > 0 && b < 6) return Math.abs(((x + 1) % 6) - 3) + Math.abs(b - 3) === 2 || ((x + 1) % 6 === 3 && b === 3) ? 'k' : 'w';
          for (const [i, w] of nums.entries()) if (w.fits && w.on(x, y - rowOf(i))) return i ? 'k' : 'r';
          return 'w';
        });
        c.drawImage(cloth, 0, 0);
        snowing(k, 0.5);
        // what each number is, on a woven tape under it
        const tape = (at: number, s: string, x: number, y: number, w: number, size: number) =>
          pop(k, at, x, y, () => {
            const h = size * 2;
            c.save();
            c.translate(x, y);
            c.rotate(Math.sin(x + y) * 0.008);
            lifted(c, -w / 2, -h / 2, w, h, 5, INK, 0.45);
            c.strokeStyle = fade(WHITE, 0.55);
            c.lineWidth = 3;
            c.setLineDash([9, 7]);
            for (const q of [-1, 1]) {
              c.beginPath();
              c.moveTo(q * (w / 2 - 13), -h / 2 + 7);
              c.lineTo(q * (w / 2 - 13), h / 2 - 5);
              c.stroke();
            }
            c.setLineDash([]);
            text(c, s, 0, size * 0.36, { size, weight: 700, color: WHITE, align: 'center', maxW: w - 56, track: 0 });
            c.restore();
          }, 0.5, 0.9);
        facts.forEach((f, i) => {
          const x = (i % 2 ? 38 : 12) * cw;
          const y = (rowOf(i) + 10) * ch + 58;
          if (!nums[i].fits) text(c, f.value, x, rowOf(i) * ch + 150, { size: 130, weight: 900, color: INK, align: 'center', maxW: 480 });
          tape(0.4 + i * 0.12, f.label, x, y, 476, 37);
        });
        if (j.flavor) tape(1.2, j.flavor, MID, 1628, Math.min(980, widthOf(c, j.flavor, { size: 40, weight: 700, track: 0 }) + 76), 40);
      },
    });
  }

  // ---------- type: four letters (the first needs the replies, which X Analytics does not list) ----------
  if (!rc) cards.push({
    id: 'type', label: 'Your posting type', th: T.light, dur: 7.5, boom: 0.8,
    draw(k) {
      const { c, t } = k;
      field(k, k.th.bg, 0.5, 0.45);
      words(k, 0.1, 'Your posting type', X0, 226, { size: 84, color: INK, maxW: FULL });
      const code = [...r.code].slice(0, 4);
      const cap = 450;
      const col = FULL / 2;
      code.forEach((ch, i) => {
        const x = X0 + (i % 2) * col + col / 2;
        const base = 310 + cap + Math.floor(i / 2) * (cap + 170);
        drawFoil(c, foilRow(ch, x, base, cap, 'red', 'center', i), { t, at: 0.25 + i * 0.16, live: k.live });
        const a = r.axes[i];
        if (a) words(k, 0.6 + i * 0.16, a.lean >= 0.5 ? a.right : a.left, x, base + 74, { size: 52, weight: 700, color: INK, align: 'center', maxW: col - 20 });
      });
      note(k, 1.6, j.type, FLOOR - 24, { align: 'center', up: true, max: 1, size: 42, color: fade(INK, 0.76) });
    },
  });

  // ---------- awards: a star for each ----------
  if (r.awards.length >= 3) {
    const list = r.awards.slice(0, 5);
    cards.push({
      id: 'awards', label: 'Evidence', th: T.dark, dur: 8, boom: 0.3,
      draw(k) {
        const { c, t } = k;
        field(k, INK, 0.2, 0.4);
        const h = block(k, 0.1, [['You also '], ['earned these', RED]], X0, 170, FULL, 132, { max: 2 });
        const y0 = 170 + h + 80;
        const rowH = Math.min(390, (FLOOR - 10 - y0) / list.length);
        const z = clamp(rowH / 250, 1, 1.24); // a few of them are bigger
        const m = metaOf('star-silver');
        const s = Math.min(0.66 * z, (rowH - 40) / m.h);
        const tx = X0 + m.w * s + 40;
        list.forEach((a, i) => {
          const y = y0 + i * rowH;
          const g = outBack(prog(t, 0.35 + i * 0.13, 0.6));
          if (g > 0) put(c, i ? 'star-silver' : 'star-red', X0 + (m.w * s) / 2, y + rowH * 0.44, { s, rot: Math.sin(i * 2.3) * 0.12 + (k.live ? Math.sin(t * 1.2 + i) * 0.03 : 0), grow: g, shadow: 0.3 });
          rise(k, 0.45 + i * 0.13, () => {
            const vo = { size: 56 * z, weight: 800, color: RED, align: 'right' as const };
            const vw = Math.min(330, widthOf(c, a.value, vo));
            text(c, a.value, X0 + FULL, y + rowH * 0.36, { ...vo, maxW: 330 });
            text(c, a.name, tx, y + rowH * 0.36, { size: 56 * z, weight: 800, color: WHITE, maxW: X0 + FULL - vw - 30 - tx });
            para(c, a.line, tx, y + rowH * 0.36 + 30, X0 + FULL - tx, { size: 37 * z, weight: 500, color: fade(WHITE, 0.78), maxLines: 2, lh: 1.26 });
          }, 30);
        });
      },
    });
  }

  // ---------- autopsy: the chart at the foot of the bed ----------
  {
    const cause = r.ai?.cause || j.cause;
    // three lines that read as one paragraph, so here they get their full stops
    const notes = r.ai?.roast || [(rc && j.notes) || r.archetype.line, j.pace, j.likes].map((s) => (/[.!?]$/.test(s) ? s : s + '.')).join(' ');
    const forecast = r.ai?.forecast || j.forecast;
    cards.push({
      id: 'autopsy', label: 'The autopsy', th: T.red, dur: 11, boom: 0.4,
      draw(k) {
        const { c } = k;
        field(k, RED);
        const m = metaOf('clipboard');
        const s = 1.13;
        const cx = MID;
        const cy = 104 + (m.h * s) / 2;
        pop(k, 0.1, cx, cy, () => {
          c.save();
          c.translate(cx, cy);
          c.rotate(-0.014);
          put(c, 'clipboard', 0, 0, { s, shadow: 0.35 });
          const x = (m.x0 - m.w / 2) * s + 62;
          const w = (m.x1 - m.x0) * s - 124;
          let y = (m.clip - m.h / 2) * s + 66;
          const lab = { size: 34, weight: 700, color: fade(INK, 0.55), track: 0 };
          text(c, 'Postmortem report', x, y, { size: 46, weight: 800, color: INK });
          text(c, String(r.year), x + w, y, { size: 46, weight: 800, color: INK, align: 'right' });
          y += 30;
          rect(c, x, y, w, 4, INK);
          y += 66;
          text(c, 'Patient', x, y, lab);
          text(c, '@' + r.user.handle, x + 330, y, { size: 40, weight: 700, color: INK, maxW: w - 330 });
          y += 92;
          rise(k, 0.5, () => text(c, 'Cause of death (of your free time)', x, y, lab));
          y += 34;
          const co = { size: 88, weight: 800, lh: 1.04 };
          const cs = fitPara(c, cause, w, 270, co, 52);
          const chh = sayHeight(c, [[cause]], w, { ...co, size: cs, maxLines: 4 });
          rise(k, 0.7, () => para(c, cause, x, y, w, { ...co, size: cs, color: RED, maxLines: 4 }));
          y += chh + 92;
          rise(k, 1.2, () => text(c, "Examiner's notes", x, y, lab));
          y += 36;
          const end = (m.y1 - m.h / 2) * s - 70;
          const fo = { size: 48, weight: 700, lh: 1.24 };
          const fs = fitPara(c, forecast, w, 130, fo, 32);
          const fh = sayHeight(c, [[forecast]], w, { ...fo, size: fs, maxLines: 3 });
          const room = end - fh - 34 - 90 - y;
          const no = { size: 47, weight: 500, lh: 1.32 };
          const ns = fitPara(c, notes, w, room, no, 32);
          rise(k, 1.4, () => para(c, notes, x, y, w, { ...no, size: ns, color: INK, maxLines: Math.max(2, Math.floor((room - ns * CAP) / (ns * 1.32)) + 1) }));
          rise(k, 2.2, () => {
            rect(c, x, end - fh - 34 - 62, w, 3, fade(INK, 0.2));
            text(c, 'Prognosis', x, end - fh - 34, lab);
            para(c, forecast, x, end - fh, w, { ...fo, size: fs, color: INK, maxLines: 3 });
          });
          c.restore();
        }, 0.6, 0.95);
      },
    });
  }

  // ---------- diagnosis ----------
  {
    const ws = title.split(/\s+/);
    const lines: string[] = [];
    // Up to three lines, long words alone.
    for (const w of ws) {
      const last = lines[lines.length - 1];
      if (ws.length > 3 && last && (last + ' ' + w).length <= 9) lines[lines.length - 1] = last + ' ' + w;
      else lines.push(w);
    }
    while (lines.length > 3) lines.splice(lines.length - 2, 2, lines[lines.length - 2] + ' ' + lines[lines.length - 1]);
    const sub = r.ai ? `${r.archetype.line} (clinical term: ${r.archetype.name})` : r.archetype.line;
    cards.push({
      id: 'title', label: 'The diagnosis', th: T.dark, dur: 8, boom: 0.9,
      draw(k) {
        const { c, t } = k;
        field(k, INK, 0.5, 0.3);
        const R = 206;
        const cy = 100 + hookOf(R) + 40;
        const p = outBack(prog(t, 0.1, 0.9));
        ornament(c, MID, cy - (1 - p) * 500, R * (1 + k.pulse * 0.008), { face: k.portrait(), from: 0, swing: k.live ? Math.sin(t * 1.3) * 0.03 : 0.012, shadow: 0.4 });
        words(k, 0.6, `${short(first, 14)} was found to be`, MID, cy + R + 96, { size: 54, weight: 600, color: fade(WHITE, 0.8), align: 'center', maxW: FULL });
        const up = lines.map((ln) => ln.toUpperCase());
        const top = cy + R + 150;
        const subH = sayHeight(c, [[sub]], 900, { size: 44, weight: 500, lh: 1.28, maxLines: 3, balance: true });
        const room = FLOOR - 20 - subH - 60 - top;
        const lead = 0.17;
        const caps = up.map((ln) => Math.min(330, (W - 90) / foilWidth(ln, 'red')));
        const total = caps.reduce((a, v) => a + v * (1 + lead), 0);
        const f = Math.min(1, room / total);
        let y = top + Math.max(0, room - total * f) * 0.4;
        up.forEach((ln, i) => {
          const cap = caps[i] * f;
          y += cap * (1 + lead * 0.6);
          drawFoil(c, foilRow(ln, MID, y, cap, 'red', 'center', i), { t, at: 0.85 + i * 0.22, live: k.live, each: 0.045 });
          y += cap * lead * 0.4;
        });
        note(k, 2.0, sub, FLOOR - 20, { align: 'center', w: 900, up: true, color: fade(WHITE, 0.88) });
      },
    });
  }

  // ---------- the foot of every card: a drift with the address on it ----------
  for (const card of cards) {
    const draw = card.draw;
    const seed = hashOf(card.id) % 1000;
    card.draw = (k) => {
      const { c } = k;
      draw.call(card, k);
      ground(c, W, H + 50, seed);
      const y = 1822;
      text(c, 'postmortem', X0, y, { size: 42, weight: 800, color: INK });
      text(c, r.demo ? 'demo data' : '@' + r.user.handle, MID + 20, y, { size: 30, weight: 600, color: fade(INK, 0.72), align: 'center', maxW: 300 });
      text(c, k.cfg.host || `by @${k.cfg.promo}`, X0 + FULL, y, { size: 30, weight: 600, color: fade(INK, 0.72), align: 'right' });
    };
  }

  // ---------- summary: the share picture, in the style the person picks ----------
  cards.push({
    id: 'summary', label: 'Summary', th: T.dark, dur: 0, bare: true,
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
        return void pop(k, 0.02, MID, H / 2, () => c.drawImage(pic, 0, (H - ph) / 2, W, ph), 0.4, 0.96);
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
      pop(k, 0.02, MID, py + ph / 2, () => {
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

  // the snow on a card falls while the card plays; a still of it keeps the flakes off the words
  return cards.map((card) => ({
    ...card,
    draw: (k: K) => (k.snowT === undefined ? aroundWords(k.c, (c) => card.draw(c === k.c ? k : { ...k, c, hits: [] })) : card.draw(k)),
  }));
}

// An icicle in red.
const reds = new Map<string, HTMLCanvasElement>();
function tinted(name: string): HTMLCanvasElement | null {
  const got = reds.get(name);
  if (got) return got;
  const img = art(name);
  if (!img) return null;
  const cv = document.createElement('canvas');
  cv.width = img.naturalWidth;
  cv.height = img.naturalHeight;
  const c = cv.getContext('2d')!;
  c.drawImage(img, 0, 0);
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = fade(RED, 0.82);
  c.fillRect(0, 0, cv.width, cv.height);
  reds.set(name, cv);
  return cv;
}

// Five care symbols in a row: wash, no bleach, no dryer, iron, dry clean. s is the size of one.
export function care(c: Ctx2, x: number, y: number, s: number, gap: number) {
  c.save();
  c.strokeStyle = INK;
  c.lineWidth = s * 0.07;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const at = (i: number) => x + i * (s + gap);
  const cross = (x0: number) => {
    c.beginPath();
    c.moveTo(x0 + s * 0.04, y + s * 0.04);
    c.lineTo(x0 + s * 0.96, y + s * 0.96);
    c.moveTo(x0 + s * 0.96, y + s * 0.04);
    c.lineTo(x0 + s * 0.04, y + s * 0.96);
    c.stroke();
  };
  // a tub with 30 in it
  let a = at(0);
  c.beginPath();
  c.moveTo(a, y + s * 0.2);
  c.lineTo(a + s * 0.12, y + s * 0.92);
  c.lineTo(a + s * 0.88, y + s * 0.92);
  c.lineTo(a + s, y + s * 0.2);
  c.moveTo(a + s * 0.03, y + s * 0.34);
  c.quadraticCurveTo(a + s * 0.17, y + s * 0.22, a + s * 0.33, y + s * 0.34);
  c.quadraticCurveTo(a + s * 0.5, y + s * 0.46, a + s * 0.66, y + s * 0.34);
  c.quadraticCurveTo(a + s * 0.82, y + s * 0.22, a + s * 0.97, y + s * 0.34);
  c.stroke();
  c.fillStyle = INK;
  c.font = `800 ${s * 0.36}px ${FONT}`;
  c.textAlign = 'center';
  c.fillText('30', a + s / 2, y + s * 0.8);
  // a triangle, crossed out
  a = at(1);
  c.beginPath();
  c.moveTo(a + s / 2, y + s * 0.08);
  c.lineTo(a + s * 0.96, y + s * 0.92);
  c.lineTo(a + s * 0.04, y + s * 0.92);
  c.closePath();
  c.stroke();
  cross(a);
  // a square with a drum, crossed out
  a = at(2);
  c.strokeRect(a + s * 0.06, y + s * 0.08, s * 0.88, s * 0.84);
  c.beginPath();
  c.arc(a + s / 2, y + s / 2, s * 0.31, 0, Math.PI * 2);
  c.stroke();
  cross(a);
  // an iron with one dot
  a = at(3);
  c.beginPath();
  c.moveTo(a + s * 0.02, y + s * 0.88);
  c.quadraticCurveTo(a + s * 0.06, y + s * 0.44, a + s * 0.42, y + s * 0.44);
  c.lineTo(a + s * 0.86, y + s * 0.44);
  c.lineTo(a + s * 0.98, y + s * 0.88);
  c.closePath();
  c.moveTo(a + s * 0.34, y + s * 0.18);
  c.lineTo(a + s * 0.78, y + s * 0.18);
  c.lineTo(a + s * 0.86, y + s * 0.44);
  c.stroke();
  disc(c, a + s * 0.54, y + s * 0.67, s * 0.06, INK);
  // a circle with an X, dry clean only
  a = at(4);
  c.beginPath();
  c.arc(a + s / 2, y + s / 2, s * 0.44, 0, Math.PI * 2);
  c.stroke();
  c.font = `800 ${s * 0.46}px ${FONT}`;
  c.fillText('X', a + s / 2, y + s * 0.665);
  c.restore();
}
