// Battles. A visitor's challenge goes out as a link with their headline numbers in it (shared/challenge.ts),
// whoever opens it goes seven rounds against them, and everyone who answered stands in one table here, with
// a picture of it to post. Nothing is kept anywhere but in this browser: the links are the whole of it.
import './battles.css';
import type { Fighter, Recap, SiteConfig } from '../../shared/types.ts';
import { battle, cup } from '../../shared/battle.ts';
import { type Challenge, challengeCode, codesIn, fighterOf, readChallenge } from '../../shared/challenge.ts';
import { buildRecap, num } from '../../shared/stats.ts';
import { FINAL, loadFonts, loadImage, makePortrait } from './kit.ts';
import { artReady, artSoFar } from './art.ts';
import { DUEL_BARS, type Duel, type Entry, drawBattle, drawCup, duelLength, roundAt, roundBells } from './duel.ts';
import { sizeOf } from './finale.ts';
import { film } from './film.ts';
import { copyText } from './out.ts';
import { shareSheet } from './sheets.ts';
import { codeButton, footHtml } from './frame.ts';
import { makerHtml } from './maker.ts';
import { loadMine } from './store.ts';
import { WINTER, lightsEl, snowHeading } from './snow.ts';

type Portrait = () => HTMLCanvasElement;
export interface Arena {
  cfg: SiteConfig;
  nav: (path: string) => void;
  privacy: () => void;
  alive: () => boolean; // false once the visitor has moved on
}
export interface Me {
  recap: Recap;
  pic: Portrait;
}

const h = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const linkOf = (code: string) => `${location.origin}/c/${code}`;
const still = matchMedia('(prefers-reduced-motion: reduce)');

// The report saved in this browser, ready to fight, or the one opened last where the browser saves nothing.
let last: Me | null = null;
export const rememberMe = (m: Me | null) => void (last = m);
export async function myself(): Promise<Me | null> {
  const s = await loadMine();
  if (!s || s.data.demo) return last;
  const recap = buildRecap(s.data, -new Date().getTimezoneOffset(), null);
  const img = s.face ? await loadImage(URL.createObjectURL(s.face)) : null;
  return { recap, pic: makePortrait(img, recap.user.name.trim()[0] || recap.user.handle[0]) };
}

// ---------- everyone whose link was opened here ----------
const FOES = 'pm-foes';
const MOST = 60;
function kept(): string[] {
  try {
    const l = JSON.parse(localStorage.getItem(FOES) ?? '[]');
    return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
interface Foe {
  code: string;
  ch: Challenge;
}
export const foes = (): Foe[] => kept().flatMap((code) => { const ch = readChallenge(code); return ch ? [{ code, ch }] : []; });
// The newest first and one per person: a later link replaces the earlier one. Says who it was.
export function addFoe(code: string): Challenge | null {
  const ch = readChallenge(code);
  if (!ch) return null;
  const rest = foes().filter((x) => !same(x.ch.h, ch.h)).map((x) => x.code);
  try {
    localStorage.setItem(FOES, JSON.stringify([code, ...rest].slice(0, MOST)));
  } catch {}
  return ch;
}
function dropFoe(handle: string) {
  localStorage.setItem(FOES, JSON.stringify(foes().filter((x) => !same(x.ch.h, handle)).map((x) => x.code)));
}

interface Face {
  pic: Portrait;
  here: Promise<boolean>; // whether a picture came
}
const faces = new Map<string, Face>();
// Someone's picture: the one in their link, or their first letter until it is here.
function faceOf(ch: Challenge): Face {
  const key = ch.h.toLowerCase() + ch.i;
  const got = faces.get(key);
  if (got) return got;
  let p = makePortrait(null, ch.n.trim()[0] || ch.h[0]);
  const here = !ch.i
    ? Promise.resolve(false)
    : loadImage(ch.i.replace(/_(normal|bigger|mini|x96|200x200)(\.\w+)$/i, '_400x400$2'), true)
        .then((big) => big ?? loadImage(ch.i, true))
        .then((img) => {
          if (img) p = makePortrait(img, ch.h[0]);
          return !!img;
        });
  const f: Face = { pic: () => p(), here };
  faces.set(key, f);
  return f;
}
const soon = (p: Promise<unknown>, ms = 2500) => Promise.race([p, new Promise((res) => setTimeout(res, ms))]);

// ---------- the challenge going out ----------
const paint = (wide: boolean, draw: (c: CanvasRenderingContext2D) => void) => {
  const s = sizeOf(wide);
  const cv = document.createElement('canvas');
  cv.width = s.w;
  cv.height = s.h;
  draw(cv.getContext('2d')!);
  return cv;
};
const cupName = (handle: string) => `The @${handle} cup`;
const openDuel = (a: Fighter, pa: Portrait, crowd = false): Duel => ({
  a, b: null, res: null, pa, pb: null,
  ...(crowd ? { head: `${cupName(a.user.handle)} is open`, sub: 'Reply with your link, everyone plays everyone' } : {}),
});

export function challengeSheet(me: Me, cfg: SiteConfig, crowd = false) {
  const r = me.recap;
  const best = [r.views > 0 ? `${num(r.views)} views` : '', `${num(r.posts)} posts`, `${num(r.likes)} likes`, r.streak > 2 ? `${r.streak} days in a row` : ''].filter(Boolean).slice(0, 3).join(', ');
  shareSheet({
    title: 'Challenge',
    name: `postmortem-challenge-${r.user.handle}`,
    text: '',
    textFor: (kind, called) => {
      const who = called.map((x) => '@' + x).join(' ');
      return kind === 'crowd'
        ? `${cupName(r.user.handle)} is open\n\nMake your ${r.year} on X, reply with your link and I will post the table\nSeven rounds, everyone plays everyone and followers do not count\n${who ? `\n${who} you are in` : ''}\n\nvia @${cfg.promo}`.replace(/\n{3,}/g, '\n\n')
        : `Can you beat my ${r.year} on X${who ? `, ${who}` : ''}?\n\n${best}\nSeven rounds and followers do not count\n\nvia @${cfg.promo}`;
    },
    url: linkOf(challengeCode(r)),
    kinds: [{ kind: 'dare', name: 'To a friend' }, { kind: 'crowd', name: 'To all my followers' }],
    start: crowd ? 'crowd' : 'dare',
    orient: true,
    link: true,
    call: r.people.slice(0, 8).map((p) => p.handle),
    render: (kind, wide) => paint(wide, (c) => drawBattle(c, wide, openDuel(r, me.pic, kind === 'crowd'), cfg)),
    note: 'The link carries your name, picture and headline numbers but none of your posts',
  });
}

// ---------- the front page of the battles ----------
// The maker's own year as an opponent, for whoever comes here without a friend's link. Someone with a report sees
// it until that account stands in the table, which has a Battle button for everyone.
function beatHtml(cfg: SiteConfig, me: Me | null): string {
  const ch = readChallenge(cfg.challenge ?? '');
  if (!ch || (me && [me.recap.user.handle, ...foes().map((x) => x.ch.h)].some((x) => same(x, ch.h)))) return '';
  const numbers = [ch.v ? `${num(ch.v)} views` : '', `${num(ch.p)} posts`, ch.v ? '' : `${num(ch.l)} likes`].filter(Boolean).join(', ');
  return `<a class="btn red beat" href="/c/${cfg.challenge}" data-nav><span class="mk-av" aria-hidden="true">${h(ch.h[0].toUpperCase())}<img src="/api/avatar/${ch.h.toLowerCase()}" alt="" data-face /></span><span>Beat @${h(ch.h)}<small>${numbers}</small></span></a>`;
}

export async function arenaPage(a: Arena) {
  const { cfg } = a;
  const app = document.getElementById('app')!;
  document.title = `Whose ${cfg.year} on X was bigger? · Postmortem`; // as the server says it (battlePage)
  await loadFonts();
  const me = await myself();
  if (!a.alive()) return;
  const beat = beatHtml(cfg, me);
  const first = beat ? 'ghost' : 'red'; // one red button is enough
  app.innerHTML = `<main class="arena">
    <section class="ahero">
      <header class="top">
        <a class="logo" href="/" data-nav>postmortem</a>
        <nav>
          ${me ? '<a class="tlink" href="/me" data-nav>My report</a>' : '<a class="tlink" href="/#free" data-nav>Get my report</a>'}
          <a class="tlink" href="/tools" data-nav>Tools</a>
          ${codeButton(cfg)}
          ${makerHtml(cfg.promo)}
        </nav>
      </header>
      <div class="agrid">
        <div>
          <h1>${me ? `Can they beat <em>your ${me.recap.year}?</em>` : `Whose ${cfg.year} <em>was bigger?</em>`}</h1>
          <p class="lede">${me ? 'Send your link, and whoever opens it goes seven rounds against you.' : 'Make your report, send a friend the link, and the two of you go seven rounds.'} Followers do not count, so a small account can take a big one.</p>
          <div class="cta">${beat}${
            me
              ? `<button class="btn ${first}" id="dare">Challenge a friend</button><button class="btn ghost" id="crowd">Open a cup for followers</button>`
              : `<a class="btn ${first}" href="/#free" data-nav>Get my report</a>`
          }</div>
          <p class="hint">${me ? '<button class="tlink" id="alink">Copy my link</button>' : 'It is free and takes about two minutes'}</p>
        </div>
        <button class="aposter" id="aposter" aria-label="${me ? 'Share the challenge' : 'Play the example again'}"></button>
      </div>
    </section>
    <section class="afoes">
      <div class="ihead"><h2>The <em>table</em></h2><p>Everyone whose link you open lands here, in this browser only</p></div>
      <form class="tfind" id="apaste"><input name="l" placeholder="Paste a link from a reply, or a whole bunch" autocomplete="off" spellcheck="false" aria-label="Links from friends" /><button class="btn">Add</button></form>
      <p class="ferr" id="aerr" role="status"></p>
      <div id="alist"></div>
    </section>
    ${footHtml(cfg)}
  </main>`;
  window.scrollTo(0, 0);
  app.querySelectorAll('[data-privacy]').forEach((b) => b.addEventListener('click', a.privacy));
  if (WINTER) {
    app.querySelector('.ahero')!.prepend(lightsEl());
    app.querySelectorAll<HTMLElement>('h1, .afoes h2').forEach(snowHeading);
  }

  const poster = document.getElementById('aposter')!;
  if (me) {
    const put = () => poster.replaceChildren(paint(true, (c) => drawBattle(c, true, openDuel(me.recap, me.pic), cfg)));
    put();
    void artReady().then(() => poster.isConnected && put());
    poster.onclick = () => challengeSheet(me, cfg);
    document.getElementById('dare')!.onclick = () => challengeSheet(me, cfg);
    document.getElementById('crowd')!.onclick = () => challengeSheet(me, cfg, true);
    const link = document.getElementById('alink')!;
    link.onclick = async () => (link.textContent = (await copyText(linkOf(challengeCode(me.recap)))) ? 'Link copied' : 'This browser does not let the page copy it');
  } else {
    const d = exampleDuel(cfg);
    const replay = play(poster, true, d, cfg, a.alive);
    poster.onclick = replay;
  }

  const form = document.getElementById('apaste') as HTMLFormElement;
  const err = document.getElementById('aerr')!;
  const inp = form.elements.namedItem('l') as HTMLInputElement;
  const add = async (raw: string) => {
    err.textContent = '';
    const { codes, short } = codesIn(raw);
    // the links X shows are its own short ones: our server looks up where they lead
    if (short.length) err.textContent = 'Opening the links';
    for (let i = 0; i < short.length; i += 4) codes.push(...(await Promise.all(short.slice(i, i + 4).map(follow))).filter((x): x is string => !!x));
    if (!a.alive()) return;
    const got = codes.map(addFoe).filter((x) => !!x);
    if (!got.length) return void (err.textContent = raw.trim() ? 'There is no challenge in that: the link has /c/ and a long code in it' : 'Paste a link first');
    err.textContent = '';
    inp.value = '';
    table(a, me);
  };
  form.onsubmit = (e) => (e.preventDefault(), void add(inp.value));
  // a paste of links needs no button
  inp.onpaste = (e) => {
    const t = e.clipboardData?.getData('text') ?? '';
    if (!codesIn(t).codes.length && !codesIn(t).short.length) return;
    e.preventDefault();
    void add(t);
  };
  table(a, me);
}

const follow = (url: string): Promise<string | null> =>
  fetch('/api/link?u=' + encodeURIComponent(url))
    .then((r) => (r.ok ? (r.json() as Promise<{ code?: string }>) : null))
    .then((j) => j?.code ?? null)
    .catch(() => null);

// The example, with made-up numbers: a small account that takes a big one.
export const exampleDuel = (cfg: SiteConfig): Duel => {
  const a: Fighter = { year: cfg.year, user: { handle: 'you', name: 'You' }, posts: 2140, views: 1_400_000, likes: 38_400, avgLikes: 18, top: [{ likes: 2_900 }], streak: 131, activeDays: 322 };
  const b: Fighter = { year: cfg.year, user: { handle: 'big_account', name: 'Big account' }, posts: 612, views: 64_000_000, likes: 1_100_000, avgLikes: 1797, top: [{ likes: 58_000 }], streak: 24, activeDays: 198 };
  return { a, b, res: battle(a, b), pa: makePortrait(null, 'Y'), pb: makePortrait(null, 'B'), demo: true };
};

// Everyone in one table, best first, with how each did against the visitor.
function table(a: Arena, me: Me | null) {
  const box = document.getElementById('alist');
  if (!box) return;
  const list = foes().filter((x) => !me || !same(x.ch.h, me.recap.user.handle));
  if (!list.length) {
    box.innerHTML = `<p class="aempty">${me ? 'Nobody yet. Send your link out, and when someone answers with theirs, open it or paste it above.' : 'Nobody yet. Links people send you go in the box above, and two are enough for a table.'}</p>`;
    return;
  }
  const all: Fighter[] = [...(me ? [me.recap] : []), ...list.map((x) => fighterOf(x.ch))];
  const order = cup(all);
  const theirs = (i: number) => list[i - (me ? 1 : 0)];
  const pic = (i: number): Portrait => (me && !i ? me.pic : faceOf(theirs(i).ch).pic);
  box.innerHTML = `<ol class="atable">${order
    .map((p, n) => {
      const mine = !!me && !p.i;
      const f = p.f.user.handle;
      const vs = me && !mine ? battle(me.recap, p.f) : null;
      const say = mine ? 'you' : !vs ? '' : vs.win === 'tie' ? `a draw, ${vs.a}:${vs.b}` : `${vs.win === 'a' ? 'you won' : 'you lost'} ${vs.a}:${vs.b}`;
      return `<li${mine ? ' class="me"' : ''}>
        <i>${n + 1}</i><span class="aface" data-i="${p.i}"></span>
        <b>@${h(f)}</b><span class="avs">${say}</span>
        <span class="awon">${order.length > 1 ? `won ${p.won} of ${order.length - 1}` : ''}</span>
        ${mine ? '<span></span>' : `<span class="aact">${me ? `<a class="btn flat" href="/c/${theirs(p.i).code}" data-nav>Battle</a>` : ''}<button class="ax" data-x="${h(f)}" aria-label="Take @${h(f)} off the table">&times;</button></span>`}
      </li>`;
    })
    .join('')}</ol>
    ${
      order.length > 2
        ? '<div class="acup"><button class="btn red" id="acup">Make a picture of the table</button></div>'
        : `<p class="aempty">${order.length > 1 ? 'One more and the table turns into a picture you can post' : 'One more link and there is a table'}</p>`
    }`;
  box.querySelectorAll<HTMLElement>('.aface').forEach((s) => {
    const i = Number(s.dataset.i);
    const cv = document.createElement('canvas');
    cv.width = cv.height = 96;
    const put = () => cv.getContext('2d')!.drawImage(pic(i)(), 0, 0, 96, 96);
    put();
    s.append(cv);
    if (!me || i) void faceOf(theirs(i).ch).here.then((ok) => ok && put());
  });
  box.querySelectorAll<HTMLElement>('[data-x]').forEach((b) => (b.onclick = () => (dropFoe(b.dataset.x!), table(a, me))));
  const go = document.getElementById('acup');
  if (go) go.onclick = () => cupSheet(order.map((p) => ({ ...p, pic: pic(p.i), mine: !!me && !p.i })), me, a.cfg);
}

function cupSheet(list: Entry[], me: Me | null, cfg: SiteConfig) {
  const year = list[0].f.year;
  const title = me ? cupName(me.recap.user.handle) : `The ${year} cup`;
  const top = list.slice(0, 3).map((p, i) => `${i + 1}. @${p.f.user.handle}`).join('\n');
  shareSheet({
    title: 'The table',
    name: 'postmortem-cup',
    text: `${title}: ${list.length} years on X, everyone against everyone\n\n${top}\n\nGet in with yours via @${cfg.promo}`,
    url: me ? linkOf(challengeCode(me.recap)) : location.origin + '/battle',
    orient: true,
    render: (_k, wide) => paint(wide, (c) => drawCup(c, wide, title, list, cfg)),
  });
}

// ---------- one battle ----------
// Plays a battle on a canvas put into `box`, and goes on with the snow when it is over. Returns a replay.
// `over` is told when the last round has been counted, so that nothing beside the picture gives it away.
export function play(box: HTMLElement, wide: boolean, d: Duel, cfg: SiteConfig, alive: () => boolean, over?: () => void): () => void {
  const s = sizeOf(wide);
  const cv = document.createElement('canvas');
  cv.width = s.w;
  cv.height = s.h;
  const c = cv.getContext('2d')!;
  box.replaceChildren(cv);
  let t0 = 0;
  let here = false; // the things on it are loaded and it is in sight
  const now = () => performance.now() / 1000;
  const draw = (t: number, live: boolean) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    drawBattle(c, wide, d, cfg, live ? { t, live, snow: now() } : { t });
  };
  draw(FINAL, false); // asks for everything on it
  c.clearRect(0, 0, s.w, s.h);
  draw(0, true);
  let seen = false;
  const io = new IntersectionObserver((es) => (seen = es.some((e) => e.isIntersecting)), { threshold: 0.2 });
  io.observe(cv);
  void artReady().then(() => {
    if (still.matches) return (draw(FINAL, false), over?.());
    const loop = () => {
      if (!alive() || !cv.isConnected) return io.disconnect();
      if (seen && !here) ((here = true), (t0 = now()));
      if (seen && !document.querySelector('.sheet')) draw(now() - t0, true);
      if (over && here && d.res && roundAt(d.res, now() - t0) > d.res.rounds.length) (over(), (over = undefined));
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  return () => {
    t0 = now();
    if (still.matches) draw(FINAL, false);
  };
}

export interface Fight {
  duel: Duel & { b: Fighter };
  url: string;
  text: string;
  head: string;
  links: string; // more buttons
}
export function fightPage(f: Fight, a: Arena) {
  const { cfg } = a;
  const d = f.duel;
  const res = d.res!;
  const app = document.getElementById('app')!;
  app.innerHTML = `<main class="battle">
      <header class="top"><a class="logo" href="/" data-nav>postmortem</a><nav><a class="tlink" href="/battle" data-nav>All battles</a></nav></header>
      <div class="bwrap"><button class="bposter" id="bposter" aria-label="Play it again"></button>
        <div class="bside wait">
          <h1>${h(f.head)}</h1>
          <p class="lede">${h(res.line)}</p>
          <button class="btn red" id="bshare">Share the result</button>
          ${f.links}
        </div></div>
    </main>`;
  window.scrollTo(0, 0);
  const box = document.getElementById('bposter')!;
  const side = app.querySelector('.bside')!;
  const tell = () => side.classList.remove('wait');
  box.onclick = play(box, false, d, cfg, a.alive, tell);
  setTimeout(tell, 18_000); // whatever happens to the picture, the result is there to read
  const total = duelLength(res);
  document.getElementById('bshare')!.onclick = () =>
    shareSheet({
      title: 'Share the result',
      name: `postmortem-${d.a.user.handle}-vs-${d.b.user.handle}`,
      text: f.text,
      url: f.url,
      orient: true,
      render: (_k, wide) => paint(wide, (c) => drawBattle(c, wide, d, cfg)),
      seconds: Math.round(total),
      video: (onP, wide) => {
        // (the music is its opening bars, which have no tune: the bells of the rounds make one)
        return film({ ...sizeOf(wide), total, from: 1, bars: DUEL_BARS, chimes: roundBells(res), draw: (c, t) => drawBattle(c, wide, d, cfg, { t, live: true, snow: t }) }, onP);
      },
    });
}

// The visitor against whoever sent the link.
export async function challengeResult(code: string, me: Me, a: Arena) {
  const ch = addFoe(code);
  if (!ch) return a.nav('/battle');
  const face = faceOf(ch);
  await Promise.all([loadFonts(), soon(face.here)]);
  if (!a.alive()) return;
  const r = me.recap;
  const them = fighterOf(ch);
  const at = '@' + ch.h;
  const res = battle(r, them);
  const less = res.win === 'a' && r.views > 0 && them.views / r.views >= 3 ? ` with ${Math.round(them.views / r.views)} times fewer views` : '';
  const text =
    res.win === 'a' ? `I beat ${at} ${res.a}:${res.b}${less} on our ${r.year} on X`
    : res.win === 'b' ? `${at} beat me ${res.b}:${res.a} on our ${r.year} on X, rematch next year`
    : `${at} and I drew ${res.a}:${res.b} on our ${r.year} on X`;
  document.title = `You vs ${at} · Postmortem`;
  // an address copied from here challenges whoever gets it
  history.replaceState(null, '', '/c/' + challengeCode(r));
  fightPage(
    {
      duel: { a: r, b: them, res, pa: me.pic, pb: face.pic },
      url: linkOf(challengeCode(r)),
      text: `${text}\n\nWho is next? via @${a.cfg.promo}`,
      head: res.win === 'a' ? 'You win' : res.win === 'b' ? `${at} wins` : 'A draw',
      links: `<button class="btn" id="bnext">Challenge someone else</button>${foes().length > 1 ? `<a class="btn" href="/battle" data-nav>See the table of ${foes().length + 1}</a>` : ''}<a class="btn ghost" href="/me" data-nav>Open my report</a>`,
    },
    a,
  );
  document.getElementById('bnext')!.onclick = () => challengeSheet(me, a.cfg);
}

// The picture on the front page of a challenge link: the sender's numbers and an empty place. On a slow line
// it is handed over plain and drawn again when the things on it are here.
export async function dareCanvas(ch: Challenge, cfg: SiteConfig): Promise<HTMLCanvasElement> {
  const face = faceOf(ch);
  const draw = (c: CanvasRenderingContext2D) => drawBattle(c, false, openDuel(fighterOf(ch), face.pic), cfg);
  const cv = paint(false, draw);
  await soon(Promise.all([artSoFar(), face.here]).then(() => draw(cv.getContext('2d')!)), 3000);
  return cv;
}
