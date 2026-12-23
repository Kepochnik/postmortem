// Still images made for posting: the report in six styles the person picks from, and the battle
// poster, each in a tall (1080x1920) and a wide (1600x900, the X timeline shape) version.
import type { BattleRound, Fighter, Recap, SiteConfig } from '../../shared/types.ts';
import { MONTHS, dayToDate, hourLabel, num } from '../../shared/stats.ts';
import { peakDay, topDays } from '../../shared/analytics.ts';
import { DAY, plural, readRange } from './cards.ts';
import { type Ctx2, INK, RED, WHITE, brand, circleOf, clamp, disc, fade, fitSize, makePortrait, para, rect, rr, say, snowSay, text, widthOf } from './kit.ts';
import { STILL, WINTER, capCircle, capOval, capRect, drift, flakes, hashOf } from './snow.ts';

export type FinaleKind = 'card' | 'story' | 'city' | 'ring' | 'cover' | 'circle';
export const FINALES: { kind: FinaleKind; name: string }[] = [
  { kind: 'card', name: 'Card' },
  { kind: 'story', name: 'Story' },
  { kind: 'city', name: 'City' },
  { kind: 'ring', name: 'Ring' },
  { kind: 'cover', name: 'Cover' },
  { kind: 'circle', name: 'Circle' },
];
export const sizeOf = (wide: boolean) => (wide ? { w: 1600, h: 900 } : { w: 1080, h: 1920 });

type Portrait = () => HTMLCanvasElement;
const label = (c: Ctx2, s: string, x: number, y: number, color: string, size = 30, align: CanvasTextAlign = 'left') =>
  text(c, s, x, y, { size, weight: 600, color: fade(color, 0.62), align });
// A small heading in spaced capitals.
const caps = (c: Ctx2, s: string, x: number, y: number, size: number, color = WHITE, align: CanvasTextAlign = 'left') =>
  text(c, s.toUpperCase(), x, y, { size, weight: 700, color: fade(color, 0.58), align, track: size * 0.14 });

function face(c: Ctx2, p: Portrait, cx: number, cy: number, r: number, ring: string) {
  disc(c, cx, cy, r + Math.max(6, r * 0.06), ring);
  c.save();
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.clip();
  c.drawImage(p(), cx - r, cy - r, r * 2, r * 2);
  c.restore();
  capCircle(c, cx, cy, r + Math.max(6, r * 0.06), 5);
}

const titleOf = (r: Recap) => r.ai?.nickname || r.archetype.name;

// Breaks a title into at most `max` lines and returns the size at which all of them fit.
function titleLines(c: Ctx2, s: string, maxW: number, maxH: number, max = 3, cap = 300) {
  const words = s.split(/\s+/);
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (words.length > 3 && last && (last + ' ' + w).length <= 10) lines[lines.length - 1] = last + ' ' + w;
    else lines.push(w);
  }
  while (lines.length > max) lines.splice(lines.length - 2, 2, lines[lines.length - 2] + ' ' + lines[lines.length - 1]);
  const size = Math.floor(Math.min(cap, maxH / lines.length / 0.94, ...lines.map((ln) => fitSize(c, ln, maxW, { size: cap, weight: 900 }))));
  return { lines, size };
}

const postsOf = (r: Recap) => r.posts.toLocaleString('en-US') + (r.partial ? '+' : '');
const perPost = (n: number, r: Recap) => num(Math.round(n / Math.max(1, r.posts)));
// From X Analytics files alone the hours come from the last weeks only, so the pictures give the year's
// follower change in their place: the follows less the unfollows, with its sign.
const netFollows = (r: Recap) => {
  const n = r.analytics ? r.analytics.follows - r.analytics.unfollows : 0;
  return (n > 0 ? '+' : n < 0 ? '−' : '') + num(Math.abs(n));
};

// ---------- the kit: light, glass, plashki, small icons and the label with the diagnosis ----------

// An opaque mix of two colours, for faces that have to hide what stands behind them.
function mix(a: string, b: string, t: number) {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const p = rgb(a);
  const q = rgb(b);
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// Red light from behind, so the black has depth.
function glow(c: Ctx2, cx: number, cy: number, rad: number, a: number) {
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, rad);
  g.addColorStop(0, fade(RED, a));
  g.addColorStop(0.45, fade(RED, a * 0.35));
  g.addColorStop(1, fade(RED, 0));
  c.fillStyle = g;
  c.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
}

function poly(c: Ctx2, pts: number[][], color: string) {
  c.beginPath();
  pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

// Small icons on a 24-unit grid, drawn in lines like X's own.
type Glyph = 'views' | 'like' | 'repost' | 'reply' | 'post' | 'clock' | 'flame' | 'calendar' | 'person' | 'pulse';
function glyph(c: Ctx2, g: Glyph, x: number, y: number, s: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(s / 24, s / 24);
  c.strokeStyle = color;
  c.lineWidth = 2.4;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.beginPath();
  if (g === 'views') {
    for (const [bx, top] of [[4.5, 11], [9.5, 3.5], [14.5, 13.5], [19.5, 8]]) {
      c.moveTo(bx, 20.5);
      c.lineTo(bx, top);
    }
  } else if (g === 'like') {
    c.moveTo(12, 20.4);
    c.bezierCurveTo(5.2, 15.6, 2, 12.4, 2, 8.6);
    c.bezierCurveTo(2, 5.6, 4.3, 3.4, 7.1, 3.4);
    c.bezierCurveTo(9.1, 3.4, 10.9, 4.5, 12, 6.3);
    c.bezierCurveTo(13.1, 4.5, 14.9, 3.4, 16.9, 3.4);
    c.bezierCurveTo(19.7, 3.4, 22, 5.6, 22, 8.6);
    c.bezierCurveTo(22, 12.4, 18.8, 15.6, 12, 20.4);
    c.closePath();
  } else if (g === 'repost') {
    c.moveTo(1.8, 7.8);
    c.lineTo(5, 4.6);
    c.lineTo(8.2, 7.8);
    c.moveTo(5, 4.8);
    c.lineTo(5, 15.5);
    c.arcTo(5, 18.5, 8, 18.5, 3);
    c.lineTo(13, 18.5);
    c.moveTo(11, 5.5);
    c.lineTo(16, 5.5);
    c.arcTo(19, 5.5, 19, 8.5, 3);
    c.lineTo(19, 19.2);
    c.moveTo(15.8, 16.2);
    c.lineTo(19, 19.4);
    c.lineTo(22.2, 16.2);
  } else if (g === 'reply') {
    c.moveTo(9.25, 17.5);
    c.lineTo(8.4, 21.4);
    c.lineTo(13.8, 17.5);
    c.arcTo(22, 17.5, 22, 10.25, 7.25);
    c.arcTo(22, 3, 14.75, 3, 7.25);
    c.arcTo(2, 3, 2, 10.25, 7.25);
    c.arcTo(2, 17.5, 9.25, 17.5, 7.25);
    c.closePath();
  } else if (g === 'post') {
    c.moveTo(4, 20);
    c.lineTo(5.2, 15.2);
    c.lineTo(15.6, 4.8);
    c.lineTo(19.2, 8.4);
    c.lineTo(8.8, 18.8);
    c.closePath();
    c.moveTo(13.2, 7.2);
    c.lineTo(16.8, 10.8);
  } else if (g === 'clock') {
    c.arc(12, 12, 9.2, 0, Math.PI * 2);
    c.moveTo(12, 7);
    c.lineTo(12, 12);
    c.lineTo(15.4, 14);
  } else if (g === 'flame') {
    c.moveTo(12, 21.6);
    c.bezierCurveTo(7.6, 21.6, 5, 18.6, 5, 14.9);
    c.bezierCurveTo(5, 10.8, 8.6, 8.9, 9.2, 3.6);
    c.bezierCurveTo(12.8, 5.8, 14.6, 8.6, 14, 12.2);
    c.bezierCurveTo(15.4, 11.6, 16.3, 10.2, 16.5, 8.6);
    c.bezierCurveTo(18.2, 10.4, 19, 12.6, 19, 14.9);
    c.bezierCurveTo(19, 18.6, 16.4, 21.6, 12, 21.6);
    c.closePath();
  } else if (g === 'calendar') {
    c.roundRect(3, 5, 18, 16, 3);
    c.moveTo(3, 10);
    c.lineTo(21, 10);
    c.moveTo(8, 3);
    c.lineTo(8, 7);
    c.moveTo(16, 3);
    c.lineTo(16, 7);
  } else if (g === 'person') {
    c.arc(12, 8, 4, 0, Math.PI * 2);
    c.moveTo(4.5, 20.5);
    c.bezierCurveTo(5.6, 16.6, 8.5, 14.6, 12, 14.6);
    c.bezierCurveTo(15.5, 14.6, 18.4, 16.6, 19.5, 20.5);
  } else {
    c.moveTo(1.5, 13);
    c.lineTo(6.5, 13);
    c.lineTo(9, 7.5);
    c.lineTo(12.5, 19);
    c.lineTo(15.5, 3.5);
    c.lineTo(17.8, 13);
    c.lineTo(22.5, 13);
  }
  c.stroke();
  c.restore();
}

// A plashka: an icon and a few words on a rounded bar, the strong words heavier.
type Tone = 'red' | 'white' | 'ink' | 'glass';
const TONE: Record<Tone, { bg: string; fg: string; edge?: string }> = {
  red: { bg: RED, fg: INK },
  white: { bg: WHITE, fg: INK },
  ink: { bg: INK, fg: WHITE },
  glass: { bg: fade(WHITE, 0.1), fg: WHITE, edge: fade(WHITE, 0.18) },
};
type Bit = [string, boolean?];
interface Pill {
  tone: Tone;
  icon?: Glyph;
  caps?: boolean;
  lift?: boolean; // a soft shadow under it, for one laid over a picture
}
const bitOpt = (h: number, strong: boolean | undefined, o: Pill) => {
  const size = h * (o.caps ? 0.36 : 0.42);
  return { size, weight: strong ? (o.caps ? 800 : 900) : 600, track: o.caps ? size * 0.1 : -0.01 * size };
};
const bitsOf = (b: Bit[] | string): Bit[] => (typeof b === 'string' ? [[b, true]] : b);
function pillWidth(c: Ctx2, bits: Bit[] | string, h: number, o: Pill) {
  let w = h * 0.84 + (o.icon ? h * 0.66 : 0);
  for (const [s, strong] of bitsOf(bits)) w += widthOf(c, o.caps ? s.toUpperCase() : s, bitOpt(h, strong, o));
  return w;
}
function pill(c: Ctx2, bits: Bit[] | string, x: number, y: number, h: number, o: Pill, align: 'left' | 'right' | 'center' = 'left') {
  const w = pillWidth(c, bits, h, o);
  const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  const t = TONE[o.tone];
  c.save();
  if (o.lift) {
    c.shadowColor = 'rgba(0,0,0,0.32)';
    c.shadowBlur = h * 0.5;
    c.shadowOffsetY = h * 0.14;
  }
  rr(c, x0, y, w, h, h / 2, t.bg);
  c.restore();
  if (t.edge) rr(c, x0 + 1, y + 1, w - 2, h - 2, h / 2 - 1, t.edge, 2);
  let tx = x0 + h * 0.42;
  if (o.icon) {
    glyph(c, o.icon, tx, y + h * 0.25, h * 0.5, t.fg);
    tx += h * 0.66;
  }
  for (const [s, strong] of bitsOf(bits)) {
    const str = o.caps ? s.toUpperCase() : s;
    const bo = bitOpt(h, strong, o);
    text(c, str, tx, y + h / 2 + bo.size * 0.36, { ...bo, color: strong ? t.fg : fade(t.fg, 0.72) });
    tx += widthOf(c, str, bo);
  }
  if (h >= 40) capRect(c, x0, y, w, h, h / 2, hashOf(bitsOf(bits).map((b) => b[0]).join('')) % 1000);
  return w;
}

// Plashki in one row, as many as fit the width, from the left or around the middle.
interface Fact {
  bits: Bit[];
  icon: Glyph;
}
function pillRow(c: Ctx2, list: Fact[], x: number, y: number, h: number, w: number, gap: number, tone: Tone, center = false) {
  const fit: Fact[] = [];
  let used = -gap;
  for (const f of list) {
    const pw = pillWidth(c, f.bits, h, { tone, icon: f.icon });
    if (used + gap + pw > w) continue;
    fit.push(f);
    used += gap + pw;
  }
  let px = center ? x + (w - used) / 2 : x;
  for (const f of fit) px += pill(c, f.bits, px, y, h, { tone, icon: f.icon }) + gap;
}

// A plashka set at an angle with a shadow under it, as if laid on the picture.
function tilted(c: Ctx2, bits: Bit[], o: Pill, cx: number, cy: number, h: number, deg: number) {
  const w = pillWidth(c, bits, h, o);
  c.save();
  c.translate(cx, cy);
  c.rotate((deg * Math.PI) / 180);
  pill(c, bits, -w / 2, -h / 2, h, { ...o, lift: true });
  c.restore();
}

// The diagnosis on a red bar in capitals, set a little crooked, like a label put on the file.
function tag(c: Ctx2, s: string, x: number, cy: number, maxW: number, cap: number, o: { align?: 'left' | 'right' | 'center'; tilt?: number; bg?: string; fg?: string } = {}) {
  const t = s.toUpperCase();
  const size = Math.min(cap, fitSize(c, t, maxW - cap * 0.9, { size: cap, weight: 900 }));
  const w = widthOf(c, t, { size, weight: 900 }) + size * 0.84;
  const h = size * 1.16;
  const cx = o.align === 'center' ? x : o.align === 'right' ? x - w / 2 : x + w / 2;
  c.save();
  c.translate(cx, cy);
  c.rotate(o.tilt ?? -0.03);
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.4)';
  c.shadowBlur = size * 0.5;
  c.shadowOffsetY = size * 0.14;
  rr(c, -w / 2, -h / 2, w, h, size * 0.14, o.bg ?? RED);
  c.restore();
  text(c, t, -w / 2 + size * 0.42, size * 0.36, { size, weight: 900, color: o.fg ?? INK });
  capRect(c, -w / 2, -h / 2, w, h, size * 0.14, 11);
  c.restore();
  return w;
}

// Who: the picture in a red ring, the name, then the handle and the year.
function ident(c: Ctx2, p: Portrait, r: Recap, x: number, cy: number, rad: number, size: number, bg: string, maxW: number, fg = WHITE) {
  disc(c, x + rad, cy, rad * 1.1, RED);
  disc(c, x + rad, cy, rad * 1.045, bg);
  c.save();
  c.beginPath();
  c.arc(x + rad, cy, rad, 0, Math.PI * 2);
  c.clip();
  c.drawImage(p(), x, cy - rad, rad * 2, rad * 2);
  c.restore();
  capCircle(c, x + rad, cy, rad * 1.1, 12);
  const tx = x + rad * 2.5;
  text(c, r.user.name.slice(0, 24), tx, cy - size * 0.1, { size, weight: 900, color: fg, maxW: maxW - (tx - x) });
  text(c, `@${r.user.handle} · ${r.year} on X`, tx, cy + size * 0.68, { size: size * 0.5, weight: 600, color: fade(fg, 0.6), maxW: maxW - (tx - x) });
}

// The four readings, the reach first: views when the source had them, likes when it did not.
interface Reading {
  name: string;
  icon: Glyph;
  value: string;
  unit: string;
  sub: string;
}
function readings(r: Recap): Reading[] {
  const perDay = Math.round(r.posts / Math.max(1, r.span));
  return [
    r.views > 0
      ? { name: 'Reach', icon: 'views', value: num(r.views), unit: 'views', sub: r.reachTyped ? 'from X Analytics' : `${num(r.medianViews)} on a usual post` }
      : { name: 'Likes', icon: 'like', value: num(r.likes), unit: 'likes', sub: `${perPost(r.likes, r)} a post on average` },
    { name: 'Posts', icon: 'post', value: postsOf(r), unit: '', sub: `${num(perDay)} a day` },
    r.views > 0
      ? { name: 'Likes', icon: 'like', value: num(r.likes), unit: '', sub: r.recent ? `${num(Math.round(r.likes / Math.max(1, r.span)))} a day` : `${perPost(r.likes, r)} a post` }
      : r.user.followers > 0
        ? { name: 'Followers', icon: 'person', value: num(r.user.followers), unit: '', sub: `following ${num(r.user.following)}` }
        : { name: 'Reposts', icon: 'repost', value: num(r.reposts), unit: '', sub: `${perPost(r.reposts, r)} a post` },
    { name: 'Streak', icon: 'flame', value: num(r.streak), unit: r.streak === 1 ? 'day' : 'days', sub: 'in a row' },
  ];
}

// ---------- the terrain of the year: a map's contour lines, its hills made of the months ----------

// A small random that always gives the same person the same map.
function seeded(s: string) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

// A height field with a peak in the middle (where the face goes) and a ring of hills around it,
// January at the top and the rest clockwise, each as high as its month was busy (its week, when
// under two months were read), with a few low rises between them so it reads as land. top: the
// highest hill, for its label.
function terrain(r: Recap) {
  const [from, to] = readRange(r);
  const rnd = seeded(r.user.handle.toLowerCase() + r.year);
  let vals: number[] = r.months;
  let names = MONTHS.map((m) => m.slice(0, 3));
  if (to - from < 60) {
    vals = [];
    names = [];
    for (let d = from; d <= to; d += 7) {
      let v = 0;
      for (let k = d; k <= Math.min(d + 6, to); k++) v += r.days[k] ?? 0;
      vals.push(v);
      const a = dayToDate(r.year, d);
      const b = dayToDate(r.year, Math.min(d + 6, to));
      names.push(a === b ? a : a.slice(0, 3) === b.slice(0, 3) ? `${a}–${b.slice(4)}` : `${a}–${b}`);
    }
  }
  const max = Math.max(1, ...vals);
  const n = Math.max(4, vals.length);
  // the ring is turned so the highest hill stands up and to the right, where its label has room
  const best = vals.reduce((b, v, i) => (v > vals[b] ? i : b), 0);
  const turn = (-40 * Math.PI) / 180 - ((best + 0.5) / n) * Math.PI * 2;
  const hills = vals.map((v, i) => {
    const a = turn + ((i + 0.5) / n) * Math.PI * 2 + (i === best ? 0 : (rnd() - 0.5) * 0.3);
    const d = i === best ? 0.34 : 0.34 + (rnd() - 0.5) * 0.07;
    return { u: Math.cos(a) * d, v: Math.sin(a) * d, h: v ? 0.32 + 0.68 * Math.sqrt(v / max) : 0.04, w: 0.011 + rnd() * 0.008 };
  });
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 0.2 + rnd() * 0.5;
    hills.push({ u: Math.cos(a) * d, v: Math.sin(a) * d, h: 0.08 + rnd() * 0.16, w: 0.005 + rnd() * 0.009 });
  }
  // the ground is pushed about a little, so the lines wander the way real ones do
  const ph = [0, 1, 2, 3].map(() => rnd() * Math.PI * 2);
  const f = (u0: number, v0: number) => {
    const u = u0 + 0.022 * Math.sin(9 * v0 + ph[0]) + 0.012 * Math.sin(19 * v0 + ph[1]);
    const v = v0 + 0.022 * Math.sin(8 * u0 + ph[2]) + 0.012 * Math.sin(17 * u0 + ph[3]);
    let z = 0.95 * Math.exp(-(u * u + v * v) / 0.045);
    for (const p of hills) {
      const dx = u - p.u;
      const dy = v - p.v;
      z += p.h * Math.exp(-(dx * dx + dy * dy) / p.w);
    }
    return z;
  };
  const top = vals[best] > 0 ? { u: hills[best].u, v: hills[best].v, name: names[best], n: vals[best] } : null;
  return { f, top };
}

// The lines of equal height of f across a box, as on a map (marching squares). f gets the point in
// units of `scale` from (cx, cy).
function contours(
  c: Ctx2, f: (u: number, v: number) => number, box: { x: number; y: number; w: number; h: number },
  o: { cell: number; levels: number; cx: number; cy: number; scale: number; style: (k: number) => [string, number] },
) {
  const { x, y, w, h } = box;
  const nx = Math.max(2, Math.round(w / o.cell));
  const ny = Math.max(2, Math.round(h / o.cell));
  const cw = w / nx;
  const ch = h / ny;
  const g = new Float32Array((nx + 1) * (ny + 1));
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const v = f((x + i * cw - o.cx) / o.scale, (y + j * ch - o.cy) / o.scale);
      g[j * (nx + 1) + i] = v;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  c.save();
  c.lineCap = 'round';
  for (let k = 1; k <= o.levels; k++) {
    const t = lo + ((hi - lo) * k) / (o.levels + 1);
    c.beginPath();
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = g[j * (nx + 1) + i];
        const b = g[j * (nx + 1) + i + 1];
        const d = g[(j + 1) * (nx + 1) + i];
        const e = g[(j + 1) * (nx + 1) + i + 1];
        const idx = (a > t ? 8 : 0) | (b > t ? 4 : 0) | (e > t ? 2 : 0) | (d > t ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        const x0 = x + i * cw;
        const y0 = y + j * ch;
        const T = (): [number, number] => [x0 + (cw * (t - a)) / (b - a), y0];
        const R = (): [number, number] => [x0 + cw, y0 + (ch * (t - b)) / (e - b)];
        const B = (): [number, number] => [x0 + (cw * (t - d)) / (e - d), y0 + ch];
        const L = (): [number, number] => [x0, y0 + (ch * (t - a)) / (d - a)];
        const seg = (p: [number, number], q: [number, number]) => {
          c.moveTo(p[0], p[1]);
          c.lineTo(q[0], q[1]);
        };
        if (idx === 1 || idx === 14) seg(L(), B());
        else if (idx === 2 || idx === 13) seg(B(), R());
        else if (idx === 3 || idx === 12) seg(L(), R());
        else if (idx === 4 || idx === 11) seg(T(), R());
        else if (idx === 6 || idx === 9) seg(T(), B());
        else if (idx === 7 || idx === 8) seg(L(), T());
        else if (idx === 5) {
          seg(L(), T());
          seg(B(), R());
        } else {
          seg(T(), R());
          seg(L(), B());
        }
      }
    const [color, width] = o.style(k);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  c.restore();
}

// A foil edge: white and silver with a blush of red, the light going round it.
function foil(c: Ctx2, x: number, y: number, w: number, h: number) {
  const g =
    typeof (c as CanvasRenderingContext2D).createConicGradient === 'function'
      ? c.createConicGradient(-0.9, x + w / 2, y + h / 2)
      : c.createLinearGradient(x, y, x + w, y + h);
  const stops: [number, string][] = [
    [0, WHITE], [0.08, mix(WHITE, INK, 0.5)], [0.17, mix(WHITE, RED, 0.45)], [0.26, WHITE],
    [0.37, mix(WHITE, INK, 0.45)], [0.49, WHITE], [0.6, mix(WHITE, RED, 0.5)], [0.7, mix(WHITE, INK, 0.52)],
    [0.81, WHITE], [0.91, mix(WHITE, RED, 0.38)], [1, WHITE],
  ];
  for (const [t, col] of stops) g.addColorStop(t, col);
  return g;
}

// A heading in capitals inside an outlined oval.
function oval(c: Ctx2, s: string, x: number, cy: number, size: number, color: string, align: 'left' | 'center' | 'right' = 'left') {
  const t = s.toUpperCase();
  const o = { size, weight: 900, track: size * 0.05 };
  const w = widthOf(c, t, o) + size * 1.4;
  const h = size * 1.6;
  const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  c.save();
  c.beginPath();
  c.ellipse(x0 + w / 2, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
  c.strokeStyle = color;
  c.lineWidth = Math.max(2, size * 0.075);
  c.stroke();
  c.restore();
  text(c, t, x0 + w / 2, cy + size * 0.36, { ...o, color, align: 'center' });
  capOval(c, x0 + w / 2, cy, w / 2 + size * 0.04, h / 2 + size * 0.04, 13);
  return w;
}

// ---------- card: the year as a collectible card ----------

// The six numbers on the card, the reach first: views when the source had them, likes when it did not.
function cardStats(r: Recap): [string, string, string][] {
  const [hr, ap] = hourLabel(r.peakHour).split(' ');
  return [
    r.views > 0 ? ['Reach', num(r.views), ''] : ['Likes', num(r.likes), ''],
    ['Posts', postsOf(r), ''],
    r.views > 0 ? ['Likes', num(r.likes), ''] : ['Reposts', num(r.reposts), ''],
    ['Streak', num(r.streak), r.streak === 1 ? 'day' : 'days'],
    r.recent ? ['Followers', netFollows(r), ''] : ['Peak hour', hr, ap],
    r.user.followers > 0 ? ['Followers', num(r.user.followers), ''] : ['Active', num(r.activeDays), r.activeDays === 1 ? 'day' : 'days'],
  ];
}

// Numbers in three columns at one size, a small label over each. y: the first labels' baseline.
// Returns the height from there down to the bottom of the last row; with draw false it only measures.
function grid(c: Ctx2, st: [string, string, string][], x: number, y: number, w: number, ls: number, vc: number, gap: number, draw = true) {
  const colW = w / 3;
  const vo = (s: number) => ({ size: s, weight: 900 });
  const uo = (s: number) => ({ size: Math.max(ls, s * 0.42), weight: 700 });
  const across = (v: string, u: string) => widthOf(c, v, vo(vc)) + (u ? vc * 0.12 + widthOf(c, u, uo(vc)) : 0);
  const vs = Math.min(vc, ...st.map(([, v, u]) => (vc * (colW - 40)) / across(v, u)));
  const rowH = ls * 0.6 + vs * 0.727;
  const pitch = rowH + gap + ls * 0.727;
  if (draw)
    st.forEach(([l, v, u], i) => {
      const cx = x + (i % 3) * colW;
      const cy = y + Math.floor(i / 3) * pitch;
      text(c, l.toUpperCase(), cx, cy, { size: ls, weight: 700, color: fade(WHITE, 0.55), track: ls * 0.12 });
      text(c, v, cx - vs * 0.03, cy + ls * 0.6, { ...vo(vs), color: WHITE, top: true });
      if (u) text(c, u, cx + widthOf(c, v, vo(vs)) + vs * 0.12, cy + ls * 0.6 + vs * 0.727, { ...uo(vs), color: fade(WHITE, 0.6) });
    });
  return (Math.ceil(st.length / 3) - 1) * pitch + rowH;
}

// The people talked to most, with their faces, and the words used most: three of each, ranked, with
// their counts. A report from X Analytics files knows no people, so its best days by views stand in
// their place. y: the headings' baseline. Returns the height down to the last row (0 when there is
// nothing to list); with draw false it only measures.
function ranks(c: Ctx2, r: Recap, who: (h: string) => HTMLCanvasElement, x: number, y: number, w: number, ls: number, ts: number, rowH: number, draw = true) {
  const ppl = r.people.slice(0, 3);
  const days = ppl.length || !r.recent ? [] : topDays(r.dayViews, 3);
  const wds = r.wordsTop.slice(0, 3);
  const left = Math.max(ppl.length, days.length);
  const n = Math.max(left, wds.length);
  if (!n) return 0;
  const top = y + ls * 0.4 + 6;
  if (!draw) return top - y + n * rowH;
  const gap = 34;
  const pw = !left ? 0 : wds.length ? (w - gap) * 0.6 : w;
  const wx = left ? x + pw + gap : x;
  const ww = x + w - wx;
  const head = { size: ls, weight: 700, color: fade(WHITE, 0.55), track: ls * 0.12 };
  const rw = ts * 0.92;
  const cs = Math.max(ls, ts * 0.8);
  const co = { size: cs, weight: 600, color: fade(WHITE, 0.5), align: 'right' as const };
  const row = (i: number, rx: number, cy: number, s: string, sx: number, right: number, count: number) => {
    text(c, String(i + 1), rx, cy + ts * 0.36, { size: ts, weight: 900, color: RED });
    const cnt = num(count);
    text(c, s, sx, cy + ts * 0.36, { size: ts, weight: 800, color: WHITE, maxW: right - sx - widthOf(c, cnt, co) - 26 });
    text(c, cnt, right, cy + cs * 0.36, co);
  };
  if (ppl.length) {
    text(c, 'TALKED TO MOST', x, y, head);
    const fr = rowH * 0.36;
    ppl.forEach((pp, i) => {
      const cy = top + rowH * (i + 0.5);
      const fx = x + rw + fr;
      c.save();
      c.beginPath();
      c.arc(fx, cy, fr, 0, Math.PI * 2);
      c.clip();
      c.drawImage(who(pp.handle), fx - fr, cy - fr, fr * 2, fr * 2);
      c.restore();
      row(i, x, cy, '@' + pp.handle, fx + fr + 14, x + pw, pp.count);
    });
  }
  if (days.length) {
    text(c, 'BEST DAYS', x, y, head);
    days.forEach((d, i) => row(i, x, top + rowH * (i + 0.5), dayToDate(r.year, d.day), x + rw, x + pw, d.views));
  }
  if (wds.length) {
    const wh = !r.recent ? 'TOP WORDS' : widthOf(c, 'TOP WORDS LATELY', head) <= ww ? 'TOP WORDS LATELY' : 'WORDS LATELY';
    text(c, wh, wx, y, head);
    wds.forEach((wd, i) => row(i, wx, top + rowH * (i + 0.5), wd.word, wx + rw, wx + ww, wd.count));
  }
  return top - y + n * rowH;
}

// A foil edge, a red window with the land of the year (a hill a month, the busiest the highest and
// marked) and the face on its peak, the diagnosis on a label across the window, the name, six
// numbers, the people and the words, and a red strip down the side with the brand running up it.
// Drawn from (0, 0), w by h.
function cardFace(c: Ctx2, r: Recap, p: Portrait, who: (h: string) => HTMLCanvasElement, title: string, w: number, h: number, wide: boolean) {
  const R = wide ? 40 : 50;
  const e = wide ? 14 : 16;
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.6)';
  c.shadowBlur = 80;
  c.shadowOffsetY = 36;
  c.beginPath();
  c.roundRect(0, 0, w, h, R);
  c.fillStyle = foil(c, 0, 0, w, h);
  c.fill();
  c.restore();
  c.save();
  c.beginPath();
  c.roundRect(e, e, w - e * 2, h - e * 2, R - e);
  const body = c.createLinearGradient(0, 0, 0, h);
  body.addColorStop(0, mix(INK, WHITE, 0.12));
  body.addColorStop(1, mix(INK, WHITE, 0.035));
  c.fillStyle = body;
  c.fill();
  c.clip();

  // the strip
  const sw = wide ? 76 : 88;
  const sx = w - e - sw;
  rect(c, sx, 0, sw + e, h, RED);
  const bs = wide ? 34 : 40;
  c.save();
  c.translate(sx + sw / 2, h / 2);
  c.rotate(-Math.PI / 2);
  text(c, `POSTMORTEM · ${r.year} · ON X`, 0, bs * 0.36, { size: bs, weight: 900, color: INK, align: 'center', track: bs * 0.2 });
  c.restore();

  // the window
  const pad = wide ? 34 : 38;
  const ax = e + pad;
  const ay = e + pad;
  const aw = wide ? 520 : sx - pad - ax;
  const ah = wide ? h - ay * 2 : 580;
  const acx = ax + aw / 2;
  const acy = ay + ah / 2;
  const land = terrain(r);
  const scale = Math.max(aw, ah) * 1.1;
  c.save();
  c.beginPath();
  c.roundRect(ax, ay, aw, ah, 30);
  c.fillStyle = RED;
  c.fill();
  c.clip();
  contours(c, land.f, { x: ax, y: ay, w: aw, h: ah }, {
    cell: 5, levels: 22, cx: acx, cy: acy, scale,
    style: (k) => (k % 5 === 0 ? [mix(RED, WHITE, 0.5), 3.2] : [mix(RED, INK, 0.3), 2.2]),
  });
  c.restore();
  const fr = wide ? 156 : 172;
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.38)';
  c.shadowBlur = 44;
  c.shadowOffsetY = 16;
  disc(c, acx, acy, fr + 12, WHITE);
  c.restore();
  c.save();
  c.beginPath();
  c.arc(acx, acy, fr, 0, Math.PI * 2);
  c.clip();
  c.drawImage(p(), acx - fr, acy - fr, fr * 2, fr * 2);
  c.restore();
  capCircle(c, acx, acy, fr + 12, 14);
  // the summit, marked as on a map, with its month and its posts on a label above it
  if (land.top) {
    const hx = acx + land.top.u * scale;
    const hy = acy + land.top.v * scale;
    disc(c, hx, hy, wide ? 15 : 18, INK);
    disc(c, hx, hy, wide ? 8 : 9, WHITE);
    const ph = wide ? 54 : 62;
    const bits: Bit[] = [[land.top.name, true], [` · ${plural(land.top.n, 'post')}`, false]];
    const o: Pill = { tone: 'white', lift: true };
    const pw = pillWidth(c, bits, ph, o);
    const px = clamp(hx - pw / 2, ax + 16, ax + aw - 16 - pw);
    // above its mark, raised further when it would touch the face, and never out of the window
    let py = hy - ph - (wide ? 24 : 28);
    const near = () => Math.hypot(clamp(acx, px, px + pw) - acx, clamp(acy, py, py + ph) - acy);
    while (near() < fr + 26 && py > ay + 14) py -= 4;
    pill(c, bits, px, Math.max(ay + 14, py), ph, o);
  }

  // the diagnosis, on a white label laid across the window
  const dh = wide ? 80 : 94;
  const dt = title.toUpperCase();
  const ds = Math.min(dh * 0.5, fitSize(c, dt, aw - 140, { size: dh * 0.5, weight: 900 }));
  const dw = widthOf(c, dt, { size: ds, weight: 900 }) + dh * 0.8;
  c.save();
  c.translate(ax + 34 + dw / 2, ay + ah - (wide ? 58 : 4));
  c.rotate(-0.06);
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.35)';
  c.shadowBlur = 30;
  c.shadowOffsetY = 10;
  rr(c, -dw / 2, -dh / 2, dw, dh, 14, WHITE);
  c.restore();
  text(c, dt, -dw / 2 + dh * 0.4, ds * 0.36, { size: ds, weight: 900, color: INK });
  capRect(c, -dw / 2, -dh / 2, dw, dh, 14, 15, 15);
  c.restore();

  // the name and the handle, six numbers, then the people and the words; on the wide card all of
  // it stands in the middle of the column beside the window
  const ix = wide ? ax + aw + 48 : ax;
  const iw = wide ? sx - pad - ix : aw;
  const name = (r.user.name.trim() || r.user.handle).toUpperCase().slice(0, 24);
  const cap = wide ? 92 : 112;
  const ns = Math.min(cap, fitSize(c, name, iw, { size: cap, weight: 900 }));
  const st = cardStats(r);
  const ls = wide ? 28 : 30;
  const vc = wide ? 72 : 84;
  const sg = wide ? 30 : 34;
  const ts = wide ? 32 : 36;
  const rowH = wide ? 50 : 58;
  const g = wide ? { hd: 50, d1: 32, st: 48, d2: 36, rk: 46 } : { hd: 54, d1: 38, st: 54, d2: 42, rk: 54 };
  const gridH = grid(c, st, ix, 0, iw, ls, vc, sg, false);
  const listH = ranks(c, r, who, ix, 0, iw, ls, ts, rowH, false);
  const colH = ns * 0.727 + g.hd + g.d1 + g.st + gridH + (listH ? g.d2 + g.rk + listH : 0);
  let y = wide ? ay + Math.max(10, (ah - colH) / 2) : ay + ah + 78;
  text(c, name, ix - ns * 0.04, y, { size: ns, weight: 900, color: WHITE, top: true });
  y += ns * 0.727 + g.hd;
  text(c, '@' + r.user.handle, ix, y, { size: wide ? 36 : 42, weight: 600, color: fade(WHITE, 0.6), maxW: iw });
  y += g.d1;
  rect(c, ix, y, iw, 2, fade(WHITE, 0.16));
  y += g.st;
  y += grid(c, st, ix, y, iw, ls, vc, sg);
  if (listH) {
    y += g.d2;
    rect(c, ix, y, iw, 2, fade(WHITE, 0.16));
    y += g.rk;
    ranks(c, r, who, ix, y, iw, ls, ts, rowH);
  }

  // a sheen across the whole card
  const sh = c.createLinearGradient(0, 0, w, h);
  sh.addColorStop(0.3, fade(WHITE, 0));
  sh.addColorStop(0.42, fade(WHITE, 0.07));
  sh.addColorStop(0.52, fade(WHITE, 0));
  c.fillStyle = sh;
  c.fillRect(0, 0, w, h);
  c.restore();
}

function drawCard(c: Ctx2, wide: boolean, r: Recap, cfg: SiteConfig, portrait: Portrait, who: (h: string) => HTMLCanvasElement, title: string) {
  const { w: W, h: H } = sizeOf(wide);
  const M = wide ? 70 : 80;
  rect(c, 0, 0, W, H, INK);
  // the same land, large and faint, behind it all
  contours(c, terrain(r).f, { x: 0, y: 0, w: W, h: H }, {
    cell: 12, levels: 18, cx: W / 2, cy: H / 2, scale: Math.max(W, H) * 0.95,
    style: (k) => [fade(WHITE, k % 5 === 0 ? 0.1 : 0.05), 2],
  });
  glow(c, W / 2, H / 2, wide ? 760 : 920, 0.3);
  const cw = wide ? 1420 : 860;
  const ch = wide ? 730 : 1480;
  c.save();
  c.translate(W / 2, wide ? 428 : 996);
  c.rotate(((wide ? -1.4 : -2.4) * Math.PI) / 180);
  c.translate(-cw / 2, -ch / 2);
  cardFace(c, r, portrait, who, title, cw, ch, wide);
  capRect(c, 0, 0, cw, ch, wide ? 40 : 50, 16, wide ? 22 : 28);
  c.restore();
  if (!wide) oval(c, `My ${r.year} on X`, W / 2, 132, 58, WHITE, 'center');
  brand(c, cfg, WHITE, M, H - (wide ? 30 : 80), W - M * 2, wide ? 0.8 : 1);
}

// ---------- story: the year in two sentences, the numbers and the people set in them as plashki ----------

// w: a word, n: a number, p: a person (the handle), d: the diagnosis; glue: no space before it
interface Tok {
  k: 'w' | 'n' | 'p' | 'd';
  s: string;
  glue?: boolean;
}

function storyToks(r: Recap, title: string): Tok[] {
  const out: Tok[] = [];
  const words = (s: string) => s.split(' ').forEach((w) => out.push({ k: 'w', s: w }));
  const add = (k: Tok['k'], s: string) => out.push({ k, s });
  const stick = (s: string) => out.push({ k: 'w', s, glue: true });
  words(`In ${r.year} I posted`);
  add('n', postsOf(r));
  words(`${r.posts === 1 ? 'time' : 'times'} on X and got`);
  add('n', num(r.views > 0 ? r.views : r.likes));
  words(r.views > 0 ? 'views' : 'likes');
  const ppl = r.people.slice(0, 2);
  if (ppl.length) {
    stick(',');
    words('mostly talking to');
    ppl.forEach((q, i) => {
      if (i) words('and');
      add('p', q.handle);
    });
  }
  stick('.');
  // from X Analytics files the hours are only the last weeks', and the best day is the year's
  const peak = r.recent ? peakDay(r.dayViews) : null;
  if (peak) {
    words('My best day was');
    add('n', dayToDate(r.year, peak.day));
    words('with');
    add('n', num(peak.views));
    words('views');
  } else {
    words('My busiest hour was');
    add('n', hourLabel(r.peakHour));
  }
  if (r.streak > 1) {
    words('and my longest streak ran');
    add('n', `${num(r.streak)} days`);
  }
  stick(',');
  words('so the diagnosis is');
  add('d', title);
  return out;
}

// The type of each kind at a size: plashki keep their spaces open (the big type is set tight).
const TOK = {
  w: (s: number) => ({ size: s, weight: 800 }),
  n: (s: number) => ({ size: s * 0.92, weight: 900, track: -0.005 * s }),
  p: (s: number) => ({ size: s * 0.84, weight: 800, track: -0.005 * s }),
  d: (s: number) => ({ size: s * 0.84, weight: 900, track: 0 }),
};

// Widths at a size: a person's plashka holds the face and the handle, the diagnosis is in capitals.
function tokWidth(c: Ctx2, t: Tok, size: number) {
  if (t.k === 'w') return widthOf(c, t.s, TOK.w(size));
  if (t.k === 'n') return widthOf(c, t.s, TOK.n(size)) + size * 0.68;
  if (t.k === 'p') return size * 1.24 + widthOf(c, '@' + t.s, TOK.p(size)) + size * 0.38;
  return widthOf(c, t.s.toUpperCase(), TOK.d(size)) + size * 0.8;
}

function flow(c: Ctx2, toks: Tok[], w: number, size: number) {
  const out: { t: Tok; x: number; line: number; w: number }[] = [];
  const sp = size * 0.27;
  let x = 0;
  let line = 0;
  for (const t of toks) {
    const tw = tokWidth(c, t, size);
    if (!t.glue && x > 0) {
      if (x + sp + tw > w) {
        line++;
        x = 0;
      } else x += sp;
    }
    out.push({ t, x, line, w: tw });
    x += tw;
  }
  return { out, lines: line + 1 };
}

// The paragraph at the largest size that fits the box, centred in it from top to bottom.
function story(c: Ctx2, toks: Tok[], x: number, y: number, w: number, h: number, cap: number, who: (h: string) => HTMLCanvasElement) {
  let size = cap;
  let lay = flow(c, toks, w, size);
  while (size > 36 && lay.lines * size * 1.36 > h) {
    size -= 2;
    lay = flow(c, toks, w, size);
  }
  const lh = size * 1.36;
  const ch = size * 1.12;
  const top = y + (h - lay.lines * lh) / 2;
  for (const { t, x: px, line, w: tw } of lay.out) {
    const mid = top + line * lh + lh / 2;
    const X = x + px;
    if (t.k === 'w') text(c, t.s, X, mid + size * 0.36, { ...TOK.w(size), color: INK });
    else if (t.k === 'n') {
      rr(c, X, mid - ch / 2, tw, ch, ch / 2, INK);
      text(c, t.s, X + size * 0.34, mid + size * 0.92 * 0.36, { ...TOK.n(size), color: WHITE });
      capRect(c, X, mid - ch / 2, tw, ch, ch / 2, hashOf(t.s) % 1000, ch * 0.15);
    } else if (t.k === 'p') {
      rr(c, X, mid - ch / 2, tw, ch, ch / 2, WHITE);
      const ar = size * 0.48;
      c.save();
      c.beginPath();
      c.arc(X + size * 0.08 + ar, mid, ar, 0, Math.PI * 2);
      c.clip();
      c.drawImage(who(t.s), X + size * 0.08, mid - ar, ar * 2, ar * 2);
      c.restore();
      text(c, '@' + t.s, X + size * 1.24, mid + size * 0.84 * 0.36, { ...TOK.p(size), color: INK });
      capRect(c, X, mid - ch / 2, tw, ch, ch / 2, hashOf(t.s) % 1000, ch * 0.15);
    } else {
      c.save();
      c.translate(X + tw / 2, mid);
      c.rotate(-0.05);
      c.save();
      c.shadowColor = 'rgba(0,0,0,0.3)';
      c.shadowBlur = size * 0.4;
      c.shadowOffsetY = size * 0.1;
      rr(c, -tw / 2, -ch / 2, tw, ch, size * 0.18, WHITE);
      c.restore();
      text(c, t.s.toUpperCase(), -tw / 2 + size * 0.4, size * 0.84 * 0.36, { ...TOK.d(size), color: RED });
      capRect(c, -tw / 2, -ch / 2, tw, ch, size * 0.18, 17, ch * 0.18);
      c.restore();
    }
  }
}

function drawStory(c: Ctx2, wide: boolean, r: Recap, cfg: SiteConfig, portrait: Portrait, who: (h: string) => HTMLCanvasElement, title: string) {
  const { w: W, h: H } = sizeOf(wide);
  const M = wide ? 70 : 80;
  rect(c, 0, 0, W, H, RED);
  const top = wide ? 96 : 166;
  const fr = wide ? 46 : 62;
  disc(c, M + fr, top, fr + 6, INK);
  c.save();
  c.beginPath();
  c.arc(M + fr, top, fr, 0, Math.PI * 2);
  c.clip();
  c.drawImage(portrait(), M, top - fr, fr * 2, fr * 2);
  c.restore();
  capCircle(c, M + fr, top, fr + 6, 18);
  const ow = oval(c, `${r.year} on X`, W - M, top, wide ? 30 : 36, INK, 'right');
  const tx = M + fr * 2 + 28;
  const tw = W - M - ow - 30 - tx;
  text(c, r.user.name.slice(0, 24), tx, top - 2, { size: wide ? 42 : 52, weight: 900, color: INK, maxW: tw });
  text(c, '@' + r.user.handle, tx, top + (wide ? 36 : 46), { size: wide ? 28 : 34, weight: 600, color: fade(INK, 0.62), maxW: tw });
  story(c, storyToks(r, title), M, wide ? 176 : 290, W - M * 2, wide ? 620 : 1400, wide ? 84 : 108, who);
  brand(c, cfg, INK, M, H - (wide ? 34 : 104), W - M * 2, wide ? 0.8 : 1);
}


// ---------- city: the year as a city, a tower a day ----------

// Seen from above at an angle: seven towers a week in a row, January at the left end, taller the more
// I posted, the busiest day in red. Under two months read, only those days, as one block in the
// middle. (x, w) is the room across, bottom the lowest point of the ground.
function city(c: Ctx2, r: Recap, x0: number, bottom: number, w: number, hMax: number, ls: number) {
  const [from, to] = readRange(r);
  const rd = ringDays(r);
  const a = rd.short ? rd.a : 0;
  const b = rd.short ? rd.b : r.days.length - 1;
  const y0 = Date.UTC(r.year, 0, 1);
  const off = (new Date(y0 + a * DAY).getUTCDay() + 6) % 7; // Monday first
  const cols = Math.floor((b - a + off) / 7) + 1;
  const cx = Math.min(w / (cols + 7), w / 22);
  const cy = cx * 0.56;
  const x = x0 + (w - (cols + 7) * cx) / 2;
  const y = bottom - 7 * cy;
  let max = 1;
  for (let d = a; d <= b; d++) max = Math.max(max, r.days[d]);
  const peak = r.busiest?.day ?? -1;
  const cells: { d: number; col: number; row: number }[] = [];
  for (let d = a; d <= b; d++) cells.push({ d, col: Math.floor((d - a + off) / 7), row: (d - a + off) % 7 });
  // the ones at the back first
  cells.sort((p, q) => p.row - p.col - (q.row - q.col));
  const ins = 0.82; // each tower a little narrower than its plot, so the streets show
  let top: { x: number; y: number } | null = null;
  for (const { d, col, row } of cells) {
    const v = r.days[d];
    const ox = x + (col + row + 1) * cx;
    const oy = y + (row - col) * cy;
    const h = v ? Math.max(cy * 0.9, hMax * Math.sqrt(v / max)) : 0;
    const hot = d === peak;
    const dim = (0.24 * (col - row + 7)) / (cols + 7); // the far end a little darker
    const L = [ox - cx * ins, oy - h];
    const T = [ox, oy - cy * ins - h];
    const R = [ox + cx * ins, oy - h];
    const B = [ox, oy + cy * ins - h];
    if (!h) {
      poly(c, [L, T, R, B], mix(WHITE, INK, d < from || d > to ? 0.94 : 0.85));
      continue;
    }
    c.save();
    if (hot) {
      c.shadowColor = RED;
      c.shadowBlur = 46;
    }
    poly(c, [L, B, [B[0], B[1] + h], [L[0], L[1] + h]], hot ? mix(RED, INK, 0.25) : mix(WHITE, INK, 0.4 + dim));
    poly(c, [B, R, [R[0], R[1] + h], [B[0], B[1] + h]], hot ? mix(RED, INK, 0.5) : mix(WHITE, INK, 0.62 + dim * 0.6));
    poly(c, [L, T, R, B], hot ? RED : mix(WHITE, INK, dim));
    c.restore();
    if (hot) top = { x: ox, y: oy - h - cy * ins };
  }
  // along the front edge: the months, or the first and the last day when only a few weeks were read
  const put = (d: number, s: string) => {
    const col = Math.floor((d - a + off) / 7);
    text(c, s, x + (col + 8) * cx, y + (7 - col) * cy + ls * 1.7, { size: ls, weight: 600, color: fade(WHITE, 0.45), align: 'center', track: 0 });
  };
  if (rd.short) {
    put(a, dayToDate(r.year, a));
    if (b - a > 13) put(b, dayToDate(r.year, b));
  } else
    for (let m = 0; m < 12; m++) {
      const d = (Date.UTC(r.year, m, 1) - y0) / DAY;
      if (d >= a && d <= b) put(d, MONTHS[m].slice(0, 3));
    }
  return { top, cx, cy, cols };
}

function drawCity(c: Ctx2, wide: boolean, r: Recap, cfg: SiteConfig, portrait: Portrait, title: string) {
  const { w: W, h: H } = sizeOf(wide);
  rect(c, 0, 0, W, H, INK);
  const rd = readings(r);
  const hero = rd[0];
  const list: Fact[] = [
    { icon: 'post', bits: [[rd[1].value, true], [' posts', false]] },
    { icon: rd[2].icon, bits: [[rd[2].value, true], [' ' + rd[2].name.toLowerCase(), false]] },
    { icon: 'flame', bits: [[num(r.streak), true], ['-day streak', false]] },
    r.recent ? { icon: 'person', bits: [[netFollows(r), true], [' followers', false]] } : { icon: 'clock', bits: [['Peak ', false], [hourLabel(r.peakHour), true]] },
  ];
  // the number first: the reach, or the likes when the source had no views
  const big = (x: number, y: number, w: number, cap: number) => {
    caps(c, `${hero.name === 'Reach' ? 'My reach' : 'Likes on my posts'} in ${r.year}${r.reachTyped ? ' · from X Analytics' : ''}`, x, y, cap * 0.13);
    const us = (z: number) => z * 0.26;
    const across = (z: number) => widthOf(c, hero.value, { size: z, weight: 900 }) + z * 0.1 + widthOf(c, hero.unit, { size: us(z), weight: 700 });
    const size = Math.min(cap, (cap * w) / across(cap));
    const vy = y + cap * 0.14;
    text(c, hero.value, x - size * 0.04, vy, { size, weight: 900, color: WHITE, top: true });
    text(c, hero.unit, x + widthOf(c, hero.value, { size, weight: 900 }) + size * 0.06, vy + size * 0.727, { size: us(size), weight: 700, color: fade(WHITE, 0.6) });
  };
  const note = (ct: ReturnType<typeof city>, ph: number, s: number) => {
    if (!ct.top || !r.busiest) return;
    const bits: Bit[] = [[dayToDate(r.year, r.busiest.day), true], [` · ${plural(r.busiest.count, 'post')}`, false]];
    const pw = pillWidth(c, bits, ph, { tone: 'white' });
    const py = ct.top.y - 56 * s - ph;
    rect(c, ct.top.x - 1, py + ph, 2.5, 56 * s - 6, fade(WHITE, 0.7));
    pill(c, bits, clamp(ct.top.x - pw / 2, 40, W - 40 - pw), py, ph, { tone: 'white' });
  };
  if (wide) {
    const M = 60;
    glow(c, 1120, 540, 760, 0.22);
    ident(c, portrait, r, M, 96, 46, 46, INK, 640);
    big(M, 236, 600, 150);
    tag(c, title, M, 480, 600, 62);
    pillRow(c, list.slice(0, 2), M, 566, 54, 620, 12, 'glass');
    pillRow(c, list.slice(2), M, 634, 54, 620, 12, 'glass');
    caps(c, 'Every tower is a day, taller when I posted more', M, 760, 18);
    note(city(c, r, 700, 800, 840, 250, 18), 46, 0.8);
    brand(c, cfg, WHITE, M, H - 40, W - M * 2, 0.8);
    return;
  }
  const M = 72;
  glow(c, 660, 1080, 900, 0.24);
  ident(c, portrait, r, M, 160, 62, 54, INK, W - M * 2 - 240);
  pill(c, [[String(r.year), true], [' on X', false]], W - M, 133, 54, { tone: 'glass', icon: 'calendar' }, 'right');
  big(M, 330, 600, 210);
  tag(c, title, M, 634, 600, 80);
  note(city(c, r, M, 1440, W - M * 2, 360, 22), 54, 1);
  caps(c, 'Every tower is a day, taller when I posted more', W / 2, 1546, 22, WHITE, 'center');
  pillRow(c, list, M, 1600, 62, W - M * 2, 14, 'glass', true);
  brand(c, cfg, WHITE, M, H - 104, W - M * 2, 1);
}

// ---------- cover: red, the face printed large, plashki around it, the diagnosis huge ----------

// The picture in black and white with the contrast pushed, as if printed. One the canvas may not read
// (another site's picture without permission) stays as it is.
function printed(p: HTMLCanvasElement) {
  const cv = document.createElement('canvas');
  cv.width = p.width;
  cv.height = p.height;
  const g = cv.getContext('2d')!;
  g.drawImage(p, 0, 0);
  try {
    const im = g.getImageData(0, 0, cv.width, cv.height);
    const d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = clamp(((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255 - 0.5) * 1.4 + 0.52);
      d[i] = d[i + 1] = d[i + 2] = Math.round(11 + l * 244);
    }
    g.putImageData(im, 0, 0);
  } catch {}
  return cv;
}

function drawCover(c: Ctx2, wide: boolean, r: Recap, cfg: SiteConfig, portrait: Portrait, title: string) {
  const { w: W, h: H } = sizeOf(wide);
  rect(c, 0, 0, W, H, RED);
  const pic = printed(portrait());
  const rd = readings(r);
  const around: { bits: Bit[]; o: Pill }[] = [
    { bits: [[rd[0].value, true], [' ' + rd[0].unit, false]], o: { tone: 'ink', icon: rd[0].icon } },
    { bits: [[rd[1].value, true], [' posts', false]], o: { tone: 'white', icon: 'post' } },
    { bits: [[num(r.streak), true], ['-day streak', false]], o: { tone: 'white', icon: 'flame' } },
  ];
  const portraitAt = (cx: number, cy: number, R: number) => {
    disc(c, cx, cy, R * 1.05, INK);
    c.save();
    c.beginPath();
    c.arc(cx, cy, R, 0, Math.PI * 2);
    c.clip();
    c.drawImage(pic, cx - R, cy - R, R * 2, R * 2);
    c.restore();
    capCircle(c, cx, cy, R * 1.05, 19);
  };
  // three small facts in columns: the hour, the days, the person or the word (from X Analytics files:
  // the followers, the days and the best day)
  const peak = r.recent ? peakDay(r.dayViews) : null;
  const trio: [string, string][] = r.recent
    ? [[netFollows(r), 'followers'], [num(r.activeDays), 'active days'], peak ? [dayToDate(r.year, peak.day), 'best day'] : [num(r.streak), 'day streak']]
    : [
        [hourLabel(r.peakHour), 'peak hour'],
        [num(r.activeDays), 'active days'],
        r.people[0] ? ['@' + r.people[0].handle, 'talked to most'] : [r.wordsTop[0]?.word ?? num(r.words), r.wordsTop[0] ? 'top word' : 'words'],
      ];
  const columns = (x: number, y: number, w: number, size: number, ls: number, color: string) =>
    trio.forEach(([v, l], i) => {
      const cw = w / 3;
      text(c, v, x + i * cw, y, { size, weight: 900, color, top: true, maxW: cw - 24 });
      text(c, l, x + i * cw, y + size * 0.727 + ls * 1.5, { size: ls, weight: 600, color: fade(color, 0.6) });
    });
  if (wide) {
    const M = 60;
    portraitAt(380, 452, 290);
    tilted(c, around[0].bits, around[0].o, 220, 726, 70, -5);
    tilted(c, around[1].bits, around[1].o, 590, 196, 62, 5);
    tilted(c, around[2].bits, around[2].o, 610, 660, 62, -3);
    const x = 800;
    const w = W - M - x;
    pill(c, '@' + r.user.handle, x, 64, 50, { tone: 'ink' });
    pill(c, [[String(r.year), true], [' on X', false]], W - M, 64, 50, { tone: 'ink', icon: 'pulse' }, 'right');
    text(c, r.user.name.slice(0, 24), x, 158, { size: 52, weight: 900, color: INK, top: true, maxW: w });
    caps(c, 'Diagnosis', x, 270, 22, INK);
    const t = titleLines(c, title, w, 330, 3, 180);
    t.lines.forEach((ln, i) => text(c, ln, x - t.size * 0.03, 292 + i * t.size * 0.94, { size: t.size, weight: 900, color: WHITE, top: true }));
    columns(x, 686, w, 44, 20, INK);
    brand(c, cfg, INK, x, H - 40, w, 0.8);
    return;
  }
  const M = 72;
  pill(c, '@' + r.user.handle, M, 80, 58, { tone: 'ink' });
  pill(c, [[String(r.year), true], [' on X', false]], W - M, 80, 58, { tone: 'ink', icon: 'pulse' }, 'right');
  const cx = W / 2;
  const cy = 590;
  portraitAt(cx, cy, 290);
  tilted(c, around[0].bits, around[0].o, cx - 236, cy + 222, 84, -5);
  tilted(c, around[1].bits, around[1].o, cx + 238, cy - 226, 74, 5);
  tilted(c, around[2].bits, around[2].o, cx + 262, cy + 150, 74, -3);
  text(c, r.user.name.slice(0, 24), cx, 958, { size: 60, weight: 900, color: INK, top: true, align: 'center', maxW: W - M * 2 });
  caps(c, 'Diagnosis', cx, 1092, 26, INK, 'center');
  const t = titleLines(c, title, W - M * 2, 430, 3, 250);
  t.lines.forEach((ln, i) => text(c, ln, cx, 1120 + i * t.size * 0.94, { size: t.size, weight: 900, color: WHITE, top: true, align: 'center' }));
  rect(c, 0, H - 300, W, 300, INK);
  columns(M, H - 246, W - M * 2, 60, 24, WHITE);
  brand(c, cfg, WHITE, M, H - 64, W - M * 2, 1);
}

// ---------- small figures made of the year ----------

// The days the ring goes round: the whole year, or only the days read when that is under two months.
function ringDays(r: Recap) {
  const [from, to] = readRange(r);
  let d0 = r.days.findIndex((v) => v > 0);
  let d1 = r.days.length - 1;
  while (d1 > 0 && !r.days[d1]) d1--;
  if (d0 < 0) [d0, d1] = [from, to];
  const short = d1 - d0 < 60;
  const a = short ? d0 : 0;
  const b = short ? d1 : r.days.length - 1;
  return { a, b, n: b - a + 1, short, from, to };
}

// The year as a ring around the face: a line a day, longer for more posts, the busiest day in red.
// Months around the outside, or dates a week apart when the ring holds only the days read.
function yearRing(c: Ctx2, r: Recap, cx: number, cy: number, R0: number, R1: number, lab: number, ls: number) {
  const { a, n, short, from, to } = ringDays(r);
  const step = (Math.PI * 2) / n;
  let max = 1;
  for (let i = 0; i < n; i++) max = Math.max(max, r.days[a + i]);
  const peak = r.busiest?.day ?? -1;
  const bw = Math.min(step * R0 * 0.62, 20);
  // a few weeks read straight, so the days differ; a whole year by square root, so quiet days still show
  const scale = (v: number) => (short ? v / max : Math.sqrt(v / max));
  const ang = (i: number) => -Math.PI / 2 + (i + 0.5) * step;
  let tip: { x: number; y: number; dx: number; dy: number } | null = null;
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const d = a + i;
    const v = r.days[d];
    const dx = Math.cos(ang(i));
    const dy = Math.sin(ang(i));
    const r0 = R0 + bw / 2;
    if (v > 0) {
      const l = (R1 - R0 - bw) * scale(v);
      c.save();
      if (d === peak) {
        c.shadowColor = RED;
        c.shadowBlur = 30;
        tip = { x: cx + dx * (r0 + l), y: cy + dy * (r0 + l), dx, dy };
      }
      c.strokeStyle = d === peak ? RED : WHITE;
      c.lineWidth = bw;
      c.beginPath();
      c.moveTo(cx + dx * r0, cy + dy * r0);
      c.lineTo(cx + dx * (r0 + l), cy + dy * (r0 + l));
      c.stroke();
      c.restore();
    } else disc(c, cx + dx * r0, cy + dy * r0, Math.max(1.8, bw * 0.22), fade(WHITE, d < from || d > to ? 0.1 : 0.28));
  }
  c.lineCap = 'butt';
  const put = (i: number, s: string) => {
    const t = ang(i);
    text(c, s, cx + Math.cos(t) * (R1 + lab), cy + Math.sin(t) * (R1 + lab) + ls * 0.36, { size: ls, weight: 700, color: fade(WHITE, 0.5), align: 'center', track: 0 });
  };
  if (short) {
    for (let i = 0; i < n; i += 7) put(i, dayToDate(r.year, a + i));
    return tip;
  }
  const y0 = Date.UTC(r.year, 0, 1);
  for (let m = 0; m < 12; m++) {
    const s0 = (Date.UTC(r.year, m, 1) - y0) / DAY;
    const s1 = (Date.UTC(r.year, m + 1, 1) - y0) / DAY;
    const t = -Math.PI / 2 + s0 * step;
    c.strokeStyle = fade(WHITE, 0.25);
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(cx + Math.cos(t) * (R1 + 8), cy + Math.sin(t) * (R1 + 8));
    c.lineTo(cx + Math.cos(t) * (R1 + 20), cy + Math.sin(t) * (R1 + 20));
    c.stroke();
    put((s0 + s1) / 2 - 0.5, MONTHS[m].slice(0, 3));
  }
  return tip;
}

// The busiest day on a white plashka laid over the end of its red line, on the outer side.
function ringNote(c: Ctx2, r: Recap, tip: ReturnType<typeof yearRing>, h: number, gap: number, W: number) {
  if (!tip || !r.busiest) return;
  const bits: Bit[] = [[dayToDate(r.year, r.busiest.day), true], [` · ${plural(r.busiest.count, 'post')}`, false]];
  const w = pillWidth(c, bits, h, { tone: 'white' });
  const px = tip.x + tip.dx * gap + (tip.dx >= 0 ? 0 : -w) + (Math.abs(tip.dx) < 0.3 ? (tip.dx >= 0 ? -w / 2 : w / 2) : 0);
  const py = tip.y + tip.dy * gap - h / 2 + (Math.abs(tip.dy) > 0.9 ? (tip.dy > 0 ? h / 2 : -h / 2) : 0);
  pill(c, bits, clamp(px, 40, W - 40 - w), py, h, { tone: 'white', lift: true });
}

// The picture, and in winter a few flakes frozen in the air over it, and a drift along the foot of a
// tall one (the wide one keeps its brand line close to the edge).
export function drawFinale(c: Ctx2, kind: FinaleKind, wide: boolean, r: Recap, cfg: SiteConfig, portrait: Portrait, who?: (h: string) => HTMLCanvasElement) {
  paintFinale(c, kind, wide, r, cfg, portrait, who);
  if (!WINTER) return;
  const { w: W, h: H } = sizeOf(wide);
  const seed = hashOf(kind) % 1000;
  if (!wide) drift(c, W, H, seed, 50);
  flakes(c, W, H, STILL, seed, 0.75, wide ? 0.9 : 1);
}

function paintFinale(c: Ctx2, kind: FinaleKind, wide: boolean, r: Recap, cfg: SiteConfig, portrait: Portrait, who?: (h: string) => HTMLCanvasElement) {
  const { w: W, h: H } = sizeOf(wide);
  const M = wide ? 70 : 80;
  const title = titleOf(r);
  const sc = wide ? 0.8 : 1;
  const by = H - (wide ? 56 : 104);
  const tiles = new Map<string, HTMLCanvasElement>();
  const pic = who ?? ((hd: string) => tiles.get(hd) ?? tiles.set(hd, makePortrait(null, hd[0] || '?', 200)()).get(hd)!);
  if (kind === 'card') return drawCard(c, wide, r, cfg, portrait, pic, title);
  if (kind === 'story') return drawStory(c, wide, r, cfg, portrait, pic, title);
  if (kind === 'city') return drawCity(c, wide, r, cfg, portrait, title);
  if (kind === 'cover') return drawCover(c, wide, r, cfg, portrait, title);

  // ---------- ring: the year around the face ----------
  if (kind === 'ring') {
    rect(c, 0, 0, W, H, INK);
    glow(c, wide ? 440 : W / 2, wide ? 436 : 930, wide ? 560 : 760, 0.2);
    const days = ringDays(r);
    const sub = days.short
      ? `Each line is a day from ${dayToDate(r.year, days.a)} to ${dayToDate(r.year, days.b)}, longer when I posted more`
      : 'Each line is a day of the year, longer when I posted more';
    const head: [string, string?][] = [['My '], [String(r.year), RED], [' on X']];
    const chips: Fact[] = [
      { icon: 'calendar', bits: [[num(r.activeDays), true], [' active days', false]] },
      { icon: 'flame', bits: [[num(r.streak), true], ['-day streak', false]] },
      r.recent ? { icon: 'person', bits: [[netFollows(r), true], [' followers', false]] } : { icon: 'clock', bits: [['Peak ', false], [hourLabel(r.peakHour), true]] },
    ];
    // the posts and the reach on one line, at the size where both fit
    const pairs: [string, string][] = [[postsOf(r), 'posts'], r.views > 0 ? [num(r.views), 'views'] : [num(r.likes), 'likes']];
    const big = (x: number, y: number, w: number, cap: number) => {
      const across = (s: number) =>
        pairs.reduce((a, [v, u]) => a + widthOf(c, v, { size: s, weight: 900 }) + s * 0.16 + widthOf(c, u, { size: s * 0.32, weight: 700 }), 0) + s * 0.34;
      const size = Math.min(cap, (cap * w) / across(cap));
      let px = x;
      pairs.forEach(([v, u]) => {
        text(c, v, px, y, { size, weight: 900, color: WHITE, top: true });
        px += widthOf(c, v, { size, weight: 900 }) + size * 0.16;
        text(c, u, px, y + size * 0.727, { size: size * 0.32, weight: 700, color: fade(WHITE, 0.62) });
        px += widthOf(c, u, { size: size * 0.32, weight: 700 }) + size * 0.34;
      });
    };
    if (wide) {
      const tip = yearRing(c, r, 440, 436, 182, 300, 36, 22);
      face(c, portrait, 440, 436, 140, INK);
      ringNote(c, r, tip, 44, 14, W);
      const x = 880;
      const w = W - x - M;
      label(c, `@${r.user.handle} · ${r.year} on X`, x, 118, WHITE, 26);
      const hs = Math.min(112, fitSize(c, `My ${r.year} on X`, w, { size: 112, weight: 900 }));
      say(c, head, x, 156, w, { size: hs, weight: 900, color: WHITE });
      snowSay(c, head, x, 156, w, { size: hs, weight: 900, color: WHITE });
      para(c, sub, x, 156 + hs * 0.727 + 34, w, { size: 28, weight: 500, lh: 1.3, color: fade(WHITE, 0.62), maxLines: 2 });
      big(x, 430, w, 120);
      pillRow(c, chips.slice(0, 2), x, 610, 50, w, 12, 'glass');
      pillRow(c, chips.slice(2), x, 672, 50, w, 12, 'glass');
    } else {
      label(c, `@${r.user.handle} · ${r.year} on X`, M, 150, WHITE, 32);
      const hs = Math.min(150, fitSize(c, `My ${r.year} on X`, W - M * 2, { size: 150, weight: 900 }));
      say(c, head, M, 196, W - M * 2, { size: hs, weight: 900, color: WHITE });
      snowSay(c, head, M, 196, W - M * 2, { size: hs, weight: 900, color: WHITE });
      para(c, sub, M, 196 + hs * 0.727 + 40, W - M * 2, { size: 34, weight: 500, lh: 1.3, color: fade(WHITE, 0.62), maxLines: 2 });
      const tip = yearRing(c, r, W / 2, 930, 238, 392, 44, 26);
      face(c, portrait, W / 2, 930, 184, INK);
      ringNote(c, r, tip, 56, 18, W);
      big(M, 1420, W - M * 2, 150);
      pillRow(c, chips, M, 1626, 62, W - M * 2, 14, 'glass', true);
    }
    brand(c, cfg, WHITE, M, by, W - M * 2, sc);
    return;
  }

  if (kind === 'circle') {
    rect(c, 0, 0, W, H, INK);
    // every face in the circle by name, numbered as on it, in two columns
    const list = r.people.slice(0, 11);
    const rows = (x: number, y0: number, w: number, step: number, size: number, cols: number) => {
      const per = Math.ceil(list.length / cols);
      const gap = 40;
      const cw = (w - gap * (cols - 1)) / cols;
      list.forEach((p, i) => {
        const cx = x + Math.floor(i / per) * (cw + gap);
        const y = y0 + (i % per) * step;
        if (i % per) rect(c, cx, y - size - 10, cw, 2, fade(WHITE, 0.14));
        const cnt = num(p.count);
        const vw = widthOf(c, cnt, { size, track: 0 });
        text(c, String(i + 1), cx, y, { size, color: i === 0 ? RED : fade(WHITE, 0.5), track: 0 });
        text(c, '@' + p.handle, cx + size * 1.5, y, { size, color: WHITE, maxW: cw - size * 1.5 - vw - 20, track: 0 });
        text(c, cnt, cx + cw, y, { size, color: i === 0 ? RED : WHITE, align: 'right', track: 0 });
      });
    };
    if (wide) {
      // one column: two would be too narrow for a 15-letter handle
      circleOf(c, 420, 450, 0.84, portrait(), r.people, pic, true);
      const x = 860;
      const w = W - x - M;
      label(c, `@${r.user.handle} · ${r.year} on X`, x, 100, WHITE, 26);
      const size = fitSize(c, 'My inner circle', w, { size: 96, weight: 900 });
      const tall = say(c, [['My inner '], ['circle', RED]], x, 136, w, { size, weight: 900, color: WHITE, lh: 0.94 });
      snowSay(c, [['My inner '], ['circle', RED]], x, 136, w, { size, weight: 900, color: WHITE, lh: 0.94 });
      const y0 = 136 + tall + 76;
      rows(x, y0, w, Math.min(54, (H - 140 - y0) / Math.max(1, list.length - 1)), 30, 1);
    } else {
      label(c, `@${r.user.handle} · ${r.year} on X`, M, 156, WHITE, 32);
      say(c, [['My inner '], ['circle', RED]], M, 220, W - M * 2, { size: 150, weight: 900, color: WHITE, lh: 0.94 });
      snowSay(c, [['My inner '], ['circle', RED]], M, 220, W - M * 2, { size: 150, weight: 900, color: WHITE, lh: 0.94 });
      circleOf(c, W / 2, 880, 0.96, portrait(), r.people, pic, true);
      rows(M, 1380, W - M * 2, 60, 34, list.length > 5 ? 2 : 1);
    }
    brand(c, cfg, WHITE, M, by, W - M * 2, sc);
    return;
  }

}

export function drawBattle(
  c: Ctx2, wide: boolean, a: Fighter, b: Fighter, res: { rounds: BattleRound[]; a: number; b: number }, cfg: SiteConfig, pa: Portrait, pb: Portrait,
) {
  const { w: W, h: H } = sizeOf(wide);
  const M = wide ? 70 : 80;
  rect(c, 0, 0, W, H, INK);
  const aw = res.a > res.b;
  const bw = res.b > res.a;
  const verdict = res.a === res.b ? 'A draw, which means you both need a hobby' : `@${(aw ? a : b).user.handle} wins and @${(aw ? b : a).user.handle} may request a recount`;
  const score = (cx: number, y: number, size: number) => {
    text(c, String(res.a), cx - size * 0.2, y, { size, weight: 900, color: aw ? RED : WHITE, align: 'right', top: true });
    text(c, ':', cx, y - size * 0.06, { size, weight: 900, color: fade(WHITE, 0.4), align: 'center', top: true });
    text(c, String(res.b), cx + size * 0.2, y, { size, weight: 900, color: bw ? RED : WHITE, align: 'left', top: true });
  };
  if (wide) {
    label(c, `Postmortem battle · ${a.year}`, W / 2, 80, WHITE, 26, 'center');
    face(c, pa, 250, 270, 150, aw ? RED : WHITE);
    face(c, pb, W - 250, 270, 150, bw ? RED : WHITE);
    text(c, '@' + a.user.handle, 250, 470, { size: 50, color: WHITE, align: 'center', top: true, maxW: 420 });
    text(c, '@' + b.user.handle, W - 250, 470, { size: 50, color: WHITE, align: 'center', top: true, maxW: 420 });
    score(W / 2, 150, 250);
    label(c, verdict, W / 2, 430, WHITE, 26, 'center');
    res.rounds.forEach((r, i) => {
      const y = 520 + i * 42;
      text(c, r.a, W / 2 - 200, y, { size: 34, color: r.win === 'a' ? RED : WHITE, align: 'right' });
      label(c, r.name, W / 2, y - 2, WHITE, 22, 'center');
      text(c, r.b, W / 2 + 200, y, { size: 34, color: r.win === 'b' ? RED : WHITE, align: 'left' });
    });
  } else {
    label(c, `Postmortem battle · ${a.year}`, M, 156, WHITE, 32);
    face(c, pa, 290, 440, 190, aw ? RED : WHITE);
    face(c, pb, W - 290, 440, 190, bw ? RED : WHITE);
    text(c, '@' + a.user.handle, 290, 680, { size: 56, color: WHITE, align: 'center', top: true, maxW: 470 });
    text(c, '@' + b.user.handle, W - 290, 680, { size: 56, color: WHITE, align: 'center', top: true, maxW: 470 });
    score(W / 2, 800, 340);
    para(c, verdict, M, 1130, W - M * 2, { size: 40, weight: 600, color: fade(WHITE, 0.86), maxLines: 2 });
    res.rounds.forEach((r, i) => {
      const y = 1330 + i * 64;
      if (i) rect(c, M, y - 44, W - M * 2, 2, fade(WHITE, 0.14));
      text(c, r.a, M, y, { size: 44, color: r.win === 'a' ? RED : WHITE });
      label(c, r.name, W / 2, y - 2, WHITE, 22, 'center');
      text(c, r.b, W - M, y, { size: 44, color: r.win === 'b' ? RED : WHITE, align: 'right' });
    });
  }
  brand(c, cfg, WHITE, M, H - (wide ? 56 : 104), W - M * 2, wide ? 0.8 : 1);
}
