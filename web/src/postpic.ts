// "Post to picture": one post on a plain field, either the way X shows it or set in big type.
import type { TopPost } from '../../shared/types.ts';
import { type Ctx2, INK, RED, SNOW, WHITE, fade, fitSize, rect, short, text, widthOf } from './kit.ts';
import { type Author, DARK, LIGHT, type Line, type PostLook, type Type, badge, cutLines, drawLines, drawPost, isRtl, linesHeight, postBox, postDay, postText, postTime, setType, wrapPost, xCount, xMark } from './post.ts';
import { STILL, drift, flakes, hashOf } from './snow.ts';

export type Shape = 'tall' | 'square' | 'wide' | 'story';
export const SHAPES: { id: Shape; name: string; w: number; h: number }[] = [
  { id: 'tall', name: '4:5', w: 1080, h: 1350 },
  { id: 'square', name: '1:1', w: 1080, h: 1080 },
  { id: 'wide', name: '16:9', w: 1600, h: 900 },
  { id: 'story', name: '9:16', w: 1080, h: 1920 },
];
export type Field = 'ink' | 'snow' | 'red';
interface Paint {
  bg: string;
  fg: string;
  acc: string;
  card: PostLook;
}
const PAINT: Record<Field, Paint> = {
  ink: { bg: INK, fg: WHITE, acc: RED, card: DARK },
  snow: { bg: SNOW, fg: INK, acc: RED, card: LIGHT },
  red: { bg: RED, fg: INK, acc: WHITE, card: LIGHT },
};

// What the picture is made of: one of the visitor's own posts, or anyone's public one.
export interface PicPost extends TopPost {
  by: Author;
  links: string[]; // the links in the text the way X shows them
  cut: boolean; // only the start of a long post
  dayOnly: boolean; // the hour is not known
  media: boolean; // it has a picture or a video, which stays out
  counted: boolean; // its likes and views are known
}
export interface PicLook {
  shape: Shape;
  look: 'post' | 'poster';
  field: Field;
  date: boolean;
  counts: boolean;
  snow: boolean;
}

export function drawPic(cv: HTMLCanvasElement, p: PicPost, face: () => HTMLCanvasElement, o: PicLook, site: string) {
  const s = SHAPES.find((x) => x.id === o.shape)!;
  cv.width = s.w;
  cv.height = s.h;
  const c = cv.getContext('2d')!;
  const paint = PAINT[o.field];
  rect(c, 0, 0, s.w, s.h, paint.bg);
  const seed = hashOf(p.id) % 1000;
  if (o.look === 'poster') {
    if (o.snow) drift(c, s.w, s.h, seed, 46);
    if (o.snow) flakes(c, s.w, s.h, STILL, seed, 0.6);
    poster(c, s.w, s.h, p, face, o, paint, site);
  } else {
    if (o.snow) flakes(c, s.w, s.h, STILL, seed, 0.8);
    card(c, s.w, s.h, p, face, o, paint, site);
  }
}

// The post the way X shows it, as big as the field takes: the whole card grows and shrinks, so its parts
// keep their proportions, and only a post that is too long even for the smallest one is cut.
function card(c: Ctx2, W: number, H: number, p: PicPost, face: () => HTMLCanvasElement, o: PicLook, paint: Paint, site: string) {
  const M = W > H ? 84 : 70;
  const foot = 116;
  const top = H > W * 1.5 ? 180 : M; // a story keeps clear of the bars phones draw over it
  const wide = Math.min(W - M * 2, 1240);
  const room = H - top - foot - (H > W * 1.5 ? 110 : 0);
  const show = { date: o.date && p.date > 0, counts: o.counts && p.counted, links: p.links, cut: p.cut };
  let s = 1.52;
  let b = postBox(c, p, wide / s, Infinity, 46, 46, show);
  while (b.h * s > room && s > 0.66) {
    s -= 0.04;
    b = postBox(c, p, wide / s, Infinity, 46, 46, show);
  }
  if (b.h * s > room) b = postBox(c, p, wide / s, room / s - (b.h - b.bh), 46, 46, show);
  const h = b.h * s;
  const x = (W - wide) / 2;
  const y = top + (room - h) / 2;
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  drawPost(c, p.by, face, o.counts && p.counted ? p : { ...p, views: 0 }, b, 0, 0, wide / s, { look: paint.card, dayOnly: p.dayOnly, snow: o.snow, radius: 34 });
  c.restore();
  if (site) text(c, site, W / 2, H - 50 - (H > W * 1.5 ? 110 : 0), { size: 28, weight: 600, color: fade(paint.fg, 0.55), align: 'center', track: 0 });
}

// Big letters want to be tight and heavy, small ones the other way round.
const posterType = (size: number): Type => (size >= 84 ? { weight: 800, track: -0.042, lh: 1.03, gap: 0.42 } : size >= 56 ? { weight: 700, track: -0.03, lh: 1.12, gap: 0.5 } : { weight: 600, track: -0.015, lh: 1.26, gap: 0.55 });


function poster(c: Ctx2, W: number, H: number, p: PicPost, face: () => HTMLCanvasElement, o: PicLook, paint: Paint, site: string) {
  const M = W > H ? 88 : 80;
  const story = H > W * 1.5;
  const y0 = story ? 190 : M;
  const y1 = H - (story ? 210 : M);
  const dim = fade(paint.fg, paint.bg === RED ? 0.72 : 0.6);
  // who said it
  const av = 92;
  c.save();
  c.beginPath();
  c.arc(M + av / 2, y0 + av / 2, av / 2, 0, Math.PI * 2);
  c.clip();
  c.drawImage(face(), M, y0, av, av);
  c.restore();
  const nx = M + av + 24;
  const room = W - M - 70 - nx;
  const name = short(p.by.name.trim() || p.by.handle, 30);
  const no = { size: 40, weight: 700, track: 0 };
  const tick = p.by.verified ? 50 : 0;
  const ns = fitSize(c, name, room - tick, no);
  text(c, name, nx, y0 + 40, { ...no, size: ns, color: paint.fg });
  if (tick) badge(c, nx + widthOf(c, name, { ...no, size: ns }) + 28, y0 + 40 - ns * 0.36, 19, paint.acc, paint.bg);
  text(c, '@' + p.by.handle, nx, y0 + 82, { size: 32, weight: 500, color: dim, maxW: room, track: 0 });
  xMark(c, W - M - 44, y0 + av / 2 - 22, 44, paint.fg);
  // when, how it went and where the picture comes from
  const facts = [
    ...(o.date && p.date > 0 ? [`${p.dayOnly ? '' : `${postTime(p.date)}, `}${postDay(p.date)}`] : []),
    ...(o.counts && p.counted ? [`${xCount(p.likes)} ${p.likes === 1 ? 'like' : 'likes'}`, ...(p.views > 0 ? [`${xCount(p.views)} views`] : [])] : []),
  ];
  const fo = { size: 28, weight: 600, color: dim, track: 0 };
  const sw = site ? widthOf(c, site, fo) : 0;
  if (site) text(c, site, W - M, y1, { ...fo, align: 'right' });
  if (facts.length) text(c, facts.join('  ·  '), M, y1, { ...fo, maxW: W - M * 2 - sw - 40 });

  // the words, as big as they go between the two, standing on the line at the foot
  const body = postText(p) || '(a post without words)';
  const w = W - M * 2;
  const max = y1 - 28 - 58 - (y0 + av + 56);
  const longest = body.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), '');
  let size = W > H ? 190 : 216;
  let ty = posterType(size);
  let lines: Line[] = [];
  for (; ; size -= size > 90 ? 6 : 2) {
    ty = posterType(size);
    setType(c, size, ty);
    const fits = size <= 60 || c.measureText(longest).width <= w; // a word is broken only when it cannot be helped
    if (fits) {
      lines = wrapPost(c, body, w, size, ty, p.links);
      if (linesHeight(lines, size, ty) <= max || size <= 30) break;
    }
  }
  if (linesHeight(lines, size, ty) > max) lines = cutLines(c, lines, (ls) => linesHeight(ls, size, ty) <= max, w, size, ty);
  else if (lines.length > 1 && lines.length < 9)
    // the same number of lines, of more even length
    for (const f of [0.6, 0.68, 0.76, 0.84, 0.92]) {
      const even = wrapPost(c, body, w * f, size, ty, p.links);
      setType(c, size, ty);
      if (even.length === lines.length && c.measureText(longest).width <= w * f) {
        lines = even;
        break;
      }
    }
  const h = linesHeight(lines, size, ty);
  // (the last line's letters end above the foot of the line they are set on)
  drawLines(c, lines, M, y1 - 28 - 58 - h, size, paint.fg, paint.acc, ty, isRtl(body) ? w : 0);
}
