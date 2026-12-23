// The guides on the front page: a short film for each way to bring the year in.
//
// A film is plain HTML, a browser window drawn by guides.css with a cursor and a camera. The scripts at the
// end of this file say what happens at which second; a script turns into Web Animations of one length, so
// the film can loop, pause, jump to a step and stand still at any moment. Positions are measured on the page
// when the film is put together, so one script fits a wide card and a phone.
// /?guide=now lays a film out frame by frame, to look it over (guideSheet).
import './guides.css';

export type GuideId = 'now' | 'archive' | 'analytics';
export interface GuideSite {
  host: string;
  year: number;
}

const MOVE = 'cubic-bezier(0.5, 0, 0.15, 1)';
const OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const POP = 'cubic-bezier(0.3, 1.5, 0.5, 1)';
const DAY = 864e5;
const PACE = 0.9; // the scripts are written a little faster than people read
const touch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mac = !touch && /Mac/.test(navigator.platform || navigator.userAgent);
const px = (x: number, y: number) => `${x.toFixed(1)}px ${y.toFixed(1)}px`;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// Text is changed inside its node: the page watches for new elements to put snow on, and a counter would
// keep it busy with every tick.
function write(el: Element, s: string) {
  const n = el.firstChild as Text | null;
  if (!n) el.append(s);
  else if (n.data !== s) n.data = s;
}

// ---------- the film ----------

type At = string | HTMLElement;
interface Key {
  t: number;
  v: string;
  e: string; // how it got here from the key before
}
interface Step {
  at: number;
  len: number;
  still: number; // the moment that shows the step best, for people who ask for no motion
}
const REST: Record<string, string> = { opacity: '1', translate: '0px 0px', scale: '1', rotate: '0deg', width: '0px', height: '0px', borderRadius: '0px' };

class Film {
  total = 0;
  readonly steps: Step[] = [];
  readonly anims: Animation[] = [];
  readonly world: HTMLElement;
  readonly narrow: boolean; // the frame of a phone (the same width as in guides.css)
  private keys = new Map<HTMLElement, Map<string, Key[]>>();
  private lines: { t: number; text: string }[] = [];
  private words = new Map<Element, { t: number; text: string; type: number }[]>();
  private every: ((t: number) => void)[] = [];
  private screens: { t: number; name: string }[] = [];
  private t0 = 0; // where the step being written starts
  private frameBox: DOMRect;
  private S: number; // the film is laid out this many times its size (guides.css)

  constructor(
    readonly root: HTMLElement,
    readonly site: GuideSite,
  ) {
    this.world = root.querySelector<HTMLElement>('.g-world')!;
    this.narrow = root.clientWidth <= 500;
    this.frameBox = root.querySelector('.g-lens')!.getBoundingClientRect();
    this.S = 1 / parseFloat(getComputedStyle(this.world).scale);
    // the labels are measured as they are at the start
    root.querySelectorAll<HTMLElement>('[data-text]').forEach((el) => write(el, el.dataset.text!));
  }

  el(a: At): HTMLElement {
    return typeof a === 'string' ? this.root.querySelector<HTMLElement>(a)! : a;
  }
  // a box of the film, in its own pixels
  rect(a: At) {
    const r = this.el(a).getBoundingClientRect();
    const S = this.S;
    return { x: (r.left - this.frameBox.left) * S, y: (r.top - this.frameBox.top) * S, w: r.width * S, h: r.height * S };
  }
  private mid(a: At, fx = 0.5, fy = 0.5) {
    const r = this.rect(a);
    return { x: r.x + r.w * fx, y: r.y + r.h * fy };
  }

  step(len: number, still: number, run: () => void) {
    this.t0 = this.total;
    this.steps.push({ at: this.total, len, still: this.total + still });
    this.total += len;
    run();
  }
  // `prop` leaves the value it has at t0 and arrives at v at t1; `from` is what it starts the film with
  to(a: At, prop: string, t0: number, t1: number, v: string, e = MOVE, from?: string) {
    const el = this.el(a);
    let props = this.keys.get(el);
    if (!props) this.keys.set(el, (props = new Map()));
    let ks = props.get(prop);
    if (!ks) props.set(prop, (ks = [{ t: 0, v: from ?? REST[prop] ?? '', e: 'linear' }]));
    const last = ks[ks.length - 1];
    const at = Math.max(last.t, this.t0 + t0);
    ks.push({ t: at, v: last.v, e: 'linear' }, { t: Math.max(at, this.t0 + t1), v, e });
  }
  show(t: number, a: At, how: 'fade' | 'rise' | 'pop' = 'fade') {
    this.to(a, 'opacity', t, t + 0.25, '1', 'linear', '0');
    if (how === 'rise') this.to(a, 'translate', t, t + 0.5, '0px 0px', OUT, px(0, this.rect(a).h * 0.35));
    if (how === 'pop') this.to(a, 'scale', t, t + 0.45, '1', POP, '0.6');
  }
  hide(t: number, a: At) {
    this.to(a, 'opacity', t, t + 0.22, '0', 'linear');
  }

  // the page the window shows from this moment on
  scr(t: number, name: string) {
    this.screens.push({ t: this.t0 + t, name });
  }
  say(t: number, text: string) {
    this.lines.push({ t: this.t0 + t, text });
  }
  // a label that changes; type: seconds it takes to be typed in
  word(t: number, a: At, text: string, type = 0) {
    const el = this.el(a);
    const w = this.words.get(el) ?? [{ t: 0, text: el.dataset.text ?? (el.dataset.text = el.textContent ?? ''), type: 0 }];
    w.push({ t: this.t0 + t, text, type });
    this.words.set(el, w);
  }
  // something worked out from the time alone; p runs from 0 to 1 between t0 and t1
  run(t0: number, t1: number, f: (p: number) => void) {
    const a = this.t0 + t0;
    const b = this.t0 + t1;
    this.every.push((t) => f(clamp((t - a) / (b - a))));
  }

  // the camera: up to z times closer to the middle of these boxes, as long as they fit, never past the edge
  cam(t0: number, t1: number, a: At | At[] | null, z = 1) {
    const w = this.frameBox.width;
    const h = this.frameBox.height;
    let x = 0;
    let y = 0;
    if (a) {
      const rs = (Array.isArray(a) ? a : [a]).map((q) => this.rect(q));
      const x0 = Math.min(...rs.map((r) => r.x));
      const y0 = Math.min(...rs.map((r) => r.y));
      const bw = Math.max(...rs.map((r) => r.x + r.w)) - x0;
      const bh = Math.max(...rs.map((r) => r.y + r.h)) - y0;
      z = Math.max(1, Math.min(z, (0.92 * w * this.S) / bw, (0.92 * h * this.S) / bh));
      const s = z / this.S;
      x = clamp(w / 2 - s * (x0 + bw / 2), w - z * w, 0);
      y = clamp(h / 2 - s * (y0 + bh / 2), h - z * h, 0);
    }
    this.to(this.world, 'translate', t0, t1, px(x, y), MOVE);
    this.to(this.world, 'scale', t0, t1, String(z / this.S), MOVE, String(1 / this.S));
  }

  cur(t0: number, t1: number, a: At, fx = 0.5, fy = 0.5) {
    const p = this.mid(a, fx, fy);
    this.to('.g-cur', 'translate', t0, t1, px(p.x, p.y), MOVE, px(this.frameBox.width * this.S * 0.84, this.frameBox.height * this.S * 0.92));
  }
  tap(t: number) {
    this.to('.g-tip', 'scale', t - 0.12, t, '0.8', OUT);
    this.to('.g-tip', 'scale', t + 0.04, t + 0.24, '1', OUT);
    this.to('.g-ping', 'opacity', t, t, '0.7', 'linear', '0');
    this.to('.g-ping', 'opacity', t, t + 0.45, '0', 'linear');
    this.to('.g-ping', 'scale', t, t, '0.2', 'linear', '0.2');
    this.to('.g-ping', 'scale', t, t + 0.45, '1', OUT);
  }
  // the button of the mouse held down: a disc stays under the cursor
  hold(t0: number, t1: number) {
    this.to('.g-tip', 'scale', t0 - 0.12, t0, '0.8', OUT);
    this.to('.g-tip', 'scale', t1, t1 + 0.2, '1', OUT);
    this.to('.g-disc', 'opacity', t0, t0 + 0.12, '1', 'linear', '0');
    this.to('.g-disc', 'opacity', t1, t1 + 0.2, '0', 'linear');
  }
  // a red frame around the thing to look at (side: how far it stands off to the left and right)
  mark(t0: number, t1: number, a: At | At[], round = 0, side = 0.009) {
    const rs = (Array.isArray(a) ? a : [a]).map((q) => this.rect(q));
    const u = this.frameBox.width * this.S;
    const pad = u * 0.009;
    const x = Math.min(...rs.map((r) => r.x)) - u * side;
    const y = Math.min(...rs.map((r) => r.y)) - pad;
    const w = Math.max(...rs.map((r) => r.x + r.w)) + u * side - x;
    const h = Math.max(...rs.map((r) => r.y + r.h)) + pad - y;
    const f = '.g-mark';
    this.to(f, 'translate', t0, t0, px(x, y));
    this.to(f, 'width', t0, t0, `${w.toFixed(1)}px`);
    this.to(f, 'height', t0, t0, `${h.toFixed(1)}px`);
    this.to(f, 'borderRadius', t0, t0, round ? `${round}px` : `${(h / 2).toFixed(1)}px`);
    this.to(f, 'scale', t0, t0, '1.25', 'linear', '1.25');
    this.to(f, 'scale', t0, t0 + 0.4, '1', OUT);
    this.to(f, 'opacity', t0, t0 + 0.18, '1', 'linear', '0');
    this.to(f, 'opacity', t1, t1 + 0.2, '0', 'linear');
  }
  // look here, go there, click: returns the moment of the click
  press(t: number, a: At, o: { z?: number; look?: At | At[]; mark?: At | At[]; round?: number; fx?: number; fy?: number } = {}) {
    const hit = t + 1.15;
    if (o.z) this.cam(t, t + 0.9, o.look ?? a, o.z);
    this.mark(t + 0.2, hit + 0.1, o.mark ?? a, o.round);
    this.cur(t + 0.15, t + 0.95, a, o.fx ?? 0.62, o.fy ?? 0.72);
    this.tap(hit);
    return hit;
  }
  // it is carried from where it lies (or from another box) onto `onto`, under the cursor
  drag(t0: number, t1: number, a: At, onto: At, from?: At, dx = 0, dy = 0) {
    const own = this.mid(a);
    const start = from ? this.mid(from) : own;
    const end = this.mid(onto);
    this.to(a, 'translate', t0, t1, px(end.x - own.x + dx, end.y - own.y + dy), MOVE, px(start.x - own.x, start.y - own.y));
  }
  // a file comes out of a button and lands in its place
  fly(t: number, a: At, from: At) {
    const own = this.mid(a);
    const start = this.mid(from);
    this.to(a, 'opacity', t, t + 0.12, '1', 'linear', '0');
    this.to(a, 'translate', t, t + 0.8, '0px 0px', MOVE, px(start.x - own.x, start.y - own.y));
    this.to(a, 'scale', t, t + 0.8, '1', MOVE, '0.35');
  }
  // the cards of the report open out like a hand of cards
  fan(t: number) {
    const [a, b, c] = [...this.root.querySelectorAll<HTMLElement>('.g-fan canvas')];
    for (const [q, d, x, r] of [[a, 0, '-50% -50%', '0deg'], [b, 0.22, '-118% -45%', '-8deg'], [c, 0.22, '18% -45%', '8deg']] as const) {
      this.to(q, 'opacity', t + d, t + d + 0.15, '1', 'linear', '0');
      this.to(q, 'translate', t + d, t + d + 0.75, x, OUT, d ? '-50% -45%' : '-50% 30%');
      this.to(q, 'rotate', t + d, t + d + 0.75, r, OUT);
    }
  }

  // everything written so far becomes animations as long as the film
  build() {
    // the ends of the loop go through black, and the bars under the picture fill step by step
    this.t0 = 0;
    this.to('.g-veil', 'opacity', 0, 0.35, '0', 'linear', '1');
    this.to('.g-veil', 'opacity', this.total - 0.35, this.total, '1', 'linear');
    this.root.querySelectorAll<HTMLElement>('.g-segs i').forEach((bar, i) => {
      const s = this.steps[i];
      this.to(bar, 'scale', s.at, s.at + s.len, '1 1', 'linear', '0 1');
    });
    for (const el of this.root.querySelectorAll<HTMLElement>('.g-scr')) {
      const ks: Key[] = [];
      for (const s of this.screens) {
        if (ks.length) ks.push({ t: s.t, v: ks[ks.length - 1].v, e: 'linear' });
        ks.push({ t: s.t, v: s.name === el.dataset.s ? 'visible' : 'hidden', e: 'linear' });
      }
      this.keys.set(el, (this.keys.get(el) ?? new Map()).set('visibility', ks));
    }
    for (const [el, props] of this.keys)
      for (const [prop, ks] of props) {
        const all = [...ks];
        if (all[0].t > 0) all.unshift({ ...all[0], t: 0 });
        if (all[all.length - 1].t < this.total) all.push({ ...all[all.length - 1], t: this.total, e: 'linear' });
        const frames = all.map((k, i) => ({ offset: Math.min(1, k.t / this.total), easing: all[i + 1]?.e ?? 'linear', [prop]: k.v }));
        const a = el.animate(frames as Keyframe[], { duration: this.total * 1000, iterations: Infinity });
        a.playbackRate = PACE;
        a.pause();
        this.anims.push(a);
      }
    this.root.classList.add('ready');
  }
  drop() {
    for (const a of this.anims) a.cancel();
    this.root.classList.remove('ready');
  }

  // what the animations cannot do by themselves: labels and counters
  paint(t: number) {
    for (const [el, ws] of this.words) {
      let w = ws[0];
      for (const q of ws) if (q.t <= t) w = q;
      write(el, w.type ? w.text.slice(0, Math.ceil(w.text.length * clamp((t - w.t) / w.type))) : w.text);
    }
    for (const f of this.every) f(t);
  }
  lineAt(t: number): string {
    let s = this.lines[0]?.text ?? '';
    for (const l of this.lines) if (l.t <= t) s = l.text;
    return s;
  }
  stepAt(t: number): number {
    let n = 0;
    this.steps.forEach((s, i) => (n = s.at <= t ? i : n));
    return n;
  }
}

// ---------- the player ----------

// It plays while it is in view, starts over when its card is opened, and stops where the visitor clicks.
// The numbers of the steps beside it and the bars under it jump to their part.
class Guide {
  private film: Film | null = null;
  private width = 0;
  private t = 0;
  private zero = 0;
  private on = false;
  private held = calm;
  private seen = false;
  private step = -1;
  private said = '';
  private stage: HTMLElement;
  private cap: HTMLElement;
  private items: HTMLElement[];
  private later = 0;

  constructor(
    readonly root: HTMLElement,
    private id: GuideId,
    private site: GuideSite,
  ) {
    this.stage = root.querySelector<HTMLElement>('.g-stage')!;
    this.cap = root.querySelector<HTMLElement>('.g-cap')!;
    this.items = [...(root.closest('.way')?.querySelectorAll<HTMLElement>('ol > li') ?? [])];
  }

  watch() {
    const toggle = () => {
      this.held = this.on;
      this.sync();
    };
    this.stage.onclick = toggle;
    this.root.querySelector<HTMLElement>('.g-play')!.onclick = toggle;
    const jumps = [...this.root.querySelectorAll<HTMLElement>('.g-segs button'), ...this.items.map((li) => li.querySelector<HTMLElement>('.sn')!)];
    for (const b of jumps) b.onclick = () => this.go(Number(b.dataset.step));
    new IntersectionObserver((es) => {
      this.seen = es[es.length - 1].intersectionRatio >= 0.35;
      this.sync();
    }, { threshold: [0, 0.35, 0.6] }).observe(this.stage);
    // (the first call comes with the size it has now; a card that is closed has none)
    void document.fonts.ready.then(() =>
      new ResizeObserver(() => {
        clearTimeout(this.later);
        this.later = window.setTimeout(() => this.make(), this.film ? 150 : 0);
      }).observe(this.stage),
    );
  }

  private make() {
    const w = this.stage.getBoundingClientRect().width;
    if (!w || !this.root.isConnected || (this.film && Math.abs(w - this.width) < 1)) return;
    this.width = w;
    this.halt();
    this.film?.drop();
    this.film = new Film(this.root, this.site);
    SCRIPTS[this.id](this.film);
    this.film.build();
    if (calm && !this.t) this.t = this.film.steps[0].still;
    this.seek(Math.min(this.t, this.film.total - 0.01));
    this.sync();
  }

  private sync() {
    const go = !!this.film && this.seen && !this.held;
    if (go && !this.on) {
      this.on = true;
      this.zero = this.now() - (this.t * 1000) / PACE;
      for (const a of this.film!.anims) a.startTime = this.zero;
      requestAnimationFrame(this.tick);
    } else if (!go) this.halt();
    this.root.classList.toggle('held', this.held);
    this.root.querySelector('.g-play')!.setAttribute('aria-label', this.held ? 'Play the guide' : 'Pause the guide');
  }
  private now = () => (document.timeline.currentTime as number | null) ?? performance.now();
  private halt() {
    if (!this.on) return;
    this.on = false;
    this.seek(this.t);
  }
  private tick = () => {
    if (!this.on || !this.film) return;
    if (!this.root.isConnected) return void (this.on = false);
    this.t = (((this.now() - this.zero) / 1000) * PACE) % this.film.total;
    this.paint();
    requestAnimationFrame(this.tick);
  };
  seek(t: number) {
    this.t = t;
    for (const a of this.film?.anims ?? []) {
      a.pause();
      a.currentTime = t * 1000;
    }
    this.paint();
  }

  go(step: number) {
    if (!this.film) return;
    const s = this.film.steps[step];
    this.halt();
    // without motion a step is one still picture
    if (calm && this.held) this.seek(s.still);
    else {
      this.held = false;
      this.seek(s.at + 0.01);
    }
    this.sync();
    const b = this.stage.getBoundingClientRect();
    if (b.top < 0 || b.bottom > innerHeight) this.stage.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  }
  restart() {
    this.held = calm;
    this.halt();
    if (this.film) this.seek(calm ? this.film.steps[0].still : 0);
    this.sync();
  }
  // one frame, for guideSheet
  freeze(t: number) {
    this.make();
    this.seek(t);
  }
  get length() {
    return this.film?.total ?? 0;
  }

  private paint() {
    const f = this.film;
    if (!f) return;
    f.paint(this.t);
    const n = f.stepAt(this.t);
    if (n !== this.step) {
      this.step = n;
      this.items.forEach((li, i) => li.classList.toggle('on', i === n));
      write(this.root.querySelector('.g-no')!, `Step ${n + 1} of ${f.steps.length}`);
    }
    const s = f.lineAt(this.t);
    if (s !== this.said) {
      this.said = s;
      write(this.cap, s);
      if (this.on) this.cap.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 280, easing: OUT });
    }
  }
}

// The report at the end of each film shows real cards once the page has drawn some (heroCards in main.ts).
let cards: HTMLCanvasElement[] = [];
function deal(root: ParentNode) {
  if (!cards.length) return;
  root.querySelectorAll<HTMLElement>('.g-fan').forEach((fan) =>
    fan.querySelectorAll('canvas').forEach((cv, i) => {
      const src = cards[i];
      if (!src) return;
      cv.width = 400;
      cv.height = Math.round((400 * src.height) / src.width);
      cv.getContext('2d')!.drawImage(src, 0, 0, cv.width, cv.height);
    }),
  );
}
export function guideCards(cs: HTMLCanvasElement[]) {
  cards = cs;
  deal(document);
}

export function mountGuides(root: ParentNode, site: GuideSite): { restart(id: string): void } {
  const all = new Map<string, Guide>();
  root.querySelectorAll<HTMLElement>('.guide').forEach((el) => {
    const g = new Guide(el, el.dataset.guide as GuideId, site);
    g.watch();
    all.set(el.dataset.guide!, g);
  });
  deal(root);
  return { restart: (id) => all.get(id)?.restart() };
}

// Every film second by second on one page: /?guide=archive&w=560&every=1&from=0&to=12
export function guideSheet(app: HTMLElement, q: URLSearchParams, site: GuideSite) {
  const id = (['now', 'archive', 'analytics'].find((x) => x === q.get('guide')) ?? 'now') as GuideId;
  const w = Number(q.get('w')) || 560;
  const every = Number(q.get('every')) || 1;
  const from = Number(q.get('from')) || 0;
  const card = { now: '', archive: ' b', analytics: ' c' }[id];
  app.innerHTML = '<main class="g-sheet"></main>';
  const main = app.firstElementChild!;
  const cell = () => {
    const d = document.createElement('div');
    d.className = `way${card}`;
    d.style.width = `${w + 32}px`;
    d.innerHTML = guideHtml(id, site) + '<small></small>';
    main.append(d);
    return { d, g: new Guide(d.querySelector<HTMLElement>('.guide')!, id, site) };
  };
  void document.fonts.ready.then(() => {
    const first = cell();
    first.g.freeze(from);
    const to = Math.min(Number(q.get('to')) || Infinity, first.g.length);
    first.d.lastElementChild!.textContent = from.toFixed(1);
    for (let t = from + every; t < to; t += every) {
      const c = cell();
      c.g.freeze(t);
      c.d.lastElementChild!.textContent = t.toFixed(1);
    }
    document.body.dataset.ready = String(first.g.length);
  });
}

// ---------- what the films show ----------

const PATHS: Record<string, string> = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  find: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5',
  bell: 'M6 16v-5a6 6 0 0112 0v5l2 2H4zM10 21h4',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  user: 'M12 4a4 4 0 110 8 4 4 0 010-8zM5 21c0-4 3-6 7-6s7 2 7 6',
  key: 'M15 4a5 5 0 100 10 5 5 0 000-10zM11 13l-7 7M6 18l2 2',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 016 0v3',
  down: 'M12 4v11M7 10l5 5 5-5M4 17v3h16v-3',
  off: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9 9l6 6M15 9l-6 6',
  go: 'M9 5l7 7-7 7',
  back: 'M20 12H4M10 6l-6 6 6 6',
  fwd: 'M4 12h16M14 6l6 6-6 6',
  acts: 'M4 5h16v11H9l-5 4zM52 8l3-3 3 3M55 5v11h9M74 16l-3 3-3-3M71 19V8h-9M112 19c-5-3-8-6-8-10 0-5 7-5 8-1 1-4 8-4 8 1 0 4-3 7-8 10zM152 19v-5M158 19V9M164 19V5M170 19v-8',
};
const ic = (n: string, cls = '') => `<svg class="g-i ${cls}" viewBox="0 0 24 24"><path d="${PATHS[n]}"/></svg>`;
const xLogo = '<svg class="g-i g-x" viewBox="0 0 24 24"><path d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.65l-5.22-6.82-5.96 6.82H1.68l7.73-8.84L1.25 2.25h6.83l4.71 6.23zm-1.16 17.52h1.83L7.08 4.13H5.12z"/></svg>';
const side = `<span class="g-side">${xLogo}${['home', 'find', 'bell', 'mail', 'user'].map((n) => ic(n)).join('')}</span>`;
const pic = '<svg class="g-pic" viewBox="0 0 60 22" preserveAspectRatio="xMidYMid slice"><path fill="#dcdcd8" d="M0 0h60v22H0z"/><circle cx="44" cy="8" r="3.6" fill="#ff3b1f"/><path fill="#0b0b0c" d="M0 22L16 8l12 11 8-6 24 9z"/></svg>';

function post(who: string, when: string, text: string): string {
  return `<div class="g-post"><i class="g-av">${who[0]}</i><b>${who}<small>${when}</small></b>${text ? `<span>${text}</span>` : pic}<svg class="g-acts" viewBox="0 0 176 24"><path d="${PATHS.acts}"/></svg></div>`;
}
// (made up, like every number in the films)
const HOME: [string, string, string][] = [['Maya', '2h', 'gm'], ['Leo', '3h', 'it’s over'], ['Ines', '3h', 'we are so back'], ['Tom', '5h', ''], ['Maya', '6h', 'who else is up']];
const MINE: [string, string][] = [
  ['Dec 22', 'one more post and then I log off'],
  ['Dec 14', 'gm'],
  ['Nov 30', 'it’s over'],
  ['Nov 29', 'we are so back'],
  ['Nov 6', ''],
  ['Oct 17', 'shipping today, probably'],
  ['Sep 20', 'day one of posting less'],
  ['Sep 20', 'ok, day one starts tomorrow'],
  ['Aug 8', ''],
  ['Jul 14', 'who else is up'],
  ['Jun 3', 'unpopular opinion: soup'],
  ['Apr 25', 'gm'],
  ['Mar 9', ''],
  ['Feb 2', 'anyone else hear that'],
  ['Jan 4', 'new year, same timeline'],
  ['Jan 1', 'gm to the new year'],
];

// a page of X's settings: the list in the middle, what is open on the right
const LIST = ['Your account', 'Monetization', 'Premium', 'Security and account access', 'Privacy and safety', 'Notifications', 'Accessibility and display'];
function settings(name: string, title: string, body: string): string {
  return `<div class="g-scr g-xs g-set" data-s="${name}">${side}<div class="g-list"><div class="g-hd"><b>Settings</b></div>${LIST.map((x) => `<span><b>${x}</b>${ic('go')}</span>`).join('')}</div><div class="g-main"><div class="g-hd">${ic('back')}<b>${title}</b></div>${body}</div></div>`;
}

function win(o: { tab: string; url: string; bar?: string; pages: string }): string {
  return `<div class="g-win">
    <div class="g-tabs"><i></i><i></i><i></i><span class="g-tab g-t1"><i></i><b>${o.tab}</b></span><span class="g-tab g-t2"><i></i><b>Postmortem</b></span></div>
    <div class="g-addr">${ic('back')}${ic('fwd')}<span class="g-url">${ic('lock')}<b class="g-u">${o.url}</b></span></div>
    ${o.bar ?? ''}
    <div class="g-page">${o.pages}</div>
  </div>`;
}
const report = (year: number) => `<div class="g-scr g-rep" data-s="rep"><b class="g-h">Your <em>${year}</em><br />on X</b><div class="g-fan"><canvas></canvas><canvas></canvas><canvas></canvas></div></div>`;
const file = (cls: string, kind: string, name: string, note: string) =>
  `<span class="g-file ${cls}"><i class="g-fi g-${kind.toLowerCase()}">${kind}</i><span><b>${name}</b><small>${note}</small></span></span>`;
const drop = (many: boolean, unit: string) => `<div class="g-scr g-drop" data-s="drop"><div class="g-box"><i class="g-lit"></i>
    <div class="g-b1"><span class="g-cho">Choose ${many ? 'the files' : 'a file'}</span>${touch && !many ? '' : `<small>or drag ${many ? 'them' : 'it'} here</small>`}</div>
    <div class="g-b2"><b class="g-read">0</b><small>${unit}</small><span class="g-prog"><i></i></span></div>
  </div></div>`;
const dateOf = (days: number, o: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => new Date(Date.now() + days * DAY).toLocaleDateString('en-US', o);
const isoOf = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

const SCENES: Record<GuideId, (s: GuideSite) => string> = {
  now: (s) =>
    win({
      tab: 'Postmortem',
      url: s.host,
      bar: '<div class="g-bar"><span class="g-bk"><i></i>Mail</span><span class="g-bk"><i></i>Docs</span><span class="g-land"><span class="g-slot">drop it here</span><span class="g-bk g-bm"><i></i>Postmortem</span></span></div>',
      pages: `<div class="g-scr g-site" data-s="site"><b class="g-h">Get <em>yours</em></b><span class="g-btn">Postmortem</span></div>
        <div class="g-scr g-xs g-mid" data-s="home">${side}<div class="g-main"><div class="g-hd g-two"><b>For you</b><span>Following</span></div>${HOME.map((p) => post(...p)).join('')}</div></div>
        <div class="g-scr g-xs g-mid" data-s="me">${side}<div class="g-main"><div class="g-hd">${ic('back')}<b>Your posts</b></div><div class="g-feed">${MINE.map(([d, t]) => post('You', d, t)).join('')}</div></div>
          <div class="g-panel"><small>POSTMORTEM · @YOU</small><b class="g-n">0</b><small>posts collected</small><p class="g-far">Waiting for the first posts…</p><span class="g-go"><i>Stop and build my report</i><i class="g-open">Open my report</i></span></div>
        </div>
        ${report(s.year)}`,
    }) +
    `<span class="g-dim"></span><div class="g-keys">${[mac ? 'Cmd' : 'Ctrl', 'Shift', 'B'].map((k) => `<b>${k}</b>`).join('')}</div><span class="g-btn g-ghost">Postmortem</span>`,

  archive: (s) =>
    win({
      tab: 'X',
      url: 'x.com/settings/account',
      pages: `${settings(
        'account',
        'Your account',
        [['user', 'Account information', 'Your phone number and email address'], ['key', 'Change your password', 'Change it at any time'], ['down', 'Download an archive of your data', 'What X keeps for your account'], ['off', 'Deactivate your account', 'Find out how you can do it']]
          .map(([i, a, b]) => `<div class="g-row g-r-${i}">${ic(i)}<b>${a}</b><small>${b}</small>${ic('go')}</div>`)
          .join(''),
      )}${settings(
        'ask',
        'Download an archive of your data',
        `<div class="g-data"><b>X data</b><p>You can request a ZIP file with an archive of your account information, account history, apps and devices, account activity, interests, and Ads data.</p>
          <div class="g-line2"><span><b>X</b><small class="g-got">We received your request. It can take 24 hours or longer for your data to be ready.</small></span><span class="g-pill g-req"><b>Request archive</b></span></div></div>`,
      )}${settings(
        'ready',
        'Download an archive of your data',
        `<div class="g-data"><b>X data (1 of 1)</b><div class="g-line2"><span><small>Generated on: ${dateOf(1)}</small><small>Expires on: ${dateOf(8)}</small><small>Estimated size: 222 MB</small></span><span class="g-pill g-get"><b>Download archive</b></span></div></div>`,
      )}${drop(false, 'posts read')}${report(s.year)}`,
    }) +
    `<span class="g-dim"></span>
      <div class="g-ask"><i>${xLogo}</i><b>Verify it’s you</b><span class="g-field"><small>Password</small><b class="g-pass"> </b></span><span class="g-field"><small>Code from X</small><b class="g-code"> </b></span><span class="g-pill"><b>Next</b></span></div>
      <div class="g-cal"><span class="g-day"><i>${dateOf(1, { month: 'long' })}</i><b>${dateOf(1, { day: 'numeric' })}</b></span><span class="g-day g-old"><i>${dateOf(0, { month: 'long' })}</i><b>${dateOf(0, { day: 'numeric' })}</b></span></div>
      <div class="g-toast"><i>${ic('mail')}</i><b>X<small>now</small></b><span>Your archive is ready to download</span></div>
      <div class="g-tray">${file('g-f1', 'ZIP', `twitter-${isoOf(1)}.zip`, '222 MB')}</div>`,

  analytics: (s) => {
    const bars = (n: number, seed: number) =>
      Array.from({ length: n }, (_, i) => {
        const v = 26 + 40 * Math.abs(Math.sin(i * 1.3 + seed)) * (0.5 + 0.5 * Math.sin(i / (n / 5) + seed)) + (i % 9 === 4 ? 22 : 0) + (i / n) * 14;
        return `<path d="M${((i + 0.5) * 100) / n} 100V${(100 - Math.min(96, v)).toFixed(1)}" stroke-width="${(58 / n).toFixed(2)}"/>`;
      }).join('');
    const rows: [string, string][] = [['it’s over', '48.1K'], ['we are so back', '31.6K'], ['shipping today, probably', '22.7K'], ['gm', '12.4K'], ['unpopular opinion: soup', '9.2K']];
    return (
      win({
        tab: 'X',
        url: 'x.com/i/account_analytics',
        pages: `<div class="g-scr g-xs" data-s="an">${side}<div class="g-main"><div class="g-hd g-an"><b>Analytics</b></div>
          <div class="g-sub"><span class="g-to">Overview<i></i></span><span>Audience</span><span class="g-tc">Content<i></i></span><span>Video</span><span>Live</span></div>
          <div class="g-range"><b class="g-rt">Account overview</b><span>7D</span><span>2W</span><span class="g-4w">4W<i>4W</i></span><span>3M</span><span class="g-1y">1Y<i>1Y</i></span><span class="g-exp">${ic('down')}</span></div>
          <div class="g-an1"><small>Impressions</small><svg class="g-b28" viewBox="0 0 100 100" preserveAspectRatio="none">${bars(28, 1)}</svg><svg class="g-b52" viewBox="0 0 100 100" preserveAspectRatio="none">${bars(52, 2.2)}</svg>
            <p class="g-x28"><span>4 weeks ago</span><span>today</span></p><p class="g-x52">${['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Nov'].map((m) => `<span>${m}</span>`).join('')}</p></div>
          <div class="g-an2">${rows.map(([t, n]) => `<div><i></i><span>${t}</span><b>${n}</b></div>`).join('')}</div>
        </div></div>
        ${drop(true, 'days read')}${report(s.year)}`,
      }) + `<span class="g-dim"></span><div class="g-tray">${file('g-f1', 'CSV', 'account_overview_analytics.csv', 'the days')}${file('g-f2', 'CSV', 'account_analytics_content_….csv', 'the posts')}</div>`
    );
  },
};

export function guideHtml(id: GuideId, site: GuideSite): string {
  return `<figure class="guide" data-guide="${id}" aria-label="A short film of these steps">
    <div class="g-stage" aria-hidden="true"><div class="g-lens"><div class="g-world">${SCENES[id](site)}<span class="g-mark"></span><div class="g-cur${touch && id === 'archive' ? ' g-finger' : ''}"><i class="g-disc"></i><i class="g-ping"></i><svg class="g-tip" viewBox="0 0 16 22"><path d="M1.5 1.5v16.6l4.3-4 3 6.6 2.9-1.3-3-6.5h6z"/></svg></div></div><span class="g-veil"></span></div></div>
    <div class="g-segs">${[0, 1, 2].map((n) => `<button type="button" data-step="${n}" aria-label="Play step ${n + 1} of the guide"><i></i></button>`).join('')}</div>
    <div class="g-line"><button type="button" class="g-play" aria-label="Pause the guide"><svg viewBox="0 0 24 24"><path class="p1" d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/><path class="p2" d="M8 4.6v14.8L20 12z"/></svg></button><div aria-hidden="true"><small class="g-no">Step 1 of 3</small><p class="g-cap"></p></div></div>
  </figure>`;
}

// ---------- what happens in them ----------

// Drops the files into the box on our page, reads them and opens the report: the last step of two films.
function handIn(f: Film, files: string[], total: number, open: string) {
  const hit = 2.9;
  if (touch && files.length === 1) {
    f.press(0.5, '.g-cho');
    files.forEach((a) => f.drag(1.9, hit, a, '.g-box'));
  } else {
    f.mark(0.3, 1.2, files, 26);
    f.cur(0.3, 1.1, files[0], 0.3, 0.62);
    f.hold(1.3, hit);
    f.to('.g-lit', 'opacity', 1.9, 2.2, '1', 'linear', '0');
    // the cursor keeps its place on the first file while both travel
    const a = f.rect(files[0]);
    const b = f.rect('.g-box');
    files.forEach((x, i) => f.drag(1.5, hit - 0.1, x, '.g-box', undefined, i * a.w * 0.05, i * a.h * 0.32));
    f.to('.g-cur', 'translate', 1.5, hit - 0.1, px(b.x + b.w / 2 - a.w * 0.2, b.y + b.h / 2 + a.h * 0.12));
    f.to('.g-lit', 'opacity', hit + 0.1, hit + 0.4, '0', 'linear');
  }
  for (const a of files) {
    f.to(a, 'scale', hit, hit + 0.3, '0.5', MOVE);
    f.to(a, 'opacity', hit + 0.05, hit + 0.3, '0', 'linear');
  }
  f.to('.g-b1', 'opacity', hit - 0.1, hit + 0.1, '0', 'linear');
  f.show(hit + 0.2, '.g-b2');
  f.to('.g-prog i', 'scale', hit + 0.3, hit + 2, '1 1', MOVE, '0 1');
  f.run(hit + 0.3, hit + 2, (p) => write(f.el('.g-read'), Math.round(total * (1 - (1 - p) ** 2)).toLocaleString('en-US')));
  f.cur(hit + 0.4, hit + 1.2, '.g-box', 0.94, 1.1);
  f.scr(hit + 2.3, 'rep');
  f.say(hit + 2.3, open);
  f.fan(hit + 2.4);
}

const SCRIPTS: Record<GuideId, (f: Film) => void> = {
  now(f) {
    const bar = f.rect('.g-bar').h;
    f.step(8.2, 5.1, () => {
      f.scr(0, 'site');
      f.say(0, `If you don’t see your bookmarks bar, press ${mac ? 'Cmd' : 'Ctrl'}+Shift+B`);
      f.to('.g-page', 'translate', 1.75, 2.3, '0px 0px', OUT, px(0, -bar));
      f.show(0.5, '.g-dim');
      f.show(0.55, '.g-keys', 'pop');
      f.root.querySelectorAll<HTMLElement>('.g-keys b').forEach((k, i) => {
        f.to(k, 'translate', 1.2 + i * 0.16, 1.3 + i * 0.16, px(0, f.rect(k).h * 0.07), OUT);
        f.to(k, 'translate', 2.1, 2.25, '0px 0px', OUT);
      });
      f.hide(2.3, '.g-keys');
      f.hide(2.3, '.g-dim');
      f.mark(2.4, 3.3, '.g-bar', 14, -0.02);
      f.say(2.9, 'Hold the red button and drag it up onto that bar');
      f.cam(2.9, 3.8, ['.g-bk', '.g-site .g-btn'], 1.18);
      f.cur(2.7, 3.6, '.g-site .g-btn', 0.5, 0.6);
      f.hold(3.9, 5.75);
      f.to('.g-ghost', 'opacity', 3.95, 4.05, '1', 'linear', '0');
      f.to('.g-ghost', 'scale', 3.95, 4.3, '0.8', OUT);
      f.to('.g-ghost', 'opacity', 5.75, 5.9, '0', 'linear');
      f.show(4.1, '.g-slot');
      f.drag(4.2, 5.5, '.g-ghost', '.g-slot', '.g-site .g-btn');
      f.cur(4.2, 5.5, '.g-slot', 0.5, 0.66);
      f.to('.g-slot', 'opacity', 5.75, 5.85, '0', 'linear');
      f.show(5.8, '.g-bm', 'pop');
      f.say(5.8, 'Let go, and it stays there as a bookmark');
      f.cam(5.9, 6.8, '.g-bm', 1.8);
      f.cur(6.1, 6.9, '.g-bm', 1.25, 2.6);
      f.mark(6.6, 7.7, '.g-bm', 16);
    });
    f.step(7.4, 4.3, () => {
      f.say(0, 'Open x.com, signed in as usual');
      f.cam(0, 0.8, null);
      const hit = f.press(0.1, '.g-url', { fx: 0.3 });
      f.word(hit + 0.1, '.g-u', 'x.com', 0.5);
      f.word(hit + 0.9, '.g-t1 b', 'X');
      f.to('.g-t1 i', 'backgroundColor', hit + 0.9, hit + 0.9, '#0b0b0c', 'linear', '#ff3b1f');
      f.scr(hit + 0.9, 'home');
      f.say(2.7, 'Press the bookmark while X is open');
      const on = f.press(2.8, '.g-bm', { z: 1.8, round: 16, fx: 0.86, fy: 0.8 });
      f.word(on + 0.45, '.g-u', 'x.com/you/with_replies');
      f.scr(on + 0.45, 'me');
      f.cam(on + 0.45, on + 1.3, null);
      f.show(on + 0.8, '.g-panel', 'rise');
      f.say(on + 0.8, 'A small panel opens in the corner of the page');
      f.mark(on + 1.3, on + 2.6, '.g-panel', 34);
      f.cur(on + 0.5, on + 1.3, '.g-panel', -0.3, 0.9);
    });
    f.step(9.6, 3.2, () => {
      const feed = f.rect('.g-feed');
      const page = f.rect('.g-lens').h;
      f.say(0, 'It goes back to January by itself, just keep the tab open');
      f.to('.g-feed', 'translate', 0.2, 4.6, px(0, Math.min(0, page - feed.y - feed.h)), 'cubic-bezier(0.35, 0, 0.6, 1)');
      f.cam(0.3, 1.2, '.g-panel', 1.2);
      f.run(0.2, 4.6, (p) => {
        const q = Math.round(p * 40) / 40;
        write(f.el('.g-n'), Math.round(1284 * p).toLocaleString('en-US'));
        const back = new Date(Date.UTC(f.site.year, 11, 22) - q * 355 * DAY).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
        write(f.el('.g-far'), p <= 0 ? 'Waiting for the first posts…' : p < 1 ? `Back to ${back} · keep this tab open and in front` : `Reached the start of ${f.site.year}`);
      });
      f.show(4.8, '.g-open', 'pop');
      f.say(4.8, 'When it stops, press Open my report');
      const hit = f.press(4.9, '.g-go', { z: 1.5, look: '.g-panel', fx: 0.8 });
      f.cam(hit + 0.4, hit + 1.2, null);
      f.show(hit + 0.45, '.g-t2');
      f.word(hit + 0.45, '.g-u', f.site.host);
      f.scr(hit + 0.45, 'rep');
      f.say(hit + 0.5, 'Your report opens in a new tab');
      f.fan(hit + 0.6);
      f.cur(hit + 0.5, hit + 1.3, '.g-lens', 0.92, 0.9);
    });
  },

  archive(f) {
    f.step(10.8, 6.4, () => {
      f.scr(0, 'account');
      f.say(0, 'On X open Settings, then Your account');
      const l = f.press(0.4, '.g-list span', { round: 18, fx: 0.6 });
      // on a phone X shows the list first and what is open in its place
      if (f.narrow) f.hide(l + 0.1, '.g-list');
      f.say(2.1, 'Choose Download an archive of your data');
      const row = ['.g-r-down .g-i', '.g-r-down b', '.g-r-down small'];
      const a = f.press(2.1, '.g-r-down b', { z: 1.35, look: row, mark: row, round: 22, fx: 0.7 });
      f.scr(a + 0.45, 'ask');
      f.word(a + 0.45, '.g-u', 'x.com/settings/download_your_data');
      f.cam(a + 0.4, a + 1.2, null);
      f.show(a + 0.5, '.g-dim');
      f.show(a + 0.55, '.g-ask', 'pop');
      f.say(a + 0.5, 'X asks for your password and sends you a code');
      f.word(a + 1.3, '.g-pass', '••••••••••', 0.8);
      f.word(a + 2.3, '.g-code', '481 209', 0.7);
      const b = f.press(a + 2.3, '.g-ask .g-pill', { fx: 0.66 });
      f.hide(b + 0.2, '.g-ask');
      f.hide(b + 0.2, '.g-dim');
      f.say(b + 0.4, 'Press Request archive');
      const c = f.press(b + 0.4, '.g-req', { z: 1.5, look: '.g-scr[data-s=ask] .g-data', fx: 0.8 });
      f.word(c + 0.1, '.g-req b', 'Requesting archive');
      f.to('.g-req', 'opacity', c + 0.1, c + 0.3, '0.45', 'linear');
      f.show(c + 0.2, '.g-got');
      f.say(c + 0.5, 'That is all for today, X does the rest');
    });
    f.step(9.4, 6.9, () => {
      f.say(0, 'X needs about a day to put the archive together');
      f.cam(0, 0.7, null);
      f.show(0.3, '.g-dim');
      f.show(0.4, '.g-cal', 'pop');
      const day = f.rect('.g-cal');
      f.to('.g-old', 'translate', 1.5, 2.3, px(-day.w * 0.5, day.h * 1.3), 'cubic-bezier(0.5, 0, 0.8, 0.5)');
      f.to('.g-old', 'rotate', 1.5, 2.3, '-24deg', 'ease-in');
      f.to('.g-old', 'opacity', 2, 2.3, '0', 'linear');
      f.hide(2.9, '.g-cal');
      f.hide(2.9, '.g-dim');
      f.say(3, 'Then you get an email from X');
      f.show(3, '.g-toast', 'rise');
      const a = f.press(3.4, '.g-toast', { z: 1.2, round: 26, fx: 0.8 });
      f.hide(a + 0.2, '.g-toast');
      f.scr(a + 0.45, 'ready');
      f.say(a + 0.4, 'Press Download archive');
      const b = f.press(a + 0.5, '.g-get', { z: 1.5, look: '.g-scr[data-s=ready] .g-data', fx: 0.8 });
      f.fly(b + 0.1, '.g-f1', '.g-get');
      f.cam(b + 0.1, b + 1, '.g-f1', 1.45);
      f.cur(b + 0.4, b + 1.2, '.g-f1', 1.1, 0.4);
      f.say(b + 0.4, 'You get one zip file, leave it zipped');
      f.mark(b + 1.2, b + 2.4, '.g-f1', 26);
    });
    f.step(9, 2.4, () => {
      f.scr(0, 'drop');
      f.word(0, '.g-u', f.site.host);
      f.word(0, '.g-t1 b', 'Postmortem');
      f.to('.g-t1 i', 'backgroundColor', 0, 0, '#ff3b1f', 'linear', '#0b0b0c');
      f.cam(0, 0.7, null);
      f.say(0, touch ? 'Come back here, press Choose a file and pick the zip' : 'Come back here and drop the zip in the box');
      f.say(3.1, 'Your posts are read right on your own device');
      handIn(f, ['.g-f1'], 4218, 'And your report opens');
    });
  },

  analytics(f) {
    f.step(8, 2.9, () => {
      f.scr(0, 'an');
      f.say(0, 'Open X Analytics, it comes with Premium');
      f.say(1.6, 'Pick 1Y to get the whole year');
      f.to('.g-4w i', 'opacity', 0, 0, '1', 'linear', '1');
      const a = f.press(1.6, '.g-1y', { z: 1.6, fx: 0.72, fy: 0.8 });
      f.to('.g-4w i', 'opacity', a, a + 0.12, '0', 'linear');
      f.to('.g-1y i', 'opacity', a, a + 0.12, '1', 'linear', '0');
      f.to('.g-b28', 'scale', a + 0.1, a + 0.35, '1 0', 'ease-in', '1 1');
      f.to('.g-b52', 'scale', a + 0.35, a + 1, '1 1', OUT, '1 0');
      f.hide(a + 0.1, '.g-x28');
      f.show(a + 0.4, '.g-x52');
      f.say(a + 1.2, 'Press the arrow next to it, and the first file downloads');
      const b = f.press(a + 1.2, '.g-exp', { z: 1.6, fx: 0.7, fy: 0.8 });
      f.fly(b + 0.1, '.g-f1', '.g-exp');
      f.cam(b + 0.2, b + 1.1, null);
      f.mark(b + 1.1, b + 2, '.g-f1', 26);
    });
    f.step(6.4, 3.3, () => {
      f.say(0, 'Now open the Content tab');
      const a = f.press(0.1, '.g-tc', { z: 1.35, fx: 0.9, fy: 0.8 });
      f.to('.g-to', 'opacity', a, a + 0.1, '0.55', 'linear');
      f.to('.g-tc', 'opacity', a, a + 0.1, '1', 'linear', '0.55');
      f.to('.g-to i', 'opacity', a, a + 0.1, '0', 'linear');
      f.to('.g-tc i', 'opacity', a, a + 0.1, '1', 'linear', '0');
      f.to('.g-an1', 'opacity', a, a + 0.15, '0', 'linear');
      f.to('.g-an2', 'opacity', a + 0.05, a + 0.2, '1', 'linear', '0');
      f.word(a, '.g-rt', 'Posts');
      f.say(a + 0.8, 'Press the arrow here too, it saves the list of your posts');
      const b = f.press(a + 0.9, '.g-exp', { z: 1.6, fx: 0.7, fy: 0.8 });
      f.fly(b + 0.1, '.g-f2', '.g-exp');
      f.cam(b + 0.2, b + 1.1, null);
      f.mark(b + 1.1, b + 2.1, '.g-f2', 26);
    });
    f.step(9, 2.4, () => {
      f.scr(0, 'drop');
      f.word(0, '.g-u', f.site.host);
      f.word(0, '.g-t1 b', 'Postmortem');
      f.to('.g-t1 i', 'backgroundColor', 0, 0, '#ff3b1f', 'linear', '#0b0b0c');
      f.cam(0, 0.7, null);
      f.say(0, 'Come back here and drop both files in the box');
      f.say(3.1, 'They are read right on your own device');
      handIn(f, ['.g-f1', '.g-f2'], 365, 'Your report opens, with views for every day');
    });
  },
};
