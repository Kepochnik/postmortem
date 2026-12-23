// A post drawn on a canvas the way X shows it: for the cards of a report and for "Post to picture".
import type { TopPost } from '../../shared/types.ts';
import { type Ctx2, FONT, INK, RED, WHITE, fade, fitSize, rect, rr, short, text, widthOf } from './kit.ts';
import { capRect, hashOf } from './snow.ts';

// The icons under a post, drawn on a 24-unit grid like X's own.
type Ico = 'reply' | 'repost' | 'like' | 'bookmark' | 'share';
export function icon(c: Ctx2, kind: Ico, x: number, y: number, s: number, color: string, fill = false) {
  c.save();
  c.translate(x, y);
  c.scale(s / 24, s / 24);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = 1.9;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.beginPath();
  if (kind === 'reply') {
    c.moveTo(9.25, 17.5);
    c.lineTo(8.4, 21.4);
    c.lineTo(13.8, 17.5);
    c.arcTo(22, 17.5, 22, 10.25, 7.25);
    c.arcTo(22, 3, 14.75, 3, 7.25);
    c.arcTo(2, 3, 2, 10.25, 7.25);
    c.arcTo(2, 17.5, 9.25, 17.5, 7.25);
    c.closePath();
  } else if (kind === 'repost') {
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
  } else if (kind === 'like') {
    c.moveTo(12, 20.4);
    c.bezierCurveTo(5.2, 15.6, 2, 12.4, 2, 8.6);
    c.bezierCurveTo(2, 5.6, 4.3, 3.4, 7.1, 3.4);
    c.bezierCurveTo(9.1, 3.4, 10.9, 4.5, 12, 6.3);
    c.bezierCurveTo(13.1, 4.5, 14.9, 3.4, 16.9, 3.4);
    c.bezierCurveTo(19.7, 3.4, 22, 5.6, 22, 8.6);
    c.bezierCurveTo(22, 12.4, 18.8, 15.6, 12, 20.4);
    c.closePath();
  } else if (kind === 'bookmark') {
    c.moveTo(6, 3);
    c.lineTo(18, 3);
    c.lineTo(18, 21);
    c.lineTo(12, 16.6);
    c.lineTo(6, 21);
    c.closePath();
  } else {
    c.moveTo(12, 15);
    c.lineTo(12, 3.4);
    c.moveTo(7.4, 7.8);
    c.lineTo(12, 3.2);
    c.lineTo(16.6, 7.8);
    c.moveTo(4, 14);
    c.lineTo(4, 18.5);
    c.arcTo(4, 21, 6.5, 21, 2.5);
    c.lineTo(17.5, 21);
    c.arcTo(20, 21, 20, 18.5, 2.5);
    c.lineTo(20, 14);
  }
  if (fill) c.fill();
  else c.stroke();
  c.restore();
}

// The X mark, top right of a post. s is its height.
let XMARK: Path2D | null = null;
export function xMark(c: Ctx2, x: number, y: number, s: number, color: string) {
  if (!XMARK) XMARK = new Path2D('M714.163 519.284L1160.89 0H1055.03L667.137 450.887L357.328 0H0L468.492 681.821L0 1226.37H105.866L515.491 750.218L842.672 1226.37H1200L714.137 519.284H714.163ZM569.165 687.828L521.697 619.934L144.011 79.6944H306.615L611.412 515.685L658.88 583.579L1055.08 1150.3H892.476L569.165 687.854V687.828Z');
  c.save();
  c.translate(x, y);
  c.scale(s / 1227, s / 1227);
  c.fillStyle = color;
  c.fill(XMARK);
  c.restore();
}

// The verified badge: a scalloped disc with a tick.
export function badge(c: Ctx2, cx: number, cy: number, R: number, color: string, tick: string) {
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const bx = cx + Math.cos(a) * R * 0.4;
    const by = cy + Math.sin(a) * R * 0.4;
    c.moveTo(bx + R * 0.6, by);
    c.arc(bx, by, R * 0.6, 0, Math.PI * 2);
  }
  c.fill();
  c.strokeStyle = tick;
  c.lineWidth = R * 0.22;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(cx - R * 0.42, cy + R * 0.02);
  c.lineTo(cx - R * 0.12, cy + R * 0.32);
  c.lineTo(cx + R * 0.44, cy - R * 0.3);
  c.stroke();
}

// Counts the way X writes them: 950, 1.2K, 15.4K, 123K, 1.2M.
export function xCount(n: number): string {
  if (n < 1000) return String(Math.max(0, Math.round(n)));
  const [v, u] = n < 1e6 ? [n / 1e3, 'K'] : [n / 1e6, 'M'];
  return (v < 100 ? (Math.floor(v * 10) / 10).toFixed(1).replace(/\.0$/, '') : String(Math.floor(v))) + u;
}

// A line of text in several colours and weights; returns where it ends.
export function runs(c: Ctx2, parts: [string, string, number][], x: number, y: number, size: number): number {
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  (c as any).letterSpacing = '0px';
  for (const [s, color, weight] of parts) {
    c.font = `${weight} ${size}px ${FONT}`;
    c.fillStyle = color;
    c.fillText(s, x, y);
    x += c.measureText(s).width;
  }
  return x;
}

// Local time of a post: at a fixed offset (tz, minutes east of UTC), or on this device's own clock.
const localDate = (t: number, tz?: number) => new Date(t + (tz ?? -new Date(t).getTimezoneOffset()) * 60_000);
export const postTime = (t: number, tz?: number) => localDate(t, tz).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
export const postDay = (t: number, tz?: number, year = true) =>
  localDate(t, tz).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });

// ---------- the words ----------
// How the text of a post is set. track is letter spacing and lh line height, both in font sizes; gap is
// the height of an empty line between paragraphs, in line heights.
export interface Type {
  weight: number;
  track: number;
  lh: number;
  gap: number;
}
export const BODY: Type = { weight: 400, track: 0, lh: 1.32, gap: 0.6 };
interface Run { s: string; acc: boolean; x: number }
export type Line = Run[] | null; // null is an empty line between paragraphs

export function setType(c: Ctx2, size: number, ty: Type) {
  c.font = `${ty.weight} ${size}px ${FONT}`;
  (c as any).letterSpacing = `${(ty.track * size).toFixed(2)}px`;
}

// The words of a post as X shows them: links dropped (X shows its own link cards for them),
// line breaks and empty lines between paragraphs kept.
export function postText(p: Pick<TopPost, 'kind' | 'text'>): string {
  const s = p.kind === 'reply' ? p.text.replace(/^(@\w+\s+)+/, '') : p.text;
  return s
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const TAG = /^(@\w+|#[\p{N}_]*\p{L}[\p{L}\p{N}_]*|\$[A-Za-z][A-Za-z0-9_]*)(.*)$/u;

// Breaks the text into lines of runs; @names, #tags, $tickers and the links named carry the accent.
// A word longer than the line (or text without spaces) breaks between characters.
export function wrapPost(c: Ctx2, body: string, maxW: number, size: number, ty: Type = BODY, links: string[] = []): Line[] {
  setType(c, size, ty);
  const space = c.measureText(' ').width;
  const out: Line[] = [];
  for (const para of body.split('\n')) {
    if (!para) {
      out.push(null);
      continue;
    }
    let line: Run[] = [];
    let x = 0;
    const next = () => {
      out.push(line);
      line = [];
      x = 0;
    };
    for (const word of para.split(' ')) {
      if (!word) continue;
      const m = word.match(TAG);
      const link = m ? undefined : links.find((l) => word.startsWith(l));
      const pieces: [string, boolean][] = m ? [[m[1], true], [m[2], false]] : link ? [[link, true], [word.slice(link.length), false]] : [[word, false]];
      const ww = pieces.reduce((a, [s]) => a + c.measureText(s).width, 0);
      if (ww <= maxW) {
        if (x > 0 && x + ww > maxW) next();
        for (const [s, acc] of pieces) {
          if (!s) continue;
          line.push({ s, acc, x });
          x += c.measureText(s).width;
        }
      } else {
        for (const [s, acc] of pieces)
          for (const ch of Array.from(s)) {
            const cw = c.measureText(ch).width;
            if (x > 0 && x + cw > maxW) next();
            line.push({ s: ch, acc, x });
            x += cw;
          }
      }
      x += space;
    }
    out.push(line);
  }
  (c as any).letterSpacing = '0px';
  return out;
}

export const linesHeight = (lines: Line[], size: number, ty: Type = BODY) => lines.reduce((a, l) => a + (l ? 1 : ty.gap), 0) * size * ty.lh;

// Cuts the lines to the ones that may stay and ends the last with an ellipsis.
export function cutLines(c: Ctx2, lines: Line[], keep: (ls: Line[]) => boolean, maxW: number, size: number, ty: Type = BODY): Line[] {
  const out = lines.slice();
  while (out.length > 1 && !keep(out)) out.pop();
  while (out.length > 1 && !out[out.length - 1]) out.pop();
  const last = (out[out.length - 1] ?? []).slice();
  setType(c, size, ty);
  const ell = c.measureText('…').width;
  const end = () => (last.length ? last[last.length - 1].x + c.measureText(last[last.length - 1].s).width : 0);
  while (last.length > 1 && end() + ell > maxW) last.pop();
  if (last.length) {
    const tail = last[last.length - 1];
    last[last.length - 1] = { ...tail, s: tail.s.replace(/[\s,.;:!?-]+$/, '') };
  }
  last.push({ s: '…', acc: false, x: end() });
  (c as any).letterSpacing = '0px';
  out[out.length - 1] = last;
  return out;
}

// Draws lines of post text from the top `y`; returns where they end. rtl: the width of the column when the
// writing runs from right to left, and the lines start at its right edge.
export function drawLines(c: Ctx2, lines: Line[], x: number, y: number, size: number, fg: string, acc: string, ty: Type = BODY, rtl = 0): number {
  setType(c, size, ty);
  c.textAlign = 'left';
  c.direction = rtl ? 'rtl' : 'ltr';
  c.textBaseline = 'alphabetic';
  // the letters stand in the middle of their line
  const base = ty.lh / 2 + 0.36;
  for (const ln of lines) {
    if (!ln) {
      y += size * ty.lh * ty.gap;
      continue;
    }
    for (const run of ln) {
      c.fillStyle = run.acc ? acc : fg;
      c.fillText(run.s, rtl ? x + rtl - run.x - c.measureText(run.s).width : x + run.x, y + size * base);
    }
    y += size * ty.lh;
  }
  (c as any).letterSpacing = '0px';
  c.direction = 'ltr';
  return y;
}

// Whether a text runs from right to left, by its first letter.
export const isRtl = (s: string) => /^[^\p{L}]*[\p{Script=Hebrew}\p{Script=Arabic}]/u.test(s);

// ---------- the post ----------
const PAD = 44;
const AV = 92; // the profile picture

export interface Author {
  name: string;
  handle: string;
  verified: boolean;
}
export interface PostLook {
  bg: string;
  fg: string;
  dim: string;
  line: string;
  tick: string; // the tick on the badge
}
export const LIGHT: PostLook = { bg: WHITE, fg: INK, dim: fade(INK, 0.56), line: fade(INK, 0.1), tick: WHITE };
export const DARK: PostLook = { bg: '#1A1A1D', fg: WHITE, dim: fade(WHITE, 0.6), line: fade(WHITE, 0.14), tick: '#1A1A1D' };

export interface PostBox {
  reply: string;
  size: number;
  lines: Line[];
  more: boolean;
  date: boolean;
  counts: boolean;
  bh: number;
  h: number;
}
export interface PostShow {
  date?: boolean; // the line with the time and the views, on unless false
  counts?: boolean; // the row of icons with the counts, on unless false
  links?: string[]; // links in the text, to be coloured
  cut?: boolean; // the text is only the start of a long post
}

// Measures a post: the largest text size from `big` down to `min` that fits `maxBody`,
// then, if it still does not fit, the first lines and a "Show more" the way X cuts long posts.
export function postBox(c: Ctx2, p: TopPost, w: number, maxBody: number, big = 52, min = 34, show: PostShow = {}): PostBox {
  const reply = p.kind === 'reply' && p.to ? '@' + p.to : '';
  const body = postText(p) || '(a post without words)';
  const iw = w - PAD * 2;
  const tall = (ls: Line[], s: number) => linesHeight(ls, s) + (show.cut ? s * BODY.lh : 0);
  let size = big;
  let lines = wrapPost(c, body, iw, size, BODY, show.links);
  while (size > min && tall(lines, size) > maxBody) {
    size -= 2;
    lines = wrapPost(c, body, iw, size, BODY, show.links);
  }
  let more = !!show.cut;
  if (tall(lines, size) > maxBody) {
    more = true;
    lines = cutLines(c, lines, (ls) => linesHeight(ls, size) + size * BODY.lh <= maxBody, iw, size);
  }
  const bh = linesHeight(lines, size) + (more ? size * BODY.lh : 0);
  const date = show.date !== false;
  const counts = show.counts !== false;
  return { reply, size, lines, more, date, counts, bh, h: PAD + AV + 26 + (reply ? 50 : 0) + bh + (date ? 30 + 36 : 0) + (counts ? 24 + 2 + 24 + 40 : 0) + 40 };
}

export interface PostDraw {
  look?: PostLook;
  tz?: number; // minutes east of UTC the time is told in; this device's own clock without it
  dayOnly?: boolean; // the hour is not known
  snow?: boolean; // no snow on it when false, in season too
  radius?: number;
}

// A post the way X shows a single post: picture, name and handle, the X mark, the text,
// the time and views, then the row of counts.
export function drawPost(c: Ctx2, by: Author, face: () => HTMLCanvasElement, p: TopPost, b: PostBox, x: number, y: number, w: number, o: PostDraw = {}) {
  const { fg, dim, line, bg, tick: mark } = o.look ?? LIGHT;
  const rad = o.radius ?? 36;
  const iw = w - PAD * 2;
  rr(c, x, y, w, b.h, rad, bg);
  // picture
  const ax = x + PAD;
  const ay = y + PAD;
  c.save();
  c.beginPath();
  c.arc(ax + AV / 2, ay + AV / 2, AV / 2, 0, Math.PI * 2);
  c.clip();
  c.drawImage(face(), ax, ay, AV, AV);
  c.restore();
  // name, badge, handle
  const nx = ax + AV + 22;
  const room = x + w - PAD - 64 - nx;
  const name = short(by.name.trim() || by.handle, 28);
  const no = { size: 38, weight: 700, track: 0 };
  const tick = by.verified ? 46 : 0;
  const ns = fitSize(c, name, room - tick, no);
  text(c, name, nx, ay + 40, { ...no, size: ns, color: fg });
  if (tick) badge(c, nx + widthOf(c, name, { ...no, size: ns }) + 8 + 18, ay + 40 - ns * 0.36, 18, RED, mark);
  text(c, '@' + by.handle, nx, ay + 82, { size: 32, weight: 500, color: dim, maxW: room, track: 0 });
  xMark(c, x + w - PAD - 42, ay + AV / 2 - 21, 42, fg);
  let ty = ay + AV + 26;
  if (b.reply) {
    runs(c, [['Replying to ', dim, 500], [b.reply, RED, 500]], x + PAD, ty + 30, 31);
    ty += 50;
  }
  ty = drawLines(c, b.lines, x + PAD, ty, b.size, fg, RED, BODY, isRtl(postText(p)) ? iw : 0);
  if (b.more) {
    runs(c, [['Show more', RED, 500]], x + PAD, ty + b.size * (BODY.lh - 0.3), b.size);
    ty += b.size * BODY.lh;
  }
  if (b.date) {
    // time · date · views
    ty += 30;
    const meta: [string, string, number][] = [[`${o.dayOnly ? '' : `${postTime(p.date, o.tz)} · `}${postDay(p.date, o.tz)}`, dim, 500]];
    if (p.views > 0) meta.push([' · ', dim, 500], [xCount(p.views), fg, 700], [' Views', dim, 500]);
    runs(c, meta, x + PAD, ty + 28, 30);
    ty += 36;
  }
  if (b.counts) {
    ty += 24;
    rect(c, x + PAD, ty, iw, 2, line);
    ty += 2 + 24;
    // the counts, spread across like X's own row
    const acts: [Ico, number][] = [['reply', p.replies], ['repost', p.reposts ?? 0], ['like', p.likes], ['bookmark', p.bookmarks ?? 0], ['share', 0]];
    const co = { size: 30, weight: 500, track: 0 };
    const wid = acts.map(([kind, v]) => 40 + (v > 0 ? 10 + widthOf(c, xCount(v), { ...co, weight: kind === 'like' ? 700 : 500 }) : 0));
    const gap = (iw - wid.reduce((a, v) => a + v, 0)) / (acts.length - 1);
    let gx = x + PAD;
    acts.forEach(([kind, v], i) => {
      const like = kind === 'like';
      icon(c, kind, gx, ty, 40, like ? RED : dim, like);
      if (v > 0) text(c, xCount(v), gx + 50, ty + 31, { ...co, weight: like ? 700 : 500, color: like ? RED : dim });
      gx += wid[i] + gap;
    });
  }
  if (o.snow !== false) capRect(c, x, y, w, b.h, rad, hashOf(p.id) % 1000);
}
