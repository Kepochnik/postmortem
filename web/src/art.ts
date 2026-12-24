// Real things for the cards: foil balloons, ornaments, a snow globe, knitwear, snow. They were shot in a
// studio of our own (the scripts are in /art) and are put together here out of the numbers of a report.
import { META } from './art/meta.ts';
import { type Ctx2, FONT, INK, RED, WHITE, clamp, disc, fade, onlyLooking, outBack, prog, text } from './kit.ts';

// ---------- the pictures ----------
const URLS = import.meta.glob('./art/*.webp', { eager: true, query: '?url', import: 'default' });
interface Shot {
  img: HTMLImageElement;
  ok: boolean;
  again: number; // when a failed one may be asked for again
}
const shots = new Map<string, Shot>();
const waiting = new Set<Promise<void>>();

// A picture by name, or null until it is here. Asking for it is what loads it.
export function art(name: string): HTMLImageElement | null {
  const got = shots.get(name);
  if (got && (got.ok || got.again > performance.now())) return got.ok ? got.img : null;
  const url = URLS[`./art/${name}.webp`];
  const img = new Image();
  const s: Shot = { img, ok: false, again: Infinity };
  shots.set(name, s);
  if (!url) return null;
  // decode() takes the work out of the drawing of a frame, but a page in the background gets no answer from
  // it: a picture counts as here a second after it has loaded, whatever decode() says
  const loaded = new Promise<void>((done) => (img.onload = () => setTimeout(done, 1000)));
  img.src = url;
  const p = Promise.race([img.decode(), loaded]).then(
    () => void (s.ok = true),
    () => void (s.again = performance.now() + 4000),
  );
  waiting.add(p);
  void p.then(() => waiting.delete(p));
  return null;
}
// Everything asked for so far is here (or could not be loaded). Says whether there was anything to wait for.
export async function artReady(): Promise<boolean> {
  const late = waiting.size > 0;
  while (waiting.size) await Promise.all([...waiting]);
  return late;
}
// The same for what has been asked for by now, whatever is asked for later.
export const artSoFar = () => Promise.all([...waiting]).then(() => {});
export const metaOf = (name: string) => META[name];

// A picture scaled once and kept, with a soft shadow under it when asked. Drawn by the point given in the
// picture's own pixels.
interface Sprite {
  cv: HTMLCanvasElement;
  s: number;
  pad: number;
}
const sprites = new Map<string, Sprite>();
let held = 0; // pixels in them
const KEEP = 18_000_000; // a phone has little room for canvases
function sprite(name: string, scale: number, shadow: number): Sprite | null {
  const s = Math.max(0.02, Math.round(scale * 200) / 200);
  const key = `${name}|${s}|${shadow}`;
  const got = sprites.get(key);
  if (got) {
    sprites.delete(key); // to the end of the line: the ones used longest ago go first
    sprites.set(key, got);
    return got;
  }
  const img = art(name);
  if (!img) return null;
  const m = META[name];
  const blur = shadow ? Math.max(6, Math.min(m.w, m.h) * s * 0.09) : 0;
  const pad = Math.ceil(blur * 2.4);
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(m.w * s) + pad * 2;
  cv.height = Math.ceil(m.h * s) + pad * 2;
  const c = cv.getContext('2d')!;
  c.imageSmoothingQuality = 'high';
  if (shadow) {
    c.shadowColor = `rgba(30, 4, 0, ${shadow})`;
    c.shadowBlur = blur;
    c.shadowOffsetY = blur * 0.55;
    c.shadowOffsetX = blur * 0.2;
  }
  c.drawImage(img, pad, pad, m.w * s, m.h * s);
  const out = { cv, s, pad };
  sprites.set(key, out);
  held += cv.width * cv.height;
  while (held > KEEP && sprites.size > 1) {
    const [k0, old] = sprites.entries().next().value!;
    held -= old.cv.width * old.cv.height;
    old.cv.width = old.cv.height = 0;
    sprites.delete(k0);
  }
  return out;
}

export interface Put {
  s?: number; // scale of the picture
  ax?: number; // the point of the picture (its own pixels) that lands on x, y; the middle without it
  ay?: number;
  rot?: number;
  shadow?: number;
  flip?: boolean;
  grow?: number; // extra scale on top, for motion: does not make a new sprite
}
const PAPER = new Set(['label', 'calendar', 'clipboard']);
// Draws a picture with one of its points at x, y. Returns false when it is not here yet.
export function put(c: Ctx2, name: string, x: number, y: number, o: Put = {}): boolean {
  const m = META[name];
  if (!m) return false;
  const scale = o.s ?? 1;
  const sp = sprite(name, scale, o.shadow ?? 0);
  c.save();
  c.translate(x, y);
  if (o.rot) c.rotate(o.rot);
  if (!sp) {
    // what is written on is a blank sheet until it is here
    c.fillStyle = '#F3F3F1';
    if (PAPER.has(name)) c.fillRect(m.w * scale * -0.48, m.h * scale * -0.48, m.w * scale * 0.96, m.h * scale * 0.96);
    c.restore();
    return false;
  }
  const g = (scale / sp.s) * (o.grow ?? 1);
  c.scale(o.flip ? -g : g, g);
  c.drawImage(sp.cv, -(o.ax ?? m.w / 2) * sp.s - sp.pad, -(o.ay ?? m.h / 2) * sp.s - sp.pad);
  c.restore();
  return true;
}

// ---------- foil balloons ----------
export type Tone = 'red' | 'silver';
const NAME: Record<string, string> = { ',': 'comma', '.': 'dot', ':': 'dot', '%': 'pct', '+': 'plus', '!': 'bang', '?': 'ask' };
const TAKES: Record<Tone, number> = { red: 3, silver: 2 }; // digits were shot more than once, so that two in a row differ
const SPARE = 0.62; // width of a letter that was not shot, in heights

export interface Foil {
  ch: string;
  name: string;
  x: number; // left end of its ink
  w: number;
  base: number; // the line it stands on
  cap: number; // height of the capitals
  rot: number;
}


function inkOf(tone: Tone, ch: string): number {
  if (ch === ' ') return 0.34;
  const m = META[`${tone}-${NAME[ch] ?? ch}a`];
  return m ? (m.x1 - m.x0) / m.cap : SPARE;
}
const GAP = 0.03;
export const foilWidth = (s: string, tone: Tone) => [...s].reduce((a, ch) => a + inkOf(tone, ch) + GAP, -GAP);

// A row of balloons `cap` high standing on `base`, from x on (or around x, or up to it).
export function foilRow(s: string, x: number, base: number, cap: number, tone: Tone, align: 'left' | 'center' | 'right' = 'left', seed = 0): Foil[] {
  const w = foilWidth(s, tone) * cap;
  let at = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  const seen = new Map<string, number>();
  const out: Foil[] = [];
  [...s].forEach((ch, i) => {
    const ink = inkOf(tone, ch) * cap;
    if (ch === ':') {
      // two dots, one over the other
      for (const up of [0.1, 0.52]) out.push({ ch: '.', name: `${tone}-dota`, x: at, w: ink, base: base - up * cap, cap, rot: 0 });
    } else if (ch !== ' ') {
      const n = (seen.get(ch) ?? 0) + (seed % 3);
      seen.set(ch, (seen.get(ch) ?? 0) + 1);
      const take = /\d/.test(ch) ? 'abc'[n % TAKES[tone]] : 'a';
      const low = ch === ',' ? 0.2 : 0; // a comma hangs under the line
      const mid = ch === '+' ? 0.16 : 0;
      out.push({ ch, name: `${tone}-${NAME[ch] ?? ch}${take}`, x: at, w: ink, base: base + (low - mid) * cap, cap, rot: Math.sin(i * 2.3 + seed + s.length) * 0.022 });
    }
    at += ink + GAP * cap;
  });
  return out;
}

// The best way to fill a box with a number: in one row or broken over two (at the comma, before the unit,
// or in the middle). Returns the rows and the height of the capitals.
export function foilFit(s: string, w: number, h: number, tone: Tone, maxRows = 2, lead = 0.1): { rows: string[]; cap: number } {
  const ways: string[][] = [[s]];
  if (maxRows > 1 && s.length > 2) {
    const cuts = new Set<number>();
    [...s].forEach((ch, i) => ch === ',' && cuts.add(i + 1));
    if (!cuts.size) for (let i = 1; i < s.length; i++) if (!/[,.%+]/.test(s[i]) && !/[.]/.test(s[i - 1])) cuts.add(i);
    for (const i of cuts) ways.push([s.slice(0, i), s.slice(i)]);
  }
  let best = { rows: [s], cap: 0 };
  for (const rows of ways) {
    const cap = Math.min(...rows.map((r) => w / foilWidth(r, tone)), h / (rows.length + (rows.length - 1) * lead));
    if (cap > best.cap * 1.12) best = { rows, cap };
  }
  return best;
}

export interface Air {
  t: number;
  at: number;
  live: boolean;
  each?: number; // seconds between one balloon and the next
  bob?: number; // how much they float, 1 is a little
  shadow?: number;
}
// Draws balloons: they swell into place one after another and then hang there, moving a little.
export function drawFoil(c: Ctx2, fs: Foil[], a: Air) {
  fs.forEach((f, i) => {
    const p = prog(a.t, a.at + i * (a.each ?? 0.07), 0.6);
    if (p <= 0) return;
    const g = 0.35 + 0.65 * outBack(p);
    const b = a.live ? (a.bob ?? 1) : 0;
    const dy = Math.sin(a.t * 1.5 + i * 1.7) * f.cap * 0.008 * b;
    const rot = f.rot + Math.sin(a.t * 1.1 + i * 2.1) * 0.012 * b + (1 - outBack(p)) * 0.25 * (i % 2 ? 1 : -1);
    const m = META[f.name];
    const cx = f.x + f.w / 2;
    const cy = f.base - f.cap * 0.5;
    c.save();
    c.globalAlpha *= clamp(p * 4);
    if (!m || !put(c, f.name, cx, cy + dy, { s: f.cap / m.cap, ax: (m.x0 + m.x1) / 2, ay: m.base - m.cap * 0.5, rot, shadow: a.shadow ?? 0.28, grow: g })) {
      // the picture is still on its way: the same letter in plain type
      const size = f.cap / 0.727;
      c.translate(cx, cy + dy);
      c.scale(g, g);
      c.font = `900 ${size}px ${FONT}`;
      const tw = c.measureText(f.ch).width;
      c.scale(Math.min(1.25, f.w / Math.max(1, tw)), 1);
      c.fillStyle = f.name.startsWith('red') ? RED : WHITE;
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.fillText(f.ch, 0, f.cap * 0.5);
    }
    c.restore();
  });
}

// ---------- ornaments ----------
type Pic = HTMLCanvasElement | HTMLImageElement;
export interface Ball {
  face?: Pic | null;
  tone?: 'red' | 'silver' | 'black';
  from?: number; // the string goes up to this y
  string?: string;
  swing?: number; // radians, around the top of the string
  shadow?: number;
  grow?: number;
  snow?: boolean;
}
// A round picture as a ball: darker towards its edge.
export function roundFace(c: Ctx2, face: Pic, cx: number, cy: number, r: number, deep = 0.5) {
  c.save();
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.clip();
  c.drawImage(face, cx - r, cy - r, r * 2, r * 2);
  const g = c.createRadialGradient(cx - r * 0.18, cy - r * 0.24, r * 0.35, cx, cy, r);
  g.addColorStop(0, 'rgba(0, 0, 0, 0)');
  g.addColorStop(0.62, `rgba(0, 0, 0, ${0.1 * deep})`);
  g.addColorStop(1, `rgba(0, 0, 0, ${deep})`);
  c.fillStyle = g;
  c.fillRect(cx - r, cy - r, r * 2, r * 2);
  c.restore();
}

export function ornament(c: Ctx2, cx: number, cy: number, r: number, o: Ball = {}) {
  const tone = o.tone ?? 'red';
  const name = `ball-${tone}`;
  const m = META[name];
  const s = r / m.r;
  c.save();
  if (o.from !== undefined && o.swing) {
    c.translate(cx, o.from);
    c.rotate(o.swing);
    c.translate(-cx, -o.from);
  }
  if (o.grow !== undefined && o.grow !== 1) {
    c.translate(cx, cy);
    c.scale(o.grow, o.grow);
    c.translate(-cx, -cy);
  }
  const hook = cy - (m.cy - m.hook) * s;
  if (o.from !== undefined) {
    c.strokeStyle = o.string ?? 'rgba(255, 255, 255, 0.6)';
    c.lineWidth = Math.max(2, r * 0.014);
    c.beginPath();
    c.moveTo(cx, o.from);
    c.lineTo(cx, hook + r * 0.05);
    c.stroke();
  }
  if (!put(c, name, cx, cy, { s, ax: m.cx, ay: m.cy, shadow: o.shadow ?? 0.3 })) disc(c, cx, cy, r, tone === 'red' ? RED : tone === 'silver' ? '#D9D9DB' : '#1B1B1E');
  if (o.face) {
    roundFace(c, o.face, cx, cy, r * 0.915);
    const g = META['ball-glass'];
    c.save();
    c.globalAlpha *= 0.8;
    put(c, 'ball-glass', cx, cy, { s: r / g.r, ax: g.cx, ay: g.cy });
    c.restore();
    const t = META['ball-top'];
    put(c, 'ball-top', cx, cy, { s: r / t.r, ax: t.cx, ay: t.cy });
  }
  c.restore();
}
// How far the hook of an ornament stands above its middle.
export const hookOf = (r: number) => ((META['ball-red'].cy - META['ball-red'].hook) * r) / META['ball-red'].r;

// ---------- the snow globe ----------
// The person as a snowman in a globe. x is its middle, y the foot of the stand, h the height of it all.
export function globe(c: Ctx2, x: number, y: number, h: number, face: Pic, plate: string, t: number) {
  const m = META['globe-back'];
  const s = h / m.h;
  const X = (v: number) => x + (v - m.w / 2) * s;
  const Y = (v: number) => y - (m.h - v) * s;
  const lay = (name: string, shadow = 0) => put(c, name, x, y - h / 2, { s, shadow });
  // snow in the air of the globe, all of it behind the snowman, so none of it looks like a hole in him
  c.save();
  c.beginPath();
  c.arc(X(m.cx), Y(m.cy), m.r * s * 0.97, 0, Math.PI * 2);
  c.clip();
  const R = m.r * s;
  for (let i = 0; i < 70; i++) {
    const a = (i * 2.399) % 6.283;
    const q = Math.sqrt((i + 0.5) / 70) * 0.96;
    const v = 0.05 + ((i * 37) % 11) * 0.006;
    const fy = ((((Math.sin(a) * q + 1) / 1.62 + t * v) % 1) + 1) % 1;
    const fx = Math.cos(a) * q + Math.sin(t * 0.8 + i) * 0.03;
    disc(c, X(m.cx) + fx * R, Y(m.cy) - R + fy * R * 1.62, R * (0.007 + ((i * 13) % 7) * 0.0016), fade(WHITE, 0.92));
  }
  c.restore();
  if (!lay('globe-back', 0.3)) disc(c, X(m.cx), Y(m.cy), m.r * s, fade(WHITE, 0.2), 4);
  roundFace(c, face, X(m.hx), Y(m.hy), m.hr * s, 0.42);
  lay('globe-hat');
  lay('globe-glass');
  lay('globe-snow');
  if (plate) {
    const o = { size: 60 * s * 1.25, weight: 700, color: fade(WHITE, 0.95), align: 'center' as const, track: 0, maxW: m.w * s * 0.62 };
    text(c, plate, X(m.px), Y(m.py) + o.size * 0.3, o);
  }
}

// ---------- knitwear ----------
export type Yarn = 'k' | 'w' | 'r';
const YARN: Record<Yarn, { name: string; under: string; flat: string }> = {
  k: { name: 'black', under: '#040405', flat: '#1C1C1F' },
  w: { name: 'white', under: '#4E4E4B', flat: '#E9E9E6' },
  r: { name: 'red', under: '#4A0903', flat: '#E8371D' },
};
const knits = new Map<string, HTMLCanvasElement>();
const CLOTHS = 12_500_000; // pixels of them kept, about six cards
// A knitted cloth of cols by rows stitches, each cw wide and ch high.
export function knit(key: string, cols: number, rows: number, cw: number, ch: number, at: (x: number, y: number) => Yarn): HTMLCanvasElement {
  const got = knits.get(key);
  if (got) return got;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(cols * cw);
  cv.height = Math.ceil(rows * ch);
  const c = cv.getContext('2d')!;
  const cells: Yarn[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) cells.push(at(x, y));
  // each colour in three stitches, at the size they are used
  const sx = cw / 60;
  const sy = ch / 48;
  const st = new Map<string, HTMLCanvasElement>();
  let whole = true;
  for (const y of ['k', 'w', 'r'] as Yarn[])
    for (const v of 'abc') {
      const img = art(`knit-${YARN[y].name}${v}`);
      if (!img) {
        whole = false;
        continue;
      }
      const m = document.createElement('canvas');
      m.width = Math.ceil(78 * sx);
      m.height = Math.ceil(78 * sy);
      const mc = m.getContext('2d')!;
      mc.imageSmoothingQuality = 'high';
      mc.drawImage(img, 0, 0, m.width, m.height);
      st.set(y + v, m);
    }
  cells.forEach((y, i) => {
    c.fillStyle = whole ? YARN[y].under : YARN[y].flat;
    c.fillRect(Math.floor((i % cols) * cw), Math.floor(Math.floor(i / cols) * ch), Math.ceil(cw) + 1, Math.ceil(ch) + 1);
  });
  if (!whole) return cv;
  cells.forEach((y, i) => {
    const m = st.get(y + 'abc'[(i * 7 + (i % cols) * 3) % 3])!;
    c.drawImage(m, (i % cols) * cw + cw / 2 - m.width / 2, Math.floor(i / cols) * ch + ch / 2 - m.height / 2);
  });
  // kept by the room they take, so that a small rope does not push out a big cloth
  knits.set(key, cv);
  let sum = 0;
  for (const k of knits.values()) sum += k.width * k.height;
  for (const [k0, old] of knits) {
    if (sum <= CLOTHS || k0 === key) break;
    sum -= old.width * old.height;
    knits.delete(k0);
  }
  return cv;
}

// Letters for knitting, five stitches high.
const PIXELS: Record<string, string> = {
  A: '010 101 111 101 101', B: '110 101 110 101 110', C: '011 100 100 100 011', D: '110 101 101 101 110', E: '111 100 110 100 111',
  F: '111 100 110 100 100', G: '011 100 101 101 011', H: '101 101 111 101 101', I: '1 1 1 1 1', J: '001 001 001 101 010',
  K: '101 101 110 101 101', L: '100 100 100 100 111', M: '10001 11011 10101 10001 10001', N: '1001 1101 1011 1001 1001', O: '0110 1001 1001 1001 0110',
  P: '110 101 110 100 100', Q: '0110 1001 1001 1010 0101', R: '110 101 110 101 101', S: '011 100 010 001 110', T: '111 010 010 010 010',
  U: '101 101 101 101 111', V: '101 101 101 101 010', W: '10001 10001 10101 11011 10001', X: '101 101 010 101 101', Y: '101 101 010 010 010', Z: '111 001 010 100 111',
  '0': '111 101 101 101 111', '1': '01 11 01 01 01', '2': '110 001 010 100 111', '3': '110 001 010 001 110', '4': '101 101 111 001 001',
  '5': '111 100 110 001 110', '6': '011 100 111 101 111', '7': '111 001 010 010 010', '8': '111 101 111 101 111', '9': '111 101 111 001 110',
  '@': '0111 1001 1011 1010 0111', _: '000 000 000 000 111', ',': '00 00 00 01 10', '.': '0 0 0 0 1', '%': '101 001 010 100 101', '+': '000 010 111 010 000', ' ': '00 00 00 00 00',
};
export function pixels(s: string): { w: number; on: (x: number, y: number) => boolean } {
  const cols: boolean[][] = [];
  [...s.toUpperCase()].forEach((ch, i) => {
    const g = (PIXELS[ch] ?? PIXELS[' ']).split(' ');
    if (i) cols.push([]);
    for (let x = 0; x < g[0].length; x++) cols.push(g.map((r) => r[x] === '1'));
  });
  return { w: cols.length, on: (x, y) => !!cols[x]?.[y] };
}

// ---------- snow ----------
// The drift a card stands in, along its foot. Returns the y of its top, about.
export function ground(c: Ctx2, w: number, h: number, seed = 1, deep = 1): number {
  const name = seed % 2 ? 'drift-a' : 'drift-b';
  const m = META[name];
  const s = (w / m.w) * 1.02 * deep;
  if (!art(name)) {
    // not loaded yet: a plain white floor
    c.fillStyle = '#F3F3F1';
    c.fillRect(0, h - m.h * s * 0.62, w, m.h * s);
    return h - m.h * s * 0.8;
  }
  const flip = (seed >> 1) % 2 === 1;
  const n = Math.ceil(w / (m.w * s) + 0.01);
  for (let i = 0; i < n; i++) put(c, name, (i + 0.5) * m.w * s * 0.985 - (n * m.w * s * 0.985 - w) / 2, h, { s, ay: m.h, flip: flip !== (i % 2 === 1) });
  return h - m.h * s * 0.8;
}

// Snow along the top edge of something flat, x to x + w at y.
export function ledge(c: Ctx2, x: number, y: number, w: number, seed = 1, s = 1) {
  if (w < 60) return;
  const name = w < 520 * s ? 'ledge-b' : seed % 2 ? 'ledge-a' : 'ledge-c';
  const m = META[name];
  const img = art(name);
  if (!img) return;
  // the ends keep their shape, the middle is stretched or squeezed
  const end = Math.min(m.w * 0.22, (w / s) * 0.4);
  const mid = m.w - end * 2;
  const over = m.x0 * s;
  const right = (m.w - m.x1) * s;
  const total = w + over + right;
  const mw = total - end * 2 * s;
  c.save();
  c.translate(x - over, y - m.y0 * s);
  if (seed % 3 === 0) {
    c.translate(total, 0);
    c.scale(-1, 1);
  }
  c.drawImage(img, 0, 0, end, m.h, 0, 0, end * s, m.h * s);
  c.drawImage(img, end, 0, mid, m.h, end * s - 0.5, 0, mw + 1, m.h * s);
  c.drawImage(img, m.w - end, 0, end, m.h, end * s + mw, 0, end * s, m.h * s);
  c.restore();
}

// ---------- light ----------
// A field of one colour the way a studio backdrop takes light: a little brighter behind the subject.
export function backdrop(c: Ctx2, w: number, h: number, bg: string, cx = 0.5, cy = 0.4) {
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  const R = Math.hypot(w, h) * 0.62;
  const g = c.createRadialGradient(w * cx, h * cy, 0, w * cx, h * cy, R);
  if (bg === INK) {
    g.addColorStop(0, 'rgba(255, 255, 255, 0.085)');
    g.addColorStop(0.55, 'rgba(255, 255, 255, 0.02)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  } else if (bg === RED) {
    g.addColorStop(0, 'rgba(255, 120, 84, 0.34)');
    g.addColorStop(0.5, 'rgba(255, 90, 60, 0.05)');
    g.addColorStop(1, 'rgba(120, 8, 0, 0.2)');
  } else {
    g.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
    g.addColorStop(0.5, 'rgba(255, 255, 255, 0.2)');
    g.addColorStop(1, 'rgba(20, 22, 30, 0.07)');
  }
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

// A flat card lifted off the field by its shadow.
export function lifted(c: Ctx2, x: number, y: number, w: number, h: number, r: number, color: string, dark = 0.3) {
  c.save();
  c.shadowColor = `rgba(20, 4, 0, ${dark})`;
  c.shadowBlur = 54;
  c.shadowOffsetY = 26;
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
  c.restore();
}

// A thread or a ribbon from one point to another with a little slack.
export function thread(c: Ctx2, x0: number, y0: number, x1: number, y1: number, color: string, width = 3, slack = 0) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x0, y0);
  c.quadraticCurveTo((x0 + x1) / 2 + slack, (y0 + y1) / 2 + Math.abs(slack) * 0.4, x1, y1);
  c.stroke();
}

// ---------- fireworks ----------
export interface Ray {
  a: number; // where it flies
  len: number; // how far, in radii
  hot?: boolean;
}
interface Trail {
  a: number;
  hot: boolean;
  dim: number;
  dx: number; // its tip, from the middle
  dy: number;
  wide: number;
}
interface Burst {
  id: string;
  cv: HTMLCanvasElement;
  half: number;
  all: Trail[];
  kids: number;
}
// An open firework is hundreds of trails, too many to draw anew for every frame: they are drawn once and
// kept for as long as its rays are.
const bursts = new WeakMap<Ray[], Burst>();
function burstOf(rays: Ray[], R: number, full: number): Burst {
  const id = `${R}|${full}`;
  const got = bursts.get(rays);
  if (got?.id === id) return got;
  // few rays carry more sparks each, so that a small hour is a full firework too
  const kids = Math.max(2, Math.min(10, Math.round(260 / Math.max(1, rays.length))));
  const mates = Math.min(full, Math.floor(170 / Math.max(1, rays.length)));
  const half = Math.ceil(R * 1.1);
  const cv = document.createElement('canvas');
  cv.width = cv.height = half * 2;
  const c = cv.getContext('2d')!;
  c.translate(half, half);
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  const all: Trail[] = [];
  const add = (a: number, far: number, hot: boolean, dim: number) => {
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const fall = R * 0.085 * far;
    const x0 = cos * R * 0.05;
    const y0 = sin * R * 0.05;
    const x1 = cos * R * 0.92 * far;
    const y1 = sin * R * 0.92 * far;
    const wide = Math.max(R, 230) * (hot ? 0.0135 : 0.0098) * (0.45 + 0.55 * dim); // a small one is no thinner
    const at = (q: number): [number, number] => [x0 + (x1 - x0) * q, y0 + (y1 - y0) * q + fall * q * q];
    const rgb = hot ? '255, 66, 34' : '255, 244, 236';
    // three strokes, each thicker and brighter than the one under it
    for (const [from, w, al] of [[0, 0.45, 0.35], [0.34, 0.75, 0.6], [0.66, 1, 1]] as [number, number, number][]) {
      const [ax, ay] = at(from);
      const [mx, my] = at((from + 1) / 2);
      const g = c.createLinearGradient(ax, ay, x1, y1 + fall);
      g.addColorStop(0, `rgba(${rgb}, 0)`);
      g.addColorStop(1, `rgba(${rgb}, ${al * dim * (hot ? 1 : 0.86)})`);
      c.strokeStyle = g;
      c.lineWidth = wide * w;
      c.beginPath();
      c.moveTo(ax, ay);
      c.quadraticCurveTo(mx, my, x1, y1 + fall);
      c.stroke();
    }
    all.push({ a, hot, dim, dx: x1, dy: y1 + fall, wide });
  };
  rays.forEach((r, i) => {
    for (let m = 0; m < mates; m++) {
      const h = Math.abs(Math.sin(i * 12.9 + m * 78.2) * 43758.5) % 1;
      add(r.a + (h - 0.5) * 0.24, r.len * (0.5 + 0.42 * ((h * 7.7) % 1)), !!r.hot, 0.3 + 0.25 * ((h * 3.1) % 1));
    }
  });
  for (const r of rays) add(r.a, r.len, !!r.hot, 1);
  const out = { id, cv, half, all, kids };
  bursts.set(rays, out);
  return out;
}
// A spark: a stamped dot costs a tenth of a drawn one, and there are hundreds.
const dots = new Map<string, HTMLCanvasElement>();
function spark(c: Ctx2, x: number, y: number, r: number, rgb: string, al: number) {
  let cv = dots.get(rgb);
  if (!cv) {
    cv = document.createElement('canvas');
    cv.width = cv.height = 16;
    disc(cv.getContext('2d')!, 8, 8, 7, `rgb(${rgb})`);
    dots.set(rgb, cv);
  }
  const s = (r * 8) / 7;
  c.globalAlpha = al;
  c.drawImage(cv, x - s, y - s, s * 2, s * 2);
}

// A firework the way a camera with an open shutter sees it: a trail for every ray, bent a little by its
// own weight, brightest at the tip. p: how far it has opened, t: seconds, for the glitter.
export function firework(c: Ctx2, cx: number, cy: number, R: number, rays: Ray[], p: number, t: number, full = 5) {
  if (p <= 0 || onlyLooking()) return;
  const b = burstOf(rays, R, full);
  const base = c.globalAlpha;
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.imageSmoothingQuality = 'medium';
  const glow = c.createRadialGradient(cx, cy, 0, cx, cy, R * 1.05);
  glow.addColorStop(0, `rgba(255, 92, 58, ${0.34 * p})`);
  glow.addColorStop(0.35, `rgba(255, 70, 38, ${0.1 * p})`);
  glow.addColorStop(1, 'rgba(255, 59, 31, 0)');
  c.fillStyle = glow;
  c.fillRect(cx - R * 1.05, cy - R * 1.05, R * 2.1, R * 2.1);
  const s = b.half * p;
  if (p < 1) c.drawImage(b.cv, cx - s, cy - s, s * 2, s * 2);
  else c.drawImage(b.cv, Math.round(cx - s), Math.round(cy - s));
  const open = clamp((p - 0.55) / 0.45);
  b.all.forEach((r, i) => {
    const x = cx + r.dx * p;
    const y = cy + r.dy * p;
    spark(c, x, y, r.wide * (r.dim < 1 ? 0.8 : 1.2), r.hot ? '255, 190, 170' : '255, 255, 255', base * r.dim * (0.72 + 0.28 * Math.sin(t * 9 + i * 2.7)));
    if (r.dim < 1 || !open) return;
    for (let q = 0; q < b.kids; q++) {
      const h = Math.sin(i * 91.7 + q * 37.3) * 43758.5453;
      const f = h - Math.floor(h);
      const a = r.a + (f - 0.5) * 1.5;
      const d = R * (0.03 + 0.13 * ((f * 7.3) % 1)) * open;
      const al = r.hot ? 0.45 + 0.45 * Math.sin(t * 11 + q * 3 + i) : 0.4 + 0.4 * Math.sin(t * 10 + q * 2.3 + i);
      spark(c, x + Math.cos(a) * d, y + Math.sin(a) * d + d * 0.25, Math.max(R, 300) * (0.0026 + 0.0036 * ((f * 13.1) % 1)), r.hot ? '255, 110, 80' : '255, 246, 240', base * al);
    }
  });
  c.restore();
}