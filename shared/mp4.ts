// An MP4 file out of what a browser's encoders hand over: one H.264 track, one AAC track, the index in front
// of the data. Only what a clip needs, so the site carries no library for it.
export interface Track {
  samples: { data: Uint8Array; key?: boolean }[];
  config: Uint8Array; // avcC for the picture, AudioSpecificConfig for the sound
}
export interface Movie {
  w: number;
  h: number;
  fps: number;
  video: Track;
  sound?: Track & { rate: number; channels: number };
  color?: { primaries: number; transfer: number; matrix: number; full: boolean }; // in the numbers of H.273
}

const AAC_FRAME = 1024;
const PIECE = 0.5; // seconds of picture, then as much of sound, and so on

type Bytes = Uint8Array | number[];
const be = (v: number, size: number) => Array.from({ length: size }, (_, i) => Math.floor(v / 2 ** (8 * (size - 1 - i))) & 255);
const u16 = (...v: number[]) => v.flatMap((x) => be(x, 2));
const u32 = (...v: number[]) => v.flatMap((x) => be(x, 4));
const zeros = (n: number) => new Array<number>(n).fill(0);
const ascii = (s: string) => Array.from(s, (x) => x.charCodeAt(0));

function join(parts: Bytes[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
function box(type: string, ...parts: Bytes[]) {
  const body = join(parts);
  return join([u32(body.length + 8), ascii(type), body]);
}
// (version 0 and three bytes of flags)
const full = (type: string, flags: number, ...parts: Bytes[]) => box(type, u32(flags), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

interface Lane {
  id: number;
  sound: boolean;
  track: Track;
  scale: number; // ticks in a second
  step: number; // ticks in a sample
  entry: Uint8Array;
  runs: number[]; // samples in each piece
  offsets: number[]; // and where in the file it lies
}

function trak(l: Lane, m: Movie, ms: number) {
  const n = l.track.samples.length;
  const keys = l.track.samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  // pieces of the same size in a row are told once
  const runs = l.runs.flatMap((size, i) => (i && size === l.runs[i - 1] ? [] : [i + 1, size, 1]));
  return box(
    'trak',
    full('tkhd', 3, u32(0, 0, l.id, 0, ms), zeros(8), u16(0, l.sound ? 1 : 0, l.sound ? 0x100 : 0, 0), MATRIX, u32(...(l.sound ? [0, 0] : [m.w * 0x10000, m.h * 0x10000]))),
    box(
      'mdia',
      full('mdhd', 0, u32(0, 0, l.scale, n * l.step), u16(0x55c4, 0)),
      full('hdlr', 0, u32(0), ascii(l.sound ? 'soun' : 'vide'), zeros(12), ascii('postmortem'), [0]),
      box(
        'minf',
        l.sound ? full('smhd', 0, zeros(4)) : full('vmhd', 1, zeros(8)),
        box('dinf', full('dref', 0, u32(1), full('url ', 1))),
        box(
          'stbl',
          full('stsd', 0, u32(1), l.entry),
          full('stts', 0, u32(1, n, l.step)),
          ...(l.sound ? [] : [full('stss', 0, u32(keys.length, ...keys))]),
          full('stsc', 0, u32(runs.length / 3, ...runs)),
          full('stsz', 0, u32(0, n, ...l.track.samples.map((s) => s.data.length))),
          full('stco', 0, u32(l.offsets.length, ...l.offsets)),
        ),
      ),
    ),
  );
}

function picture(m: Movie) {
  const k = m.color;
  return box(
    'avc1',
    zeros(6), u16(1), zeros(16), u16(m.w, m.h), u32(0x480000, 0x480000, 0), u16(1), zeros(32), u16(24, 0xffff),
    box('avcC', m.video.config),
    k ? box('colr', ascii('nclx'), u16(k.primaries, k.transfer, k.matrix), [k.full ? 128 : 0]) : [],
  );
}
function sound(s: NonNullable<Movie['sound']>) {
  const tag = (id: number, ...parts: Bytes[]) => {
    const body = join(parts);
    return join([[id, body.length], body]);
  };
  const rate = 192_000;
  const esds = tag(3, u16(2), [0], tag(4, [0x40, 0x15], be(0, 3), u32(rate, rate), tag(5, s.config)), tag(6, [2]));
  return box('mp4a', zeros(6), u16(1), zeros(8), u16(s.channels, 16, 0, 0), u32(s.rate * 0x10000), full('esds', 0, esds));
}

// The file as parts to be put one after another, so the frames are not copied on the way.
export function mp4(m: Movie): Uint8Array[] {
  const lanes: Lane[] = [{ id: 1, sound: false, track: m.video, scale: m.fps * 512, step: 512, entry: picture(m), runs: [], offsets: [] }];
  if (m.sound) lanes.push({ id: 2, sound: true, track: m.sound, scale: m.sound.rate, step: AAC_FRAME, entry: sound(m.sound), runs: [], offsets: [] });
  const length = Math.max(...lanes.map((l) => (l.track.samples.length * l.step) / l.scale));

  const data: Uint8Array[] = [];
  const pieces: { lane: Lane; size: number }[] = [];
  for (let k = 0; k * PIECE < length; k++)
    for (const lane of lanes) {
      const cut = (t: number) => Math.min(lane.track.samples.length, Math.ceil((t * lane.scale) / lane.step - 1e-6));
      const part = lane.track.samples.slice(cut(k * PIECE), cut((k + 1) * PIECE));
      if (!part.length) continue;
      lane.runs.push(part.length);
      pieces.push({ lane, size: part.reduce((n, s) => n + s.data.length, 0) });
      data.push(...part.map((s) => s.data));
    }

  const ftyp = box('ftyp', ascii('isom'), u32(512), ascii('isomiso2avc1mp41'));
  const ms = Math.round(length * 1000);
  const moov = (from: number) => {
    for (const l of lanes) l.offsets = [];
    let at = from;
    for (const p of pieces) {
      p.lane.offsets.push(at);
      at += p.size;
    }
    return box('moov', full('mvhd', 0, u32(0, 0, 1000, ms, 0x10000), u16(0x100, 0), zeros(8), MATRIX, zeros(24), u32(lanes.length + 1)), ...lanes.map((l) => trak(l, m, ms)));
  };
  // the index is as long wherever the data begins, so it is made once to be measured and once for real
  const head = ftyp.length + moov(0).length + 8;
  const size = pieces.reduce((n, p) => n + p.size, 8);
  return [ftyp, moov(head), join([u32(size), ascii('mdat')]), ...data];
}
