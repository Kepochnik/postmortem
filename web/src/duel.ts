// The battle pictures, each tall and wide: two people's ornaments knocking together over the score, with a
// knitted rope for every round; the open challenge with a question mark in the other place; and the cup for a
// whole crowd. A battle also plays: the ropes are pulled one after another and the crown lands at the end.
import type { Battle, Fighter, SiteConfig } from '../../shared/types.ts';
import type { Place } from '../../shared/battle.ts';
import { num } from '../../shared/stats.ts';
import { BEAT, type Ctx2, FINAL, INK, RED, WHITE, aroundWords, clamp, fade, noSnow, outBack, outExpo, prog, text } from './kit.ts';
import type { Chime } from './music.ts';
import { STILL, flakes } from './snow.ts';
import { backdrop, drawFoil, firework, foilRow, ground, hookOf, knit, metaOf, ornament, put, roundFace } from './art.ts';
import { big, drawBig, grid, sizeOf } from './finale.ts';

type Portrait = () => HTMLCanvasElement;
export interface Duel {
  a: Fighter;
  b: Fighter | null; // null: an open challenge, the place is anybody's
  res: Battle | null;
  pa: Portrait;
  pb: Portrait | null;
  demo?: boolean;
  head?: string; // the words of an open challenge, when they are other than the usual
  sub?: string;
}
export interface Show {
  t?: number; // seconds in; a finished picture without it
  live?: boolean;
  snow?: number; // the clock the snow falls by
  bare?: boolean; // without the drift and the address (a report card has its own)
}

const CAP = 0.727;
// It opens on the question, whole from the first frame, which is what stands for a video until it is played.
// Then a rope is pulled on every beat, and with the seven of them in the crown comes down where the music
// comes home.
const STEP = BEAT;
const T0 = BEAT * 5;
export const DUEL_BARS = 4;
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
export const duelLength = (res: Battle | null) => (res ? T0 + res.rounds.length * STEP + 4.2 : 6);
// How many rounds are in by now, and one more once the crown is down.
export const roundAt = (res: Battle, t: number) => Math.min(res.rounds.length + 1, Math.floor((t - T0) / STEP) + 1);
// a bell for every round, each a step higher than the one before
export const roundBells = (res: Battle): Chime[] => res.rounds.map((_, i) => ({ kind: 'tick', at: T0 + i * STEP }));

function base(c: Ctx2, W: number, H: number, wide: boolean, s: Show) {
  backdrop(c, W, H, INK, 0.5, 0.24);
  flakes(c, W, H, s.snow ?? STILL, 71, 0.8, wide ? 0.9 : 1);
}
function footer(c: Ctx2, W: number, H: number, wide: boolean, cfg: SiteConfig, demo = false) {
  ground(c, W, H + (wide ? 132 : 50), 3, wide ? 0.62 : 1);
  const x = wide ? 70 : 64;
  const y = wide ? H - 34 : 1822;
  text(c, 'postmortem', x, y, { size: wide ? 38 : 42, weight: 800, color: INK });
  if (demo) text(c, 'demo data', W / 2, y, { size: 28, weight: 600, color: fade(INK, 0.6), align: 'center' });
  text(c, cfg.host || `by @${cfg.promo}`, W - x, y, { size: wide ? 30 : 32, weight: 600, color: fade(INK, 0.72), align: 'right' });
}

const CROWN = 1.22; // its width in radii of the ball

// One of the two, hung from the top edge and leaning at the other: side -1 on the left, 1 on the right.
// crowned: how far the crown has come down.
function rival(c: Ctx2, x: number, hook: number, R: number, side: -1 | 1, face: HTMLCanvasElement | null, s: Show, crowned = 0) {
  const t = s.t ?? FINAL;
  const cy = hook + hookOf(R);
  // held apart, let go, knocking at 0.7 and settling
  const inn = Math.cos((Math.PI / 2) * prog(t, 0.1, 0.6));
  const after = Math.max(0, t - 0.7);
  const knock = t > 0.7 ? Math.exp(-after * 1.9) * Math.sin(after * 7.5) * 0.12 : 0;
  const idle = s.live ? Math.sin(t * 1.25 + side) * 0.01 : 0;
  const turn = side * (0.07 + inn * -0.38 - knock) + idle; // clockwise carries the ball to the left
  c.save();
  c.translate(x, 0);
  c.rotate(turn);
  c.translate(-x, 0);
  ornament(c, x, cy, R, { face, tone: side < 0 ? 'red' : face ? 'silver' : 'black', from: -40, shadow: 0.4 });
  if (!face) drawFoil(c, foilRow('?', x, cy + R * 0.52, R * 1.06, 'silver', 'center'), { t: 99, at: 0, live: false, shadow: 0.5 });
  if (crowned > 0) {
    const name = side < 0 ? 'crown-red' : 'crown-silver';
    const m = metaOf(name);
    const g = outBack(crowned);
    c.globalAlpha *= clamp(crowned * 4);
    put(c, name, x, cy - R * 0.86 - (1 - g) * R * 1.6, { s: (R * CROWN) / m.w, ay: m.h, rot: side * 0.05, shadow: 0.35 });
  }
  c.restore();
}

// A rope in two colours of yarn; share is what the left side has of it.
function rope(c: Ctx2, x: number, y: number, w: number, h: number, share: number) {
  const cols = Math.max(4, Math.round(w / 17));
  const cw = w / cols;
  const cut = x + w * share;
  const part = (yarn: 'r' | 'w', from: number, to: number) => {
    if (to - from < 1) return;
    c.save();
    c.beginPath();
    c.rect(from, y, to - from, h);
    c.clip();
    c.beginPath();
    c.roundRect(x, y, w, h, 5);
    c.clip();
    c.drawImage(knit(`rope|${yarn}|${cols}|${Math.round(w)}|${h}`, cols, 2, cw, h / 2, () => yarn), x, y);
    c.restore();
  };
  part('r', x, cut - 3);
  part('w', cut + 3, x + w);
}

// Every round: what it is about, both numbers and the rope. The better number is the bright one.
function rounds(c: Ctx2, res: Battle, cells: { x: number; y: number; w: number }[], size: number, h: number, t: number) {
  res.rounds.forEach((r, i) => {
    const q = cells[i];
    const at = T0 + i * STEP;
    const p = outExpo(prog(t, at - 0.15, 0.5));
    if (p <= 0) return;
    c.save();
    c.globalAlpha *= clamp(p * 1.6);
    const y = q.y + size * CAP;
    const num0 = (s: string, side: 'a' | 'b') => {
      const best = r.win === side || r.win === 'tie';
      text(c, s, side === 'a' ? q.x : q.x + q.w, y, { size: size * 1.14, weight: best ? 900 : 600, color: best ? (side === 'a' ? RED : WHITE) : fade(WHITE, 0.6), align: side === 'a' ? 'left' : 'right', track: 0 });
    };
    num0(r.a, 'a');
    num0(r.b, 'b');
    text(c, r.name, q.x + q.w / 2, y - size * 0.03, { size, weight: 600, color: fade(WHITE, 0.82), align: 'center', maxW: q.w * 0.56 });
    // pulled from the middle to where it belongs, with a tug
    const pull = outBack(prog(t, at, 0.5));
    noSnow(c, q.x, q.y - 10, q.x + q.w, y + size * 0.36 + h + 6);
    const share = clamp(r.va / (r.va + r.vb), 0.05, 0.95);
    rope(c, q.x, y + size * 0.36, q.w, h, clamp(0.5 + (share - 0.5) * pull, 0.03, 0.97));
    c.restore();
  });
}

// How many rounds each has by now, and how long ago that changed.
function tally(res: Battle, side: 'a' | 'b', t: number): [number, number] {
  let n = 0;
  let last = 0;
  res.rounds.forEach((r, i) => {
    const at = T0 + i * STEP + 0.12;
    if (r.win === side && t >= at) {
      n++;
      last = at;
    }
  });
  return [n, t - last];
}

export function drawBattle(c: Ctx2, wide: boolean, d: Duel, cfg: SiteConfig, s: Show = {}) {
  if (s.snow === undefined) aroundWords(c, (on) => battlePicture(on, wide, d, cfg, s));
  else battlePicture(c, wide, d, cfg, s);
}
function battlePicture(c: Ctx2, wide: boolean, d: Duel, cfg: SiteConfig, s: Show) {
  const { w: W, h: H } = sizeOf(wide);
  const t = s.t ?? FINAL;
  const { a, b, res } = d;
  const R = wide ? 138 : 170;
  const xa = wide ? 226 : 262;
  const xb = W - xa;
  const hook = wide ? 84 : 100;
  c.save();
  base(c, W, H, wide, s);
  // the knock lights the space between them
  const cy = hook + hookOf(R);
  const hit = t > 0.68 ? outExpo(prog(t, 0.68, 0.9)) : 0;
  if (hit && !wide) firework(c, W / 2, cy + 6, 190, SPARKS, hit, s.live ? t : 2, 1);
  const end = res ? T0 + res.rounds.length * STEP : 1;
  const crown = prog(t, end, 0.6);
  rival(c, xa, hook, R, -1, d.pa(), s, res?.win === 'a' ? crown : 0);
  rival(c, xb, hook, R, 1, b ? (d.pb?.() ?? null) : null, s, res?.win === 'b' ? crown : 0);
  const fadeIn = (at: number, fn: () => void, dy = 26) => {
    const p = outExpo(prog(t, at, 0.5));
    if (p <= 0) return;
    c.save();
    c.globalAlpha *= clamp(p * 1.4);
    c.translate(0, (1 - p) * dy);
    fn();
    c.restore();
  };
  const ny = cy + R + (wide ? 56 : 62);
  const no = { size: wide ? 42 : 46, weight: 800, align: 'center' as const, maxW: wide ? 400 : 460 };
  text(c, '@' + a.user.handle, xa, ny, { ...no, color: RED });
  text(c, b ? '@' + b.user.handle : 'you?', xb, ny, { ...no, color: WHITE });

  if (!res || !b) {
    // an open challenge: the question and the numbers to beat
    const q = big(c, d.head || `Can you beat my ${a.year}?`, wide ? 740 : W - 110, wide ? 290 : 360, 2, wide ? 156 : 204);
    const top = wide ? 104 : ny + 66;
    fadeIn(0.9, () => drawBig(c, q, W / 2, top, WHITE, 'center'));
    const qb = top + q.size * CAP + (q.lines.length - 1) * q.size * 0.98;
    fadeIn(1.05, () => text(c, d.sub || 'Seven rounds, and followers do not count', W / 2, qb + (wide ? 60 : 70), { size: wide ? 34 : 42, weight: 500, color: fade(WHITE, 0.78), align: 'center', maxW: wide ? 700 : W - 128 }));
    const nums: [string, string][] = [
      a.views > 0 ? [num(a.views), 'views'] : [a.avgLikes.toFixed(1), 'likes per post'],
      [num(a.posts), 'posts'],
      [num(a.likes), 'likes'],
      [num(a.top[0]?.likes ?? 0), 'likes on my best post'],
      [String(a.streak), a.streak === 1 ? 'day in a row' : 'days in a row'],
      [String(a.activeDays), 'days with a post'],
    ];
    fadeIn(1.2, () => {
      if (wide) grid(c, nums, 110, 528, W - 160, 3, 96, 20, WHITE, RED, 33);
      else grid(c, nums, 84, qb + 154, W - 128, 2, 132, 42, WHITE, RED, 42);
    });
  } else {
    const [na, sa] = tally(res, 'a', t);
    const [nb, sb] = tally(res, 'b', t);
    const cap = wide ? 270 : 254;
    const foot = wide ? 332 : ny + 70 + cap;
    const da = wide ? 626 : xa + 20;
    const db = W - da;
    if (t > 0.8) {
      drawFoil(c, foilRow(String(na), da, foot, cap, 'red', 'center'), { t: 0.16 + Math.min(sa, t - 0.8), at: 0, live: false });
      drawFoil(c, foilRow(String(nb), db, foot, cap, 'silver', 'center'), { t: 0.16 + Math.min(sb, t - 0.8), at: 0, live: false });
      // the colon, a dot of each
      const m = metaOf('red-dota');
      const p = outBack(prog(t, 0.85, 0.5));
      put(c, 'silver-dota', W / 2, foot - cap * 0.66, { s: (cap * 0.24) / m.w, grow: p || 0.001, shadow: 0.3 });
      put(c, 'red-dota', W / 2, foot - cap * 0.22, { s: (cap * 0.24) / m.w, grow: p || 0.001, shadow: 0.3 });
    }
    // what it is about, until the first rope
    const gone = prog(t, T0 - 0.6, 0.35);
    if (gone < 1) {
      const q = big(c, `Whose ${a.year} was bigger?`, W - (wide ? 140 : 110), wide ? 200 : 560, wide ? 1 : 3, wide ? 140 : 236);
      c.save();
      c.globalAlpha *= 1 - gone;
      const y = drawBig(c, q, W / 2, (wide ? 540 : foot + 104) - gone * gone * 60, WHITE, 'center');
      text(c, `${COUNT[res.rounds.length]} rounds, and followers do not count`, W / 2, y + q.size * 0.22 + (wide ? 44 : 66), { size: wide ? 36 : 44, weight: 500, color: fade(WHITE, 0.78), align: 'center', maxW: W - 128 });
      c.restore();
    }
    // the verdict once the last rope is in
    const vy = foot + (wide ? 100 : 112);
    fadeIn(end + 0.2, () => text(c, res.verdict, W / 2, vy, { size: wide ? 90 : 112, weight: 900, color: WHITE, align: 'center', maxW: wide ? 700 : W - 128 }));
    fadeIn(end + 0.45, () => text(c, res.line, W / 2, vy + (wide ? 50 : 62), { size: wide ? 32 : 38, weight: 500, color: fade(WHITE, 0.8), align: 'center', maxW: wide ? 780 : W - 110 }));
    const n = res.rounds.length;
    if (wide) {
      // an odd one takes the whole width at the top
      const y0 = vy + 90;
      const cells: { x: number; y: number; w: number }[] = [];
      const w2 = (W - 140 - 80) / 2;
      const odd = n % 2;
      const lines = Math.ceil(n / 2);
      const pitch = Math.min(98, (H - 82 - y0) / lines);
      for (let i = 0; i < n; i++) {
        if (odd && !i) cells.push({ x: 70, y: y0, w: W - 140 });
        else {
          const k = i - odd;
          cells.push({ x: 70 + (k % 2) * (w2 + 80), y: y0 + (odd + Math.floor(k / 2)) * pitch, w: w2 });
        }
      }
      rounds(c, res, cells, 30, 15, t);
    } else {
      const y0 = vy + 106;
      const pitch = Math.min(110, (1704 - y0) / n);
      rounds(c, res, res.rounds.map((_, i) => ({ x: 64, y: y0 + i * pitch, w: W - 128 })), 35, 18, t);
    }
  }
  if (!s.bare) footer(c, W, H, wide, cfg, d.demo);
  c.restore();
}
const SPARKS = Array.from({ length: 34 }, (_, i) => {
  const f = Math.abs(Math.sin(i * 47.3) * 43758.5) % 1;
  return { a: (i / 34) * Math.PI * 2 + (f - 0.5) * 0.1, len: 0.62 + 0.38 * f, hot: i % 3 === 0 };
});

// ---------- the cup ----------
export type Entry = Place & { pic: Portrait; mine?: boolean };
export const drawCup = (c: Ctx2, wide: boolean, title: string, list: Entry[], cfg: SiteConfig) => aroundWords(c, (on) => cupPicture(on, wide, title, list, cfg));
function cupPicture(c: Ctx2, wide: boolean, title: string, list: Entry[], cfg: SiteConfig) {
  const { w: W, h: H } = sizeOf(wide);
  const n = list.length;
  const s: Show = {};
  c.save();
  base(c, W, H, wide, s);
  const top3 = list.slice(0, 3);
  // the best in the middle, the second on the left
  const xs = wide ? [412, 148, 676] : [W / 2, 178, W - 178];
  const Rs = wide ? [150, 104, 104] : [196, 128, 128];
  const hooks = wide ? [116, 172, 172] : [112, 180, 180];
  const wins = (p: Entry) => `${p.won} of ${n - 1} battles`;
  let low = 0;
  top3.forEach((p, i) => {
    const R = Rs[i];
    const x = xs[i];
    const cy = hooks[i] + hookOf(R);
    ornament(c, x, cy, R, { face: p.pic(), tone: i ? 'silver' : 'red', from: -10, swing: Math.sin(i * 2.4) * 0.02, shadow: 0.4 });
    if (!i) {
      const m = metaOf('crown-red');
      put(c, 'crown-red', x, cy - R * 0.86, { s: (R * CROWN) / m.w, ay: m.h, shadow: 0.35 });
    }
    const cap = wide ? (i ? 96 : 132) : i ? 120 : 170;
    const b = cy + R + (wide ? 24 : 30) + cap;
    drawFoil(c, foilRow(String(i + 1), x, b, cap, i ? 'silver' : 'red', 'center'), { t: 99, at: 0, live: false });
    const ts = wide ? (i ? 32 : 40) : i ? 38 : 48;
    text(c, '@' + p.f.user.handle, x, b + ts * 1.35, { size: ts, weight: 800, color: i ? WHITE : RED, align: 'center', maxW: wide ? 250 : i ? 330 : 380 });
    text(c, wins(p), x, b + ts * 1.35 + ts * 1.05, { size: ts * 0.76, weight: 600, color: fade(WHITE, 0.7), align: 'center', track: 0 });
    low = Math.max(low, b + ts * 2.6);
  });
  const row = (p: Entry, i: number, x: number, y: number, w: number, h: number) => {
    const fr = h * 0.36;
    const ts = h * 0.5;
    const cy = y + h / 2;
    noSnow(c, x, y, x + w, y + h);
    text(c, String(i + 1), x, cy + ts * 0.34, { size: ts, weight: 800, color: fade(WHITE, 0.55), track: 0 });
    roundFace(c, p.pic(), x + h * 0.95 + fr, cy, fr, 0.2);
    text(c, '@' + p.f.user.handle, x + h * 0.95 + fr * 2 + 20, cy + ts * 0.35, { size: ts, weight: 800, color: p.mine ? RED : WHITE, maxW: w - h * 0.95 - fr * 2 - 20 - 270 });
    text(c, wins(p), x + w, cy + ts * 0.34, { size: ts * 0.78, weight: 600, color: fade(WHITE, 0.7), align: 'right', track: 0 });
    if (i > 3) {
      c.fillStyle = fade(WHITE, 0.14);
      c.fillRect(x, y, w, 2);
    }
  };
  // the best of the rest, and whoever made the table is on it from any place
  const shown = wide ? 9 : 10;
  const rest = list.slice(3, shown).map((p, i): [Entry, number] => [p, i + 3]);
  const own = list.findIndex((p) => p.mine);
  if (own >= shown) rest[rest.length - 1] = [list[own], own];
  const sub = `${n} years on X, everyone against everyone`;
  if (wide) {
    const x = 870;
    const w = W - 70 - x;
    const b = big(c, title, w, rest.length ? 200 : 380, 3, 124);
    const y = drawBig(c, b, x, 84, WHITE);
    text(c, sub, x, y + 54, { size: 32, weight: 500, color: fade(WHITE, 0.78), maxW: w });
    const y0 = y + 86;
    const h = Math.min(rest.length < 5 ? 94 : 74, (H - 86 - y0) / Math.max(1, rest.length));
    rest.forEach(([p, at], i) => row(p, at, x, y0 + i * h, w, h));
  } else {
    const h = rest.length < 5 ? 96 : 74;
    const need = rest.length * h;
    const room = 1690 - need - low;
    const b = big(c, title, W - 110, Math.min(300, room - 150), 2, 170);
    const bh = b.size * CAP + (b.lines.length - 1) * b.size * 0.98;
    const y = drawBig(c, b, W / 2, low + Math.max(60, (room - bh - 90) * 0.5), WHITE, 'center');
    text(c, sub, W / 2, y + 66, { size: 40, weight: 500, color: fade(WHITE, 0.78), align: 'center', maxW: W - 128 });
    rest.forEach(([p, at], i) => row(p, at, 64, 1690 - need + i * h, W - 128, h));
  }
  footer(c, W, H, wide, cfg);
  c.restore();
}
