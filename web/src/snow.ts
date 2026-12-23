// Winter. Snow falls on the site and settles on whatever it lands on: buttons and plashki, faces,
// cards and the big letters, on the page and in the report's cards, pictures and video.
// It is on from the first of December to the fifteenth of January; ?snow=1 or ?snow=0 in the
// address forces it either way, to look at it out of season.

const forced = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('snow');
const today = new Date();
export const WINTER = forced === '1' || (forced !== '0' && (today.getMonth() === 11 || (today.getMonth() === 0 && today.getDate() <= 15)));

type Ctx2 = CanvasRenderingContext2D;
export const STILL = 7.4; // the moment the snow of a still picture is frozen at

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const f1 = (v: number) => Math.round(v * 10) / 10;

// A colour too light to carry snow: on white letters white snow is lost, and all that is left of it is
// its grey shade, which reads as dirt. Takes #rgb, #rrggbb, rgb() and rgba() (the alpha is ignored).
export function pale(color: string): boolean {
  let v: number[] = [];
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((d) => d + d).join('') : hex[1];
    v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else v = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  if (v.length < 3) return false;
  const lin = (u: number) => ((u /= 255) <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(v[0]) + 0.7152 * lin(v[1]) + 0.0722 * lin(v[2]) > 0.5;
}

export function hashOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Smooth noise along a line, from 0 to 1.
function wobble(seed: number) {
  const r = rng(seed);
  const v = Array.from({ length: 97 }, r);
  return (x: number) => {
    const i = Math.floor(x);
    const t = x - i;
    const a = v[((i % 97) + 97) % 97];
    const b = v[(((i + 1) % 97) + 97) % 97];
    return a + (b - a) * t * t * (3 - 2 * t);
  };
}

// ---------- snow lying on a surface ----------

interface Outline {
  d: string; // SVG path data, so the same shape serves a canvas (Path2D) and the page (<path>)
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

// Snow along a surface, given left to right as x and the surface's height there. It is about T deep
// where the surface is level and thins out where it falls away, it is lumpy on top, and its lip
// hangs a little over the edge, with a drip or two where the surface is flat.
function outline(xs: number[], top: number[], T: number, seed: number, drips: number): Outline | null {
  const n = xs.length;
  if (n < 3 || xs[n - 1] - xs[0] < T * 0.7) return null;
  const step = (xs[n - 1] - xs[0]) / (n - 1);
  const big = wobble(seed);
  const fine = wobble(seed + 1);
  const lip = wobble(seed + 2);
  const r = rng(seed + 3);
  const k = Math.max(1, Math.round((T * 0.5) / step));
  const hold: number[] = [];
  const th: number[] = [];
  const ov: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - k);
    const b = Math.min(n - 1, i + k);
    const s = (top[b] - top[a]) / Math.max(1e-6, xs[b] - xs[a]);
    const level = clamp((1 / Math.hypot(1, s) - 0.34) / 0.66) ** 0.8;
    const e = Math.min(xs[i] - xs[0], xs[n - 1] - xs[i]);
    const h = level * Math.sqrt(clamp(e / (T * 0.85)));
    const x = xs[i];
    hold.push(h);
    th.push(T * h * (0.56 + 0.32 * big(x / (T * 2.4)) + 0.16 * fine(x / (T * 0.75))));
    ov.push(T * h * (0.1 + 0.12 * lip(x / (T * 1.5))));
  }
  // a skyline read off pixels is ragged, so the depth is evened out a little
  const sm = Math.max(1, Math.round((T * 0.3) / step));
  const even = th.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let j = Math.max(0, i - sm); j <= Math.min(n - 1, i + sm); j++) {
      s += th[j];
      c++;
    }
    return s / c;
  });
  let free: number[] = [];
  for (let i = 0; i < n; i++) if (hold[i] > 0.9) free.push(i);
  for (let q = 0; q < drips && free.length; q++) {
    const cx = xs[free[Math.floor(r() * free.length)]];
    const dw = T * (0.28 + 0.18 * r());
    const dl = T * (0.32 + 0.5 * r());
    for (let i = 0; i < n; i++) {
      const u = (xs[i] - cx) / dw;
      if (u > -1 && u < 1) ov[i] += dl * Math.sqrt(1 - u * u);
    }
    free = free.filter((i) => Math.abs(xs[i] - cx) > dw * 4);
  }
  let d = `M${f1(xs[0])} ${f1(top[0])}`;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = top[i] - even[i];
    y0 = Math.min(y0, y);
    d += `L${f1(xs[i])} ${f1(y)}`;
  }
  for (let i = n - 1; i >= 0; i--) {
    const y = top[i] + ov[i];
    y1 = Math.max(y1, y);
    d += `L${f1(xs[i])} ${f1(y)}`;
  }
  return { d: d + 'Z', x0: xs[0], x1: xs[n - 1], y0, y1 };
}

// The top edge of a box with rounded corners, measured down from its top, at x across it.
function edge(x: number, w: number, R: number) {
  if (x < R) return R - Math.sqrt(Math.max(0, R * R - (R - x) ** 2));
  if (x > w - R) return R - Math.sqrt(Math.max(0, R * R - (x - (w - R)) ** 2));
  return 0;
}

function boxOutline(w: number, h: number, r: number, T: number, seed: number, step = Math.max(0.75, T / 7)) {
  const R = clamp(r, 0, Math.min(w, h) / 2);
  const xs: number[] = [];
  const top: number[] = [];
  const n = Math.max(3, Math.ceil(w / step) + 1);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * w;
    xs.push(x);
    top.push(edge(x, w, R));
  }
  return outline(xs, top, T, seed, Math.min(3, Math.floor(w / (T * 8))));
}

// Snow catches the light on top and goes blue-grey where it hangs over, with a soft shadow under it.
function paint(c: Ctx2, outs: Outline[], T: number) {
  c.save();
  c.shadowColor = 'rgba(6, 16, 32, 0.2)';
  c.shadowBlur = Math.max(1.5, T * 0.4);
  c.shadowOffsetY = Math.max(0.8, T * 0.12);
  for (const o of outs) {
    const g = c.createLinearGradient(0, o.y0, 0, o.y1);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.6, '#F7F9FC');
    g.addColorStop(1, '#DDE5ED');
    c.fillStyle = g;
    c.fill(new Path2D(o.d));
  }
  c.restore();
}

interface Sprite {
  cv: HTMLCanvasElement;
  x: number; // where its corner goes, from the point it belongs to
  y: number;
}
const kept = new Map<string, Sprite | null>();
function remember(key: string, make: () => Sprite | null): Sprite | null {
  let s = kept.get(key);
  if (s === undefined) {
    s = make();
    if (kept.size > 260) kept.delete(kept.keys().next().value!);
    kept.set(key, s);
  }
  return s;
}
function render(outs: Outline[], T: number): Sprite | null {
  if (!outs.length) return null;
  const pad = Math.ceil(T * 1.2 + 4);
  const x0 = Math.floor(Math.min(...outs.map((o) => o.x0)) - pad);
  const x1 = Math.ceil(Math.max(...outs.map((o) => o.x1)) + pad);
  const y0 = Math.floor(Math.min(...outs.map((o) => o.y0)) - pad);
  const y1 = Math.ceil(Math.max(...outs.map((o) => o.y1)) + pad);
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, x1 - x0);
  cv.height = Math.max(1, y1 - y0);
  const c = cv.getContext('2d')!;
  c.translate(-x0, -y0);
  paint(c, outs, T);
  return { cv, x: x0, y: y0 };
}

// Snow on a box with rounded corners (a plashka, a button, a card), lying along its top edge.
// T: how deep it lies; by default as the box allows, a low or narrow one holds less.
export function capRect(c: Ctx2, x: number, y: number, w: number, h: number, r: number, seed = 1, T = clamp(Math.min(h * 0.2, w * 0.12), 3, 26)) {
  if (!WINTER || w < 10 || h < 6) return;
  const R = Math.round(clamp(r, 0, Math.min(w, h) / 2));
  const t = Math.round(T);
  const s = remember(`r${Math.round(w)}r${R}t${t}s${seed}`, () => {
    const o = boxOutline(Math.round(w), R * 2 + 1, R, t, seed * 977 + 13);
    return o ? render([o], t) : null;
  });
  if (s) c.drawImage(s.cv, x + s.x, y + s.y);
}

// Snow on a round thing (a face), on its top. scale: for one that is popping into place.
export function capCircle(c: Ctx2, cx: number, cy: number, R: number, seed = 1, scale = 1) {
  if (!WINTER || R < 6 || scale <= 0) return;
  const T = clamp(R * 0.17, 3, 40);
  const s = remember(`c${Math.round(R)}s${seed}`, () => {
    const n = Math.max(14, Math.ceil((R * 1.94) / Math.max(0.75, T / 7)));
    const xs: number[] = [];
    const top: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = -R * 0.97 + (i / (n - 1)) * R * 1.94;
      xs.push(x);
      top.push(-Math.sqrt(Math.max(0, R * R - x * x)));
    }
    const o = outline(xs, top, T, seed * 977 + Math.round(R), 1);
    return o ? render([o], T) : null;
  });
  if (!s) return;
  if (scale === 1) return void c.drawImage(s.cv, cx + s.x, cy + s.y);
  c.save();
  c.translate(cx, cy);
  c.scale(scale, scale);
  c.drawImage(s.cv, s.x, s.y);
  c.restore();
}

// Snow on the top of an oval (rx across, ry up and down).
export function capOval(c: Ctx2, cx: number, cy: number, rx: number, ry: number, seed = 1) {
  if (!WINTER || rx < 8) return;
  const T = clamp(ry * 0.3, 4, 26);
  const s = remember(`o${Math.round(rx)}x${Math.round(ry)}s${seed}`, () => {
    const n = Math.max(14, Math.ceil((rx * 1.94) / Math.max(0.75, T / 7)));
    const xs: number[] = [];
    const top: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = -rx * 0.97 + (i / (n - 1)) * rx * 1.94;
      xs.push(x);
      top.push(-ry * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)));
    }
    const o = outline(xs, top, T, seed * 977 + 5, Math.min(2, Math.floor(rx / (T * 5))));
    return o ? render([o], T) : null;
  });
  if (s) c.drawImage(s.cv, cx + s.x, cy + s.y);
}

// Snow on whatever is drawn on an alpha canvas: it settles on the highest ink in each column of
// every band (a line of letters), where the shape is level enough to hold it.
// (`k` is the scale `src` was drawn at against the snow's own units: the outline comes back in those)
function skySnow(src: HTMLCanvasElement, bands: [number, number][], T: number, seed: number, k = 1): Sprite | null {
  const w = src.width;
  const h = src.height;
  let a: Uint8ClampedArray;
  try {
    a = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  } catch {
    return null;
  }
  const r = rng(seed);
  const outs: Outline[] = [];
  for (const [b0, b1] of bands) {
    const ya = clamp(Math.floor(b0 * k), 0, h - 1);
    const yb = clamp(Math.ceil(b1 * k), 0, h - 1);
    const sky = new Float64Array(w).fill(NaN);
    for (let x = 0; x < w; x++)
      for (let y = ya; y <= yb; y++)
        if (a[(y * w + x) * 4 + 3] > 110) {
          sky[x] = y;
          break;
        }
    let i = 0;
    while (i < w) {
      if (Number.isNaN(sky[i])) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < w && !Number.isNaN(sky[j + 1]) && Math.abs(sky[j + 1] - sky[j]) < T * 1.4 * k) j++;
      if (j - i >= 2) {
        const xs: number[] = [];
        const top: number[] = [];
        for (let x = i; x <= j; x++) {
          let s = 0;
          let c = 0;
          for (let q = Math.max(i, x - 1); q <= Math.min(j, x + 1); q++) {
            s += sky[q];
            c++;
          }
          xs.push((x + 0.5) / k);
          top.push(s / c / k);
        }
        const o = outline(xs, top, T, seed + i * 131, j - i > T * 6 * k && r() < 0.45 ? 1 : 0);
        if (o) outs.push(o);
      }
      i = j + 1;
    }
  }
  return render(outs, T);
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
// Snow on letters drawn by `draw` inside the box (lines of text, one band each), worked out once and
// kept. The key names the text and its setting, not where it stands, so it is drawn relative to the box.
export function snowInk(c: Ctx2, key: string, box: Box, bands: [number, number][], size: number, draw: (cc: Ctx2) => void, alpha = 1) {
  if (!WINTER || alpha <= 0) return;
  const T = clamp(size * 0.075, 3, 34);
  const s = remember('i' + key, () => {
    const M = Math.ceil(T * 2.6);
    const w = Math.ceil(box.w) + M * 2;
    const h = Math.ceil(box.h) + M * 2;
    if (w * h > 8e6) return null;
    // big letters are read at half size: reading the pixels back is the slow part, it happens in
    // the middle of a playing card, and their snow needs no finer grain than that
    const k = size >= 100 ? 0.5 : 1;
    const src = document.createElement('canvas');
    src.width = Math.ceil(w * k);
    src.height = Math.ceil(h * k);
    const sc = src.getContext('2d', { willReadFrequently: true })!;
    sc.scale(k, k);
    sc.translate(M - box.x, M - box.y);
    draw(sc);
    const sp = skySnow(src, bands.map(([a, b]) => [a - box.y + M, b - box.y + M]), T, hashOf(key), k);
    return sp && { cv: sp.cv, x: sp.x - M, y: sp.y - M };
  });
  if (!s) return;
  c.save();
  c.globalAlpha *= alpha;
  c.drawImage(s.cv, box.x + s.x, box.y + s.y);
  c.restore();
}

// ---------- falling snow ----------

interface Flake {
  x: number;
  y: number;
  s: number; // drawn size
  v: number; // fall, px a second
  a: number; // opacity
  amp: number; // sway
  f: number;
  p: number;
  kind: number; // 0 a small dot, 1 a big soft one, 2 a crystal
  rot: number;
  spin: number;
}
const dots: HTMLCanvasElement[] = [];
const stars: HTMLCanvasElement[] = [];

// A soft white ball with a faint shadow under it: on a dark field the shadow disappears, on a light
// one it is what shows the flake.
function dot(size: number, soft: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d')!;
  const r = size / 2;
  const R = r * 0.5;
  c.shadowColor = 'rgba(10, 20, 36, 0.28)';
  c.shadowBlur = r * 0.3;
  c.shadowOffsetY = r * 0.1;
  const g = c.createRadialGradient(r, r - R * 0.25, 0, r, r, R);
  g.addColorStop(0, '#FFFFFF');
  g.addColorStop(1 - soft, 'rgba(255, 255, 255, 0.95)');
  g.addColorStop(1, 'rgba(240, 245, 250, 0.35)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(r, r, R, 0, Math.PI * 2);
  c.fill();
  return cv;
}
// A six-armed crystal, three cuts of it.
function star(size: number, kind: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d')!;
  const R = size * 0.39;
  c.translate(size / 2, size / 2);
  c.strokeStyle = '#FFFFFF';
  c.lineWidth = size * 0.05;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.shadowColor = 'rgba(10, 20, 36, 0.5)';
  c.shadowBlur = size * 0.05;
  const twigs = kind === 0 ? [[0.42, 0.3], [0.68, 0.22]] : kind === 1 ? [[0.55, 0.36]] : [[0.32, 0.2], [0.56, 0.27], [0.8, 0.15]];
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const ux = Math.sin(a);
    const uy = -Math.cos(a);
    c.moveTo(0, 0);
    c.lineTo(ux * R, uy * R);
    for (const [at, len] of twigs)
      for (const side of [-1, 1]) {
        const b = a + (side * Math.PI) / 3;
        c.moveTo(ux * R * at, uy * R * at);
        c.lineTo(ux * R * at + Math.sin(b) * R * len, uy * R * at - Math.cos(b) * R * len);
      }
  }
  c.stroke();
  return cv;
}
function sprites() {
  if (dots.length) return;
  dots.push(dot(64, 0.25), dot(64, 0.6));
  for (let k = 0; k < 3; k++) stars.push(star(96, k));
}

const sets = new Map<string, Flake[]>();
// The flakes of a field w by h: the same ones every time for the same field and seed. scale sizes
// them (1 for a card 1080 wide, about half for the page in CSS pixels); density, how many.
function flakeSet(w: number, h: number, seed: number, density: number, scale: number): Flake[] {
  const key = `${Math.round(w)}x${Math.round(h)}s${seed}d${density}k${scale}`;
  const got = sets.get(key);
  if (got) return got;
  const r = rng(seed);
  const area = (w * h) / (1080 * 1920 * scale * scale);
  const n = (k: number) => Math.max(1, Math.round(k * area * density));
  const fs: Flake[] = [];
  const add = (count: number, s0: number, s1: number, v0: number, v1: number, a0: number, a1: number, kind: number) => {
    for (let i = 0; i < count; i++)
      fs.push({
        x: r() * w, y: r() * h, s: (s0 + r() * (s1 - s0)) * scale, v: (v0 + r() * (v1 - v0)) * scale, a: a0 + r() * (a1 - a0),
        amp: (8 + r() * 26) * scale, f: 0.4 + r() * 0.9, p: r() * 6.28, kind, rot: r() * 6.28, spin: (r() - 0.5) * 0.8,
      });
  };
  add(n(48), 8, 12, 46, 70, 0.42, 0.62, 0); // far off: small, slow and faint
  add(n(30), 13, 19, 80, 115, 0.7, 0.88, 0);
  add(n(9), 22, 32, 135, 185, 0.8, 0.95, 1); // close: big and soft
  add(n(4), 28, 44, 62, 95, 0.55, 0.8, 2); // crystals, a few
  if (sets.size > 24) sets.delete(sets.keys().next().value!);
  sets.set(key, fs);
  return fs;
}

// Falling snow at time t (seconds). The same t gives the same frame, so a still, the video and the
// screen agree.
export function flakes(c: Ctx2, w: number, h: number, t: number, seed = 1, density = 1, scale = 1) {
  if (!WINTER) return;
  sprites();
  const a0 = c.globalAlpha;
  for (const f of flakeSet(w, h, seed, density, scale)) {
    const m = f.s;
    const fy = h + m * 2;
    const fx = w + m * 2;
    const y = ((((f.y + f.v * t) % fy) + fy) % fy) - m;
    const xr = f.x + Math.sin(t * f.f + f.p) * f.amp + t * f.v * 0.12;
    const x = (((xr % fx) + fx) % fx) - m;
    c.globalAlpha = a0 * f.a;
    if (f.kind === 2) {
      c.save();
      c.translate(x, y);
      c.rotate(f.rot + f.spin * t);
      c.drawImage(stars[Math.floor(f.p) % 3], -m / 2, -m / 2, m, m);
      c.restore();
    } else c.drawImage(dots[f.kind], x - m / 2, y - m / 2, m, m);
  }
  c.globalAlpha = a0;
}

// A drift along the bottom of a picture w by h, `height` deep: white on top, blue-grey below.
export function drift(c: Ctx2, w: number, h: number, seed = 1, height = 90) {
  if (!WINTER) return;
  const s = remember(`d${Math.round(w)}h${height}s${seed}`, () => {
    const pad = Math.ceil(height * 0.6);
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(w);
    cv.height = height + pad;
    const g = cv.getContext('2d')!;
    const big = wobble(seed);
    const fine = wobble(seed + 5);
    const base = height + pad;
    const p = new Path2D();
    p.moveTo(0, base);
    for (let x = 0; x <= w + 4; x += 4) p.lineTo(x, base - height * (0.3 + 0.55 * big(x / (height * 2.6)) + 0.15 * fine(x / (height * 0.9))));
    p.lineTo(w, base);
    p.closePath();
    g.shadowColor = 'rgba(6, 16, 32, 0.24)';
    g.shadowBlur = height * 0.3;
    g.shadowOffsetY = -2;
    const gr = g.createLinearGradient(0, pad, 0, base);
    gr.addColorStop(0, '#FFFFFF');
    gr.addColorStop(0.5, '#F2F5F9');
    gr.addColorStop(1, '#D3DCE6');
    g.fillStyle = gr;
    g.fill(p);
    return { cv, x: 0, y: -base };
  });
  if (s) c.drawImage(s.cv, 0, h + s.y);
}

// A string of lights from x0 to x1, hung at y and sagging by `sag` between hooks; the bulbs
// glow in turn when t runs. s scales the bulbs.
export function lights(c: Ctx2, x0: number, x1: number, y: number, sag: number, t: number, s = 1, wire = 'rgba(255, 255, 255, 0.3)') {
  if (!WINTER) return;
  const spans = Math.max(1, Math.round((x1 - x0) / (440 * s)));
  const sw = (x1 - x0) / spans;
  const at = (x: number) => {
    const u = ((x - x0) % sw) / sw;
    return y + sag * 4 * u * (1 - u);
  };
  c.save();
  c.strokeStyle = wire;
  c.lineWidth = 3 * s;
  c.lineCap = 'round';
  c.beginPath();
  for (let x = x0; x <= x1 + 0.1; x += 6) (x === x0 ? c.moveTo(x, at(x)) : c.lineTo(x, at(x)));
  c.stroke();
  const gap = 62 * s;
  for (let i = 0; ; i++) {
    const x = x0 + (i + 0.5) * gap;
    if (x > x1) break;
    const u = ((x - x0) % sw) / sw;
    if (u < 0.05 || u > 0.95) continue; // the hooks
    const yy = at(x);
    const ang = Math.atan((sag * 4 * (1 - 2 * u)) / sw);
    const red = i % 2 === 0;
    const on = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * (1.6 + (i % 3) * 0.55) + i * 1.9));
    c.save();
    c.translate(x, yy);
    c.rotate(ang * 0.8);
    const gy = 21 * s;
    const glow = c.createRadialGradient(0, gy, 0, 0, gy, 40 * s);
    glow.addColorStop(0, red ? `rgba(255, 59, 31, ${0.55 * on})` : `rgba(255, 226, 160, ${0.6 * on})`);
    glow.addColorStop(1, 'rgba(255, 140, 80, 0)');
    c.fillStyle = glow;
    c.fillRect(-40 * s, gy - 40 * s, 80 * s, 80 * s);
    c.fillStyle = '#2E2E33';
    c.beginPath();
    c.roundRect(-5 * s, -1 * s, 10 * s, 10 * s, 2 * s);
    c.fill();
    c.globalAlpha *= 0.72 + 0.28 * on;
    c.fillStyle = red ? '#FF3B1F' : '#FFF1CC';
    c.beginPath();
    c.ellipse(0, gy, 8.5 * s, 12.5 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255, 255, 255, 0.6)';
    c.beginPath();
    c.ellipse(-3 * s, gy - 4 * s, 2.2 * s, 4.2 * s, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  c.restore();
}

// ---------- the page ----------

// Snow falling over the page, or over a part of it: one canvas that fills its box, drawn in CSS
// pixels. Holds still for people who ask for less motion; skip says when nobody can see it.
// Returns a function that stops it.
export function snowfall(host: HTMLElement, cls: string, density = 1, skip?: () => boolean): () => void {
  const cv = document.createElement('canvas');
  cv.className = cls;
  cv.setAttribute('aria-hidden', 'true');
  host.prepend(cv);
  const c = cv.getContext('2d')!;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let raf = 0;
  const t0 = performance.now();
  let shown = false;
  const draw = (t: number) => {
    if (!w || !h) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (skip?.()) {
      if (shown) c.clearRect(0, 0, w, h);
      shown = false;
      return;
    }
    c.clearRect(0, 0, w, h);
    flakes(c, w, h, t, 3, density, 0.5);
    shown = true;
  };
  const ro = new ResizeObserver(() => {
    dpr = Math.min(1.5, devicePixelRatio || 1);
    w = cv.clientWidth;
    h = cv.clientHeight;
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
    draw(still ? STILL : (performance.now() - t0) / 1000);
  });
  ro.observe(cv);
  const loop = () => {
    draw((performance.now() - t0) / 1000);
    raf = requestAnimationFrame(loop);
  };
  if (!still) raf = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    cv.remove();
  };
}

// The gradient every cap on the page fills with, defined once.
function defs() {
  if (document.getElementById('pm-snow-g')) return;
  const d = document.createElement('div');
  d.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="pm-snow-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#f8fafd"/><stop offset="1" stop-color="#c8d3df"/></linearGradient>
    <radialGradient id="pm-glow-r"><stop offset="0" stop-color="#ff3b1f" stop-opacity=".75"/><stop offset="1" stop-color="#ff3b1f" stop-opacity="0"/></radialGradient>
    <radialGradient id="pm-glow-w"><stop offset="0" stop-color="#ffe2a0" stop-opacity=".8"/><stop offset="1" stop-color="#ffe2a0" stop-opacity="0"/></radialGradient>
  </defs></svg>`;
  document.body.append(d.firstElementChild!);
}

// What the snow settles on, on the page. (Not the bookmark button: it is dragged to the bookmarks bar.)
const CAPPED = '.btn:not(.bm), .maker, .wtag, .wayseg, .way, .film figure, .hcards .hc, .pbtn, .plink, .pside, .pfinal .big, .pfinal .porient, .tnav, .tcard, .tyear, .tsrc.made';
const made = new WeakMap<Element, string>(); // the size its snow was made for

function capEl(el: HTMLElement) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return;
  const size = `${w}x${h}`;
  if (made.get(el) === size && el.querySelector(':scope > pm-snow')) return;
  made.set(el, size);
  // a card in the strip or the hero is a canvas whose corners are rounded, not its box
  const shape = el.matches('.film figure, .hcards .hc') ? (el.querySelector('canvas') ?? el) : el;
  const sh = shape === el ? h : (shape as HTMLElement).offsetHeight || h;
  const r = parseFloat(getComputedStyle(shape).borderTopLeftRadius) || 0;
  const T = sh > 160 ? clamp(w * 0.05, 10, 24) : clamp(sh * 0.19, 4, 11);
  const o = boxOutline(w, sh, r, T, hashOf(el.className + '|' + (el.textContent ?? '').slice(0, 40)), 1);
  el.querySelector(':scope > pm-snow')?.remove();
  if (!o) return;
  const pad = Math.ceil(T * 1.2 + 4);
  const x0 = -pad;
  const y0 = Math.floor(o.y0) - pad;
  const cw = w + pad * 2;
  const ch = Math.ceil(o.y1) + pad - y0;
  const s = document.createElement('pm-snow');
  s.setAttribute('aria-hidden', 'true');
  s.style.cssText = `left:${x0}px;top:${y0}px;width:${cw}px;height:${ch}px`;
  s.innerHTML = `<svg width="${cw}" height="${ch}" viewBox="${x0} ${y0} ${cw} ${ch}"><path d="${o.d}" fill="url(#pm-snow-g)"/></svg>`;
  el.append(s);
}

// Puts snow on the buttons, plashki and cards of the page, on the ones that appear later, and back on
// one whose label was rewritten (which takes its snow with it).
export function capPage() {
  defs();
  const ro = new ResizeObserver((es) => es.forEach((e) => capEl(e.target as HTMLElement)));
  const scan = () =>
    document.querySelectorAll<HTMLElement>(CAPPED).forEach((el) => {
      if (!made.has(el)) {
        made.set(el, '');
        ro.observe(el);
      } else if (made.get(el) && !el.querySelector(':scope > pm-snow')) capEl(el);
    });
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  }).observe(document.body, { childList: true, subtree: true });
  scan();
}

// Snow on the letters of a heading on the page: the letters are drawn again where the page set them
// on a hidden canvas, and the snow found on them goes on a canvas over the heading.
export function snowHeading(el: HTMLElement) {
  defs();
  const cv = document.createElement('canvas');
  cv.className = 'hsnow';
  cv.setAttribute('aria-hidden', 'true');
  el.append(cv);
  let timer = 0;
  const build = () => {
    if (!el.isConnected) return;
    const box = el.getBoundingClientRect();
    if (!box.width) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const chars: { ch: string; x: number; base: number; font: string; size: number }[] = [];
    const meter = document.createElement('canvas').getContext('2d')!;
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let size = 0;
    for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
      const st = getComputedStyle(n.parentElement!);
      if (pale(st.color)) continue; // (snow only on the dark and the red words)
      const fs = parseFloat(st.fontSize);
      size = Math.max(size, fs);
      const font = `${st.fontStyle} ${st.fontWeight} ${fs * dpr}px ${st.fontFamily}`;
      meter.font = font;
      const m = meter.measureText('H');
      const asc = (m.fontBoundingBoxAscent ?? fs * dpr * 0.97) / dpr;
      const desc = (m.fontBoundingBoxDescent ?? fs * dpr * 0.25) / dpr;
      const s = n.data;
      for (let i = 0; i < s.length; i++) {
        if (/\s/.test(s[i])) continue;
        range.setStart(n, i);
        range.setEnd(n, i + 1);
        const b = range.getBoundingClientRect();
        if (!b.width) continue;
        chars.push({ ch: s[i], x: b.left - box.left, base: b.top - box.top + (b.height - asc - desc) / 2 + asc, font, size: fs });
      }
    }
    if (!chars.length) return;
    const T = size * 0.075;
    const M = Math.ceil(T * 2.6);
    const w = Math.ceil((box.width + M * 2) * dpr);
    const h = Math.ceil((box.height + M * 2) * dpr);
    const src = document.createElement('canvas');
    src.width = w;
    src.height = h;
    const sc = src.getContext('2d', { willReadFrequently: true })!;
    sc.textBaseline = 'alphabetic';
    cv.style.cssText = `left:${-M}px;top:${-M}px;width:${box.width + M * 2}px;height:${box.height + M * 2}px`;
    cv.width = w;
    cv.height = h;
    const c = cv.getContext('2d')!;
    c.clearRect(0, 0, w, h);
    // One line at a time: the lines of a heading stand close, and the feet of the one above would
    // pass for the tops of the next.
    const lines = new Map<number, typeof chars>(); // by baseline
    for (const k of chars) lines.set(Math.round(k.base), [...(lines.get(Math.round(k.base)) ?? []), k]);
    for (const [b, line] of lines) {
      sc.clearRect(0, 0, w, h);
      for (const k of line) {
        sc.font = k.font;
        sc.fillText(k.ch, (k.x + M) * dpr, (k.base + M) * dpr);
      }
      const fs = line[0].size;
      const sp = skySnow(src, [[(b + M - fs * 0.98) * dpr, (b + M + fs * 0.25) * dpr]], T * dpr, hashOf(el.textContent ?? ''));
      if (sp) c.drawImage(sp.cv, sp.x, sp.y);
    }
  };
  const later = () => {
    clearTimeout(timer);
    timer = window.setTimeout(build, 120);
  };
  new ResizeObserver(later).observe(el);
  void document.fonts.ready.then(later);
}

// A string of lights across the top of a section: the wire hangs in swags and the bulbs glow in turn.
export function lightsEl(): HTMLElement {
  defs();
  const box = document.createElement('div');
  box.className = 'lights';
  box.setAttribute('aria-hidden', 'true');
  let built = 0;
  const build = () => {
    const w = box.clientWidth;
    if (!w || Math.abs(w - built) < 2) return;
    built = w;
    const small = w < 600;
    const sag = small ? 22 : 30;
    const spans = Math.max(2, Math.round(w / (small ? 190 : 300)));
    const sw = w / spans;
    const y0 = 4;
    const at = (x: number) => {
      const u = (x % sw) / sw;
      return y0 + sag * 4 * u * (1 - u);
    };
    let d = '';
    for (let k = 0; k < spans; k++) d += `M${f1(k * sw)} ${y0}Q${f1((k + 0.5) * sw)} ${y0 + sag * 2} ${f1((k + 1) * sw)} ${y0}`;
    const gap = small ? 34 : 44;
    let bulbs = '';
    for (let i = 0; ; i++) {
      const x = (i + 0.5) * gap;
      if (x > w) break;
      const u = (x % sw) / sw;
      if (u < 0.07 || u > 0.93) continue;
      const deg = (Math.atan((sag * 4 * (1 - 2 * u)) / sw) * 180) / Math.PI;
      bulbs += `<g class="${i % 2 ? 'w' : 'r'}" style="--i:${i}" transform="translate(${f1(x)} ${f1(at(x))}) rotate(${f1(deg * 0.8)})"><circle class="glow" cx="0" cy="15" r="17"/><rect class="sock" x="-3.5" y="-1" width="7" height="7" rx="1.5"/><ellipse class="glass" cx="0" cy="15" rx="5.6" ry="8.4"/><ellipse class="hl" cx="-2" cy="12" rx="1.5" ry="2.8"/></g>`;
    }
    box.innerHTML = `<svg width="${w}" height="${y0 + sag + 40}"><path class="wire" d="${d}"/>${bulbs}</svg>`;
  };
  new ResizeObserver(build).observe(box);
  return box;
}

// A drift for the bottom of a dark section, in the colour of the light one under it, as SVG.
export function driftSvg(color: string, seed = 7): string {
  const big = wobble(seed);
  const fine = wobble(seed + 3);
  let d = 'M0 100';
  for (let x = 0; x <= 1600; x += 10) d += `L${x} ${f1(100 - 100 * (0.36 + 0.4 * big(x / 230) + 0.2 * fine(x / 70)))}`;
  d += 'L1600 100Z';
  let crest = '';
  for (let x = 0; x <= 1600; x += 10) crest += `${x ? 'L' : 'M'}${x} ${f1(100 - 100 * (0.36 + 0.4 * big(x / 230) + 0.2 * fine(x / 70)) + 1.4)}`;
  return `<svg viewBox="0 0 1600 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="${color}"/><path d="${crest}" fill="none" stroke="#fff" stroke-width="2.5" vector-effect="non-scaling-stroke" opacity=".9"/></svg>`;
}

// Snow hanging over the top edge of a dark section from the light one above it, with icicles.
export function iciclesSvg(color: string, seed = 11): string {
  const r = rng(seed);
  const lip = wobble(seed + 1);
  const fine = wobble(seed + 2);
  // the lip of snow sags in long soft waves; the icicles are thin, mostly short, a few long,
  // and turn to clear blue ice towards the tip, with a glint down the long ones
  const edge = (x: number) => 6 + 7 * lip(x / 150) + 2.5 * fine(x / 34);
  let d = 'M0 0';
  for (let x = 0; x <= 1600; x += 8) d += `L${x} ${f1(edge(x))}`;
  d += 'L1600 0Z';
  let ice = '';
  let glint = '';
  for (let x = 8 + r() * 14; x < 1594; x += 8 + r() * 30) {
    const w = 3.2 + r() * 5;
    const L = 5 + r() ** 2.3 * 52;
    const y = edge(x) - 3;
    ice += `M${f1(x - w / 2)} ${f1(y)}C${f1(x - w / 2)} ${f1(y + L * 0.4)} ${f1(x - w * 0.1)} ${f1(y + L * 0.78)} ${f1(x)} ${f1(y + L)}C${f1(x + w * 0.1)} ${f1(y + L * 0.78)} ${f1(x + w / 2)} ${f1(y + L * 0.4)} ${f1(x + w / 2)} ${f1(y)}Z`;
    if (L > 20) glint += `M${f1(x - w * 0.2)} ${f1(y + 4)}L${f1(x - w * 0.05)} ${f1(y + L * 0.6)}`;
  }
  return `<svg viewBox="0 0 1600 70" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><defs><linearGradient id="pm-ice" gradientUnits="userSpaceOnUse" x1="0" y1="4" x2="0" y2="66"><stop offset="0" stop-color="${color}"/><stop offset=".35" stop-color="#e6eef6"/><stop offset="1" stop-color="#b9d2e8" stop-opacity=".45"/></linearGradient></defs><path d="${ice}" fill="url(#pm-ice)"/><path d="${glint}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1" stroke-linecap="round"/><path d="${d}" fill="${color}"/></svg>`;
}
