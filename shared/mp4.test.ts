import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Movie, mp4 } from './mp4.ts';

const HOLDERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'dinf']);
interface Box {
  type: string;
  at: number; // where its contents begin
  end: number;
}
function boxes(b: Buffer, from = 0, end = b.length, out: Box[] = []): Box[] {
  let at = from;
  while (at < end) {
    const size = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    assert.ok(size >= 8 && at + size <= end, `${type} keeps inside its parent`);
    out.push({ type, at: at + 8, end: at + size });
    if (HOLDERS.has(type)) boxes(b, at + 8, at + size, out);
    at += size;
  }
  assert.equal(at, end);
  return out;
}
const words = (b: Buffer, x: Box, skip = 4) => Array.from({ length: (x.end - x.at - skip) / 4 }, (_, i) => b.readUInt32BE(x.at + skip + i * 4));

// frames of uneven size, each filled with its own number
const samples = (n: number, tag: number) => Array.from({ length: n }, (_, i) => ({ data: new Uint8Array(20 + ((i * 7) % 13)).fill((tag + i) & 255), key: i % 60 === 0 }));
const movie = (frames: number, chunks: number): Movie => ({
  w: 1080, h: 1920, fps: 30,
  video: { samples: samples(frames, 1), config: Uint8Array.from([1, 100, 0, 40, 255, 225]) },
  sound: { samples: samples(chunks, 100), config: Uint8Array.from([0x11, 0x90]), rate: 48000, channels: 2 },
  color: { primaries: 1, transfer: 1, matrix: 1, full: false },
});

test('every frame and every piece of sound is found where the index says', () => {
  const m = movie(396, 620);
  const b = Buffer.concat(mp4(m));
  const all = boxes(b);
  assert.deepEqual(all.filter((x) => ['ftyp', 'moov', 'mdat'].includes(x.type)).map((x) => x.type), ['ftyp', 'moov', 'mdat']);
  const of = (type: string) => all.filter((x) => x.type === type);
  for (const [i, track] of [m.video, m.sound!].entries()) {
    const [, count, ...sizes] = words(b, of('stsz')[i]);
    assert.equal(count, track.samples.length);
    assert.deepEqual(sizes, track.samples.map((s) => s.data.length));
    const [, ...offsets] = words(b, of('stco')[i]);
    const [rows, ...runs] = words(b, of('stsc')[i]);
    assert.equal(runs.length, rows * 3);
    let n = 0;
    offsets.forEach((from, k) => {
      let row = 0;
      while (row + 1 < rows && runs[(row + 1) * 3] <= k + 1) row++;
      let at = from;
      for (let j = 0; j < runs[row * 3 + 1]; j++, n++) {
        assert.ok(b.subarray(at, at + sizes[n]).equals(track.samples[n].data), `sample ${n}`);
        at += sizes[n];
      }
    });
    assert.equal(n, track.samples.length);
  }
});

test('the length, the key frames and the picture size are told', () => {
  const b = Buffer.concat(mp4(movie(396, 620)));
  const all = boxes(b);
  const one = (type: string) => all.find((x) => x.type === type)!;
  const mvhd = words(b, one('mvhd'));
  assert.equal(mvhd[2], 1000);
  assert.equal(mvhd[3], Math.round(((620 * 1024) / 48000) * 1000));
  assert.deepEqual(words(b, one('stts')), [1, 396, 512]);
  assert.deepEqual(words(b, one('stss')), [7, 1, 61, 121, 181, 241, 301, 361]);
  const tkhd = one('tkhd');
  assert.equal(b.readUInt32BE(tkhd.end - 8) / 65536, 1080);
  assert.equal(b.readUInt32BE(tkhd.end - 4) / 65536, 1920);
});

test('a clip without sound has one track', () => {
  const { sound: _, ...silent } = movie(30, 1);
  const all = boxes(Buffer.concat(mp4(silent)));
  assert.equal(all.filter((x) => x.type === 'trak').length, 1);
  assert.equal(all.filter((x) => x.type === 'smhd').length, 0);
});
