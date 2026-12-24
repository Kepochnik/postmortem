// The music under the report, made on the spot with WebAudio: no files and nobody's recording. A music box
// plays "Auld Lang Syne", the tune people see the old year off with (traditional, so it belongs to
// everyone), over a warm electric piano, soft strings, a round bass and sleigh bells. There is no drum in
// it. A bar is four beats at 80 a minute; bars are planned ahead of time, so a slow tab does not trip it.
import { BEAT } from './kit.ts';

const BAR = BEAT * 4;
const AHEAD = 1.4; // seconds planned in advance
const TICK_MS = 200;
const RISE = [0, 0.05, 0.18, 0.4, 0.68, 0.9, 1];

// ---------- the score, in MIDI numbers ----------
// Each chord: the bass note, and the notes over it.
const CHORDS: Record<string, [number, number[]]> = {
  F: [41, [57, 60, 62, 67]],
  Gm: [43, [58, 62, 65, 69]],
  C: [36, [58, 62, 64, 69]],
  Cs: [36, [58, 62, 65]],
  Dm: [38, [57, 60, 65]],
  F7: [41, [57, 60, 63]],
  Bb: [46, [57, 60, 62, 65]],
  Bbm: [46, [58, 61, 65, 67]],
  Am: [45, [55, 60, 64]],
};
// A bar: its chords (one, or two of half a bar each) and the tune as [beat, note].
type Bar = [string, [number, number][]];
const OPENING: Bar[] = [
  ['F', [[2, 89], [2.5, 86], [3, 84]]],
  ['Bb', [[0, 81], [2, 86], [2.5, 84], [3, 81]]],
  ['F', [[0, 79], [2, 89], [2.5, 86], [3, 84]]],
  ['Cs', [[0, 81], [1, 79], [3, 72]]],
];
const VERSE: Bar[] = [
  ['F', [[0, 77], [1.5, 77], [2, 77], [3, 81]]],
  ['Gm C', [[0, 79], [1.5, 77], [2, 79], [3, 81]]],
  ['Dm F7', [[0, 77], [1.5, 77], [2, 81], [3, 84]]],
  ['Bb', [[0, 86], [3, 86]]],
  ['Am Dm', [[0, 84], [1.5, 81], [2, 81], [3, 77]]],
  ['Gm C', [[0, 79], [1.5, 77], [2, 79], [3, 81]]],
  ['Dm Cs', [[0, 77], [1.5, 74], [2, 74], [3, 72]]],
  ['F', [[0, 77], [3, 86]]],
];
const CHORUS: Bar[] = [
  ['F Dm', [[0, 84], [1.5, 81], [2, 81], [3, 77]]],
  ['Gm C', [[0, 79], [1.5, 77], [2, 79], [3, 86]]],
  ['Am F7', [[0, 84], [1.5, 81], [2, 81], [3, 84]]],
  ['Bb', [[0, 86], [3, 86]]],
  ['Am Dm', [[0, 84], [1.5, 81], [2, 81], [3, 77]]],
  ['Gm C', [[0, 79], [1.5, 77], [2, 79], [3, 81]]],
  ['Dm Cs', [[0, 77], [1.5, 74], [2, 74], [3, 72]]],
  ['F', [[0, 77]]],
];
// Eight bars of quiet between the two, not from the song.
const REST: Bar[] = [
  ['Bb', [[0, 81], [0.5, 84], [1, 86], [2.5, 84], [3, 81]]],
  ['Am', [[0, 79], [1.5, 76], [2, 79], [3, 81]]],
  ['Gm', [[0, 77], [0.5, 81], [1, 82], [2.5, 81], [3, 79]]],
  ['C', [[0, 76], [1, 79], [2, 84]]],
  ['Bb', [[0, 86], [1.5, 84], [2, 81], [3, 84]]],
  ['Bbm', [[0, 85], [1.5, 82], [2, 79], [3, 77]]],
  ['Am Dm', [[0, 81], [1, 84], [2, 81], [3, 77]]],
  ['Gm C', [[0, 79], [1, 82], [2, 81], [3, 72]]],
];
const SONG = [...VERSE, ...CHORUS, ...REST];
// The notes that fit over all of it, for the sounds of the pages.
const STEPS = [77, 79, 81, 84, 86, 89, 91, 93];

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
// eighths off the beat come a little late
const swing = (beat: number) => (beat % 1 === 0.5 ? beat + 0.09 : beat);
// the small unevenness of hands, the same on every play
const hand = (i: number) => (Math.abs(Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1) * 2 - 1;

// ---------- the instruments ----------
// Each is one note worked out sample by sample and then played faster or slower for the others.
const SIDES = 9; // places from left to right, shared by all the notes: a phone has no strength for one each
interface Place {
  pan?: number;
  wet?: GainNode; // the way into the hall
  rate?: number;
  len?: number;
}
class Band {
  readonly out: GainNode;
  private room: ConvolverNode;
  private sides: StereoPannerNode[];
  private wet: Record<'box' | 'keys' | 'jingles' | 'snaps', GainNode>;
  private box: AudioBuffer;
  private keys: AudioBuffer;
  private jingles: AudioBuffer;
  private snaps: AudioBuffer;
  private n = 0;

  constructor(private c: BaseAudioContext, to: AudioNode) {
    this.out = c.createGain();
    const press = c.createDynamicsCompressor();
    press.threshold.value = -22;
    press.ratio.value = 2.4;
    press.attack.value = 0.02;
    press.release.value = 0.3;
    const soft = c.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 12000;
    soft.Q.value = 0.4;
    this.out.connect(press).connect(soft).connect(to);

    this.room = c.createConvolver();
    this.room.buffer = this.hall(3.4);
    const back = c.createGain();
    back.gain.value = 0.5;
    this.room.connect(back).connect(this.out);
    const into = (v: number) => {
      const g = c.createGain();
      g.gain.value = v;
      g.connect(this.room);
      return g;
    };
    this.wet = { box: into(0.55), keys: into(0.22), jingles: into(0.16), snaps: into(0.5) };
    this.sides = Array.from({ length: SIDES }, (_, i) => {
      const p = c.createStereoPanner();
      p.pan.value = (i / (SIDES - 1)) * 1.2 - 0.6;
      p.connect(this.out);
      return p;
    });

    const tau = Math.PI * 2;
    // the comb of a music box: a pure note with a few quick partials over it
    this.box = this.make(3, (t) => {
      const f = 880;
      let y = 0;
      for (const [r, a, d] of [[1, 1, 0.8], [2.003, 0.24, 0.42], [3.01, 0.12, 0.26], [4.02, 0.1, 0.17], [6.3, 0.05, 0.07]]) y += a * Math.sin(tau * f * r * t) * Math.exp(-t / d);
      return y * Math.min(1, t / 0.0025) * Math.min(1, (3 - t) / 0.3);
    });
    // an electric piano: the note bends itself brighter at the start and mellows
    this.keys = this.make(3.4, (t) => {
      const p = tau * 261.626 * t;
      const y = Math.sin(p + 0.85 * Math.exp(-t / 0.4) * Math.sin(p)) * Math.exp(-t / 1.25) + 0.022 * Math.sin(p * 14) * Math.exp(-t / 0.09);
      return y * Math.min(1, t / 0.006) * Math.min(1, (3.4 - t) / 0.4);
    });
    // a shake of sleigh bells: little bells that do not agree, hit a few times in a row
    const bells = Array.from({ length: 9 }, (_, i) => ({ f: 3300 + i * 540 + hand(i) * 210, a: 0.5 + 0.5 * Math.abs(hand(i + 40)), d: 0.035 + 0.05 * Math.abs(hand(i + 80)) }));
    this.jingles = this.make(0.36, (t) => {
      let y = 0;
      for (const [at, v] of [[0, 1], [0.021, 0.55], [0.047, 0.32]]) if (t >= at) for (const b of bells) y += v * b.a * Math.sin(tau * b.f * (t - at)) * Math.exp(-(t - at) / b.d) * Math.min(1, (t - at) / 0.003);
      return y / 9;
    });
    // fingers snapping in a warm room
    let lo = 0;
    let hi = 0;
    this.snaps = this.make(0.2, (t, i) => {
      const w = hand(i * 1.37 + 11);
      lo += (w - lo) * 0.42;
      hi += (lo - hi) * 0.11;
      return (lo - hi) * Math.exp(-t / 0.022) * Math.min(1, t / 0.002);
    });
  }

  private make(sec: number, y: (t: number, i: number) => number): AudioBuffer {
    const sr = this.c.sampleRate;
    const b = this.c.createBuffer(1, Math.ceil(sec * sr), sr);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = y(i / sr, i);
    return b;
  }

  // A hall that swallows the highs as the sound dies away.
  private hall(sec: number): AudioBuffer {
    const sr = this.c.sampleRate;
    const len = Math.floor(sr * sec);
    const b = this.c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const w = hand(i * 0.731 + ch * 991);
        y += (w - y) * (0.06 + 0.42 * Math.exp(-t / 0.5));
        d[i] = y * Math.exp(-t / 0.85) * Math.min(1, t / 0.012) * Math.min(1, (sec - t) / 0.4);
      }
    }
    return b;
  }

  private play(buf: AudioBuffer, t: number, level: number, o: Place) {
    const c = this.c;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    const g = c.createGain();
    g.gain.setValueAtTime(level, t);
    if (o.len) g.gain.setTargetAtTime(0.0001, t + o.len, 0.12);
    src.connect(g);
    g.connect(this.sides[Math.round(Math.max(0, Math.min(1, ((o.pan ?? 0) + 0.6) / 1.2)) * (SIDES - 1))]);
    if (o.wet) g.connect(o.wet);
    src.start(t);
    src.stop(t + (o.len ? o.len + 0.8 : buf.duration / (o.rate ?? 1)));
  }

  // (a quiet note is let go sooner: nobody hears its end under the others)
  bell(t: number, note: number, v: number, pan = 0) {
    this.play(this.box, t, v * 0.17, { rate: hz(note) / 880, pan: pan + (note - 81) * 0.016, wet: this.wet.box, len: v < 0.3 ? 0.9 : undefined });
  }
  key(t: number, note: number, v: number, len: number) {
    this.play(this.keys, t, v * 0.085, { rate: hz(note) / 261.626, len, pan: (note - 62) * 0.028, wet: this.wet.keys });
  }
  jingle(t: number, v: number) {
    this.play(this.jingles, t, v * 0.2, { rate: 1 + hand(this.n++) * 0.03, pan: 0.22, wet: this.wet.jingles });
  }
  snap(t: number, v: number) {
    this.play(this.snaps, t, v * 0.26, { rate: 1 + hand(this.n++) * 0.05, pan: -0.18, wet: this.wet.snaps });
  }

  private bass(t: number, note: number, len: number, v: number) {
    const c = this.c;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * 0.105, t + 0.045);
    g.gain.setTargetAtTime(v * 0.066, t + 0.065, 0.3);
    g.gain.setTargetAtTime(0, t + len, 0.09);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    lp.connect(g).connect(this.out);
    for (const [type, k, a] of [['sine', 1, 1], ['triangle', 2, 0.2]] as const) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = hz(note) * k;
      const m = c.createGain();
      m.gain.value = a;
      o.connect(m).connect(lp);
      o.start(t);
      o.stop(t + len + 0.6);
    }
  }

  // Strings that swell and give way to the next chord.
  private strings(t: number, notes: number[], len: number, v: number) {
    const c = this.c;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * 0.02, t + Math.min(0.7, len * 0.5));
    g.gain.setValueAtTime(v * 0.02, t + len);
    g.gain.linearRampToValueAtTime(0, t + len + 0.8);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    lp.Q.value = 0.3;
    lp.connect(g);
    g.connect(this.out);
    g.connect(this.room);
    for (const n of notes)
      for (const cents of [-7, 6]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz(n);
        o.detune.value = cents;
        o.connect(lp);
        o.start(t);
        o.stop(t + len + 0.85);
      }
  }

  // ---------- one bar ----------
  // n counts from the start: four bars of opening, then the song around and around.
  bar(n: number, t: number) {
    const opening = n < OPENING.length;
    const k = opening ? n : (n - OPENING.length) % SONG.length;
    const [names, tune] = opening ? OPENING[k] : SONG[k];
    const verse = !opening && k < 8;
    const chorus = !opening && k >= 8 && k < 16;
    const rest = !opening && k >= 16;
    const at = (beat: number, i = 0) => t + swing(beat) * BEAT + hand(n * 31 + i) * 0.006 + 0.006;

    const chords = names.split(' ').map((x) => CHORDS[x]);
    chords.forEach(([root, notes], half) => {
      const from = half * 2;
      const len = (4 / chords.length) * BEAT;
      this.strings(t + from * BEAT, notes, len, opening ? 0.8 + n * 0.15 : verse ? 0.8 : 1.15);
      if (opening && n < 2) return;
      this.bass(at(from, 50 + half), root, len * 0.86, opening ? 0.7 : 1);
      if (chords.length === 1 && !rest) this.bass(at(2.5, 54), root + 7 > 48 ? root - 5 : root + 7, BEAT * 0.9, 0.55);
      // the chord rolled from the bottom up, and a lighter one after it
      notes.forEach((m, i) => this.key(at(from, 60 + i) + i * 0.014, m, 0.86 - i * 0.05, len * 0.8));
      notes.slice(1).forEach((m, i) => this.key(at(from + 1.5, 70 + i) + i * 0.008, m, 0.34, BEAT * 0.5));
    });

    // the tune, with a second voice under its long notes when it comes around again
    tune.forEach(([beat, note], i) => {
      this.bell(at(beat, i), note, beat === 0 ? 1 : opening || rest ? 0.62 : 0.84, -0.06);
      if (chorus && beat % 2 === 0) this.bell(at(beat, i + 9), note - 12, 0.4, 0.14);
    });
    // falling snow: the chord picked note by note, an octave up and barely there
    const long = tune.length <= 2;
    if (chorus || rest || opening || long) {
      for (let i = 0; i < 8; i++) {
        const [, notes] = chords[Math.floor((i / 8) * chords.length)];
        this.bell(at(i / 2, 20 + i), notes[[0, 2, 1, 3][i % 4] % notes.length] + 12, long ? 0.26 : 0.17, i % 2 ? 0.3 : -0.3);
      }
    }
    if (!opening || n >= 2) {
      for (let i = 0; i < 8; i++) this.jingle(at(i / 2, 30 + i), i % 2 ? 0.26 : i % 4 === 2 ? 0.8 : 0.5);
    }
    if (chorus || (verse && k >= 4) || (rest && k >= 20)) for (const beat of [1, 3]) this.snap(at(beat, 40 + beat), chorus ? 0.8 : 0.6);
  }

  // The last bar of a clip: home, and a handful of bells going up.
  close(t: number) {
    const [root, notes] = CHORDS.F;
    this.strings(t, notes, BAR * 0.7, 1);
    this.bass(t, root, BAR * 0.8, 1);
    notes.forEach((m, i) => this.key(t + i * 0.045, m, 0.9, BAR));
    this.bell(t, 77, 1);
    [81, 84, 86, 89, 93].forEach((m, i) => this.bell(t + BEAT * (1 + i / 3), m, 0.62 - i * 0.05, -0.2 + i * 0.1));
    this.jingle(t, 0.8);
    this.jingle(t + BEAT * 8 / 3, 0.7);
  }
}

export type Fx = 'reveal' | 'right' | 'wrong' | 'tick';
const VOLUME = 0.62; // about -22 LUFS: under a conversation, not over it
// How fresh the beat is at a moment: 1 on it and fading.
export const pulseAt = (t: number) => Math.exp(-(t % BEAT) * 4.5);

export class RecapMusic {
  private ctx: AudioContext;
  private master: GainNode;
  private door: GainNode; // opened at the start, so that the music comes in out of silence
  private band: Band;
  private timer: number | null = null;
  private bar = 0; // the next one to plan
  private left = Infinity; // how many are left to play, the closing one included
  private nextAt = 0; // when it begins, by the clock of the AudioContext
  private startedAt = 0;
  private muted = false;
  private capture = false;
  private rung = 0;
  private volume = VOLUME;
  readonly stream: MediaStream | null = null; // set when recording: the music goes into a video, not the speakers

  constructor(opts: { capture?: boolean } = {}) {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.volume;
    if (opts.capture) {
      this.capture = true;
      const dest = c.createMediaStreamDestination();
      this.master.connect(dest);
      this.stream = dest.stream;
    } else this.master.connect(c.destination);
    this.door = c.createGain();
    this.door.connect(this.master);
    this.band = new Band(c, this.door);
  }

  // From the beginning, or from a bar of it: the song itself starts at bar 4. Given how many bars to play, it
  // comes home in the last of them. Call it from a click: browsers allow sound only after one.
  async start(from = 0, bars = Infinity) {
    await this.ctx.resume().catch(() => {});
    this.bar = from;
    this.left = bars;
    this.startedAt = this.ctx.currentTime + 0.08;
    this.nextAt = this.startedAt;
    this.door.gain.setValueCurveAtTime(new Float32Array(RISE), this.startedAt, from ? 1.3 : 0.3);
    this.run();
  }

  pause() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    void this.ctx.suspend().catch(() => {});
  }

  async resume() {
    await this.ctx.resume().catch(() => {});
    if (this.timer === null && this.startedAt) {
      // the clock of the AudioContext stood still during the pause too, so the music goes on from the same place
      this.nextAt = Math.max(this.nextAt, this.ctx.currentTime + 0.03);
      this.run();
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(m ? 0 : this.volume, t, 0.08);
  }

  get isMuted() {
    return this.muted;
  }

  get running() {
    return this.timer !== null && this.ctx.state === 'running';
  }

  // How fresh the beat is: 1 on it and fading. The ornaments breathe with it.
  pulse() {
    if (!this.running || this.muted) return 0;
    const t = this.elapsed();
    return t < 0 ? 0 : pulseAt(t);
  }

  // Seconds since the first beat, by the audio clock; the speakers' delay counted in when they play it.
  elapsed() {
    const lag = this.capture ? 0 : this.ctx.outputLatency || this.ctx.baseLatency || 0;
    return this.ctx.currentTime - this.startedAt - lag;
  }

  fadeOut(sec: number) {
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(0, t + sec);
  }

  stop() {
    this.pause();
    void this.ctx.close().catch(() => {});
  }

  // Small sounds over the music, out of the same bells: a page turning up its number, a right and a wrong
  // answer, and a round of a battle, each a step higher than the one before.
  fx(kind: Fx) {
    if (this.muted || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.01;
    chime(this.band, kind, t, this.rung);
    this.rung = kind === 'tick' ? this.rung + 1 : kind === 'reveal' ? (this.rung + 1) % 4 : this.rung;
  }

  private run() {
    this.timer = window.setInterval(() => this.plan(), TICK_MS);
    this.plan();
  }

  private plan() {
    while (this.left > 0 && this.nextAt < this.ctx.currentTime + AHEAD) {
      if (this.left === 1) this.band.close(this.nextAt);
      else this.band.bar(this.bar, this.nextAt);
      this.bar++;
      this.left--;
      this.nextAt += BAR;
    }
  }
}

export interface Chime {
  kind: Fx;
  at: number; // seconds
}
// The music of a clip all at once, faster than it plays: from a bar on, home in the last one, and away.
export function renderMusic(total: number, from: number, bars: number, chimes: Chime[], rate: number): Promise<AudioBuffer> {
  const c = new OfflineAudioContext(2, Math.ceil(total * rate), rate);
  const master = c.createGain();
  master.gain.setValueAtTime(VOLUME, 0);
  master.gain.setValueAtTime(VOLUME, total - 1.3);
  master.gain.linearRampToValueAtTime(0, total - 0.05);
  master.connect(c.destination);
  const door = c.createGain();
  door.gain.setValueCurveAtTime(new Float32Array(RISE), 0, from ? 1.3 : 0.3);
  door.connect(master);
  const band = new Band(c, door);
  for (let i = 0; i < bars; i++) {
    if (i === bars - 1) band.close(i * BAR);
    else band.bar(from + i, i * BAR);
  }
  chimes.forEach((x, n) => chime(band, x.kind, x.at + 0.01, n));
  return c.startRendering();
}

function chime(b: Band, kind: Fx, t: number, n = 0) {
  if (kind === 'reveal') {
    const from = [0, 2, 1, 3][n % 4];
    [0, 1, 3].forEach((s, i) => b.bell(t + i * 0.085, STEPS[from + s], 0.4 + i * 0.06, -0.2 + i * 0.2));
    b.jingle(t + 0.17, 0.5);
  } else if (kind === 'tick') {
    b.bell(t, STEPS[Math.min(n, STEPS.length - 1)], 0.8);
    b.jingle(t, 0.7);
  } else if (kind === 'right') {
    [84, 89, 93].forEach((m, i) => b.bell(t + i * 0.1, m, 0.8, -0.15 + i * 0.15));
    b.jingle(t + 0.2, 0.9);
    b.jingle(t + 0.38, 0.6);
  } else {
    [60, 57, 53].forEach((m, i) => b.key(t + i * 0.16, m, 1.3 - i * 0.1, 0.22));
  }
}
