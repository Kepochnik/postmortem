// The track under the report, made on the spot with WebAudio: no files and nobody else's music.
// 128 beats a minute in A minor (Am, F, C, G): a kick on every beat, a clap on 2 and 4, hats, a bass that
// pumps on the off beats, chord stabs and an arpeggio with an echo. The first 4 bars build up without
// the bass and the 5th drops. Notes are planned a little ahead (LOOKAHEAD), so the rhythm holds even
// when the tab is slow.
import { BEAT, BPM } from './kit';

const STEP = BEAT / 4; // a sixteenth note
const LOOKAHEAD = 0.12;
const TICK_MS = 25;

// The chord of each bar: the root for the bass and the notes of the stab, in Hz.
const n = (semi: number) => 440 * 2 ** (semi / 12); // counted from A4
const CHORDS = [
  { bass: n(-36), pad: [n(-12), n(-9), n(-5)] }, // Am: A3 C4 E4
  { bass: n(-40), pad: [n(-16), n(-12), n(-9)] }, // F: F3 A3 C4
  { bass: n(-33), pad: [n(-9), n(-5), n(-2)] }, // C: C4 E4 G4
  { bass: n(-38), pad: [n(-14), n(-10), n(-7)] }, // G: G3 B3 D4
];
// The arpeggio in sixteenths: which note of the chord (0 to 2), played an octave up.
const ARP = [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 2, 1, 0, 2];
const INTRO_BARS = 4;
const LOOP_BARS = 16;

export class RecapMusic {
  private ctx: AudioContext;
  private master: GainNode;
  private bus: DynamicsCompressorNode;
  private duck: GainNode; // dips the bass and the chords under every kick
  private delay: DelayNode;
  private reverb: ConvolverNode;
  private noise: AudioBuffer;
  private timer: number | null = null;
  private step = 0; // sixteenths since the start
  private nextAt = 0; // when the next one plays, by the clock of the AudioContext
  private startedAt = 0;
  private muted = false;
  private volume = 0.8;
  readonly stream: MediaStream | null = null; // set when recording: the track goes into a video, not the speakers
  private capture = false;

  constructor(opts: { capture?: boolean } = {}) {
    const Ctx = window.AudioContext ?? (window as any).webkitAudioContext;
    this.ctx = new Ctx();
    const c = this.ctx;
    this.master = c.createGain();
    if (opts.capture) this.volume = 0.66; // a file has no volume knob: leave headroom for the hits
    this.master.gain.value = this.volume;
    this.bus = c.createDynamicsCompressor();
    this.bus.threshold.value = -14;
    this.bus.ratio.value = 4;
    this.bus.attack.value = 0.004;
    this.bus.release.value = 0.12;
    this.bus.connect(this.master);
    if (opts.capture) {
      this.capture = true;
      const dest = c.createMediaStreamDestination();
      this.master.connect(dest);
      this.stream = dest.stream;
    } else this.master.connect(c.destination);
    this.duck = c.createGain();
    this.duck.connect(this.bus);

    this.delay = c.createDelay(1);
    this.delay.delayTime.value = BEAT * 0.75;
    const fb = c.createGain();
    fb.gain.value = 0.32;
    const tone = c.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 3200;
    this.delay.connect(tone).connect(fb).connect(this.delay);
    const wet = c.createGain();
    wet.gain.value = 0.35;
    tone.connect(wet).connect(this.duck);

    this.reverb = c.createConvolver();
    this.reverb.buffer = this.impulse(1.8);
    const rv = c.createGain();
    rv.gain.value = 0.22;
    this.reverb.connect(rv).connect(this.bus);

    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  get bpm() {
    return BPM;
  }

  // From the beginning. Call it from a click: browsers allow sound only after one.
  // fromBar skips part of the build-up: from bar 2 the drop comes after two bars.
  async start(fromBar = 0) {
    await this.ctx.resume().catch(() => {});
    this.step = fromBar * 16;
    this.startedAt = this.ctx.currentTime + 0.06;
    this.nextAt = this.startedAt;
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
      // the clock of the AudioContext stood still during the pause too, so the track goes on from the same place
      this.nextAt = Math.max(this.nextAt, this.ctx.currentTime + 0.03);
      this.run();
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(m ? 0 : this.volume, t, 0.05);
  }

  get isMuted() {
    return this.muted;
  }

  get running() {
    return this.timer !== null && this.ctx.state === 'running';
  }

  // How hard the kick is hitting right now: 1 on the beat and fading fast after it. The pictures pulse with it.
  pulse() {
    if (!this.running || this.muted) return 0;
    const t = this.elapsed();
    if (t < 0) return 0;
    const into = t % BEAT;
    return Math.exp(-into * 9);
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

  // Short sounds over the track: a number revealed, a right and a wrong answer to a question.
  fx(kind: 'reveal' | 'right' | 'wrong') {
    if (this.muted || this.ctx.state !== 'running') return;
    const c = this.ctx;
    const t = c.currentTime + 0.01;
    if (kind === 'reveal') {
      // a whoosh up and a low thump
      const src = c.createBufferSource();
      src.buffer = this.noise;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(500, t);
      bp.frequency.exponentialRampToValueAtTime(6000, t + 0.22);
      const g = c.createGain();
      this.env(g, t, 0.3, 0.16, 0.12);
      src.connect(bp).connect(g).connect(this.bus);
      src.start(t, Math.random() * 0.4, 0.35);
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(120, t + 0.2);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.6);
      const og = c.createGain();
      og.gain.value = 0;
      this.env(og, t + 0.2, 0.7, 0.004, 0.45);
      o.connect(og).connect(this.bus);
      o.start(t + 0.19);
      o.stop(t + 0.75);
      return;
    }
    if (kind === 'right') {
      // a bright ding up the chord, with an echo
      [n(7), n(12), n(19)].forEach((f, i) => {
        const at = t + i * 0.075;
        const o = c.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        const g = c.createGain();
        g.gain.value = 0;
        this.env(g, at, 0.22, 0.004, 0.36);
        o.connect(g);
        g.connect(this.bus);
        g.connect(this.delay);
        o.start(at);
        o.stop(at + 0.42);
      });
      return;
    }
    // wrong: two short dull buzzes going down
    [0, 0.16].forEach((d, i) => {
      const at = t + d;
      const o = c.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(i ? 150 : 190, at);
      o.frequency.exponentialRampToValueAtTime(i ? 95 : 140, at + 0.14);
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      const g = c.createGain();
      g.gain.value = 0;
      this.env(g, at, 0.2, 0.004, 0.13);
      o.connect(lp).connect(g).connect(this.bus);
      o.start(at);
      o.stop(at + 0.18);
    });
  }

  private run() {
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
  }

  private schedule() {
    const horizon = this.ctx.currentTime + LOOKAHEAD;
    while (this.nextAt < horizon) {
      this.play(this.step, this.nextAt);
      this.step++;
      this.nextAt += STEP;
    }
  }

  private play(step: number, t: number) {
    const s16 = step % 16;
    const barAbs = Math.floor(step / 16);
    const intro = barAbs < INTRO_BARS;
    const bar = intro ? barAbs : INTRO_BARS + ((barAbs - INTRO_BARS) % LOOP_BARS);
    const chord = CHORDS[bar % 4];
    const phrase = (bar - INTRO_BARS) % 8; // a phrase is 8 bars
    const beat = s16 % 4 === 0;

    // the kick on every beat from the second bar, with half a bar of silence before the drop
    const preDrop = barAbs === INTRO_BARS - 1;
    if (beat && barAbs > 0 && !(preDrop && s16 >= 8)) {
      this.kick(t);
      if (!intro) this.pump(t);
    }
    // the clap on 2 and 4
    if ((s16 === 4 || s16 === 12) && !(preDrop && s16 >= 8)) this.clap(t, intro ? 0.6 : 1);
    // hats: open on the off beats, closed on the eighths of the build-up and the sixteenths after the drop
    if (s16 % 4 === 2) this.hat(t, true, intro ? 0.22 : 0.3);
    else if (!intro) this.hat(t, false, s16 % 2 ? 0.07 : 0.11);
    else if (s16 % 2 === 0) this.hat(t, false, 0.09);
    // the bass between the beats, the way house music does it
    if (!intro && s16 % 4 === 2) this.bass(t, chord.bass, STEP * 1.7);
    if (!intro && s16 === 15 && bar % 2) this.bass(t, chord.bass * 2, STEP * 0.8);
    // chord stabs, off the beat: 0, 3, 6, 10
    if ([0, 3, 6, 10].includes(s16)) this.stab(t, chord.pad, intro ? 0.085 : 0.1);
    // the arpeggio: all through the build-up, then in the second half of every phrase
    if (intro || phrase >= 4) {
      const deg = ARP[s16];
      this.pluck(t, chord.pad[deg] * 2, intro ? 0.09 : 0.06);
    }
    // rising noise before the drop, a crash on it and at the start of every phrase
    if (preDrop && s16 === 0) this.riser(t, BEAT * 4);
    if (!intro && phrase === 0 && s16 === 0) this.crash(t);
  }

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private kick(t: number) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
    this.env(g, t, 1, 0.002, 0.32);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.4);
    // a click at the front, so the kick is heard on a phone's speaker too
    const click = c.createBufferSource();
    click.buffer = this.noise;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1500;
    const cg = c.createGain();
    this.env(cg, t, 0.25, 0.001, 0.015);
    click.connect(hp).connect(cg).connect(this.bus);
    click.start(t, Math.random() * 0.5, 0.03);
  }

  private pump(t: number) {
    const g = this.duck.gain;
    g.setValueAtTime(0.25, t);
    g.linearRampToValueAtTime(1, t + BEAT * 0.55);
  }

  private clap(t: number, k = 1) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 0.9;
    const g = c.createGain();
    // three quick bursts, like real hands
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 3; i++) {
      g.gain.setValueAtTime(0.55 * k, t + i * 0.009);
      g.gain.exponentialRampToValueAtTime(0.05, t + i * 0.009 + 0.008);
    }
    g.gain.setValueAtTime(0.45 * k, t + 0.027);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    src.connect(bp).connect(g);
    g.connect(this.bus);
    g.connect(this.reverb);
    src.start(t, Math.random() * 0.5, 0.25);
  }

  private hat(t: number, open: boolean, level: number) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = open ? 7000 : 8500;
    const g = c.createGain();
    this.env(g, t, level, 0.001, open ? 0.16 : 0.035);
    src.connect(hp).connect(g).connect(this.bus);
    src.start(t, Math.random() * 0.5, open ? 0.2 : 0.06);
  }

  private bass(t: number, f: number, len: number) {
    const c = this.ctx;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 6;
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + len);
    const g = c.createGain();
    this.env(g, t, 0.34, 0.004, len);
    for (const [type, det] of [
      ['sawtooth', -7],
      ['sawtooth', 7],
      ['square', 0],
    ] as const) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = type === 'square' ? f / 2 : f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + len + 0.05);
    }
    lp.connect(g).connect(this.duck);
  }

  private stab(t: number, notes: number[], level: number) {
    const c = this.ctx;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(5200, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + 0.22);
    const g = c.createGain();
    this.env(g, t, level, 0.005, 0.24);
    for (const f of notes)
      for (const det of [-12, 0, 12]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + 0.32);
      }
    lp.connect(g);
    g.connect(this.duck);
    g.connect(this.reverb);
  }

  private pluck(t: number, f: number, level: number) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const o2 = c.createOscillator();
    o2.type = 'square';
    o2.frequency.value = f * 2;
    const g2 = c.createGain();
    g2.gain.value = 0.25;
    const g = c.createGain();
    this.env(g, t, level, 0.003, 0.14);
    o.connect(g);
    o2.connect(g2).connect(g);
    g.connect(this.duck);
    g.connect(this.delay);
    o.start(t);
    o2.start(t);
    o.stop(t + 0.2);
    o2.stop(t + 0.2);
  }

  private riser(t: number, len: number) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2;
    bp.frequency.setValueAtTime(400, t);
    bp.frequency.exponentialRampToValueAtTime(7000, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + len);
    g.gain.setValueAtTime(0.0001, t + len + 0.01);
    src.connect(bp).connect(g).connect(this.bus);
    src.start(t);
    src.stop(t + len + 0.05);
  }

  private crash(t: number) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4000;
    const g = c.createGain();
    this.env(g, t, 0.22, 0.002, 1.6);
    src.connect(hp).connect(g);
    g.connect(this.bus);
    g.connect(this.reverb);
    src.start(t);
    src.stop(t + 1.7);
  }

  private impulse(seconds: number) {
    const c = this.ctx;
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    }
    return buf;
  }
}

