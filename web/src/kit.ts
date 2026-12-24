// Drawing kit for the cards: three colours, one typeface, motion. Everything is drawn on a
// 1080x1920 canvas so a card on screen and its exported PNG are the same picture.
import type { Recap, SiteConfig } from '../../shared/types.ts';

export const W = 1080;
export const H = 1920;
export const BPM = 80;
export const BEAT = 60 / BPM;
export const FINAL = 99; // time at which every animation has settled (used for export)

export const INK = '#0B0B0C';
export const WHITE = '#FFFFFF';
export const SNOW = '#F3F3F1'; // the light field
export const RED = '#FF3B1F'; // the one colour

export interface Theme {
  bg: string;
  fg: string;
  acc: string; // the highlight on this field
}
export const T = {
  dark: { bg: INK, fg: WHITE, acc: RED },
  light: { bg: SNOW, fg: INK, acc: RED },
  red: { bg: RED, fg: INK, acc: WHITE },
} satisfies Record<string, Theme>;

export const FONT = '"Inter Tight Variable", "Inter Tight", system-ui, sans-serif';

export async function loadFonts() {
  await Promise.all([400, 500, 600, 700, 800, 900].map((w) => document.fonts.load(`${w} 60px ${FONT}`))).catch(() => {});
}
export type Ctx2 = CanvasRenderingContext2D;

// What a card gets to draw with.
export interface K {
  c: Ctx2;
  r: Recap;
  cfg: SiteConfig;
  th: Theme;
  t: number; // seconds since the card opened
  pulse: number; // 0..1, the beat of the music
  i: number;
  n: number;
  portrait: () => HTMLCanvasElement; // the profile picture, square
  who: (handle: string) => HTMLCanvasElement; // someone else's picture, or their first letter
  live: boolean; // on screen (false when exporting a still)
  avatar?: CanvasImageSource | null;
  answer: number | null; // picked option on guess cards
  hits: { x: number; y: number; w: number; h: number }[]; // filled by guess cards for tap testing
  pic?: (tall?: boolean) => HTMLCanvasElement; // the share picture in the style and orientation picked on the last card (tall: always the tall one)
  roomy?: boolean; // the last card has one more row of buttons under the picture (the reach), so it is drawn smaller
  full?: boolean; // the last card's buttons stand beside it (a wide screen), so the picture takes the whole card
  snowT?: number; // the clock the snow falls by, running across cards (none: a still, the snow frozen)
}

// ---------- colour ----------
export function fade(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

// ---------- motion ----------
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const outCubic = (x: number) => 1 - (1 - clamp(x)) ** 3;
export const outExpo = (x: number) => (clamp(x) >= 1 ? 1 : 1 - 2 ** (-10 * clamp(x)));
export const outBack = (x: number) => {
  const c = 1.4;
  const y = clamp(x) - 1;
  return 1 + (c + 1) * y ** 3 + c * y ** 2;
};
export const prog = (t: number, at: number, dur = 0.45) => clamp((t - at) / dur);

// Fade and rise.
export function rise(k: K, at: number, fn: () => void, dy = 50, dur = 0.55) {
  const p = outExpo(prog(k.t, at, dur));
  if (p <= 0) return;
  k.c.save();
  k.c.globalAlpha *= clamp(prog(k.t, at, dur * 0.6));
  k.c.translate(0, (1 - p) * dy);
  fn();
  k.c.restore();
}
// Scale up into place around a point.
export function pop(k: K, at: number, cx: number, cy: number, fn: () => void, dur = 0.55, from = 0.82) {
  const x = prog(k.t, at, dur);
  if (x <= 0) return;
  const s = from + (1 - from) * outBack(x);
  k.c.save();
  k.c.globalAlpha *= clamp(x * 3);
  k.c.translate(cx, cy);
  k.c.scale(s, s);
  k.c.translate(-cx, -cy);
  fn();
  k.c.restore();
}
export const counted = (k: K, at: number, v: number, dur = 1.1) => v * outExpo(prog(k.t, at, dur));

// ---------- type ----------
export interface TextOpt {
  size: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  maxW?: number; // shrink to fit
  track?: number; // letter spacing, px; default tightens with size
  top?: boolean; // y is the top of the capitals instead of the baseline
}
const CAP = 0.727;
const setFont = (c: Ctx2, o: TextOpt, size = o.size) => {
  c.font = `${o.weight ?? 800} ${size}px ${FONT}`;
  (c as any).letterSpacing = `${(o.track ?? (size >= 64 ? -0.034 : size >= 36 ? -0.018 : -0.004) * size).toFixed(2)}px`;
  // tight letters need the words a little further apart
  (c as any).wordSpacing = `${(o.track === undefined && size >= 36 ? size * 0.045 : 0).toFixed(2)}px`;
};
const plain = (c: Ctx2) => {
  (c as any).letterSpacing = '0px';
  (c as any).wordSpacing = '0px';
};

// ---------- the words and the snow ----------
// A flake standing still beside a letter reads as a speck, or as an accent over it. So a still is drawn twice:
// on a scrap of canvas, to learn where its words are, and then for good without the flakes at those places.
// Snow that moves passes behind the words as it is.
interface Spot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
let finding: Spot[] | null = null;
let words: Spot[] = [];
let scrap: Ctx2 | null = null;

// A place no flake may stand in: around words, or a whole row of a table.
export function noSnow(c: Ctx2, x0: number, y0: number, x1: number, y1: number) {
  if (!finding) return;
  const t = c.getTransform();
  const at = [x0, x1].flatMap((x) => [y0, y1].map((y) => [t.a * x + t.c * y + t.e, t.b * x + t.d * y + t.f]));
  const xs = at.map((q) => q[0]);
  const ys = at.map((q) => q[1]);
  finding.push({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
}
// (called with the font of the words still set; more room at the sides, where a flake would pass for a full stop)
function wrote(c: Ctx2, s: string, x: number, y: number, size: number) {
  if (!finding) return;
  const m = c.measureText(s);
  const air = 8 + size * 0.1;
  const side = Math.min(80, 14 + size * 0.6);
  noSnow(c, x - m.actualBoundingBoxLeft - side, y - m.actualBoundingBoxAscent - air, x + m.actualBoundingBoxRight + side, y + m.actualBoundingBoxDescent + air);
}
export const onWords = (x: number, y: number, r: number) => words.some((q) => x > q.x0 - r && x < q.x1 + r && y > q.y0 - r && y < q.y1 + r);
// The first of the two passes, for things that take long to draw and have no words on them.
export const onlyLooking = () => finding !== null;

export function aroundWords(c: Ctx2, paint: (c: Ctx2) => void) {
  if (!scrap) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1;
    scrap = cv.getContext('2d')!;
  }
  // (the last card has a share picture on it, so one still can be drawn in the middle of another)
  const before: [Spot[] | null, Spot[]] = [finding, words];
  const found: Spot[] = [];
  scrap.save();
  try {
    scrap.setTransform(1, 0, 0, 1, 0, 0);
    finding = found;
    words = [];
    paint(scrap);
    finding = null;
    words = found;
    paint(c);
  } finally {
    scrap.restore();
    [finding, words] = before;
  }
}

// Draws one line; returns the size it ended up with.
export function text(c: Ctx2, s: string, x: number, y: number, o: TextOpt): number {
  let size = o.size;
  setFont(c, o, size);
  if (o.maxW) {
    const w = c.measureText(s).width;
    if (w > o.maxW) {
      size = Math.floor((size * o.maxW) / w);
      setFont(c, o, size);
    }
  }
  c.fillStyle = o.color ?? INK;
  c.textAlign = o.align ?? 'left';
  c.textBaseline = 'alphabetic';
  const base = o.top ? y + size * CAP : y;
  c.fillText(s, x, base);
  wrote(c, s, x, base, size);
  plain(c);
  return size;
}

export function widthOf(c: Ctx2, s: string, o: TextOpt): number {
  setFont(c, o);
  const w = c.measureText(s).width;
  plain(c);
  return w;
}
// Largest size up to `o.size` at which the line fits the width.
export const fitSize = (c: Ctx2, s: string, maxW: number, o: TextOpt) => Math.min(o.size, Math.floor((o.size * maxW) / Math.max(1, widthOf(c, s, o))));

export type Seg = [string, string?]; // words, colour

// Lays words out in lines. A word wider than the column is cut hard.
function layout(c: Ctx2, segs: Seg[], maxW: number, o: TextOpt) {
  setFont(c, o);
  const space = c.measureText(' ').width;
  const lines: { w: string; color?: string; x: number }[][] = [[]];
  let x = 0;
  const put = (w: string, color?: string) => {
    const ww = c.measureText(w).width;
    // a comma that opens a piece of another colour stays with the word before it
    if (x > 0 && /^[,.:;!?]+$/.test(w)) x -= space;
    else if (x > 0 && x + ww > maxW) {
      lines.push([]);
      x = 0;
    }
    lines[lines.length - 1].push({ w, color, x });
    x += ww + space;
  };
  for (const [s, color] of segs)
    for (const para of s.split('\n').entries()) {
      if (para[0] > 0) {
        lines.push([]);
        x = 0;
      }
      for (let w of para[1].split(/[ \t]+/).filter(Boolean)) {
        while (c.measureText(w).width > maxW && w.length > 4) {
          let cut = w.length - 1;
          while (cut > 4 && c.measureText(w.slice(0, cut)).width > maxW) cut--;
          put(w.slice(0, cut), color);
          w = w.slice(cut);
        }
        put(w, color);
      }
    }
  plain(c);
  return lines.filter((l, i) => l.length || i === 0);
}

export type ParaOpt = TextOpt & { lh?: number; maxLines?: number; balance?: boolean };
export const lineH = (o: ParaOpt, size = o.size) => size * (o.lh ?? (size >= 64 ? 1.02 : 1.3));

// A sentence in which some words carry a colour. y is the top of the first line; returns the height.
// Same number of lines, but of more even length: no word left alone at the end.
function balanced(c: Ctx2, segs: Seg[], maxW: number, o: ParaOpt) {
  const greedy = layout(c, segs, maxW, o);
  if (!o.balance || greedy.length < 2) return greedy;
  for (const f of [0.56, 0.64, 0.72, 0.8, 0.88]) {
    const tight = layout(c, segs, maxW * f, o);
    if (tight.length === greedy.length) return tight;
  }
  return greedy;
}

export function say(c: Ctx2, segs: Seg[], x: number, y: number, maxW: number, o: ParaOpt): number {
  let lines = balanced(c, segs, maxW, o);
  const max = o.maxLines ?? 99;
  if (lines.length > max) {
    lines = lines.slice(0, max);
    const last = lines[max - 1];
    last[last.length - 1].w = last[last.length - 1].w.replace(/[\s,.;:]+$/, '') + '…';
  }
  setFont(c, o);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  const lh = lineH(o);
  lines.forEach((ln, i) => {
    const lw = ln.length ? ln[ln.length - 1].x + c.measureText(ln[ln.length - 1].w).width : 0;
    const off = o.align === 'center' ? -lw / 2 : o.align === 'right' ? -lw : 0;
    for (const w of ln) {
      c.fillStyle = w.color ?? o.color ?? INK;
      c.fillText(w.w, x + off + w.x, y + o.size * CAP + i * lh);
      wrote(c, w.w, x + off + w.x, y + o.size * CAP + i * lh, o.size);
    }
  });
  plain(c);
  return (lines.length - 1) * lh + o.size * CAP;
}
export const sayHeight = (c: Ctx2, segs: Seg[], maxW: number, o: ParaOpt) => (Math.min(o.maxLines ?? 99, layout(c, segs, maxW, o).length) - 1) * lineH(o) + o.size * CAP;

export const para = (c: Ctx2, s: string, x: number, y: number, maxW: number, o: ParaOpt) => say(c, [[s]], x, y, maxW, o);

// Biggest size at which the block fits the box.
export function fitPara(c: Ctx2, s: string, maxW: number, maxH: number, o: ParaOpt, min = 28): number {
  let size = o.size;
  while (size > min && sayHeight(c, [[s]], maxW, { ...o, size }) > maxH) size -= 4;
  return size;
}

// ---------- shapes ----------
export function rect(c: Ctx2, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
export function rr(c: Ctx2, x: number, y: number, w: number, h: number, r: number, color: string, line = 0) {
  if (w <= 0 || h <= 0) return;
  c.beginPath();
  c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  if (line) {
    c.strokeStyle = color;
    c.lineWidth = line;
    c.stroke();
  } else {
    c.fillStyle = color;
    c.fill();
  }
}
export function disc(c: Ctx2, cx: number, cy: number, r: number, color: string, line = 0) {
  if (r <= 0) return;
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  if (line) {
    c.strokeStyle = color;
    c.lineWidth = line;
    c.stroke();
  } else {
    c.fillStyle = color;
    c.fill();
  }
}

// ---------- profile picture ----------
// Square, cover-cropped; without a picture, the first letter on a dark tile.
export function makePortrait(img: CanvasImageSource | null, letter: string, size = 640): () => HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d')!;
  const iw = (img as HTMLImageElement | null)?.naturalWidth || (img as HTMLCanvasElement | null)?.width || 0;
  const ih = (img as HTMLImageElement | null)?.naturalHeight || (img as HTMLCanvasElement | null)?.height || 0;
  if (img && iw && ih) {
    const s = Math.min(iw, ih);
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, (iw - s) / 2, (ih - s) / 2, s, s, 0, 0, size, size);
  } else {
    c.fillStyle = '#26262A';
    c.fillRect(0, 0, size, size);
    c.fillStyle = WHITE;
    c.font = `800 ${size * 0.5}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.fillText(letter.toUpperCase(), size / 2, size * 0.68);
  }
  return () => cv;
}

// cors: for pictures straight from X's image host, so the canvas stays exportable.
export function loadImage(src: string, cors = false): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const im = new Image();
    if (cors) im.crossOrigin = 'anonymous';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}

export const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
export const cleanPost = (s: string) => s.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
