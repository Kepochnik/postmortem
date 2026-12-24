// Still pictures made for posting: the report in six styles the person picks from, each in a tall
// (1080x1920) and a wide (1600x900, the X timeline shape) version. The battle pictures are in duel.ts.
import type { Recap, SiteConfig } from '../../shared/types.ts';
import { MONTHS, WEEKDAYS, dayToDate, hourLabel, num } from '../../shared/stats.ts';
import { topDays } from '../../shared/analytics.ts';
import { care, flake9, rowSize, seeded, times } from './cards.ts';
import { type Ctx2, INK, RED, SNOW, WHITE, aroundWords, fade, fitSize, makePortrait, rect, text, widthOf } from './kit.ts';
import { STILL, flakes, hashOf } from './snow.ts';
import { type Yarn, art, backdrop, drawFoil, firework, foilRow, foilWidth, globe, ground, hookOf, knit, metaOf, ornament, pixels, put, roundFace } from './art.ts';

export type FinaleKind = 'card' | 'globe' | 'sweater' | 'sky' | 'label' | 'circle';
export const FINALES: { kind: FinaleKind; name: string }[] = [
  { kind: 'card', name: 'Balloons' },
  { kind: 'globe', name: 'Globe' },
  { kind: 'sweater', name: 'Sweater' },
  { kind: 'sky', name: 'Fireworks' },
  { kind: 'label', name: 'Label' },
  { kind: 'circle', name: 'Circle' },
];
export const sizeOf = (wide: boolean) => (wide ? { w: 1600, h: 900 } : { w: 1080, h: 1920 });

type Portrait = () => HTMLCanvasElement;
type Who = (h: string) => HTMLCanvasElement;
// Everything a style draws with.
interface Page {
  c: Ctx2;
  wide: boolean;
  W: number;
  H: number;
  r: Recap;
  cfg: SiteConfig;
  face: Portrait;
  who: Who;
  title: string;
}

const CAP = 0.727;
const titleOf = (r: Recap) => r.ai?.nickname || r.archetype.name;
const postsOf = (r: Recap) => r.posts.toLocaleString('en-US') + (r.partial ? '+' : '');
// The follows of the year less the unfollows, with its sign.
const netFollows = (r: Recap) => {
  const n = r.analytics ? r.analytics.follows - r.analytics.unfollows : 0;
  return (n > 0 ? '+' : n < 0 ? '−' : '') + num(Math.abs(n));
};

// ---------- the pieces ----------
const still = { t: 99, at: 0, live: false };

function sky(p: Page, bg: string, cx = 0.5, cy = 0.35, density = 0.9) {
  backdrop(p.c, p.W, p.H, bg, cx, cy);
  flakes(p.c, p.W, p.H, STILL, 5 + (hashOf(p.r.user.handle + bg) % 400), density, p.wide ? 0.9 : 1);
}

// The snow a picture is printed on, from about y down (a plain white floor until it has loaded).
function slope(p: Page, y: number) {
  const { c, W, H } = p;
  const name = p.wide ? 'slope-wide' : 'slope-tall';
  const m = metaOf(name);
  const img = art(name);
  if (!img) return rect(c, 0, y + 46, W, H - y, SNOW);
  const s = (W / m.w) * 1.01;
  c.drawImage(img, -W * 0.005, y, m.w * s, Math.max(m.h * s, H - y));
}

// The address at the foot of a picture.
function foot(p: Page, color: string, y = p.H - (p.wide ? 34 : 46), x = p.wide ? 70 : 64, end = p.W - x) {
  const { c, cfg, r } = p;
  text(c, 'postmortem', x, y, { size: p.wide ? 38 : 42, weight: 800, color });
  if (r.demo) text(c, 'demo data', (x + end) / 2, y, { size: 28, weight: 600, color: fade(color, 0.6), align: 'center' });
  text(c, cfg.host || `by @${cfg.promo}`, end, y, { size: p.wide ? 30 : 32, weight: 600, color: fade(color, 0.7), align: 'right' });
}

// The numbers of the year, each with what it counts.
function stats(r: Recap): [string, string][] {
  return [
    r.views > 0 ? [num(r.views), 'views'] : [num(r.likes), 'likes'],
    [postsOf(r), 'posts'],
    r.views > 0 ? [num(r.likes), 'likes'] : [num(r.reposts), 'reposts'],
    [num(r.streak), r.streak === 1 ? 'day in a row' : 'days in a row'],
    r.recent ? [netFollows(r), 'followers this year'] : [hourLabel(r.peakHour), 'peak hour'],
    r.user.followers > 0 ? [num(r.user.followers), 'followers'] : [num(r.activeDays), r.activeDays === 1 ? 'active day' : 'active days'],
  ];
}

// Numbers in columns at one size with their names under them. y is the top of the first row; returns
// the height of it all.
export function grid(c: Ctx2, st: [string, string][], x: number, y: number, w: number, cols: number, size: number, gap: number, color: string, hot = '', small = Math.max(30, size * 0.4)) {
  const cw = w / cols;
  const vo = (s: number) => ({ size: s, weight: 900 });
  const vs = Math.min(size, ...st.map(([v]) => (size * (cw - 34)) / widthOf(c, v, vo(size))));
  // the label stands clear of a comma's tail
  const drop = Math.max(small * 1.18, st.some(([v]) => v.includes(',')) ? vs * 0.21 + small * 0.84 : 0);
  const pitch = size * CAP + drop + small * 0.07 + gap;
  st.forEach(([v, l], i) => {
    const cx = x + (i % cols) * cw;
    const base = y + size * CAP + Math.floor(i / cols) * pitch;
    text(c, v, cx - vs * 0.03, base, { ...vo(vs), color: hot && i === 0 ? hot : color });
    text(c, l, cx, base + drop, { size: small, weight: 600, color: fade(color, 0.72), maxW: cw - 20 });
  });
  return Math.ceil(st.length / cols) * pitch - gap;
}

// Three people talked to most with their faces, or the best days when the report knows no people, or
// three words: a short ranked list under its heading. Returns its height.
function list(p: Page, what: 'people' | 'words', x: number, y: number, w: number, rowH: number, color: string) {
  const { c, r } = p;
  const ts = rowH * 0.64;
  type Row = { s: string; n: number; pic?: HTMLCanvasElement };
  const days = what === 'people' && !r.people.length && r.recent ? topDays(r.dayViews, 3) : [];
  const rows: Row[] =
    what === 'words' ? r.wordsTop.slice(0, 3).map((q) => ({ s: q.word, n: q.count }))
    : days.length ? days.map((d) => ({ s: dayToDate(r.year, d.day), n: d.views }))
    : r.people.slice(0, 3).map((q) => ({ s: '@' + q.handle, n: q.count, pic: p.who(q.handle) }));
  if (!rows.length) return 0;
  text(c, what === 'words' ? (r.recent ? 'Words lately' : 'Top words') : days.length ? 'Best days' : 'Talked to most', x, y + ts * 0.7, { size: ts * 0.86, weight: 600, color: fade(color, 0.72) });
  const top = y + ts * 0.7 + 16;
  rows.forEach((q, i) => {
    const cy = top + rowH * (i + 0.5);
    let tx = x;
    if (q.pic) {
      const fr = rowH * 0.4;
      roundFace(c, q.pic, x + fr, cy, fr, 0.2);
      tx = x + fr * 2 + 14;
    }
    const co = { size: ts * 0.84, weight: 600, color: fade(color, 0.6), align: 'right' as const, track: 0 };
    text(c, num(q.n), x + w, cy + ts * 0.34, co);
    text(c, q.s, tx, cy + ts * 0.36, { size: ts, weight: 800, color: i ? color : RED, maxW: x + w - tx - widthOf(c, num(q.n), co) - 18 });
  });
  return top - y + rowH * rows.length;
}

// A name for the year broken over up to `max` lines, as large as it fits.
export function big(c: Ctx2, s: string, maxW: number, maxH: number, max: number, cap: number, lead = 0.98) {
  const ws = s.split(/\s+/);
  let best = { lines: [s], size: 0 };
  const cut = (from: number, left: number, acc: string[]): void => {
    if (left === 1 || from >= ws.length) {
      const lines = [...acc, ws.slice(from).join(' ')].filter(Boolean);
      const size = Math.floor(Math.min(cap, maxH / ((lines.length - 1) * lead + CAP), ...lines.map((ln) => fitSize(c, ln, maxW, { size: cap, weight: 900 }))));
      if (size > best.size) best = { lines, size };
      return;
    }
    for (let i = from + 1; i <= ws.length; i++) cut(i, left - 1, [...acc, ws.slice(from, i).join(' ')]);
  };
  for (let n = 1; n <= Math.min(max, ws.length); n++) cut(0, n, []);
  return best;
}
// Draws it from y (the top of the capitals) down; returns the baseline of its last line.
export function drawBig(c: Ctx2, b: { lines: string[]; size: number }, x: number, y: number, color: string, align: CanvasTextAlign = 'left', lead = 0.98) {
  b.lines.forEach((ln, i) => text(c, ln, align === 'left' ? x - b.size * 0.03 : x, y + b.size * CAP + i * b.size * lead, { size: b.size, weight: 900, color, align }));
  return y + b.size * CAP + (b.lines.length - 1) * b.size * lead;
}

// The name, the diagnosis, the numbers and the lists, printed on the snow.
function print(p: Page, y: number) {
  const { c, W, H, r, title } = p;
  const name = r.user.name.trim() || r.user.handle;
  if (p.wide) {
    const x = 70;
    const w1 = 480;
    text(c, name, x, y + 34, { size: 46, weight: 800, color: INK, maxW: w1 });
    text(c, '@' + r.user.handle, x, y + 78, { size: 32, weight: 600, color: fade(INK, 0.62), maxW: w1 });
    drawBig(c, big(c, title, w1, H - 96 - (y + 108), 3, 92), x, y + 108, RED);
    const x2 = x + w1 + 50;
    const people = r.people.length > 0 || !!(r.recent && r.dayViews);
    const w3 = people ? 326 : 0;
    const w2 = W - 70 - x2 - (w3 ? w3 + 40 : 0);
    grid(c, stats(r), x2, y + 6, w2, 3, 74, 30, INK, '', 29);
    if (w3) list(p, 'people', W - 70 - w3, y, w3, 52, INK);
    return foot(p, INK);
  }
  const x = 64;
  const w = W - x * 2;
  text(c, name, x, y + 40, { size: 54, weight: 800, color: INK, maxW: w * 0.58 });
  text(c, '@' + r.user.handle, W - x, y + 40, { size: 38, weight: 600, color: fade(INK, 0.62), align: 'right', maxW: w * 0.4 });
  const b = big(c, title, w, 176, 2, 124);
  const by = drawBig(c, b, x, y + 74, RED);
  let gy = by + 54;
  gy += grid(c, stats(r), x, gy, w, 3, 88, 34, INK) + 52;
  const room = H - 96 - gy;
  const rowH = Math.min(56, (room - 44) / 3);
  const lw = (w - 60) / 2;
  const l = list(p, 'people', x, gy, lw + 40, rowH, INK);
  list(p, 'words', l ? x + lw + 100 : x, gy, l ? lw - 40 : w, rowH, INK);
  foot(p, INK);
}

// ---------- balloons: the year itself, with the person for its nought, standing in the snow ----------
function drawBalloons(p: Page) {
  const { c, W, r } = p;
  sky(p, INK, 0.5, 0.3);
  const y = String(r.year);
  const gap = 26;
  const ball = (x: number, base: number, cap: number) => ornament(c, x, base - cap * 0.49, cap * 0.41, { face: p.face(), from: 0, shadow: 0.4 });
  if (p.wide) {
    const cap = 418;
    const base = 552;
    const d = cap * 0.82;
    const wd = (s: string) => foilWidth(s, 'red') * cap;
    let x = (W - (wd(y[0]) + d + wd(y.slice(2)) + gap * 2)) / 2;
    const a = foilRow(y[0], x, base, cap, 'red');
    x += wd(y[0]) + gap;
    ball(x + d / 2, base, cap);
    x += d + gap;
    drawFoil(c, [...a, ...foilRow(y.slice(2), x, base, cap, 'red', 'left', 1)], still);
    slope(p, 452);
    return print(p, 612);
  }
  const cap = 452;
  const d = cap * 0.82;
  const w1 = foilWidth(y[0], 'red') * cap;
  const x = (W - (w1 + gap + d)) / 2;
  const b1 = 560;
  const b2 = b1 + cap + 34;
  ball(x + w1 + gap + d / 2, b1, cap);
  drawFoil(c, [...foilRow(y[0], x, b1, cap, 'red'), ...foilRow(y.slice(2), W / 2, b2, cap, 'red', 'center', 1)], still);
  slope(p, 962);
  print(p, 1118);
}

// ---------- the globe: the person as the snowman in it ----------
function drawGlobe(p: Page) {
  const { c, W, H, r, title } = p;
  const handle = '@' + r.user.handle;
  if (p.wide) {
    sky(p, RED, 0.76, 0.42);
    ground(c, W, H + 128, 3, 0.72);
    globe(c, 1218, 868, 838, p.face(), handle, STILL);
    ground(c, W, H + 204, 2, 0.72);
    text(c, `My ${r.year} on X`, 70, 122, { size: 56, weight: 800, color: INK });
    const by = drawBig(c, big(c, title, 760, 330, 3, 168), 70, 164, WHITE);
    grid(c, stats(r), 70, Math.max(by + 62, 470), 800, 3, 84, 34, INK, WHITE, 34);
    return foot(p, INK, H - 34, 70, 880);
  }
  sky(p, RED, 0.5, 0.62);
  text(c, `My ${r.year} on X`, W / 2, 158, { size: 64, weight: 800, color: INK, align: 'center' });
  const by = drawBig(c, big(c, title, W - 110, 330, 3, 176), W / 2, 200, WHITE, 'center');
  const st = stats(r);
  const size = 104;
  const gy = 1640 - (size * CAP * 2 + 42 * 1.25 * 2 + 40);
  const base = gy - 62;
  globe(c, W / 2, base, Math.min(900, base - by - 34), p.face(), handle, STILL);
  grid(c, st, 64, gy, W - 128, 3, size, 40, INK, WHITE, 42);
  ground(c, W, H + 50, 2);
  foot(p, INK, 1822);
}

// ---------- the sweater: everything in stitches ----------
const DEER = [
  '.#..#..#........', '.##.#.##........', '..#####.........', '....##..........', '..####..........', '.######.........', '#######.........', '...####.........',
  '...#####......#.', '...############.', '....###########.', '....###########.', '....##.#....###.', '....#..#....#.#.', '....#..#....#.#.', '....#..#....#.#.',
];

const TREE = ['....#....', '...###...', '..#####..', '...###...', '..#####..', '.#######.', '..#####..', '.#######.', '#########', '....#....', '....#....'];
const dot = (m: string[], x: number, y: number, flip = false) => m[y]?.[flip ? m[0].length - 1 - x : x] === '#';
type Stitch = (x: number, y: number) => Yarn | null;
const wordsIn = (s: string, x0: number, y0: number, tone: Yarn, sx = 1, sy = 2): Stitch => {
  const q = pixels(s);
  return (x, y) => (x >= x0 && y >= y0 && y < y0 + 5 * sy && q.on(Math.floor((x - x0) / sx), Math.floor((y - y0) / sy)) ? tone : null);
};

function drawSweater(p: Page) {
  const { c, wide, W, H, r, title } = p;
  const st = stats(r);
  const lines = [st[1], st[0], st[2]].map(([v, l]) => `${v} ${l}`.toUpperCase());
  const cols = wide ? 100 : 60;
  const cw = W / cols;
  const ch = cw * 0.8;
  const rows = Math.ceil(H / ch);
  const marks: Stitch[] = [];
  const mid = (s: string, y: number, tone: Yarn, sx = 1) => marks.push(wordsIn(s, Math.round((cols - pixels(s).w * sx) / 2), y, tone, sx));
  const line = (y: number, tone: Yarn = 'r') => marks.push((_x, q) => (q === y ? tone : null));
  // diamonds in a row, five stitches high
  const zig = (y: number) => marks.push((x, q) => (q >= y && q < y + 5 && (Math.abs(((x + 1) % 6) - 3) + Math.abs(q - y - 2) === 2 || ((x + 1) % 6 === 3 && q === y + 2)) ? 'w' : null));
  const my = `MY ${r.year} ON X`;
  if (wide) {
    zig(1);
    line(7);
    marks.push(wordsIn(my, 41, 10, 'r'));
    lines.forEach((s, i) => marks.push(wordsIn(s, 41, 23 + i * 12, 'w')));
    marks.push((x, y) => (y >= 10 && y < 19 && x >= 90 && x < 99 && flake9(x - 90, y - 10) ? 'w' : null));
  } else {
    zig(2);
    line(8);
    mid(my, 11, 'w');
    line(23);
    marks.push((x, y) => {
      const v = y - 25;
      if (v < 0 || v >= 16) return null;
      if (x >= 2 && x < 18) return dot(DEER, x - 2, v, true) ? 'w' : null;
      if (x >= 42 && x < 58) return dot(DEER, x - 42, v) ? 'w' : null;
      if (x >= 20 && x < 29) return dot(TREE, x - 20, v - 3) ? 'r' : null;
      if (x >= 31 && x < 40) return dot(TREE, x - 31, v - 3) ? 'r' : null;
      return null;
    });
    line(42);
    lines.forEach((s, i) => mid(s, 82 + i * 12, i === 1 ? 'r' : 'w'));
  }
  const cloth = knit(`sweater|${wide}|${r.user.handle}|${r.year}|${lines.join('|')}`, cols, rows, cw, ch, (x, y): Yarn => {
    for (const m of marks) {
      const t = m(x, y);
      if (t) return t;
    }
    // flecks where nothing else is
    const free = wide ? x < 38 && y > 8 : y > 43 && y < 80;
    return free && y % 6 === 2 && (x + (y % 12 === 2 ? 0 : 3)) % 6 === 2 ? 'w' : 'k';
  });
  c.drawImage(cloth, 0, 0);
  // a woven label with the person on it
  const m = metaOf('label');
  const name = r.user.name.trim() || r.user.handle;
  if (wide) {
    const s = 0.62;
    const cx = 330;
    const cy = 426;
    c.save();
    c.translate(cx, cy);
    c.rotate(-0.02);
    put(c, 'label', 0, 0, { s, shadow: 0.6 });
    const lw = m.w * s - 78;
    const top = -m.h * s * 0.5 + 62;
    square(c, p.face(), -lw / 2, top, lw);
    text(c, name, 0, top + lw + 62, { size: 50, weight: 800, color: INK, align: 'center', maxW: lw });
    text(c, '@' + r.user.handle, 0, top + lw + 100, { size: 30, weight: 600, color: fade(INK, 0.62), align: 'center', maxW: lw });
    text(c, title, 0, top + lw + 150, { size: 42, weight: 900, color: RED, align: 'center', maxW: lw });
    c.restore();
    ground(c, W, H + 96, 2, 0.6);
    return foot(p, INK);
  }
  const s = 0.72;
  c.save();
  c.translate(W / 2, 886);
  c.rotate(-0.015);
  c.save();
  c.rotate(Math.PI / 2);
  put(c, 'label', 0, 0, { s, shadow: 0.6 });
  c.restore();
  const lh = m.w * s;
  const lw = m.h * s;
  const f = lh - 96;
  square(c, p.face(), -lw / 2 + 62, -f / 2, f);
  const tx = -lw / 2 + 62 + f + 34;
  const tw = lw / 2 - 58 - tx;
  text(c, name, tx, -f / 2 + 50, { size: 60, weight: 800, color: INK, maxW: tw });
  text(c, '@' + r.user.handle, tx, -f / 2 + 94, { size: 32, weight: 600, color: fade(INK, 0.62), maxW: tw });
  const b = big(c, title, tw, f - 140, 4, 78, 1.02);
  drawBig(c, b, tx, f / 2 - (b.size * CAP + (b.lines.length - 1) * b.size * 1.02), RED, 'left', 1.02);
  c.restore();
  ground(c, W, H + 50, 2);
  foot(p, INK, 1822);
}
// A square picture printed on cloth.
function square(c: Ctx2, img: HTMLCanvasElement, x: number, y: number, s: number) {
  c.save();
  c.beginPath();
  c.roundRect(x, y, s, s, 10);
  c.clip();
  c.drawImage(img, x, y, s, s);
  c.restore();
}

// ---------- fireworks: one for every month, as wide as the month was loud ----------
function drawSky(p: Page) {
  const { c, wide, W, r } = p;
  sky(p, INK, 0.5, 0.25, 0.35);
  const months = r.months.some((v) => v > 0) ? r.months : r.monthLikes;
  // the bookmark reaches only the last weeks of a busy account: there the days of the week burst instead
  const busy = (of: number[]) => of.filter((v) => v > 0).length;
  const week = busy(months) < 4 && busy(r.weekdays) > busy(months);
  const by = week ? r.weekdays : months;
  const rows = week ? (wide ? [4, 3] : [2, 3, 2]) : wide ? [6, 6] : [3, 3, 3, 3];
  const most = week ? (wide ? 196 : 262) : wide ? 176 : 226;
  const max = Math.max(1, ...by);
  const best = by.indexOf(max);
  const rnd = seeded(r.user.handle.toLowerCase() + 'sky');

  const top = wide ? 0 : 74;
  const cw = (W - (wide ? 40 : 20)) / Math.max(...rows);
  const rh = (wide ? 428 : 928) / rows.length;
  const spots = rows
    .flatMap((m, row) => Array.from({ length: m }, (_, i) => ({ row, at: i - (m - 1) / 2 })))
    .map(({ row, at }, m) => ({ m, v: by[m], x: W / 2 + at * cw + (rnd() - 0.5) * cw * 0.12, y: top + (row + 0.5) * rh + (rnd() - 0.5) * rh * 0.1, R: 0 }));
  for (const s of spots) s.R = s.v ? most * (0.36 + 0.64 * Math.sqrt(s.v / max)) : 0;
  // the loudest one last, over its neighbours
  for (const s of [...spots].sort((a, b) => a.R - b.R)) {
    if (s.v) {
      const n = Math.round(30 + 50 * (s.v / max));
      const turn = rnd() * 6.28;
      const rays = Array.from({ length: n }, (_, i) => ({ a: turn + (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.1, len: 0.66 + 0.34 * rnd(), hot: s.m === best }));
      firework(c, s.x, s.y, s.R, rays, 1, STILL + s.m, 1);
    }
  }
  // each has its name where it burst
  for (const s of spots) {
    const best0 = s.m === best;
    const g = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, 62);
    g.addColorStop(0, best0 ? 'rgba(90, 14, 4, 0.8)' : 'rgba(30, 9, 6, 0.8)');
    g.addColorStop(1, 'rgba(20, 6, 4, 0)');
    c.fillStyle = g;
    c.fillRect(s.x - 62, s.y - 62, 124, 124);
    text(c, (week ? WEEKDAYS : MONTHS)[s.m].slice(0, 3), s.x, s.y + 13, { size: 36, weight: 800, color: fade(WHITE, s.v ? 1 : 0.36), align: 'center', track: 0 });
  }
  slope(p, wide ? 452 : 990);
  print(p, wide ? 612 : 1136);
}

// ---------- the care label: the account, what it is made of and how to handle it ----------
function drawLabel(p: Page) {
  const { c, wide, W, H, r, title } = p;
  const cols = wide ? 100 : 60;
  const cw = W / cols;
  const ch = cw * 0.8;
  const cloth = knit(`labelback|${wide}`, cols, Math.ceil(H / ch), cw, ch, (x, y): Yarn => {
    const v = y % 22;
    if (v === 0 || v === 12) return 'k';
    if (v > 1 && v < 11) return flake9((x + (Math.floor(y / 22) % 2) * 6 + 1) % 12, v - 2) ? 'w' : 'r';
    return v > 12 && (x + v * 3) % 6 === 0 ? 'w' : 'r';
  });
  c.drawImage(cloth, 0, 0);
  const m = metaOf('label');
  const st = stats(r);
  const total = r.posts || 1;
  const parts = r.recent
    ? []
    : ([['replies', r.replies, 'Keep away from open threads'], ['originals', r.originals, 'Talks to itself when left alone'], ['quotes', r.quotes, 'Contains traces of other people']] as [string, number, string][])
        .map(([n, v, how]) => ({ n, how, v: Math.round((v / total) * 100) })).sort((a, b) => b.v - a.v);
  if (parts.length) parts[0].v = 100 - parts[1].v - parts[2].v;
  const made = parts.filter((q) => q.v > 0).map((q): [string, string] => [q.v + '%', q.n]);
  const how = [parts[0]?.how ?? 'Keep away from open threads', 'Do not argue above 30°'];
  const rule = (x: number, y: number, w: number) => rect(c, x, y, w, 4, INK);
  c.save();
  if (wide) {
    const s = 1.16;
    c.translate(W / 2, H / 2);
    c.save();
    c.rotate(Math.PI / 2);
    put(c, 'label', 0, 0, { s, shadow: 0.55 });
    c.restore();
    const lw = m.h * s;
    const lh = m.w * s;
    const x = -lw / 2 + 84;
    const w = lw - 168;
    const x2 = x + 560;
    const w2 = w - 560;
    const top = -lh / 2 + 76;
    const fy = lh / 2 - 50;
    // on the left the account and how to handle it
    text(c, `@${r.user.handle}, ${r.year} on X`, x, top + 30, { size: 40, weight: 700, color: fade(INK, 0.62), maxW: 500 });
    const b = big(c, '100% ' + title, 510, 330, 4, 150);
    const y = drawBig(c, b, x, top + 74, RED);
    const cy = Math.max(y + 52, fy - 268);
    care(c, x, cy, 66, 40);
    how.forEach((ln, i) => text(c, ln, x, cy + 66 + 52 + i * 44, { size: 33, weight: 600, color: fade(INK, 0.85), maxW: 510 }));
    // on the right what it is made of
    let ry = top;
    made.forEach(([v, l], i) => {
      const size = i ? 104 : 150;
      ry += size * CAP + (i ? 30 : 0);
      const o = { size, weight: 900 };
      text(c, v, x2 - size * 0.03, ry, { ...o, color: INK });
      const nw = widthOf(c, v, o) + 18;
      text(c, l, x2 + nw, ry, { size: i ? 60 : 72, weight: 800, color: INK, maxW: w2 - nw });
    });
    if (made.length) {
      ry += 40;
      rule(x2, ry, w2);
      ry += 38;
      grid(c, st, x2, ry, w2, 3, 66, 30, INK, '', 28);
    } else grid(c, st, x2, ry, w2, 2, 116, 48, INK, '', 38);
    rule(x, fy - 62, w);
    text(c, 'postmortem', x, fy, { size: 36, weight: 800, color: INK });
    if (r.demo) text(c, 'demo data', 0, fy, { size: 28, weight: 600, color: fade(INK, 0.6), align: 'center' });
    text(c, p.cfg.host || `by @${p.cfg.promo}`, x + w, fy, { size: 30, weight: 600, color: fade(INK, 0.7), align: 'right' });
    return void c.restore();
  }
  const s = 1.38;
  c.translate(W / 2, 74 + (m.h * s) / 2);
  c.rotate(-0.008);
  put(c, 'label', 0, 0, { s, shadow: 0.55 });
  const lw = m.w * s;
  const x = -lw / 2 + 76;
  const w = lw - 152;
  let y = (-m.h * s) / 2 + 138;
  text(c, `@${r.user.handle}, ${r.year} on X`, x, y, { size: 46, weight: 700, color: fade(INK, 0.62), maxW: w });
  y += 48;
  const b = big(c, '100% ' + title, w, 330, 3, 168);
  y = drawBig(c, b, x, y, RED) + 50;
  rule(x, y, w);
  y += 46;
  if (made.length) y += grid(c, made, x, y, w, 3, 122, 0, INK, '', 44) + 46;
  y += grid(c, st, x, y, w, 3, 92, 36, INK, '', 36) + 46;
  rule(x, y, w);
  care(c, x, y + 44, 92, (w - 460) / 4);
  how.forEach((ln, i) => text(c, ln, x, y + 44 + 92 + 66 + i * 54, { size: 40, weight: 600, color: fade(INK, 0.85), maxW: w }));
  c.restore();
  ground(c, W, H + 50, 2);
  foot(p, INK, 1822);
}

// ---------- the inner circle: everyone on their own ornament ----------
function drawCircle(p: Page) {
  const { c, wide, W, H, r } = p;
  sky(p, SNOW, 0.5, 0.4);
  const ppl = r.people.slice(0, 11);
  const wire = '#26262A';
  const n = ppl.length;
  const hang = (i: number, x: number, y1: number, R: number, ts: number, slot: number) => {
    const q = ppl[i];
    const cy = y1 + 24 + hookOf(R);
    ornament(c, x, cy, R, { face: p.who(q.handle), tone: i === 0 ? 'red' : i % 3 === 1 ? 'black' : 'silver', from: y1, string: wire, swing: Math.sin(i * 2.1) * 0.02, shadow: 0.22 });
    // a long name at the end of a row leans in from the edge of the picture
    const o = { size: ts, weight: 700, maxW: Math.min(R * 2.3, slot - (wide ? 18 : 40)) };
    const reach = (wide ? 22 : 36) + Math.min(o.maxW, widthOf(c, '@' + q.handle, o)) / 2;
    const tx = Math.max(reach, Math.min(W - reach, x));
    text(c, '@' + q.handle, tx, cy + R + ts * 1.3, { ...o, color: i === 0 ? RED : INK, align: 'center' });
    text(c, times(q.count), tx, cy + R + ts * 2.3, { size: ts * 0.86, weight: 600, color: fade(INK, 0.62), align: 'center', track: 0 });
  };
  const string = (x0: number, x1: number, y: number, sag: number) => {
    c.strokeStyle = wire;
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(x0, y);
    c.quadraticCurveTo((x0 + x1) / 2, y + sag * 2, x1, y);
    c.stroke();
    return (x: number) => {
      const u = (x - x0) / (x1 - x0);
      return y + sag * 4 * u * (1 - u);
    };
  };
  if (wide) {
    const R = 196;
    ornament(c, 312, 76 + hookOf(R), R, { face: p.face(), from: 0, string: wire, shadow: 0.3 });
    const hy = 76 + hookOf(R) + R + 40;
    drawBig(c, big(c, 'My inner circle', 460, 210, 2, 116), 312, hy, INK, 'center');
    const rows = [Math.floor(n / 2), Math.ceil(n / 2)];
    let q = 0;
    rows.forEach((m, k) => {
      const y = k ? 404 : 34;
      const x0 = 640;
      const at = string(x0 - 20, W + 20, y, 26);
      const slot = (W - x0 - 10) / m;
      const rad = Math.min(slot * 0.42, 102);
      const ts = rowSize(c, ppl.slice(q, q + m).map((p) => '@' + p.handle), 27, Math.min(rad * 2.3, slot - 18));
      for (let i = 0; i < m; i++) {
        const x = x0 + (i + 0.5) * slot;
        hang(q + i, x, at(x), rad, ts, slot);
      }
      q += m;
    });
    ground(c, W, H + 122, 3, 0.62);
    return foot(p, INK);
  }
  const plan = ({ 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [3, 4], 8: [4, 4], 9: [3, 3, 3], 10: [3, 4, 3], 11: [3, 4, 4] } as Record<number, number[]>)[n] ?? [n];
  const R = plan.length > 2 ? 146 : 190;
  ornament(c, W / 2, 70 + hookOf(R), R, { face: p.face(), from: 0, string: wire, shadow: 0.3 });
  let y = 70 + hookOf(R) + R + 40;
  y = drawBig(c, big(c, 'My inner circle', W - 128, 110, 1, 138), W / 2, y, INK, 'center') + 44;
  const sag = 24;
  const rad = plan.map((m) => Math.min(178, (W / m) * 0.45));
  const ts = plan.map((m) => (m > 3 ? 34 : 40));
  const need = (f: number) => plan.map((_, k) => 24 + sag + rad[k] * f * 2.4 + ts[k] * 2.5);
  let f = 1;
  while (f > 0.5 && need(f).reduce((a, v) => a + v, 0) > 1690 - y) f -= 0.02;
  const hs = need(f);
  const air = Math.max(0, 1690 - y - hs.reduce((a, v) => a + v, 0)) / plan.length;
  let q = 0;
  plan.forEach((m, k) => {
    const at = string(-20, W + 20, y, sag);
    const slot = W / m;
    const size = rowSize(c, ppl.slice(q, q + m).map((p) => '@' + p.handle), ts[k], Math.min(rad[k] * f * 2.3, slot - 40));
    for (let i = 0; i < m; i++) hang(q + i, (i + 0.5) * slot, at((i + 0.5) * slot), rad[k] * f, size, slot);
    q += m;
    y += hs[k] + air;
  });
  ground(c, W, H + 50, 3);
  foot(p, INK, 1822);
}

export function drawFinale(c: Ctx2, kind: FinaleKind, wide: boolean, r: Recap, cfg: SiteConfig, portrait: Portrait, who?: Who) {
  const { w: W, h: H } = sizeOf(wide);
  const letters = new Map<string, HTMLCanvasElement>();
  const letter = (h: string) => {
    let q = letters.get(h);
    if (!q) letters.set(h, (q = makePortrait(null, h[0] || '?', 200)()));
    return q;
  };
  aroundWords(c, (on) => {
    const p: Page = { c: on, wide, W, H, r, cfg, face: portrait, who: who ?? letter, title: titleOf(r) };
    on.save();
    if (kind === 'globe') drawGlobe(p);
    else if (kind === 'sweater') drawSweater(p);
    else if (kind === 'sky') drawSky(p);
    else if (kind === 'label') drawLabel(p);
    else if (kind === 'circle' && r.people.length >= 4) drawCircle(p);
    else drawBalloons(p);
    on.restore();
  });
}

