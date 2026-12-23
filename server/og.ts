// Link previews: the 1200×630 picture X shows under a link to the site or to a challenge, plus the
// home-screen icon. Laid out with satori (to SVG) and drawn with resvg (to PNG), in the site's look:
// ink, white and one red, Inter Tight. Loaded only when a picture is asked for.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import type { Challenge } from '../shared/challenge.ts';
import { num } from '../shared/stats.ts';
import type { Tool, ToolId } from '../shared/tools.ts';

// Files the pictures need: copied next to the Vercel function by scripts/build-vercel.ts, read from
// node_modules everywhere else.
export const OG_FILES: Record<string, string> = {
  'inter-tight-500.woff': 'node_modules/@fontsource/inter-tight/files/inter-tight-latin-500-normal.woff',
  'inter-tight-ext-500.woff': 'node_modules/@fontsource/inter-tight/files/inter-tight-latin-ext-500-normal.woff',
  'inter-tight-700.woff': 'node_modules/@fontsource/inter-tight/files/inter-tight-latin-700-normal.woff',
  'inter-tight-800.woff': 'node_modules/@fontsource/inter-tight/files/inter-tight-latin-800-normal.woff',
  'resvg.wasm': 'node_modules/@resvg/resvg-wasm/index_bg.wasm',
};
const here = path.dirname(fileURLToPath(import.meta.url));
const bundled = process.env.POSTMORTEM_BUNDLE === '1';
const file = (name: string) => (bundled ? path.join(here, 'og', name) : path.join(here, '..', OG_FILES[name]));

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

// The picture under a link to the site itself.
export function siteCard(year: number, host: string): Promise<Buffer> {
  const big = { fontSize: 116, fontWeight: 800, letterSpacing: -5, lineHeight: 1 };
  return png(
    frame(
      box(
        { position: 'absolute', left: 764, top: 100, width: 560, height: 560, borderRadius: 560, background: RED, alignItems: 'center' },
        line({ fontSize: 132, fontWeight: 800, letterSpacing: -6, color: INK, marginLeft: 70 }, String(year)),
      ),
      box({ justifyContent: 'space-between', alignItems: 'center' }, logo(), line({ fontSize: 26, fontWeight: 700, color: GREY }, host)),
      box({ flexDirection: 'column' }, line(big, 'Your year'), line(big, 'on X,'), line({ ...big, color: RED }, 'examined')),
      line({ fontSize: 28, fontWeight: 500, color: GREY, width: 600, lineHeight: 1.35 }, 'We read every post from your year and turn it into about twenty cards, for free'),
    ),
    1200,
    630,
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
  if (!/^https:\/\/[a-z0-9.-]+\.twimg\.com\//i.test(url)) return '';
  const big = url.replace(/_(normal|bigger|mini|200x200)(\.\w+)$/i, '_400x400$2');
  for (const u of big === url ? [url] : [big, url]) {
    const r = await fetch(u, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    const type = r?.headers.get('content-type') || '';
    if (!r?.ok || !/^image\/(jpeg|png|webp)$/.test(type)) continue;
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > 2_000_000) continue;
    return `data:${type};base64,${b.toString('base64')}`;
  }
  return '';
}

// Letters the fonts carry: Latin with its accents. Emoji and other scripts are left out of the picture.
const latin = (s: string) => s.replace(/[^ -ɏ]/g, '').replace(/\s+/g, ' ').trim();

// The picture under a challenge link: who sent it and the numbers to beat.
export async function challengeCard(c: Challenge, host: string): Promise<Buffer> {
  const pic = c.i ? await picture(c.i) : '';
  const face: Node = pic
    ? { type: 'img', props: { src: pic, width: 190, height: 190, style: { width: 190, height: 190, borderRadius: 190, objectFit: 'cover' } } }
    : box({ width: 190, height: 190, borderRadius: 190, background: RED, alignItems: 'center', justifyContent: 'center' }, line({ fontSize: 96, fontWeight: 800, color: INK }, (latin(c.n)[0] || c.h[0]).toUpperCase()));
  const name = latin(c.n) || '@' + c.h;
  const diag = latin(c.t);
  const head = { fontSize: c.h.length > 12 ? 62 : 70, fontWeight: 800, letterSpacing: -2.6, lineHeight: 1.04 };
  const second: [string, string] = c.v > 0 ? [num(c.v), 'views'] : [String(c.a), 'likes a post'];
  const stat = (value: string, label: string) =>
    box({ flexDirection: 'column', marginRight: 64 }, line({ fontSize: 64, fontWeight: 800, letterSpacing: -2.4, lineHeight: 1 }, value), line({ fontSize: 22, fontWeight: 500, color: GREY, marginTop: 8 }, label));
  return png(
    frame(
      box({ justifyContent: 'space-between', alignItems: 'center' }, logo(), line({ fontSize: 24, fontWeight: 700, color: GREY }, `A challenge for ${c.y}`)),
      box(
        { flexDirection: 'column' },
        box({ alignItems: 'center' }, face, box({ flexDirection: 'column', marginLeft: 40 }, line(head, '@' + c.h), line({ ...head, color: RED }, 'challenged you'))),
        line({ fontSize: 28, fontWeight: 500, color: GREY, marginTop: 30, lineHeight: 1.35 }, `${name} posted ${num(c.p)} times in ${c.y}${diag ? `, diagnosis: ${diag}` : ''}`),
      ),
      box(
        { justifyContent: 'space-between', alignItems: 'flex-end' },
        box({}, stat(num(c.p), 'posts'), stat(second[0], second[1]), stat(num(c.l), 'likes')),
        box({ flexDirection: 'column', alignItems: 'flex-end' }, line({ fontSize: 24, fontWeight: 700, color: RED }, 'Beat that at'), line({ fontSize: 28, fontWeight: 700, marginTop: 6 }, host)),
      ),
    ),
    1200,
    630,
  );
}

// The home-screen icon: the favicon, drawn at 180 px.
export async function touchIcon(): Promise<Buffer> {
  return png(box({ width: 180, height: 180, background: INK, alignItems: 'center', justifyContent: 'center' }, box({ width: 74, height: 74, borderRadius: 74, background: RED })), 180, 180);
}
