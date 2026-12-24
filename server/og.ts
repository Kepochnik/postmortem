// Link previews: the 1200×630 picture X shows under a link to the site or to a challenge, plus the
// home-screen icon. Laid out with satori (to SVG) and drawn with resvg (to PNG), in the site's look:
// ink, white and one red, Inter Tight. The ornaments and balloons in them are pictures from server/art, put
// together by art/links.py. Loaded only when a picture is asked for.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import type { Challenge } from '../shared/challenge.ts';
import { num } from '../shared/stats.ts';
import type { Tool, ToolId } from '../shared/tools.ts';
import { X_PICTURES, pictureAt } from './picture.ts';

// Files the pictures made on demand need: copied next to the Vercel function by scripts/build-vercel.ts,
// read from where they are everywhere else.
export const OG_FILES: Record<string, string> = {
  'inter-tight-500.woff': 'node_modules/@fontsource/inter-tight/files/inter-tight-latin-500-normal.woff',
  'inter-tight-ext-500.woff': 'node_modules/@fontsource/inter-tight/files/inter-tight-latin-ext-500-normal.woff',
  'inter-tight-700.woff': 'node_modules/@fontsource/inter-tight/files/inter-tight-latin-700-normal.woff',
  'inter-tight-800.woff': 'node_modules/@fontsource/inter-tight/files/inter-tight-latin-800-normal.woff',
  'resvg.wasm': 'node_modules/@resvg/resvg-wasm/index_bg.wasm',
  'challenge.jpg': 'server/art/challenge.jpg',
  'glass.png': 'server/art/glass.png',
};
const here = path.dirname(fileURLToPath(import.meta.url));
const bundled = process.env.POSTMORTEM_BUNDLE === '1';
const file = (name: string) => (bundled ? path.join(here, 'og', name) : path.join(here, '..', OG_FILES[name] ?? `server/art/${name}`));

const INK = '#0B0B0C';
const WHITE = '#FFFFFF';
const RED = '#FF3B1F';
const GREY = 'rgba(255, 255, 255, 0.62)';

type Style = Record<string, string | number>;
interface Node {
  type: string;
  props: { style?: Style; children?: (Node | string)[] | Node | string; src?: string; width?: number; height?: number };
}
const box = (style: Style, ...children: (Node | string)[]): Node => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } });
const line = (style: Style, text: string): Node => ({ type: 'div', props: { style: { display: 'flex', ...style }, children: text } });
const at = (src: string, left: number, top: number, width: number, height: number, style: Style = {}): Node => ({
  type: 'img',
  props: { src, width, height, style: { position: 'absolute', left, top, width, height, ...style } },
});
// A line of text around x, its box beginning at y.
const mid = (x: number, y: number, width: number, style: Style, text: string) => line({ position: 'absolute', left: x - width / 2, top: y, width, justifyContent: 'center', lineHeight: 1, ...style }, text);
// The size a line of extra-bold type fits `width` at, by about how wide its letters are: satori does not
// shrink a line by itself.
const ems = (s: string) => [...s].reduce((a, ch) => a + (/[W@]/.test(ch) ? 1.02 : /[Mmw]/.test(ch) ? 0.88 : /[A-Z]/.test(ch) ? 0.7 : /[iIl1jtfr.,]/.test(ch) ? 0.38 : 0.6), 0);
const fit = (s: string, size: number, width: number) => Math.min(size, Math.floor(width / ems(s)));
// A picture out of server/art, ready to go into another one.
const art = async (name: string) => `data:image/${name.endsWith('.png') ? 'png' : 'jpeg'};base64,${(await readFile(file(name))).toString('base64')}`;

let wasm: Promise<void> | null = null;
let fonts: Promise<{ name: string; data: Buffer; weight: 500 | 700 | 800; style: 'normal' }[]> | null = null;

async function png(node: Node, width: number, height: number): Promise<Buffer> {
  wasm ??= readFile(file('resvg.wasm')).then((b) => initWasm(b));
  fonts ??= Promise.all(
    (
      [
        ['inter-tight-500.woff', 500],
        ['inter-tight-ext-500.woff', 500],
        ['inter-tight-700.woff', 700],
        ['inter-tight-800.woff', 800],
      ] as const
    ).map(async ([f, weight]) => ({ name: f.includes('-ext-') ? 'Inter Tight Ext' : 'Inter Tight', data: await readFile(file(f)), weight, style: 'normal' as const })),
  );
  await wasm;
  const svg = await satori(node as never, { width, height, fonts: await fonts });
  return Buffer.from(new Resvg(svg, { fitTo: { mode: 'original' } }).render().asPng());
}

const frame = (...children: Node[]) =>
  // satori sizes boxes without their padding: 1072 + 2 * 64 = 1200 wide, 514 + 2 * 58 = 630 tall
  box({ width: 1072, height: 514, background: INK, color: WHITE, fontFamily: 'Inter Tight, Inter Tight Ext', position: 'relative', padding: '58px 64px', flexDirection: 'column', justifyContent: 'space-between' }, ...children);
const logo = () => line({ fontSize: 34, fontWeight: 800, letterSpacing: -1.2 }, 'postmortem');

// The pictures of the reports and the battles: a photographed background and the words over it. The name
// stands on the snow at the right, because X lays its own label over the bottom left corner.
const poster = (...children: Node[]) => png(box({ width: 1200, height: 630, position: 'relative', background: INK, color: WHITE, fontFamily: 'Inter Tight, Inter Tight Ext' }, ...children, line({ position: 'absolute', right: 50, top: 583, fontSize: 30, fontWeight: 800, letterSpacing: -1.1, lineHeight: 1, color: INK }, 'postmortem')), 1200, 630);

// The digits as they were cut out, by width and height.
const DIGITS: [number, number][] = [[199, 249], [112, 259], [203, 230], [184, 249], [197, 252], [181, 247], [186, 246], [182, 256], [190, 249], [185, 250]];

// The picture under a link to the site itself: the year in foil balloons, two digits a row.
export async function siteCard(year: number): Promise<Buffer> {
  const big = { position: 'absolute', left: 60, fontSize: 118, fontWeight: 800, letterSpacing: -5.4, lineHeight: 1 };
  const y = String(year).split('').map(Number);
  const rows = [y.slice(0, 2), y.slice(2)].flatMap((row, i) => {
    const wide = row.reduce((a, d) => a + DIGITS[d][0], 8);
    let x = 918 - wide / 2;
    return row.map((d) => {
      const [w, h] = DIGITS[d];
      x += w + 8;
      return { d, x: x - w - 8, y: (i ? 566 : 300) - h, w, h };
    });
  });
  return poster(
    at(await art('field.jpg'), 0, 0, 1200, 630),
    ...(await Promise.all(rows.map(async (q) => at(await art(`${q.d}.png`), q.x, q.y, q.w, q.h)))),
    at(await art('drift.png'), 0, 480, 1200, 150),
    line({ ...big, top: 66 }, 'Your year'),
    line({ ...big, top: 178 }, 'on X,'),
    line({ ...big, top: 290, color: RED }, 'examined'),
    line({ position: 'absolute', left: 62, top: 432, width: 540, fontSize: 30, fontWeight: 500, color: GREY, lineHeight: 1.35 }, 'We read every post from your year and turn it into about twenty cards, for free'),
  );
}

// The picture under a link to the page of the battles.
export async function battleCard(year: number): Promise<Buffer> {
  return poster(
    at(await art('battle.jpg'), 0, 0, 1200, 630),
    mid(600, 352, 1180, { fontSize: 98, fontWeight: 800, letterSpacing: -4.5 }, `Whose ${year} was bigger?`),
    mid(600, 476, 1000, { fontSize: 34, fontWeight: 500, color: GREY }, 'Send a friend your link and go seven rounds'),
  );
}

// What stands on the red disc for each tool, put together out of boxes.
function motif(id: ToolId, year: number): Node {
  const bar = (width: number, height = 20, style: Style = {}) => box({ width, height, borderRadius: height, background: INK, ...style });
  if (id === 'picture')
    return box(
      { width: 232, height: 276, padding: 36, borderRadius: 40, background: WHITE, transform: 'rotate(8deg)', flexDirection: 'column' },
      box({ alignItems: 'center', marginBottom: 32 }, box({ width: 68, height: 68, borderRadius: 68, background: RED }), box({ flexDirection: 'column', marginLeft: 16 }, bar(116, 16), bar(76, 14, { marginTop: 12, opacity: 0.3 }))),
      ...[232, 208, 226, 120].map((w) => bar(w, 20, { marginBottom: 18 })),
    );
  if (id === 'search')
    return box(
      { width: 300, height: 300, position: 'relative' },
      box({ position: 'absolute', left: 158, top: 206, width: 170, height: 48, borderRadius: 48, background: INK, transform: 'rotate(45deg)' }),
      box({ position: 'absolute', left: 0, top: 0, width: 150, height: 150, borderRadius: 230, border: `40px solid ${INK}`, background: WHITE }),
    );
  if (id === 'time') {
    const heat = [0.1, 0.18, 0.32, 0.18, 0.1, 0.1, 0.32, 0.62, 0.32, 0.18, 0.18, 0.62, 2, 0.62, 0.1, 0.1, 0.32, 0.62, 0.32, 0.18, 0.1, 0.18, 0.18, 0.1, 0.1];
    return box(
      { width: 350, height: 350, flexWrap: 'wrap' },
      ...heat.map((a) => box({ width: 60, height: 60, margin: 5, borderRadius: 14, background: a > 1 ? WHITE : `rgba(11, 11, 12, ${a})` })),
    );
  }
  if (id === 'cleanup')
    return box(
      { flexDirection: 'column' },
      ...[330, 250, 300, 210].map((w, i) => box({ alignItems: 'center', marginBottom: 34 }, box({ width: 34, height: 34, borderRadius: 34, background: i % 2 ? INK : WHITE, marginRight: 22 }), bar(w - 60, 30, i % 2 ? {} : { opacity: 0.22 }))),
    );
  if (id === 'voice') return line({ fontSize: 560, fontWeight: 800, letterSpacing: -20, lineHeight: 1, color: INK, marginTop: 190 }, '“');
  return box({ flexDirection: 'column' }, ...[0, 1, 2].map((back) => line({ fontSize: 132, fontWeight: 800, letterSpacing: -6, lineHeight: 0.98, color: INK, opacity: [1, 0.5, 0.24][back] }, String(year - back))));
}

// The picture under a link to one of the tools.
export function toolCard(t: Tool, year: number, host: string): Promise<Buffer> {
  const big = { fontSize: 112, fontWeight: 800, letterSpacing: -5, lineHeight: 1 };
  return png(
    frame(
      // the disc runs off the right edge, so what stands on it is moved to the middle of the part in sight
      box({ position: 'absolute', left: 764, top: 100, width: 560, height: 560, borderRadius: 560, background: RED, alignItems: 'center', justifyContent: 'center' }, box({ marginRight: 110 }, motif(t.id, year))),
      box({ justifyContent: 'space-between', alignItems: 'center' }, logo(), line({ fontSize: 26, fontWeight: 700, color: GREY }, host)),
      box({ flexDirection: 'column' }, line(big, t.head[0]), line({ ...big, color: RED }, t.head[1])),
      line({ fontSize: 28, fontWeight: 500, color: GREY, width: 610, lineHeight: 1.35 }, t.line),
    ),
    1200,
    630,
  );
}

// Profile pictures arrive as X image addresses; the bigger size reads better at 190 px.
async function picture(url: string): Promise<string> {
  const big = url.replace(/_(normal|bigger|mini|200x200)(\.\w+)$/i, '_400x400$2');
  for (const u of big === url ? [url] : [big, url]) {
    const p = await pictureAt(u, X_PICTURES, 2_000_000, 5000);
    // (resvg draws no webp: a letter is better than an empty ball)
    if (p && /^image\/(jpeg|png)$/.test(p.type)) return `data:${p.type};base64,${p.body.toString('base64')}`;
  }
  return '';
}

// Letters the fonts carry: Latin with its accents. Emoji and other scripts are left out of the picture.
const latin = (s: string) => s.replace(/[^ -ɏ]/g, '').replace(/\s+/g, ' ').trim();

// The picture under a challenge link: who sent it, an empty place for whoever reads it, and three numbers to
// beat.
export async function challengeCard(c: Challenge): Promise<Buffer> {
  const pic = c.i ? await picture(c.i) : '';
  const [x, y, r] = [236, 222, 121];
  const round = { position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: r * 2 };
  const face = pic
    ? at(pic, x - r, y - r, r * 2, r * 2, { borderRadius: r * 2, objectFit: 'cover' })
    : box({ ...round, background: '#1B1B1E', alignItems: 'center', justifyContent: 'center' }, line({ fontSize: 128, fontWeight: 800, lineHeight: 1 }, (latin(c.n)[0] || c.h[0]).toUpperCase()));
  const nums: [string, string][] = [c.v > 0 ? [num(c.v), 'views'] : [String(c.a), 'likes per post'], [num(c.p), 'posts'], [num(c.l), 'likes']];
  const handle = '@' + c.h;
  return poster(
    at(await art('challenge.jpg'), 0, 0, 1200, 630),
    face,
    box({ ...round, backgroundImage: 'radial-gradient(circle at 41% 38%, rgba(0, 0, 0, 0) 34%, rgba(0, 0, 0, 0.06) 64%, rgba(0, 0, 0, 0.5) 100%)' }),
    at(await art('glass.png'), 96, 22, 280, 340),
    mid(600, 92, 480, { fontSize: 80, fontWeight: 800, letterSpacing: -3.6 }, 'Can you beat'),
    mid(600, 176, 480, { fontSize: 80, fontWeight: 800, letterSpacing: -3.6 }, `my ${c.y}?`),
    mid(600, 284, 480, { fontSize: 27, fontWeight: 500, color: GREY }, 'Seven rounds, followers do not count'),
    mid(x, 370, 440, { fontSize: fit(handle, 42, 420), fontWeight: 800, letterSpacing: -1.4, color: RED }, handle),
    mid(964, 370, 300, { fontSize: 42, fontWeight: 800, letterSpacing: -1.4 }, 'you?'),
    ...nums.flatMap(([v, what], i) => [
      mid(236 + i * 364, 437, 360, { fontSize: 84, fontWeight: 800, letterSpacing: -3.6, color: i ? WHITE : RED }, v),
      mid(236 + i * 364, 524, 360, { fontSize: 26, fontWeight: 500, color: GREY }, what),
    ]),
  );
}

// The home-screen icon: the favicon, drawn at 180 px.
export async function touchIcon(): Promise<Buffer> {
  return png(box({ width: 180, height: 180, background: INK, alignItems: 'center', justifyContent: 'center' }, box({ width: 74, height: 74, borderRadius: 74, background: RED })), 180, 180);
}
