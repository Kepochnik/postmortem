// Drawing kit for the cards: three colours, one typeface, motion. Everything is drawn on a
// 1080x1920 canvas so a card on screen and its exported PNG are the same picture.
import type { Recap, SiteConfig } from '../../shared/types.ts';
import { WINTER, capCircle, pale, snowInk } from './snow.ts';

export const W = 1080;
export const H = 1920;
export const BPM = 128;
export const BEAT = 60 / BPM;
export const FINAL = 99; // time at which every animation has settled (used for export)

export const INK = '#0B0B0C';
export const WHITE = '#FFFFFF';
export const SNOW = '#F3F3F1'; // the light field
export const RED = '#FF3B1F'; // the one colour
export const MIST = '#DCDCD8'; // quiet shapes on the light field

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
  pulse: number; // 0..1, kick drum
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
  (c as any).letterSpacing = `${(o.track ?? (size >= 64 ? -0.04 : size >= 36 ? -0.02 : -0.005) * size).toFixed(2)}px`;
};
export const capHeight = (o: TextOpt, size = o.size) => size * CAP;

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
  c.fillText(s, x, o.top ? y + size * CAP : y);
  (c as any).letterSpacing = '0px';
  return size;
}

export function widthOf(c: Ctx2, s: string, o: TextOpt): number {
  setFont(c, o);
  const w = c.measureText(s).width;
  (c as any).letterSpacing = '0px';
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
    if (x > 0 && x + ww > maxW) {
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
  (c as any).letterSpacing = '0px';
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
    }
  });
  (c as any).letterSpacing = '0px';
  return (lines.length - 1) * lh + o.size * CAP;
}
export const sayHeight = (c: Ctx2, segs: Seg[], maxW: number, o: ParaOpt) => (Math.min(o.maxLines ?? 99, layout(c, segs, maxW, o).length) - 1) * lineH(o) + o.size * CAP;

export const para = (c: Ctx2, s: string, x: number, y: number, maxW: number, o: ParaOpt) => say(c, [[s]], x, y, maxW, o);

// ---------- winter: snow settled on big letters ----------
// Called with the same arguments as say() and text(), colours included, after them: the snow lies on
// what they drew. Small type and white letters hold none (see pale). alpha: for snow still settling.
export function snowSay(c: Ctx2, segs: Seg[], x: number, y: number, maxW: number, o: ParaOpt, alpha = 1) {
  if (!WINTER || o.size < 56) return;
  const on = segs.map(([, color]) => !pale(color ?? o.color ?? INK));
  if (!on.some(Boolean)) return;
  const plain: Seg[] = segs.map(([s]) => [s]);
  // the white words are laid out with the rest but leave no ink to settle on
  const mask: Seg[] = segs.map(([s], i) => [s, on[i] ? '#000' : 'rgba(0,0,0,0)']);
  const h = sayHeight(c, plain, maxW, o);
  const lh = lineH(o);
  const lines = Math.round((h - o.size * CAP) / lh) + 1;
  const left = o.align === 'center' ? x - maxW / 2 : o.align === 'right' ? x - maxW : x;
  const box = { x: left - o.size * 0.1, y: y - o.size * 0.3, w: maxW + o.size * 0.2, h: h + o.size * 0.6 };
  const bands = Array.from({ length: lines }, (_, i): [number, number] => {
    const base = y + o.size * CAP + i * lh;
    return [base - o.size * 0.98, base + o.size * 0.25];
  });
  const key = `s|${plain.map((s) => s[0]).join('\u0001')}|${on.map(Number).join('')}|${o.size}|${o.weight ?? 800}|${Math.round(maxW)}|${o.align ?? ''}|${o.lh ?? ''}|${o.balance ?? ''}|${o.maxLines ?? ''}|${o.track ?? ''}`;
  const rel = { ...box, x: box.x - x, y: box.y - y };
  c.save();
  c.translate(x, y);
  snowInk(c, key, rel, bands.map(([a, b]): [number, number] => [a - y, b - y]), o.size, (cc) => say(cc, mask, 0, 0, maxW, { ...o, color: '#000' }), alpha);
  c.restore();
}

export function snowText(c: Ctx2, s: string, x: number, y: number, o: TextOpt, alpha = 1) {
  if (!WINTER || pale(o.color ?? INK)) return;
  let size = o.size;
  if (o.maxW) {
    const w = widthOf(c, s, o);
    if (w > o.maxW) size = Math.floor((size * o.maxW) / w);
  }
  if (size < 56) return;
  const w = widthOf(c, s, { ...o, size });
  const left = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0;
  const base = o.top ? size * CAP : 0;
  const box = { x: left - size * 0.1, y: base - size * 1.05, w: w + size * 0.2, h: size * 1.35 };
  const key = `t|${s}|${size}|${o.weight ?? 800}|${o.align ?? ''}|${o.top ?? ''}|${o.track ?? ''}`;
  c.save();
  c.translate(x, y);
  snowInk(c, key, box, [[base - size * 0.98, base + size * 0.25]], size, (cc) => text(cc, s, 0, 0, { ...o, size, maxW: undefined, color: '#000' }), alpha);
  c.restore();
}

// How settled the snow on something that appeared at `at` is: none until its animation is over,
// then it fades in. A still has it all.
export const settled = (k: K, at: number) => (k.live ? clamp((k.t - at - 1.15) / 0.5) : 1);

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

// The profile picture in a circle.
export function face(k: K, at: number, cx: number, cy: number, r: number, ring?: string) {
  const c = k.c;
  pop(k, at, cx, cy, () => {
    if (ring) disc(c, cx, cy, r + Math.max(8, r * 0.06), ring);
    c.save();
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.clip();
    c.drawImage(k.portrait(), cx - r, cy - r, r * 2, r * 2);
    c.restore();
    capCircle(c, cx, cy, r + (ring ? Math.max(8, r * 0.06) : 0), 3);
  });
}

// ---------- the circle: you in the middle, the people you talk to around you ----------
// Three closest on the inner ring with their rank, up to eight more on the outer ring.
export function circleOf(
  c: Ctx2, cx: number, cy: number, s: number, me: HTMLCanvasElement, people: { handle: string }[], who: (h: string) => HTMLCanvasElement,
  dark: boolean, t = FINAL, spin = 0,
) {
  const R1 = 225 * s;
  const R2 = 372 * s;
  const fg = dark ? WHITE : INK;
  [R1, R2].forEach((R, i) => {
    const p = outCubic(prog(t, 0.4 + i * 0.15, 0.9));
    if (p <= 0) return;
    c.strokeStyle = fade(fg, dark ? 0.16 : 0.14);
    c.lineWidth = 3 * s;
    c.beginPath();
    c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
    c.stroke();
  });
  const pic = (img: HTMLCanvasElement, x: number, y: number, r: number, ring: string, line: number, at: number) => {
    const g = outBack(prog(t, at, 0.5));
    if (g <= 0) return;
    const rad = r * g;
    disc(c, x, y, rad + line, ring);
    c.save();
    c.beginPath();
    c.arc(x, y, rad, 0, Math.PI * 2);
    c.clip();
    c.drawImage(img, x - rad, y - rad, rad * 2, rad * 2);
    c.restore();
    capCircle(c, x, y, r + line, Math.round(at * 100), g); // `at` tells the faces apart, and holds still while they turn
  };
  pic(me, cx, cy, 118 * s, dark ? RED : INK, 8 * s, 0.3);
  const A1 = 80 * s;
  people.slice(0, 3).forEach((p, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 3 + spin;
    const x = cx + Math.cos(a) * R1;
    const y = cy + Math.sin(a) * R1;
    pic(who(p.handle), x, y, A1, i === 0 ? RED : fg, 6 * s, 0.7 + i * 0.12);
    const g = outBack(prog(t, 0.95 + i * 0.12, 0.4));
    if (g < 0.1) return;
    const bx = x + A1 * 0.74;
    const by = y + A1 * 0.74;
    disc(c, bx, by, 27 * s * g, i === 0 ? RED : fg);
    text(c, String(i + 1), bx, by + 11 * s * g, { size: 31 * s * g, weight: 800, color: i === 0 ? INK : dark ? INK : WHITE, align: 'center', track: 0 });
  });
  // the outer ring is numbered too, so every face can be found in the list of names
  const A2 = 54 * s;
  const rest = people.slice(3, 11);
  rest.forEach((p, i) => {
    const a = -Math.PI / 2 + Math.PI / rest.length + (i * Math.PI * 2) / rest.length - spin * 0.6;
    const x = cx + Math.cos(a) * R2;
    const y = cy + Math.sin(a) * R2;
    pic(who(p.handle), x, y, A2, dark ? INK : WHITE, 5 * s, 1.1 + i * 0.07);
    const g = outBack(prog(t, 1.25 + i * 0.07, 0.4));
    if (g < 0.1) return;
    const bx = x + A2 * 0.72;
    const by = y + A2 * 0.72;
    disc(c, bx, by, 21 * s * g, fg);
    text(c, String(i + 4), bx, by + 8.6 * s * g, { size: 24 * s * g, weight: 800, color: dark ? INK : WHITE, align: 'center', track: 0 });
  });
  return R2 + 59 * s; // how far the circle reaches from its centre
}

// ---------- the frame every card shares ----------
export const L = 80; // side margin
export const CW = W - L * 2; // column width

export function chrome(k: K, label: string) {
  const { c, th, r, cfg } = k;
  rect(c, 0, 0, W, H, th.bg);
  const o: TextOpt = { size: 32, weight: 600, color: fade(th.fg, 0.62) };
  text(c, label, L, 156, o);
  text(c, r.demo ? 'Demo data' : '@' + r.user.handle, W - L, 156, { ...o, align: 'right', maxW: 420 });
  brand(c, cfg, th.fg, L, H - 132, CW);
}

export function brand(c: Ctx2, cfg: SiteConfig, color: string, x: number, y: number, w: number, scale = 1) {
  text(c, 'postmortem', x, y, { size: 44 * scale, weight: 800, color });
  text(c, cfg.host || `by @${cfg.promo}`, x + w, y, { size: 30 * scale, weight: 600, color: fade(color, 0.62), align: 'right' });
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
