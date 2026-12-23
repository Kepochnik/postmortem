// Full-screen stories: one canvas, cards advance on a timer or a tap, hold to pause.
import type { Recap, SiteConfig } from '../../shared/types.ts';
import { num } from '../../shared/stats.ts';
import { type Card, buildCards } from './cards.ts';
import { FINALES, drawFinale, sizeOf } from './finale.ts';
import { BEAT, FINAL, H, type K, W, loadImage, makePortrait } from './kit.ts';
import { RecapMusic } from './music.ts';
import { makerHtml } from './maker.ts';
import { WINTER, snowfall } from './snow.ts';

export interface PlayerHooks {
  onClose: () => void;
  onShareCard: (render: () => HTMLCanvasElement, name: string) => void;
  onShareReport: (start?: string, wide?: boolean) => void; // the picture style and the orientation to open the sheet on
  onShareCircle: () => void;
  onChallenge?: () => void; // not on a past year's report: a friend would have only this one to answer with
  vs?: { handle: string; go: () => void }; // a friend's challenge is waiting for this report
  onBattle: () => void;
  onSupport: () => void;
  onReach?: () => void; // the posts came without views (the X archive): the year's total can be typed in
}

const el = (tag: string, cls: string, html = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.innerHTML = html;
  return e;
};

export class Player {
  root: HTMLElement;
  portrait: ReturnType<typeof makePortrait>;
  private cv: HTMLCanvasElement;
  private c: CanvasRenderingContext2D;
  private cards: Card[];
  private bars: HTMLElement[] = [];
  private i = 0;
  private t = 0;
  private last = 0;
  private raf = 0;
  private paused = false;
  private held = false;
  private answers = new Map<number, number>();
  private boomed = false;
  private music: RecapMusic | null = null;
  private muted = localStorage.getItem('pm-mute') === '1';
  private finalUi: HTMLElement;
  private muteBtn: HTMLElement;
  private onKey: (e: KeyboardEvent) => void;
  private toc: HTMLElement[] = [];
  private stage!: HTMLElement;
  private fx!: HTMLElement;
  private pauseTag!: HTMLElement;
  private started = false;
  private heldAt = 0;
  private born = performance.now(); // the clock the snow on the cards falls by
  private snowOff: (() => void) | null = null; // the snow falling around the card
  private faces = new Map<string, HTMLCanvasElement>();
  private facesWait: Promise<void>;
  // The share picture styles offered on the last card, the one picked, tall or wide, and each one drawn once.
  private kinds: typeof FINALES;
  private style = 0;
  private wide = false;
  private pics = new Map<string, HTMLCanvasElement>();
  // Wide screens put the last card's buttons in the left column, so the picture gets the whole card.
  private side!: HTMLElement;
  private btns!: HTMLElement; // Sound and Close
  private roomMq = matchMedia('(min-width: 1180px) and (min-height: 600px)');
  private onRoom = () => this.placeEnd();
  // and a wide picture gets a wide card there, shown on this canvas over the usual one
  private pwide = document.createElement('canvas');
  private pwideKey = '';
  private picsVer = 0;
  get facesReady() {
    return this.facesWait;
  }
  // A picture found after the report opened: it replaces the letter from the next frame on.
  addFace(handle: string, url: string): Promise<void> {
    const got = loadImage(url, true).then((img) => {
      if (img) this.faces.set(handle, makePortrait(img, handle[0], 200)());
      this.pics.clear();
      this.picsVer++;
    });
    this.facesWait = this.facesWait.then(() => got);
    return got;
  }

  // Other people's pictures: a letter until the real one arrives from X's image host.
  who = (handle: string) => {
    let p = this.faces.get(handle);
    if (!p) {
      p = makePortrait(null, handle[0] || '?', 200)();
      this.faces.set(handle, p);
    }
    return p;
  };

  constructor(private r: Recap, private cfg: SiteConfig, private avatar: HTMLImageElement | null, private hooks: PlayerHooks) {
    this.cards = buildCards(r);
    this.kinds = FINALES.filter((f) => f.kind !== 'circle' || r.people.length >= 4);
    this.portrait = makePortrait(avatar, r.user.name.trim()[0] || r.user.handle[0]);
    this.facesWait = Promise.all(
      r.people.slice(0, 11).map(async (p) => {
        const url = r.faces?.[p.handle];
        const img = url ? await loadImage(url, true) : null;
        if (img) this.faces.set(p.handle, makePortrait(img, p.handle[0], 200)());
      }),
    ).then(() => {
      this.pics.clear();
      this.picsVer++;
    });
    this.root = el('div', 'player');
    const stage = el('div', 'stage');
    this.cv = document.createElement('canvas');
    this.cv.width = W;
    this.cv.height = H;
    this.c = this.cv.getContext('2d')!;
    const bars = el('div', 'bars');
    this.cards.forEach(() => {
      const b = el('i', '', '<b></b>');
      bars.append(b);
      this.bars.push(b.firstElementChild as HTMLElement);
    });
    const top = el('div', 'pbtns');
    this.muteBtn = el('button', 'pbtn', '');
    const close = el('button', 'pbtn', 'Close');
    top.append(this.muteBtn, close);
    this.btns = top;
    const foot = el('div', 'pfoot');
    const shareCard = el('button', 'plink', 'Share this card');
    const shareAll = el('button', 'plink', 'Share report');
    foot.append(shareCard, shareAll);
    const follow = `<a class="big ghost" target="_blank" rel="noopener" href="https://x.com/intent/follow?screen_name=${cfg.promo}">Follow @${cfg.promo}</a>`;
    this.finalUi = el(
      'div',
      hooks.onReach ? 'pfinal roomy' : 'pfinal',
      // The reach note when the posts came without views, the picture styles, then a waiting
      // challenge takes the top button; otherwise sharing does.
      `${
        hooks.onReach
          ? `<button data-a="reach" class="preach">${r.reachTyped ? `${num(r.views)} views from X Analytics · <u>change</u>` : '<b>+</b> Add my views from X Analytics'}</button>`
          : ''
      }
       <div class="pchoose">
         <div class="pstyles">${this.kinds.map((f, n) => `<button data-s="${n}" class="${n === 0 ? 'on' : ''}">${f.name}</button>`).join('')}</div>
         <div class="porient"><button data-o="0" class="on" title="Vertical, for stories" aria-label="Vertical"><i class="ov"></i></button><button data-o="1" title="Horizontal, for a post" aria-label="Horizontal"><i class="oh"></i></button></div>
       </div>
       ${hooks.vs ? `<button data-a="vs" class="big red">You vs @${hooks.vs.handle}: who won?</button>` : '<button data-a="report" class="big red">Share this picture</button>'}
       <div class="row">
         ${hooks.vs ? '<button data-a="report" class="big">Share report</button>' : ''}
         ${r.people.length >= 4 ? '<button data-a="circle" class="big">Tag your circle</button>' : ''}
         ${hooks.vs || !hooks.onChallenge ? '' : cfg.demo ? '<button data-a="battle" class="big">Battle a friend</button>' : '<button data-a="challenge" class="big">Challenge a friend</button>'}
       </div>
       <div class="row">
         ${follow}
         ${cfg.wallets.length ? '<button data-a="support" class="big ghost">Support</button>' : ''}
         <button data-a="again" class="big ghost">Replay</button>
       </div>`,
    );
    this.fx = el('div', 'pfx');
    this.pauseTag = el('div', 'ppause', 'Paused');
    this.stage = stage;
    this.pwide.className = 'pwide';
    stage.append(this.cv, this.pwide, bars, top, foot, this.finalUi, this.pauseTag, this.fx);
    const prev = el('button', 'pside left', '&larr;');
    const next = el('button', 'pside right', '&rarr;');
    // Wide screens get the left page of the spread: the subject and the contents of the file.
    const side = el(
      'aside',
      'ptoc',
      `<p class="pt-hand">Postmortem ${r.year}</p><h2 style="--n:${r.user.handle.length + 1}"></h2><p class="pt-sub">The year on X, in ${this.cards.length} cards</p><ol></ol><p class="pt-keys">Space to pause, arrows to turn the cards</p>${makerHtml(cfg.promo)}`,
    );
    side.querySelector('h2')!.textContent = '@' + r.user.handle;
    const ol = side.querySelector('ol')!;
    this.cards.forEach((card, n) => {
      const li = el('li', '', `<button><i>${String(n + 1).padStart(2, '0')}</i><span></span></button>`);
      li.querySelector('span')!.textContent = card.label;
      (li.firstElementChild as HTMLElement).onclick = () => this.jump(n);
      ol.append(li);
      this.toc.push(li);
    });
    this.root.append(side, prev, stage, next);
    this.side = side;
    this.roomMq.addEventListener('change', this.onRoom);

    prev.onclick = () => this.go(-1);
    next.onclick = () => this.go(1);
    close.onclick = () => this.hooks.onClose();
    this.muteBtn.onclick = () => this.setMuted(!this.muted);
    shareCard.onclick = () => {
      const idx = this.i;
      this.hooks.onShareCard(() => this.exportCard(idx), `postmortem-${r.user.handle}-${this.cards[idx].id}`);
    };
    shareAll.onclick = () => this.hooks.onShareReport(this.kinds[this.style].kind, this.wide);
    this.finalUi.onclick = (e) => {
      const s = (e.target as HTMLElement).closest('[data-s]')?.getAttribute('data-s');
      if (s) return this.setStyle(Number(s));
      const o = (e.target as HTMLElement).closest('[data-o]')?.getAttribute('data-o');
      if (o) return this.setWide(o === '1');
      const a = (e.target as HTMLElement).closest('[data-a]')?.getAttribute('data-a');
      if (a === 'report') this.hooks.onShareReport(this.kinds[this.style].kind, this.wide);
      if (a === 'circle') this.hooks.onShareCircle();
      if (a === 'challenge') this.hooks.onChallenge?.();
      if (a === 'vs') this.hooks.vs?.go();
      if (a === 'battle') this.hooks.onBattle();
      if (a === 'support') this.hooks.onSupport();
      if (a === 'again') this.jump(0);
      if (a === 'reach') this.hooks.onReach?.();
    };

    // Tap: left third goes back, the rest goes forward. Holding pauses.
    let downAt = 0;
    this.cv.onpointerdown = () => {
      downAt = performance.now();
      this.heldAt = downAt;
      this.held = true;
      void this.music?.resume();
    };
    const up = (e: PointerEvent) => {
      if (!this.held) return;
      this.held = false;
      if (performance.now() - downAt > 320) return;
      const box = this.cv.getBoundingClientRect();
      const x = ((e.clientX - box.left) / box.width) * W;
      const y = ((e.clientY - box.top) / box.height) * H;
      this.tap(x, y);
    };
    this.cv.onpointerup = up;
    this.cv.onpointercancel = () => (this.held = false);
    this.cv.onpointerleave = () => (this.held = false);

    this.onKey = (e) => {
      if (document.querySelector('.sheet')) return;
      if (e.key === 'ArrowRight') this.go(1);
      else if (e.key === 'ArrowLeft') this.go(-1);
      else if (e.key === ' ') {
        e.preventDefault();
        this.paused = !this.paused;
      } else if (e.key === 'Escape') this.hooks.onClose();
    };
    window.addEventListener('keydown', this.onKey);
    this.setMuted(this.muted);
  }

  // at: the card to open on, the last one after the reach was typed in
  start(at = 0) {
    try {
      this.music = new RecapMusic();
      this.music.setMuted(this.muted);
      void this.music.start();
    } catch {
      this.music = null;
    }
    this.jump(at);
    if (WINTER) this.snowOff = snowfall(this.root, 'psnow', 1.6);
    this.last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (!this.paused && !this.held && !document.querySelector('.sheet')) this.t += dt;
      this.frame();
      this.started = true;
      this.pauseTag.classList.toggle('on', this.paused || (this.held && now - this.heldAt > 320));
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.snowOff?.();
    window.removeEventListener('keydown', this.onKey);
    this.roomMq.removeEventListener('change', this.onRoom);
    this.music?.stop();
    this.root.remove();
  }

  setPaused(p: boolean) {
    this.paused = p;
  }

  private setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem('pm-mute', m ? '1' : '0');
    this.music?.setMuted(m);
    void this.music?.resume();
    this.muteBtn.textContent = m ? 'Sound off' : 'Sound on';
  }

  // The page being left is tossed aside like a sheet of paper, the next one is already underneath.
  private toss(back: boolean) {
    const g = document.createElement('canvas');
    g.width = W / 2;
    g.height = H / 2;
    g.getContext('2d')!.drawImage(this.cv, 0, 0, g.width, g.height);
    g.className = 'pghost' + (back ? ' back' : '');
    g.onanimationend = () => g.remove();
    this.stage.querySelectorAll('.pghost').forEach((x) => x.remove());
    this.stage.insertBefore(g, this.cv.nextSibling);
    setTimeout(() => g.remove(), 700);
  }

  private confetti(x: number, y: number) {
    const colors = ['#FF3B1F', '#FFFFFF', '#FF3B1F', '#0B0B0C'];
    for (let n = 0; n < 46; n++) {
      const b = document.createElement('i');
      const a = Math.random() * Math.PI * 2;
      const d = 18 + Math.random() * 46;
      b.style.cssText = `--x:${x}%;--y:${y}%;--s:${0.8 + Math.random() * 1.4}cqh;--c:${colors[n % colors.length]};--dx:${(Math.cos(a) * d).toFixed(1)}cqw;--dy:${(Math.sin(a) * d * 0.6 + 14).toFixed(1)}cqh;--r:${Math.round(Math.random() * 900 - 450)}deg`;
      b.onanimationend = () => b.remove();
      this.fx.append(b);
    }
    setTimeout(() => this.fx.replaceChildren(), 1500);
  }

  private jump(i: number) {
    const to = Math.max(0, Math.min(this.cards.length - 1, i));
    if (this.started && to !== this.i) this.toss(to < this.i);
    this.i = to;
    this.t = 0;
    this.boomed = false;
    this.bars.forEach((b, n) => (b.style.transform = `scaleX(${n < this.i ? 1 : 0})`));
    this.finalUi.classList.toggle('on', this.i === this.cards.length - 1);
    this.placeEnd();
    this.toc.forEach((li, n) => li.classList.toggle('on', n === this.i));
    this.toc[this.i]?.scrollIntoView({ block: 'nearest' });
    this.root.style.setProperty('--bg', this.cards[this.i].th.bg);
    this.root.style.setProperty('--fg', this.cards[this.i].th.fg);
  }

  // The last card on a wide screen: its buttons under the name in the left column, the picture whole.
  private placeEnd() {
    const end = this.i === this.cards.length - 1 && this.roomMq.matches;
    this.root.classList.toggle('last', this.i === this.cards.length - 1);
    this.root.classList.toggle('end', end);
    this.root.classList.toggle('endwide', end && this.wide);
    this.showWide();
    // Sound and Close leave the picture for the corner of the page, so they never sit on its heading
    const btnHome = end ? this.root : this.stage;
    if (this.btns.parentElement !== btnHome) btnHome.append(this.btns);
    const home = end ? this.side : this.stage;
    if (this.finalUi.parentElement === home) return;
    if (end) this.side.querySelector('.pt-sub')!.after(this.finalUi);
    else this.stage.insertBefore(this.finalUi, this.pauseTag);
  }

  // Draws the wide picture of the style picked, once per style (and again when faces arrive), and
  // lets it come in with a short fade when the person switches.
  private showWide() {
    if (!this.root.classList.contains('endwide')) return;
    const key = `${this.kinds[this.style].kind}:${this.picsVer}`;
    if (key === this.pwideKey) return;
    const swap = this.pwideKey.split(':')[0] !== key.split(':')[0];
    this.pwideKey = key;
    const pic = this.pic();
    this.pwide.width = pic.width;
    this.pwide.height = pic.height;
    this.pwide.getContext('2d')!.drawImage(pic, 0, 0);
    if (swap)
      this.pwide.animate?.([{ opacity: 0.3, transform: 'scale(0.985)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  private go(d: number) {
    if (d > 0 && this.i === this.cards.length - 1) return;
    this.jump(this.i + d);
  }

  // The last card shows the share picture: a tap past the left third tries the next style.
  private setStyle(n: number) {
    this.style = (n + this.kinds.length) % this.kinds.length;
    this.t = 0;
    this.finalUi.querySelectorAll('[data-s]').forEach((b, i) => b.classList.toggle('on', i === this.style));
    this.finalUi.querySelector('.pstyles .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.showWide();
  }

  private setWide(w: boolean) {
    this.wide = w;
    this.t = 0;
    this.finalUi.querySelectorAll('[data-o]').forEach((b) => b.classList.toggle('on', (b.getAttribute('data-o') === '1') === w));
    this.placeEnd();
  }

  // tall: the card as a still (the video, a saved card), which is always the tall picture
  private pic = (tall = false): HTMLCanvasElement => {
    const kind = this.kinds[this.style].kind;
    const wide = this.wide && !tall;
    const key = `${kind}:${wide ? 'w' : 't'}`;
    let cv = this.pics.get(key);
    if (!cv) {
      const s = sizeOf(wide);
      cv = document.createElement('canvas');
      cv.width = s.w;
      cv.height = s.h;
      drawFinale(cv.getContext('2d')!, kind, wide, this.r, this.cfg, this.portrait, this.who);
      this.pics.set(key, cv);
    }
    return cv;
  };

  private tap(x: number, y: number) {
    const card = this.cards[this.i];
    if (this.i === this.cards.length - 1 && x >= W * 0.3) return this.setStyle(this.style + 1);
    if (card.guess && !this.answers.has(this.i)) {
      const k = this.makeK(this.c, this.i, this.t, true);
      card.draw(k); // refresh hit boxes
      const hit = k.hits.findIndex((b) => b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
      if (hit >= 0) {
        this.answers.set(this.i, hit);
        this.music?.fx(hit === card.guess.correct ? 'right' : 'wrong');
        if (hit === card.guess.correct) this.confetti((x / W) * 100, (y / H) * 100);
      } else if (x < W * 0.3) this.go(-1);
      return;
    }
    this.go(x < W * 0.3 ? -1 : 1);
  }

  private makeK(c: CanvasRenderingContext2D, i: number, t: number, live: boolean, pulse?: number, snowT?: number): K {
    return {
      snowT,
      c,
      r: this.r,
      cfg: this.cfg,
      th: this.cards[i].th,
      t,
      pulse: pulse ?? (live ? (this.music?.pulse() ?? 0) : 0),
      i,
      n: this.cards.length,
      portrait: this.portrait,
      who: this.who,
      answer: this.answers.get(i) ?? null,
      hits: [],
      live,
      avatar: this.avatar,
      pic: this.pic,
      roomy: !!this.hooks.onReach,
      full: this.root.classList.contains('end'),
    };
  }

  private frame() {
    this.showWide();
    const card = this.cards[this.i];
    if (card.boom !== undefined && !this.boomed && this.t >= card.boom) {
      this.boomed = true;
      this.music?.fx('reveal');
    }
    this.c.setTransform(1, 0, 0, 1, 0, 0);
    this.c.globalAlpha = 1;
    // the snow keeps falling across the cards and through a pause
    card.draw(this.makeK(this.c, this.i, this.t, true, undefined, (performance.now() - this.born) / 1000));
    const waiting = card.dur === 0;
    this.bars[this.i].style.transform = `scaleX(${waiting ? (this.answers.has(this.i) || !card.guess ? 1 : 0.5) : Math.min(1, this.t / card.dur)})`;
    if (!waiting && this.t >= card.dur) this.go(1);
  }

  // The card as a finished picture: animations settled, the guess answered.
  exportCard(i: number): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const k = this.makeK(cv.getContext('2d')!, i, FINAL, false);
    const g = this.cards[i].guess;
    if (g) k.answer = g.correct;
    this.cards[i].draw(k);
    return cv;
  }

  // The cards for the short clip, in report order: the cover, how much, the strangest habit, how it landed,
  // the big hit, the people, the diagnosis and the summary.
  private reel(): number[] {
    const at = (id: string) => this.cards.findIndex((c) => c.id === id && !c.guess);
    const first = (...ids: string[]) => ids.map(at).find((i) => i >= 0) ?? -1;
    const wild = (this.r.burst?.count ?? 0) >= 20;
    const picks = [
      at('cover'),
      at('volume'),
      wild ? first('burst', 'latest', 'clock') : first('latest', 'clock', 'burst'),
      first('likes', 'reach'),
      at('top'),
      first('circle', 'people', 'words'),
      at('title'),
    ].filter((i) => i >= 0);
    for (const id of ['calendar', 'words', 'awards', 'habits', 'reply', 'months', 'split', 'clock', 'reach']) {
      if (picks.length >= 7) break;
      const i = at(id);
      if (i >= 0 && !picks.includes(i)) picks.push(i);
    }
    picks.sort((a, b) => a - b);
    const end = at('summary');
    return end >= 0 ? [...picks, end] : picks;
  }

  // A clip for the timeline, about half a minute: the strongest cards cut on the beat, with the soundtrack.
  // Drawn in real time on a spare canvas; the music plays into the recording, not the speakers.
  async record(onProgress: (done: number) => void): Promise<{ blob: Blob; ext: string }> {
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const c = cv.getContext('2d')!;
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
    const mime = types.find((m) => MediaRecorder.isTypeSupported(m));
    if (!mime) {
      music?.stop();
      throw new Error('This browser cannot record video');
    }
    const seq = this.reel();
    const SLOT = BEAT * 8; // two bars a card
    const LAST = BEAT * 12; // the summary stays a bar longer
    const total = (seq.length - 1) * SLOT + LAST;
    const SPEED = 1.5; // the cards were timed for reading; the clip moves faster
    const stream = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...audio]);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 160_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((res) => (rec.onstop = () => res()));
    const wasPaused = this.paused;
    this.paused = true;
    const boomed = new Set<number>();
    const draw = (t: number) => {
      const n = Math.min(seq.length - 1, Math.floor(t / SLOT));
      const i = seq[n];
      const ct = (t - n * SLOT) * SPEED;
      const card = this.cards[i];
      if (card.boom !== undefined && ct >= card.boom && !boomed.has(n)) {
        boomed.add(n);
        music?.fx('reveal');
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      // the last card is drawn as a finished page, which ends on "Now do yours"
      card.draw(this.makeK(c, i, ct, n < seq.length - 1, music?.pulse() ?? 0, t));
    };
    try {
      draw(0);
      rec.start();
      if (music) await music.start(2); // from bar 2 the drop lands on the first cut
      const t0 = performance.now();
      const clock = () => (music?.running ? music.elapsed() : (performance.now() - t0) / 1000);
      let fading = false;
      await new Promise<void>((res) => {
        const step = () => {
          const t = Math.max(0, clock());
          if (t >= total) return res();
          if (!fading && t > total - 1.8) {
            fading = true;
            music?.fadeOut(1.7);
          }
          draw(t);
          onProgress(t / total);
          requestAnimationFrame(step);
        };
        step();
      });
      draw(total);
      await new Promise((res) => setTimeout(res, 250)); // a last still, so the ending is not clipped
      rec.stop();
      await stopped;
    } finally {
      music?.stop();
      this.paused = wasPaused;
    }
    return { blob: new Blob(chunks, { type: mime.split(';')[0] }), ext: mime.includes('mp4') ? 'mp4' : 'webm' };
  }
  get count() {
    return this.cards.length;
  }
  cardId(i: number) {
    return this.cards[i].id;
  }
}
