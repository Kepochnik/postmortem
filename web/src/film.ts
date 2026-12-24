// A clip for the timeline. Where the browser lets a page encode, the clip is put together frame by frame: faster
// than it plays, with no frame lost on a slow machine and the colours of the picture. Elsewhere a canvas is
// filmed while it is drawn, with the music playing into the file and not into the speakers. MP4 where the
// browser can make one, because X takes no WebM.
import { type Movie, type Track, mp4 } from '../../shared/mp4.ts';
import { type Chime, RecapMusic, renderMusic } from './music.ts';

export interface Film {
  w: number;
  h: number;
  total: number; // seconds
  from: number; // the bar the music starts at
  bars: number; // and how many it plays, the last one closing it
  chimes: Chime[]; // the small sounds over it, in order
  draw: (c: CanvasRenderingContext2D, t: number) => void;
}
export interface Clip {
  blob: Blob;
  ext: string;
}
export type Progress = (done: number, live: boolean) => void; // live: it takes as long as the clip plays

const FPS = 30;
const RATE = 48_000;

export async function film(f: Film, onProgress: Progress): Promise<Clip> {
  const how = await means(f).catch(() => null);
  if (how) {
    try {
      return await cut(f, how, onProgress);
    } catch {
      // an encoder that promised and did not deliver: the other way still works
    }
  }
  return shoot(f, onProgress);
}

function canvas(f: Film) {
  const cv = document.createElement('canvas');
  cv.width = f.w;
  cv.height = f.h;
  const c = cv.getContext('2d')!;
  const draw = (t: number) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    f.draw(c, t);
  };
  return { cv, draw };
}

// ---------- frame by frame ----------
interface Means {
  video: VideoEncoderConfig;
  sound: AudioEncoderConfig;
}
async function means(f: Film): Promise<Means | null> {
  if (!('VideoEncoder' in window && 'AudioEncoder' in window)) return null;
  const video: VideoEncoderConfig = { codec: 'avc1.640028', width: f.w, height: f.h, bitrate: 10_000_000, framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } };
  const sound: AudioEncoderConfig = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 160_000 };
  const [v, s] = await Promise.all([VideoEncoder.isConfigSupported(video), AudioEncoder.isConfigSupported(sound)]);
  return v.supported && s.supported ? { video, sound } : null;
}

const bytes = (d: AllowSharedBufferSource) => new Uint8Array(ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d));
const taken = (chunk: EncodedVideoChunk | EncodedAudioChunk) => {
  const data = new Uint8Array(chunk.byteLength);
  chunk.copyTo(data);
  return { data, key: chunk.type === 'key' };
};

async function cut(f: Film, how: Means, onProgress: Progress): Promise<Clip> {
  const video: Track = { samples: [], config: new Uint8Array() };
  const sound: Track = { samples: [], config: Uint8Array.from([0x11, 0x90]) }; // AAC, 48 kHz, stereo
  let color: Movie['color'];
  let last = -1;
  const bad: Error[] = [];
  const ve = new VideoEncoder({
    output: (chunk, meta) => {
      if (chunk.timestamp <= last) bad.push(new Error('Frames out of order'));
      last = chunk.timestamp;
      video.samples.push(taken(chunk));
      const d = meta?.decoderConfig;
      if (d?.description) video.config = bytes(d.description);
      if (d?.colorSpace) color = codes(d.colorSpace);
    },
    error: (e) => bad.push(e),
  });
  const ae = new AudioEncoder({
    output: (chunk, meta) => {
      sound.samples.push(taken(chunk));
      if (meta?.decoderConfig?.description) sound.config = bytes(meta.decoderConfig.description);
    },
    error: (e) => bad.push(e),
  });
  // Lets the page breathe between two frames. (A timer would, but once a second in a tab that is not in front.)
  const { port1, port2 } = new MessageChannel();
  const breathe = () => new Promise<void>((go) => ((port1.onmessage = () => go()), port2.postMessage(0)));
  try {
    ae.configure(how.sound);
    const music = await renderMusic(f.total, f.from, f.bars, f.chimes, RATE);
    for (let i = 0; i < music.length; i += RATE / 10) {
      const n = Math.min(RATE / 10, music.length - i);
      const data = new Float32Array(n * 2);
      for (const ch of [0, 1]) data.set(music.getChannelData(ch).subarray(i, i + n), ch * n);
      const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / RATE) * 1e6), data });
      ae.encode(a);
      a.close();
    }
    await ae.flush();

    ve.configure(how.video);
    const { cv, draw } = canvas(f);
    const frames = Math.round(f.total * FPS);
    for (let i = 0; i < frames; i++) {
      draw(i / FPS);
      const frame = new VideoFrame(cv, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS), alpha: 'discard' });
      ve.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      onProgress(i / frames, false);
      do await breathe();
      while (ve.encodeQueueSize > 3 && !bad.length);
      if (bad.length) throw bad[0];
    }
    await ve.flush();
    if (bad.length) throw bad[0];
    if (video.samples.length !== frames || !video.config.length || !sound.samples.length) throw new Error('Frames are missing');
    const parts = mp4({ w: f.w, h: f.h, fps: FPS, video, sound: { ...sound, rate: RATE, channels: 2 }, color });
    return { blob: new Blob(parts as BlobPart[], { type: 'video/mp4' }), ext: 'mp4' };
  } finally {
    port1.close();
    for (const e of [ve, ae]) if (e.state !== 'closed') e.close();
  }
}

// The colours an encoder says it wrote, in the numbers an MP4 file has for them.
function codes(s: VideoColorSpaceInit): Movie['color'] {
  const of = (names: Record<string, number>, name?: string | null) => (name ? names[name] : undefined);
  const primaries = of({ bt709: 1, bt470bg: 5, smpte170m: 6 }, s.primaries);
  const transfer = of({ bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, s.transfer);
  const matrix = of({ bt709: 1, bt470bg: 5, smpte170m: 6 }, s.matrix);
  return primaries && transfer && matrix ? { primaries, transfer, matrix, full: !!s.fullRange } : undefined;
}

// ---------- in real time ----------
async function shoot(f: Film, onProgress: Progress): Promise<Clip> {
  const { cv, draw } = canvas(f);
  let music: RecapMusic | null = null;
  try {
    music = new RecapMusic({ capture: true });
  } catch {
    music = null;
  }
  const audio = music?.stream?.getAudioTracks() ?? [];
  const types = audio.length
    ? ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  const mime = 'MediaRecorder' in window ? types.find((m) => MediaRecorder.isTypeSupported(m)) : undefined;
  if (!mime) {
    music?.stop();
    throw new Error('This browser cannot record video');
  }
  const stream = new MediaStream([...cv.captureStream(FPS).getVideoTracks(), ...audio]);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 160_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((res) => (rec.onstop = () => res()));
  try {
    draw(0);
    rec.start();
    if (music) await music.start(f.from, f.bars);
    const t0 = performance.now();
    const clock = () => (music?.running ? music.elapsed() : (performance.now() - t0) / 1000);
    let fading = false;
    let rung = 0;
    await new Promise<void>((res) => {
      const step = () => {
        const t = Math.max(0, clock());
        if (t >= f.total) return res();
        if (!fading && t > f.total - 1.3) {
          fading = true;
          music?.fadeOut(1.25);
        }
        while (rung < f.chimes.length && t >= f.chimes[rung].at) music?.fx(f.chimes[rung++].kind);
        draw(t);
        onProgress(t / f.total, true);
        requestAnimationFrame(step);
      };
      step();
    });
    draw(f.total);
    await new Promise((res) => setTimeout(res, 250)); // a last still, so the ending is not clipped
    rec.stop();
    await stopped;
  } finally {
    music?.stop();
  }
  return { blob: new Blob(chunks, { type: mime.split(';')[0] }), ext: mime.includes('mp4') ? 'mp4' : 'webm' };
}
