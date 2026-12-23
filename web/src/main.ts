import '@fontsource-variable/inter-tight/wght.css';
import './style.css';
import type { Dataset, DayStat, Fighter, Recap, SiteConfig, Tweet } from '../../shared/types.ts';
import { analyticsKind, daysOfYear, mergeDays, parseAnalytics, parsePosts, peakDay } from '../../shared/analytics.ts';
import { type Challenge, challengeCode, fighterOf, readChallenge } from '../../shared/challenge.ts';
import { buildRecap, clockLabel, dayToDate, headline, num, readCount } from '../../shared/stats.ts';
import { battle } from '../../shared/fun.ts';
import { demoDataset } from '../../shared/demo.ts';
import { type ArchiveParts, parseYtd, readArchive, yearOf } from '../../shared/archive.ts';
import { addRun, datasetFromPage, isPagePayload } from '../../shared/xpage.ts';
import { facesToFind } from '../../shared/faces.ts';
import { TOOLS } from '../../shared/tools.ts';
import { googleCalendarUrl, remindAt } from '../../shared/remind.ts';
import { type Saved, clearMine, loadAll, loadFaces, loadMine, mineHandle, saveAll, saveFaces, saveMine } from './store.ts';
import collectorSrc from './collector.js?raw';
import { zipBlob, zipEntries, zipText } from './zip.ts';
import { buildCards } from './cards.ts';
import { FINAL, H, W, loadFonts, loadImage, makePortrait } from './kit.ts';
import { FINALES, type FinaleKind, drawBattle, drawFinale, sizeOf } from './finale.ts';
import { Player } from './player.ts';
import { picOf } from './faces.ts';
import { codeButton, codeLink, footHtml, repoOf } from './frame.ts';
import { copyPicture, copyText, saveFile, savePicture } from './out.ts';
import { toolsPage } from './tools.ts';
import { makerHtml } from './maker.ts';
import { guideCards, guideHtml, guideSheet, mountGuides } from './guides.ts';
import { WINTER, capPage, driftSvg, iciclesSvg, lightsEl, snowHeading, snowfall } from './snow.ts';

const app = document.getElementById('app')!;
const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
let cfg: SiteConfig = { year: new Date().getFullYear(), promo: 'kepochnik', host: '', demo: true, xLogin: false, wallets: [] };
let player: Player | null = null;
let token = 0; // cancels a load when the visitor navigates away

const h = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const clean = (s: string) => s.trim().replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
const siteUrl = (path = '') => location.origin + path;

const TITLE = 'Postmortem: your year on X, examined';
function nav(path: string) {
  history.pushState(null, '', path);
  document.title = TITLE;
  void route();
}
window.addEventListener('popstate', () => {
  document.title = TITLE;
  void route();
});

async function route() {
  token++;
  player?.stop();
  player = null;
  document.querySelector('.sheet')?.remove();
  const parts = location.pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p).replace(/^@/, ''));
  const q = new URLSearchParams(location.search);
  if (q.get('collect')) return collectPage();
  if (parts.length === 1 && parts[0] === 'me') return minePage();
  if (parts[0] === 'me' && /^20\d\d$/.test(parts[1] ?? '')) return yearPage(Number(parts[1]));
  if (parts[0] === 'tools') {
    const my = token;
    return toolsPage(parts[1], { cfg, nav, sheet, files: (fs, back) => void ownFiles(fs, back), privacy: privacySheet, alive: () => my === token });
  }
  if (parts[0] === 'c' && parts.length === 2) return challengePage(parts[1]);
  const dbg = q.get('sheet');
  if (dbg && HANDLE.test(dbg)) return sheetPage(dbg);
  if (q.get('guide')) return guideSheet(app, q, guideSite());
  if (parts[0] === 'vs' && HANDLE.test(parts[1] ?? '') && HANDLE.test(parts[2] ?? '')) return battlePage(parts[1], parts[2]);
  if (parts.length === 1 && HANDLE.test(parts[0])) return recapPage(parts[0]);
  landing();
}

// ---------- data ----------
type Loaded = { recap: Recap; avatar: HTMLImageElement | null };

const LINES = [
  'Opening the file',
  'Reading your posts',
  'Counting replies and likes',
  'Checking the hours you post at',
  'Finding the people you talk to',
  'Drawing the cards',
];

async function load(handle: string, my: number, onProgress: (got: number, queued: boolean) => void): Promise<Loaded> {
  const tz = -new Date().getTimezoneOffset();
  for (;;) {
    const res = await fetch(`/api/recap/${encodeURIComponent(handle)}?tz=${tz}`);
    const j = await res.json().catch(() => ({ status: 'error', message: 'The server sent back something we could not read' }));
    if (my !== token) throw new Error('cancelled');
    if (j.status === 'ready') {
      const recap = j.recap as Recap;
      const avatar = recap.user.avatar ? await loadImage(`/api/avatar/${recap.user.handle.toLowerCase()}`) : null;
      return { recap, avatar };
    }
    if (j.status === 'error') throw new Error(j.message || 'Something went wrong');
    onProgress(j.got || 0, !!j.queued);
    await new Promise((r) => setTimeout(r, 1100));
  }
}

function loadingScreen(title: string) {
  app.innerHTML = `<main class="loading">
    <a class="logo" href="/" data-nav>postmortem</a>
    <div class="lbox">
      <p class="kicker">Reading ${h(title)}</p>
      <div class="lnum" id="lnum">0</div>
      <p class="lsub">posts read</p>
      <p class="lline" id="lline">${LINES[0]}…</p>
    </div>
    <p class="lnote">A busy account takes a minute or two, so keep this tab open</p>
  </main>`;
  const numEl = document.getElementById('lnum')!;
  const lineEl = document.getElementById('lline')!;
  let shown = 0;
  let target = 0;
  let n = 0;
  const tick = setInterval(() => {
    shown += Math.ceil((target - shown) / 6);
    numEl.textContent = shown.toLocaleString('en-US');
  }, 60);
  const rot = setInterval(() => (lineEl.textContent = LINES[++n % LINES.length] + '…'), 2600);
  return {
    set(got: number, queued: boolean) {
      target = Math.max(target, got);
      if (queued) lineEl.textContent = 'Waiting for a free slot…';
    },
    done() {
      clearInterval(tick);
      clearInterval(rot);
    },
  };
}

function errorScreen(message: string) {
  app.innerHTML = `<main class="loading err">
    <a class="logo" href="/" data-nav>postmortem</a>
    <div class="lbox">
      <p class="kicker">That did not work</p>
      <h1>${h(message)}</h1>
      <a class="btn red" href="/" data-nav>Back to the start</a>
    </div>
  </main>`;
}

// ---------- recap ----------
async function recapPage(handle: string) {
  const my = token;
  const ui = loadingScreen('@' + handle);
  try {
    await loadFonts();
    const { recap, avatar } = await load(handle, my, (g, q) => ui.set(g, q));
    ui.done();
    if (my !== token) return;
    openRecap(recap, avatar, siteUrl('/' + recap.user.handle));
  } catch (e) {
    ui.done();
    if ((e as Error).message !== 'cancelled') errorScreen((e as Error).message);
  }
}

// The funniest true thing about the year, for the post text: a line of its own, like the others.
function hookLine(r: Recap): string {
  if (r.recent) {
    // from X Analytics files the posts are only the last weeks', so the line comes from the days
    const peak = peakDay(r.dayViews);
    const share = peak && r.views ? Math.round((peak.views / r.views) * 100) : 0;
    return peak && share >= 3 ? `\n${dayToDate(r.year, peak.day)} alone brought ${share}% of my views` : '';
  }
  if (r.posts >= 30 && r.zeroLikes / r.posts >= 0.25) return `\n${num(r.zeroLikes)} posts with zero likes`;
  if ((r.burst?.count ?? 0) >= 20) return `\n${r.burst!.count} posts in a single hour`;
  if (r.posts >= 30 && r.latestAt < 300) return `\nStill posting at ${clockLabel(r.latestAt)}`;
  return '';
}

// onReach: offered on your own report when its posts came without views; at: true opens on the last
// card, a card's id on that card
function openRecap(recap: Recap, avatar: HTMLImageElement | null, url: string, own = false, onReach?: () => void, at: boolean | string = false) {
  {
    player?.stop();
    player = null;
    const title = recap.ai?.nickname || recap.archetype.name;
    const [hl, hv] = headline(recap);
    const postText = `My ${recap.year} on X: ${num(recap.posts)} posts, ${hv} ${hl.toLowerCase()}${hookLine(recap)}\nDiagnosis: ${title}\n\nGet yours via @${cfg.promo}`;
    const circleText = `My inner circle on X in ${recap.year}:\n${recap.people.slice(0, 5).map((p) => '@' + p.handle).join(' ')}\n\nFind yours via @${cfg.promo}`;
    const textFor = (kind: string) => (kind === 'circle' ? circleText : postText);
    const kinds = FINALES.filter((f) => f.kind !== 'circle' || recap.people.length >= 4);
    const pending = pendingChallenge();
    const report = (start?: string, wide?: boolean) =>
      shareSheet({
        title: start === 'circle' ? 'Tag your circle' : 'Share your report',
        name: `postmortem-${recap.user.handle}`,
        text: postText,
        textFor,
        start,
        wide,
        url,
        kinds,
        video: (onP) => player!.record(onP),
        render: (kind, wide) => {
          const s = sizeOf(wide);
          const cv = document.createElement('canvas');
          cv.width = s.w;
          cv.height = s.h;
          drawFinale(cv.getContext('2d')!, kind as FinaleKind, wide, recap, cfg, player!.portrait, player!.who);
          return cv;
        },
      });
    player = new Player(recap, cfg, avatar, {
      onClose: () => nav(recap.past ? '/tools/years' : '/'),
      onShareCard: (render, name) => shareSheet({ title: 'Share this card', name, text: /-circle$/.test(name) ? circleText : postText, url, render: () => render() }),
      onShareReport: (start, wide) => report(start, wide),
      onShareCircle: () => report('circle'),
      onChallenge: recap.past ? undefined : () => challengeSheet(recap),
      vs: own && pending && pending.h.toLowerCase() !== recap.user.handle.toLowerCase() ? { handle: pending.h, go: () => void challengeResult(pending, recap, player!.portrait) } : undefined,
      onBattle: () => battlePrompt(recap.user.handle),
      onSupport: () => supportSheet(),
      onReach,
    });
    app.innerHTML = '';
    app.append(player.root);
    const p = player;
    const i = typeof at === 'string' ? Array.from({ length: p.count }, (_, n) => p.cardId(n)).indexOf(at) : -1;
    p.start(i >= 0 ? i : at ? p.count - 1 : 0);
  }
}

// A made-up year of X Analytics days for the contact sheet: quiet weeks and a few big days.
function demoDays(year: number): DayStat[] {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out: DayStat[] = [];
  const end = Math.min(Date.UTC(year, 11, 31), Date.now());
  for (let t = Date.UTC(year, 0, 1); t <= end; t += 86_400_000) {
    const views = Math.round(6000 + rnd() * 24000 + (rnd() < 0.03 ? rnd() * 320000 : 0));
    const n = (m: number) => Math.round(rnd() * m);
    out.push({ date: new Date(t).toISOString().slice(0, 10), views, likes: Math.round(views / 120), engagements: Math.round(views / 50), bookmarks: n(30), shares: n(5), follows: n(20), unfollows: n(12), replies: n(80), reposts: n(40), visits: n(90), posts: n(3), videoViews: n(900), mediaViews: n(2000) });
  }
  return out;
}

// Contact sheet of every card and share picture, for checking layouts: /?sheet=handle&only=3
async function sheetPage(handle: string) {
  const my = token;
  await loadFonts();
  const q = new URLSearchParams(location.search);
  // &demo=1: a made-up full year drawn right here, for layouts the stored reports do not cover;
  // &arch=1 with it strips what the X archive does not keep (views, replies, bookmarks),
  // &reach=12.4M adds a total as if typed in from X Analytics and &an=1 a made-up file from it;
  // &ao=1 makes the report as if from X Analytics files alone (the overview and the posts of the last
  // weeks, cut the way X cuts them), &ao=2 from the overview alone
  const fake = () => {
    const d = demoDataset(handle, cfg.year);
    if (q.get('arch')) d.tweets = d.tweets.map((t) => ({ ...t, views: 0, replies: 0, bookmarks: 0 }));
    if (q.get('reach')) d.reach = readCount(q.get('reach')!);
    if (q.get('an')) d.analytics = demoDays(cfg.year);
    if (q.get('ao')) {
      const from = Date.now() - 66 * 86_400_000;
      d.source = 'analytics';
      d.analytics = demoDays(cfg.year);
      d.tweets = q.get('ao') === '2' ? [] : d.tweets.filter((t) => t.t >= from).map((t) => ({ ...t, kind: 'post' as const, to: undefined, quotes: 0, text: t.text.replace(/^(@\w+\s+)+/, '') }));
      d.user = { ...d.user, followers: 0, following: 0, verified: false };
      d.partial = false;
    }
    return d;
  };
  // &mine=1: the report saved in this browser, as /me opens it
  const mine = q.get('mine') ? await loadMine() : null;
  const tz = -new Date().getTimezoneOffset();
  const { recap, avatar } = mine
    ? { recap: buildRecap(mine.data, tz, null), avatar: mine.face ? await loadImage(URL.createObjectURL(mine.face)) : null }
    : q.get('demo')
      ? { recap: buildRecap(fake(), tz), avatar: null }
      : await load(handle, my, () => {});
  const p = new Player(recap, cfg, avatar, { onClose() {}, onShareCard() {}, onShareReport() {}, onShareCircle() {}, onChallenge() {}, onBattle() {}, onSupport() {} });
  await p.facesReady;
  const only = q.get('only');
  app.innerHTML = '<main id="sheet" style="display:flex;flex-wrap:wrap;gap:8px;padding:8px;background:#555"></main>';
  const box = document.getElementById('sheet')!;
  const add = (cv: HTMLCanvasElement, hgt: number) => {
    cv.style.height = hgt + 'px';
    cv.style.width = 'auto';
    box.append(cv);
  };
  const hgt = Number(q.get('h')) || (only ? 590 : 290);
  if (q.get('fin')) {
    for (const f of FINALES)
      for (const wide of [true, false]) {
        const s = sizeOf(wide);
        const cv = document.createElement('canvas');
        cv.width = s.w;
        cv.height = s.h;
        drawFinale(cv.getContext('2d')!, f.kind, wide, recap, cfg, p.portrait, p.who);
        if (!only || only === f.kind + (wide ? 'w' : 't')) add(cv, wide ? hgt * 0.6 : hgt);
      }
    return;
  }
  for (let i = 0; i < p.count; i++) if (!only || only.split(',').some((s) => s === String(i) || s === p.cardId(i))) add(p.exportCard(i), hgt);
}

// ---------- battle ----------
async function battlePage(ha: string, hb: string) {
  const my = token;
  const ui = loadingScreen(`@${ha} vs @${hb}`);
  try {
    await loadFonts();
    let ga = 0;
    let gb = 0;
    const [a, b] = await Promise.all([
      load(ha, my, (g, q) => ui.set((ga = g) + gb, q)),
      load(hb, my, (g, q) => ui.set(ga + (gb = g), q)),
    ]);
    ui.done();
    if (my !== token) return;
    const res = battle(a.recap, b.recap);
    const win = res.a === res.b ? null : res.a > res.b ? a.recap : b.recap;
    const postText = win
      ? `@${a.recap.user.handle} vs @${b.recap.user.handle} ended ${res.a}:${res.b} and @${win.user.handle} takes ${a.recap.year}\n\nPick your own fight via @${cfg.promo}`
      : `@${a.recap.user.handle} vs @${b.recap.user.handle} ended in a ${res.a}:${res.b} draw\n\nPick your own fight via @${cfg.promo}`;
    showBattle(a.recap, b.recap, makePortrait(a.avatar, a.recap.user.name[0] || 'A'), makePortrait(b.avatar, b.recap.user.name[0] || 'B'), {
      url: siteUrl(`/vs/${a.recap.user.handle}/${b.recap.user.handle}`),
      text: postText,
      kicker: `Battle · ${a.recap.year}`,
      links: `<a class="btn" href="/${h(a.recap.user.handle)}" data-nav>Open @${h(a.recap.user.handle)}</a>
          <a class="btn" href="/${h(b.recap.user.handle)}" data-nav>Open @${h(b.recap.user.handle)}</a>
          <button class="btn ghost" id="bagain">Another fight</button>`,
    });
    document.getElementById('bagain')!.onclick = () => battlePrompt('');
  } catch (e) {
    ui.done();
    if ((e as Error).message !== 'cancelled') errorScreen((e as Error).message);
  }
}

function showBattle(a: Fighter, b: Fighter, pa: () => HTMLCanvasElement, pb: () => HTMLCanvasElement, o: { url: string; text: string; kicker: string; links: string }) {
  const res = battle(a, b);
  const render = (wide: boolean) => {
    const s = sizeOf(wide);
    const cv = document.createElement('canvas');
    cv.width = s.w;
    cv.height = s.h;
    drawBattle(cv.getContext('2d')!, wide, a, b, res, cfg, pa, pb);
    return cv;
  };
  const win = res.a === res.b ? null : res.a > res.b ? a : b;
  app.innerHTML = `<main class="battle">
      <header class="top"><a class="logo" href="/" data-nav>postmortem</a><a class="tlink" href="/" data-nav>Home</a></header>
      <div class="bwrap"><div class="bposter" id="bposter"></div>
        <div class="bside">
          <p class="kicker">${h(o.kicker)}</p>
          <h1>${win ? `@${h(win.user.handle)} wins` : 'A draw'}</h1>
          <p class="bscore">${res.a} : ${res.b}</p>
          <button class="btn red" id="bshare">Share the result</button>
          ${o.links}
        </div></div>
    </main>`;
  const tall = render(false);
  tall.className = 'bcanvas';
  document.getElementById('bposter')!.append(tall);
  document.getElementById('bshare')!.onclick = () =>
    shareSheet({ title: 'Share the result', name: `postmortem-${a.user.handle}-vs-${b.user.handle}`, text: o.text, url: o.url, render: (_k, wide) => render(wide), orient: true });
}

// ---------- challenges: a friend's numbers arrive in the link ----------
const PENDING = 'pm-vs';
const pendingChallenge = (): Challenge | null => readChallenge(localStorage.getItem(PENDING) ?? '');

async function challengePage(code: string) {
  const ch = readChallenge(code);
  if (!ch) {
    history.replaceState(null, '', '/');
    return landing();
  }
  if (ch.h.toLowerCase() === mineHandle()?.toLowerCase()) {
    history.replaceState(null, '', '/'); // your own link
    return landing();
  }
  localStorage.setItem(PENDING, code);
  const my = token;
  const s = await loadMine();
  if (my !== token) return;
  // Already have a report of your own: straight to the result.
  if (s && s.data.user.handle.toLowerCase() !== ch.h.toLowerCase()) {
    const recap = buildRecap(s.data, -new Date().getTimezoneOffset(), null);
    const avatar = s.face ? await loadImage(URL.createObjectURL(s.face)) : null;
    return void (await challengeResult(ch, recap, makePortrait(avatar, recap.user.name[0] || 'Y')));
  }
  landing(ch);
}

async function challengeResult(ch: Challenge, me: Recap, mine: () => HTMLCanvasElement) {
  await loadFonts();
  const img = ch.i ? await loadImage(ch.i, true) : null;
  const res = battle(me, fighterOf(ch));
  const them = '@' + ch.h;
  const text =
    res.a > res.b
      ? `I took ${them}'s challenge and won ${res.a}:${res.b}\n\nYour turn via @${cfg.promo}`
      : res.b > res.a
        ? `${them} beat me ${res.b}:${res.a} on our ${me.year} on X, rematch next year\n\nYour turn via @${cfg.promo}`
        : `${them} and I drew ${res.a}:${res.b} on our ${me.year} on X\n\nYour turn via @${cfg.promo}`;
  history.replaceState(null, '', '/c/' + challengeCode(me));
  showBattle(me, fighterOf(ch), mine, makePortrait(img, ch.n[0] || ch.h[0]), {
    url: siteUrl('/c/' + challengeCode(me)),
    text,
    kicker: `Challenge from ${them}`,
    links: `<a class="btn" href="/me" data-nav>Open my report</a>`,
  });
}

function challengeSheet(r: Recap) {
  const url = siteUrl('/c/' + challengeCode(r));
  const text = `Think your ${r.year} on X was wilder than mine? Make yours and see who wins\n\nvia @${cfg.promo}`;
  const s = sheet(
    'Challenge a friend',
    `<p class="stext">Send this link to a friend, and once they make their own report the site scores the two of you over seven rounds</p>
     <div class="clink"><input readonly id="clink" value="${h(url)}" /></div>
     <div class="sact">
       <button class="btn red" id="ccopy">Copy link</button>
       <a class="btn" id="cpost" target="_blank" rel="noopener" href="https://x.com/intent/post?${h(new URLSearchParams({ text, url }).toString())}">Post on X</a>
     </div>
     <p class="snote" id="cnote">The link carries your name, picture and headline numbers but none of your posts</p>`,
  );
  (s.querySelector('#ccopy') as HTMLElement).onclick = async () => {
    await copyText(url);
    s.querySelector('#cnote')!.textContent = 'Copied, now send it to someone who thinks they post more than you';
  };
}

function battlePrompt(mine: string) {
  const s = sheet(
    'Battle',
    `<form class="bform" id="bf">
       <label>@<input name="a" value="${h(mine)}" placeholder="you" maxlength="15" autocapitalize="off" autocomplete="off" spellcheck="false" /></label>
       <span class="vs">vs</span>
       <label>@<input name="b" placeholder="them" maxlength="15" autocapitalize="off" autocomplete="off" spellcheck="false" /></label>
       <button class="btn red">Fight</button>
       <p class="ferr" id="bferr"></p>
     </form>`,
  );
  const f = s.querySelector('#bf') as HTMLFormElement;
  (f.elements.namedItem(mine ? 'b' : 'a') as HTMLInputElement).focus();
  f.onsubmit = (e) => {
    e.preventDefault();
    submitBattle(f, s.querySelector('#bferr')!);
  };
}

function submitBattle(f: HTMLFormElement, err: Element) {
  const a = clean((f.elements.namedItem('a') as HTMLInputElement).value);
  const b = clean((f.elements.namedItem('b') as HTMLInputElement).value);
  if (!HANDLE.test(a) || !HANDLE.test(b)) return void (err.textContent = 'Use two handles made of letters, digits and underscores');
  if (a.toLowerCase() === b.toLowerCase()) return void (err.textContent = 'Pick someone other than yourself');
  nav(`/vs/${a}/${b}`);
}

// ---------- your own posts: an X archive or the collector bookmark. Read in this browser only ----------
// back: the page to go to with them, when it is not the report.
async function finishOwn(my: number, ui: ReturnType<typeof loadingScreen>, data: Dataset, face: Blob | null, back = '') {
  // from X Analytics files alone the year is in the days, with the posts counted but not listed
  const days = data.source === 'analytics' ? daysOfYear(data.analytics, data.year) : null;
  if (days ? !days.length : !data.tweets.length) throw new Error(`There are no posts from ${cfg.year} in there`);
  ui.set(days ? days.reduce((a, d) => a + d.posts, 0) : data.tweets.length, false);
  if (!face && data.user.avatar) face = await fetch('/api/img?u=' + encodeURIComponent(data.user.avatar)).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
  await saveMine({ data, face });
  await new Promise((r) => setTimeout(r, 900));
  ui.done();
  if (my !== token) return;
  if (back) return goBack(back);
  history.replaceState(null, '', '/me');
  await showMine({ data, face });
}
function goBack(path: string) {
  history.replaceState(null, '', path);
  void route();
}

async function showMine(s: Saved, at: boolean | string = false) {
  const recap = buildRecap(s.data, -new Date().getTimezoneOffset(), null);
  const avatar = s.face ? await loadImage(URL.createObjectURL(s.face)) : null;
  const noViews = !s.data.demo && s.data.source !== 'analytics' && !s.data.tweets.some((t) => t.views > 0);
  openRecap(recap, avatar, siteUrl('/c/' + challengeCode(recap)), true, noViews ? () => reachSheet(s) : undefined, at);
  if (player) void fillFaces(s.data, recap, player);
}

// The X archive keeps no views, but X Analytics has them: its file goes into the report day by day,
// or without it the yearly total typed in here, and either goes on the pictures.
function reachSheet(s: Saved) {
  const file = daysOfYear(s.data.analytics, s.data.year);
  const had = file.length ? 0 : s.data.reach;
  const added = file.length
    ? `Added: ${num(file.reduce((a, d) => a + d.views, 0))} views from ${fmtDay(file[0].date)} to ${fmtDay(file[file.length - 1].date)}`
    : 'or drag it here, it is called account_overview_analytics.csv';
  const box = sheet(
    'Add your views',
    `<p class="stext">X leaves views out of the archive, so the report can't count them. X Analytics has them day by day if you have Premium: open it, pick 1Y, export the data and put the file here</p>
     <a class="btn" target="_blank" rel="noopener" href="https://x.com/i/account_analytics">Open X Analytics</a>
     <label class="drop sdrop" id="sdrop"><input type="file" id="sfile" accept=".csv,text/csv" hidden /><span class="btn red">Choose the file</span><i>${h(added)}</i></label>
     <p class="stext">You can also type the yearly total from X Analytics, the number under Impressions</p>
     <form class="rform" id="rf">
       <input id="rin" inputmode="decimal" autocomplete="off" spellcheck="false" placeholder="12.4M or 12,400,000" value="${had ? h(had.toLocaleString('en-US')) : ''}" />
       <button class="btn">Save</button>
     </form>
     <p class="snote" id="rnote">${file.length || had ? 'Clear the box and save to take the views off your report' : 'They go on your pictures with a note that they came from X Analytics'}</p>`,
  );
  const note = box.querySelector('#rnote')!;
  // into the report as it is now: pictures of people may have been saved into it meanwhile
  const save = async (change: (d: Dataset) => void, at: boolean | string) => {
    const now = await loadMine();
    const into = now && now.data.fetchedAt === s.data.fetchedAt && now.data.user.handle === s.data.user.handle ? now : s;
    change(into.data);
    await saveMine(into);
    box.remove();
    await showMine(into, at);
  };
  const useFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const days = parseAnalytics(await f.text());
      if (!daysOfYear(days, s.data.year).length) throw new Error(`That file has no days of ${s.data.year}: in X Analytics pick 1Y and export it again`);
      await save((d) => {
        d.analytics = mergeDays(d.analytics, days);
        delete d.reach;
      }, 'audience');
    } catch (e) {
      note.textContent = (e as Error).message;
    }
  };
  const pick = box.querySelector('#sfile') as HTMLInputElement;
  pick.onchange = () => void useFile(pick.files?.[0]);
  const drop = box.querySelector('#sdrop') as HTMLElement;
  drop.ondragover = (e) => (e.preventDefault(), drop.classList.add('over'));
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    void useFile(e.dataTransfer?.files[0]);
  };
  const f = box.querySelector('#rf') as HTMLFormElement;
  const inp = box.querySelector('#rin') as HTMLInputElement;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const raw = inp.value.trim();
    const n = raw ? readCount(raw) : 0;
    if (raw && !n) return void (note.textContent = 'Type it as a number, like 12.4M or 12,400,000');
    // a typed total takes the place of a file, and an empty box takes both off
    await save((d) => {
      delete d.analytics;
      if (n) d.reach = n;
      else delete d.reach;
    }, true);
  };
}

const fmtDay = (iso: string) => {
  const d = new Date(iso + 'T00:00:00Z');
  return `${d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })} ${d.getUTCDate()}`;
};

// People in the circle with no picture get one from unavatar.io, three at a time (X's embed service,
// which /api/face asks, has refused since December 2026; see shared/faces.ts). What was found, and who
// has no picture to find, is saved with the report, so it happens once.
async function fillFaces(data: Dataset, recap: Recap, p: Player) {
  if (data.demo) return;
  const todo = facesToFind(data, recap.people.slice(0, 11).map((x) => x.handle));
  const found: Record<string, string> = {};
  const one = async ({ h }: { h: string }) => {
    const pic = await picOf(h);
    if (pic === null) return; // not answered: asked again when the report opens next time
    found[h] = pic;
    if (pic) await p.addFace(h, pic);
  };
  for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(one));
  if (!Object.keys(found).length) return;
  if (data.past) return saveFaces(found);
  const now = await loadMine(); // save into the report as it is now, unless another one replaced it meanwhile
  if (now && now.data.fetchedAt === data.fetchedAt && now.data.user.handle === data.user.handle) await saveMine({ ...now, data: { ...now.data, faces: { ...now.data.faces, ...found } } });
}

async function minePage() {
  const my = token;
  await loadFonts();
  const s = await loadMine();
  if (my !== token) return;
  if (!s) return nav('/');
  await showMine(s);
}

// A year before the one the site is about, out of the archive kept in this browser. It has no challenge and
// no views to add: those belong to the current report.
async function yearPage(year: number) {
  if (year === cfg.year) return nav('/me');
  const my = token;
  await loadFonts();
  const [all, faces, mine] = await Promise.all([loadAll(), loadFaces(), loadMine()]);
  if (my !== token) return;
  const data: Dataset | null = all && { ...yearOf(all, year), past: true, faces };
  if (!all || !data?.tweets.length) return nav('/tools/years');
  const recap = buildRecap(data, -new Date().getTimezoneOffset(), null);
  const pic = mine?.face ?? all.face;
  const avatar = pic ? await loadImage(URL.createObjectURL(pic)) : null;
  if (my !== token) return;
  openRecap(recap, avatar, siteUrl());
  if (player) void fillFaces(data, recap, player);
}

function ownStart(title: string) {
  const my = ++token;
  player?.stop();
  player = null;
  document.querySelector('.sheet')?.remove();
  const ui = loadingScreen(title);
  document.querySelector('.lnote')!.textContent = 'Your posts are read on this device and never uploaded';
  return { my, ui };
}

async function ownFiles(all: File[], back = '') {
  const { my, ui } = ownStart('your file');
  try {
    await loadFonts();
    // the files from X Analytics: the overview's days (the views and follows, none of the posts) and
    // the list of the last weeks' posts
    const isCsv = (f: File) => /\.csv$/i.test(f.name);
    let days: DayStat[] | undefined;
    const postFiles: string[] = [];
    for (const f of all.filter(isCsv)) {
      const text = await f.text();
      if (analyticsKind(text) === 'posts') postFiles.push(text);
      else days = mergeDays(days, parseAnalytics(text));
    }
    const files = all.filter((f) => !isCsv(f));
    const withDays = (d: Dataset): Dataset => {
      if (!days) return d;
      if (!daysOfYear(days, d.year).length) throw new Error(`The file from X Analytics has no days of ${d.year}: pick 1Y there and export it again`);
      const { reach: _typed, ...rest } = d; // the file's views take the place of a typed total
      return { ...rest, analytics: mergeDays(d.analytics, days) };
    };
    if (!files.length) {
      const prev = await loadMine();
      const posts = postFiles.length ? parsePosts(postFiles) : null;
      // a report made here from the archive or the bookmark has every post already: the overview goes
      // into it with the views
      if (prev && !prev.data.demo && prev.data.source !== 'analytics' && sameHandle(posts?.handle, prev.data.user.handle)) {
        if (!days) throw new Error('Your report already has every post: the overview file from X Analytics is the one that adds your views');
        const s = { ...prev, data: withDays(prev.data) };
        await saveMine(s);
        ui.done();
        if (my !== token) return;
        if (back) return goBack(back);
        history.replaceState(null, '', '/me');
        return await showMine(s, 'audience');
      }
      // otherwise the files make a report of their own
      return await fromAnalytics(my, ui, days, posts, prev, back);
    }
    // a file saved by the collector bookmark
    const jsonFile = files.find((f) => /\.json$/i.test(f.name));
    if (jsonFile) {
      const j = JSON.parse(await jsonFile.text());
      if (!isPagePayload(j)) throw new Error('That file was not made by the Postmortem bookmark');
      const prev = await loadMine();
      return await finishOwn(my, ui, withDays(addRun(prev?.data ?? null, datasetFromPage(j, cfg.year))), null, back);
    }
    const parts: ArchiveParts = { tweets: [] };
    let face: Blob | null = null;
    const isTweets = (n: string) => /(^|\/)tweets?(-part\d+)?\.js$/i.test(n);
    const count = (text: string) => parseYtd(text).length;
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) {
        const all = await zipEntries(f);
        const pick = (re: RegExp) => all.find((e) => re.test(e.name));
        for (const e of all.filter((e) => isTweets(e.name))) {
          parts.tweets.push(await zipText(f, e));
          ui.set(parts.tweets.reduce((a, t) => a + (t.match(/"created_at"/g)?.length ?? 0), 0), false);
        }
        const acc = pick(/(^|\/)account\.js$/i);
        const prof = pick(/(^|\/)profile\.js$/i);
        const fol = pick(/(^|\/)follower\.js$/i);
        const fing = pick(/(^|\/)following\.js$/i);
        const pic = pick(/(^|\/)profile_media\/[^/]+\.(jpe?g|png|webp)$/i);
        // the whole text of the long posts, which tweets.js cuts
        for (const e of all.filter((e) => /(^|\/)note-tweet(-part\d+)?\.js$/i.test(e.name))) (parts.notes ??= []).push(await zipText(f, e));
        if (acc) parts.account = await zipText(f, acc);
        if (prof) parts.profile = await zipText(f, prof);
        if (fol) parts.followers = count(await zipText(f, fol));
        if (fing) parts.following = count(await zipText(f, fing));
        if (pic) face = await zipBlob(f, pic);
      } else if (isTweets(f.name)) parts.tweets.push(await f.text());
      else if (/^note-tweet(-part\d+)?\.js$/i.test(f.name)) (parts.notes ??= []).push(await f.text());
      else if (/^account\.js$/i.test(f.name)) parts.account = await f.text();
      else if (/^profile\.js$/i.test(f.name)) parts.profile = await f.text();
    }
    if (my !== token) return;
    if (!parts.tweets.length) throw new Error('No posts in that file: use the zip X sent you, tweets.js from its data folder, the file the bookmark saved or the ones from X Analytics');
    const archive = readArchive(parts);
    if (!archive.tweets.length) throw new Error('There are no posts in that archive');
    const data = yearOf(archive, cfg.year);
    const prev = await loadMine();
    const same = prev && !prev.data.demo && prev.data.user.handle.toLowerCase() === data.user.handle.toLowerCase() ? prev : null;
    // brought in from the tools, the archive leaves a report the bookmark made as it is, for its views
    const keep = back && same?.data.year === data.year && same.data.source !== 'analytics' && same.data.tweets.some((t) => t.views > 0);
    // and one with nothing from this year still has the years before it
    if (keep || !data.tweets.length) {
      if (prev && !same) await clearMine(); // someone else's report
      if (keep && days) await saveMine({ ...same!, data: withDays(same!.data) });
      await saveAll({ ...archive, face });
      ui.done();
      if (my === token) goBack(back || '/tools/years');
      return;
    }
    // the same archive again keeps the views added for it from X Analytics
    if (same?.data.year === data.year) {
      if (same.data.reach) data.reach = same.data.reach;
      if (same.data.analytics) data.analytics = same.data.analytics;
    }
    const full = withDays(data);
    await saveAll({ ...archive, face });
    await finishOwn(my, ui, full, face, back);
  } catch (e) {
    ui.done();
    if (my === token) errorScreen(e instanceof SyntaxError ? 'That file does not look like X data' : (e as Error).message);
  }
}

const sameHandle = (a: string | undefined, b: string) => !a || a.toLowerCase() === b.toLowerCase();

// A report from X Analytics files alone: the year from the overview's days, and the recent posts the
// other file lists. New files for a report like that made here before take the place of its days, and
// its posts gain the new ones, so posts X stopped listing stay in.
async function fromAnalytics(my: number, ui: ReturnType<typeof loadingScreen>, days: DayStat[] | undefined, posts: { handle: string; tweets: Tweet[] } | null, prev: Saved | null, back = '') {
  const year = cfg.year;
  const old = prev && !prev.data.demo && prev.data.source === 'analytics' && sameHandle(posts?.handle, prev.data.user.handle) ? prev : null;
  const allDays = days ?? old?.data.analytics;
  if (!allDays || !daysOfYear(allDays, year).length)
    throw new Error(days ? `The file from X Analytics has no days of ${year}: pick 1Y there and export it again` : 'Put the overview file from X Analytics in too: the file with your posts only goes back a few weeks');
  let handle = posts?.handle || old?.data.user.handle || '';
  if (!handle) {
    handle = (await askHandle()) ?? '';
    if (!handle || my !== token) {
      ui.done();
      if (my === token) nav('/');
      return;
    }
  }
  const byId = new Map((old && posts ? old.data.tweets : []).map((t) => [t.id, t]));
  for (const t of posts?.tweets ?? old?.data.tweets ?? []) byId.set(t.id, t);
  const tweets = [...byId.values()].sort((a, b) => a.t - b.t);
  let user = old?.data.user ?? { handle, name: handle, bio: '', avatar: '', followers: 0, following: 0, verified: false, joined: '', lifetimePosts: 0 };
  // the files carry no name or picture: each is looked for until found
  const face = old?.face ?? null;
  const me = await findMe(handle, user.name === handle ? tweets : [], !face);
  if (me.name) user = { ...user, name: me.name };
  if (me.pic) user = { ...user, avatar: me.pic };
  const last = daysOfYear(allDays, year).at(-1)!.date;
  const data: Dataset = { user, tweets, year, fetchedAt: Date.parse(last + 'T12:00:00Z'), partial: false, demo: false, source: 'analytics', analytics: allDays };
  await finishOwn(my, ui, data, face, back);
}

// The overview file does not say whose it is, so without the posts file the handle is asked for.
// null when the sheet is closed.
function askHandle(): Promise<string | null> {
  return new Promise((done) => {
    const s = sheet(
      'Whose numbers are these?',
      `<p class="stext">The overview file does not say which account it came from, so type your handle. The file with your posts says it and brings your name along too</p>
       <form class="rform" id="hf">
         <input id="hin" placeholder="@handle" maxlength="16" autocapitalize="off" autocomplete="off" spellcheck="false" value="${h(mineHandle() ?? '')}" />
         <button class="btn red">Make my report</button>
       </form>
       <p class="snote" id="hnote"></p>`,
    );
    let answered = false;
    const watch = new MutationObserver(() => {
      if (s.isConnected) return;
      watch.disconnect();
      if (!answered) done(null);
    });
    watch.observe(document.body, { childList: true });
    const inp = s.querySelector('#hin') as HTMLInputElement;
    inp.focus();
    (s.querySelector('#hf') as HTMLFormElement).onsubmit = (e) => {
      e.preventDefault();
      const v = clean(inp.value);
      if (!HANDLE.test(v)) return void (s.querySelector('#hnote')!.textContent = 'That does not look like an X handle');
      answered = true;
      s.remove();
      done(v);
    };
  });
}

// The name and picture for a report from X Analytics files, which carry neither: the picture from
// unavatar.io by handle, the name from X's oEmbed answer for three of the posts, the most liked as the
// likeliest to be still up (see /api/name). With no posts the handle stays in place of the name.
async function findMe(handle: string, tweets: Tweet[], wantPic: boolean): Promise<{ name: string; pic: string }> {
  const ids = [...tweets].sort((a, b) => b.likes - a.likes).slice(0, 3).map((t) => t.id);
  const name = ids.length
    ? fetch(`/api/name?h=${encodeURIComponent(handle)}&id=${ids.join(',')}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ name?: string }>) : null))
        .then((j) => String(j?.name ?? ''))
        .catch(() => '')
    : Promise.resolve('');
  const [n, pic] = await Promise.all([name, wantPic ? picOf(handle) : Promise.resolve('')]);
  return { name: n, pic: pic ?? '' };
}

// The collector bookmark opens this page and hands its posts over, tab to tab.
function collectPage() {
  const { my, ui } = ownStart('your posts');
  const from = window.opener as Window | null;
  let got = false;
  window.addEventListener('message', function onMsg(e: MessageEvent) {
    if (!/^https:\/\/(www\.)?(x|twitter)\.com$/.test(e.origin) || !isPagePayload(e.data) || got) return;
    got = true;
    window.removeEventListener('message', onMsg);
    void loadFonts()
      .then(() => loadMine())
      .then((prev) => finishOwn(my, ui, addRun(prev?.data ?? null, datasetFromPage(e.data, cfg.year)), null))
      .catch((err) => (ui.done(), my === token && errorScreen((err as Error).message)));
  });
  try {
    from?.postMessage({ pm: 'ready' }, '*');
  } catch {}
  setTimeout(() => {
    if (got || my !== token) return;
    ui.done();
    errorScreen('The posts did not arrive from the X tab: press "or save it as a file" there and drop the file on the home page');
  }, 12_000);
}

// ---------- sheets ----------
function sheet(title: string, body: string): HTMLElement {
  document.querySelector('.sheet')?.remove();
  const s = document.createElement('div');
  s.className = 'sheet';
  s.innerHTML = `<div class="spanel"><header><h2>${h(title)}</h2><button class="sx" aria-label="Close">Close</button></header>${body}</div>`;
  s.onclick = (e) => {
    if (e.target === s || (e.target as HTMLElement).classList.contains('sx')) s.remove();
  };
  document.body.append(s);
  return s;
}

interface ShareOpt {
  title: string;
  name: string;
  text: string;
  url: string;
  kinds?: { kind: string; name: string }[];
  orient?: boolean;
  render: (kind: string, wide: boolean) => HTMLCanvasElement;
  video?: (onProgress: (done: number) => void) => Promise<{ blob: Blob; ext: string }>;
  textFor?: (kind: string) => string; // the post text when it depends on the picture
  start?: string; // the picture to open on
  wide?: boolean; // and its orientation, as picked on the last card
}

function shareSheet(o: ShareOpt) {
  const pick = !!o.kinds || !!o.orient;
  let kind = o.kinds?.find((k) => k.kind === o.start)?.kind ?? o.kinds?.[0].kind ?? '';
  let wide = pick && (o.wide ?? true); // unless picked, the wide one: an X post shows it uncropped
  const s = sheet(
    o.title,
    `${o.kinds ? `<div class="seg" id="kinds">${o.kinds.map((k) => `<button data-k="${k.kind}" class="${k.kind === kind ? 'on' : ''}">${k.name}</button>`).join('')}</div>` : ''}
     ${pick ? `<div class="seg" id="orient"><button data-w="1" class="${wide ? 'on' : ''}">Wide, for a post</button><button data-w="0" class="${wide ? '' : 'on'}">Tall, for stories</button></div>` : ''}
     <div class="sprev" id="sprev"></div>
     <div class="sact">
       <button class="btn red" id="scopy">Copy image</button>
       <button class="btn" id="ssave">Save</button>
       <a class="btn" id="spost" target="_blank" rel="noopener">Post on X</a>
       ${o.video ? '<button class="btn svideo" id="svideo">Save a 30-second video with music</button>' : ''}
     </div>
     <p class="snote" id="snote">Copy the image, press Post on X and paste it into the post</p>`,
  );
  const prev = s.querySelector('#sprev')!;
  const note = s.querySelector('#snote')!;
  let cv: HTMLCanvasElement;
  const text = () => o.textFor?.(kind) ?? o.text;
  const draw = () => {
    cv = o.render(kind, wide);
    prev.innerHTML = '';
    prev.append(cv);
    prev.classList.toggle('wide', cv.width > cv.height);
    (s.querySelector('#spost') as HTMLAnchorElement).href = `https://x.com/intent/post?${new URLSearchParams({ text: text(), url: o.url })}`;
  };
  draw();
  s.querySelector('#kinds')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    kind = b.dataset.k!;
    s.querySelectorAll('#kinds button').forEach((x) => x.classList.toggle('on', x === b));
    draw();
  });
  s.querySelector('#orient')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    wide = b.dataset.w === '1';
    s.querySelectorAll('#orient button').forEach((x) => x.classList.toggle('on', x === b));
    draw();
  });
  (s.querySelector('#scopy') as HTMLElement).onclick = async () => {
    note.textContent = (await copyPicture(cv)) ? 'Copied, now press Post on X and paste it' : 'This browser cannot copy images, so use Save instead';
  };
  (s.querySelector('#ssave') as HTMLElement).onclick = async () => {
    if (await savePicture(cv, o.name, `${text()} ${o.url}`)) note.textContent = 'Saved';
  };
  const vb = s.querySelector('#svideo') as HTMLButtonElement | null;
  if (vb)
    vb.onclick = async () => {
      vb.disabled = true;
      note.textContent = 'Recording takes about 30 seconds, so keep this tab in front';
      try {
        const v = await o.video!((p) => (vb.textContent = `Recording ${Math.round(p * 100)}%`));
        saveFile(`${o.name}.${v.ext}`, v.blob);
        note.textContent = v.ext === 'mp4' ? 'Video saved: attach it to your post and it autoplays in the timeline' : 'Saved as WebM, which X does not take: convert it to MP4 or record in Chrome';
      } catch (e) {
        note.textContent = (e as Error).message || 'Recording did not work in this browser';
      }
      vb.textContent = 'Save a 30-second video with music';
      vb.disabled = false;
    };
}

function supportSheet() {
  const s = sheet(
    'Support the project',
    `<p class="stext">If this made you laugh, a few dollars keep the site up and free for everyone</p>
     <div class="wallets">${cfg.wallets
       .map((w, i) => `<div class="wallet"><span>${h(w.chain).toUpperCase()}</span><code>${h(w.address)}</code><button class="btn" data-i="${i}">Copy</button></div>`)
       .join('')}</div>`,
  );
  s.querySelector('.wallets')!.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (await copyText(cfg.wallets[Number(b.dataset.i)].address)) b.textContent = 'Copied';
  });
}

// What reaches the server and what does not, in plain words. Keep it in step with server/app.ts.
function privacySheet() {
  const mine = mineHandle();
  const s = sheet(
    'What leaves your browser',
    `<div class="ptext">
       <p>Your posts are read on your device and saved only in this browser, so the report opens again later, and we neither store them nor see them.</p>
       <h3>The bookmark</h3>
       <p>It runs on x.com while you are signed in and reads the posts X already sends to your own page as it scrolls your Replies tab. It does not post, like, follow or change anything, and it never sees your password. When it is done, it hands the posts to this site in your browser, tab to tab. <a href="/bookmark.js" target="_blank" rel="noopener">Read its code</a></p>
       ${repoOf(cfg) ? `<h3>Check it yourself</h3>
       <p>The whole site is open on GitHub, the bookmark and the server included, and a robot there compares the code with what this address serves. ${codeLink(cfg, 'See the code', '')}</p>` : ''}
       <h3>The only things that reach our server</h3>
       <ul>
         <li>The address of your profile picture, so it can be drawn into the images</li>
         <li>For a report made from X Analytics files, your handle and the numbers of three of your posts, which we look up in X's public oEmbed service to find your name (a name found is kept for three days)</li>
         <li>For a picture of a post, the number of the post in the link you paste, which we look up in the same service</li>
         <li>For a reminder in Apple Calendar, the time it should ring</li>
       </ul>
       <h3>The tools</h3>
       <p>Search, the best time, the clean-up and the rest work on the posts saved in this browser and send them nowhere. The prompt from Write like me has some of your posts in it, and they go to an AI only if you paste it there.</p>
       <h3>Profile pictures</h3>
       <p>To draw the people in your circle, your browser asks unavatar.io, a public service that finds profile pictures, for theirs by handle. It asks for yours when the report comes from X Analytics files, and for the author's when you make a picture of a post. The service gets those handles and nothing from your posts.</p>
       <h3>Challenge links</h3>
       <p>A challenge link carries your handle, name, picture and headline numbers, so send it only to people you are happy to show them to.</p>
       <p class="pfine">Visits are counted by Vercel Web Analytics without cookies, and Postmortem is not affiliated with X Corp.</p>
     </div>
     ${mine ? `<button class="btn" id="forget">Remove @${h(mine)}'s report from this browser</button>` : ''}`,
  );
  const f = s.querySelector('#forget') as HTMLButtonElement | null;
  if (f)
    f.onclick = async () => {
      if (!f.dataset.sure) {
        f.dataset.sure = '1';
        f.textContent = 'Press again to remove it';
        return;
      }
      await clearMine();
      s.remove();
      nav('/');
    };
}

// ---------- landing ----------
// The three ways to bring the year in share one switch. Open first: the way the link names (a reminder
// opens #archive), else the one picked here last time, else the archive on a phone, where the bookmark cannot run.
const WAYS = [
  { id: 'now', name: 'Right now', meta: 'Two minutes, on a computer', short: 'Right now', tiny: '2 minutes' },
  { id: 'archive', name: 'Your X archive', meta: 'Every post, in about a day', short: 'Archive', tiny: 'A day' },
  { id: 'analytics', name: 'X Analytics', meta: 'Views by day, with Premium', short: 'Analytics', tiny: 'Premium' },
];
const WAY_KEY = 'pm-way';
function firstWay(): string {
  const ids = WAYS.map((w) => w.id);
  const asked = location.hash.slice(1);
  if (ids.includes(asked)) return asked;
  let last: string | null = null;
  try {
    last = localStorage.getItem(WAY_KEY);
  } catch {}
  if (last && ids.includes(last)) return last;
  return matchMedia('(pointer: coarse)').matches ? 'archive' : 'now';
}
// (where the films of guides.ts say the visitor is)
const guideSite = () => ({ host: cfg.host || location.host, year: cfg.year });
// a step's number is also the button that plays its part of the film
const sn = (n: number) => `<button class="sn" type="button" data-step="${n - 1}" aria-label="Show step ${n} in the guide">${n}</button>`;
function wayTabs(onOpen: (id: string) => void) {
  const seg = document.querySelector<HTMLElement>('.wayseg')!;
  const tabs = [...seg.querySelectorAll<HTMLButtonElement>('[role=tab]')];
  const open = (i: number, focus = false) => {
    seg.style.setProperty('--i', String(i));
    tabs.forEach((b, j) => {
      b.setAttribute('aria-selected', String(i === j));
      b.tabIndex = i === j ? 0 : -1;
      document.getElementById(b.getAttribute('aria-controls')!)!.hidden = i !== j;
    });
    if (focus) tabs[i].focus();
    try {
      localStorage.setItem(WAY_KEY, tabs[i].dataset.way!);
    } catch {}
    onOpen(tabs[i].dataset.way!);
  };
  tabs.forEach((b, i) => (b.onclick = () => open(i)));
  seg.onkeydown = (e) => {
    const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
    const to = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined || i < 0) return;
    e.preventDefault();
    open((to + tabs.length) % tabs.length, true);
  };
}

interface WallItem {
  handle: string;
  name: string;
  title: string;
  posts: number;
}
function landing(ch?: Challenge) {
  const mine = mineHandle();
  const way = firstWay();
  const shut = (id: string) => (id === way ? '' : ' hidden');
  app.innerHTML = `<main class="land">
    <section class="hero">
      <header class="top">
        <a class="logo" href="/" data-nav>postmortem</a>
        <nav>
          <a class="tlink" href="/tools" data-nav>Tools</a>
          ${codeButton(cfg)}
          ${cfg.wallets.length ? '<button class="tlink" id="support">Support</button>' : ''}
          ${makerHtml(cfg.promo)}
        </nav>
      </header>
      <div class="hgrid">
        <div class="hcopy">
          ${
            ch
              ? `<div class="vsby">${ch.i ? `<img src="${h(ch.i)}" alt="" referrerpolicy="no-referrer" />` : `<b>${h((ch.n[0] || ch.h[0]).toUpperCase())}</b>`}<p class="eyebrow">A challenge for ${ch.y}</p></div>
          <h1>@${h(ch.h)} <em>challenged you</em></h1>
          <p class="lede">${h(ch.n)} posted ${num(ch.p)} times in ${ch.y}${ch.t ? ` and was diagnosed as ${h(ch.t)}` : ''}. Make your own report to see which of you wins over seven rounds.</p>`
              : `<p class="eyebrow">${cfg.year} in review, for X</p>
          <h1>Your year on X, <em>examined</em></h1>
          <p class="lede">We read every post you made in ${cfg.year} and turn it into about twenty cards, from your busiest hour to the posts nobody liked. Your posts stay in your own browser.</p>`
          }
          ${
            cfg.demo
              ? `<form class="ask" id="ask">
            <label><span>@</span><input name="h" placeholder="handle" maxlength="40" autocapitalize="off" autocomplete="off" spellcheck="false" /></label>
            <button class="btn lite">Open</button>
          </form>
          <p class="ferr" id="askerr"></p>
          <p class="tries">These are made-up numbers, or open ${['elonmusk', 'naval', 'levelsio'].map((x) => `<a href="/${x}" data-nav>@${x}</a>`).join(' ')}</p>`
              : ''
          }
          <div class="cta">
            ${
              mine && !ch
                ? `<a class="btn red" href="/me" data-nav>Open my report</a><a class="btn ghost" href="#free" id="tofree">Make a new one</a>`
                : `<a class="btn red" href="#free" id="tofree">${ch ? 'Take the challenge' : 'Get my report'}</a><a class="btn ghost" id="example" hidden>See an example</a>`
            }
          </div>
          <p class="hint">${ch ? 'It is free, takes about two minutes and your posts stay on your device' : mine ? `Welcome back, @${h(mine)}` : 'It is free and takes about two minutes'}</p>
        </div>
        <div class="hcards" id="hcards" aria-hidden="true"></div>
      </div>
    </section>
    <section class="free" id="free">
      <div class="fhead rv">
        <p class="eyebrow">Three ways in, all free</p>
        <h2>Get <em>yours</em></h2>
        <p class="lede">Whichever you pick, your posts are read on your own device and stay there, and we never see your password.</p>
        <p class="proof"><button class="tlink more" data-privacy>What leaves your browser</button>${codeLink(cfg, 'Check it in the code', 'tlink more')}</p>
      </div>
      <div class="ways rv">
        <div class="wayseg" role="tablist" aria-label="Ways to get your report" style="--i:${WAYS.findIndex((w) => w.id === way)}">${WAYS.map(
          (w) =>
            `<button class="wseg" role="tab" id="tab-${w.id}" aria-controls="way-${w.id}" aria-selected="${w.id === way}" tabindex="${w.id === way ? 0 : -1}" data-way="${w.id}"><b><span class="wl">${w.name}</span><span class="ws">${w.short}</span></b><i><span class="wl">${w.meta}</span><span class="ws">${w.tiny}</span></i></button>`,
        ).join('')}</div>
        <article class="way" id="way-now" role="tabpanel" aria-labelledby="tab-now"${shut('now')}>
          <div class="whd">
            <b class="wtag">Fastest</b>
            <h3>Right now</h3>
            <p class="wsub">About two minutes, on a computer</p>
            <p class="onphone">This one needs a computer, so on a phone <button class="tlink" data-sendlink="computer">send yourself the link</button></p>
          </div>
          <div class="wtxt">
            <ol>
              <li>${sn(1)}<span>Drag this button onto your bookmarks bar</span><a class="btn bm" id="bm" href="#">Postmortem</a><small>If the bar is hidden, press Ctrl+Shift+B (Cmd+Shift+B on a Mac)</small><small class="ferr" id="bmerr"></small></li>
              <li>${sn(2)}<span>Open <a target="_blank" rel="noopener" href="https://x.com/">x.com</a>, signed in as usual, and press that bookmark</span></li>
              <li>${sn(3)}<span>It scrolls through your year by itself, and when it stops you press <em>Open my report</em></span></li>
            </ol>
            <button class="tlink more" data-privacy>What the bookmark does, and its code</button>
          </div>
          ${guideHtml('now', guideSite())}
        </article>
        <article class="way b" id="way-archive" role="tabpanel" aria-labelledby="tab-archive"${shut('archive')}>
          <div class="whd">
            <b class="wtag">Every post</b>
            <h3>Your X archive</h3>
            <p class="wsub">About a day of waiting, works on a phone</p>
          </div>
          <div class="wtxt">
            <ol>
              <li>${sn(1)}<span>On X open Settings, Your account, <em>Download an archive of your data</em> and press <em>Request archive</em></span><a class="tlink" target="_blank" rel="noopener" href="https://x.com/settings/download_your_data">Open that page on X &rarr;</a><small>X asks for your password and a code first, and that stays between you and X</small></li>
              <li>${sn(2)}<span>X emails you a link, usually within a day, and you download the zip without unpacking it</span><div class="wact"><button class="tlink" id="remind">Remind me tomorrow</button><button class="tlink" data-sendlink="later">Send yourself the link</button></div></li>
              <li>${sn(3)}<span>Put the zip in the box, and with Premium add the file <a target="_blank" rel="noopener" href="https://x.com/i/account_analytics">X Analytics</a> exports for 1Y next to it, so your views go in too</span><label class="drop" id="drop"><input type="file" id="arch" accept=".zip,.js,.json,.csv" multiple hidden /><span class="btn">Choose a file</span><i>or drag it here: the zip from X, the file the bookmark saved or the one from X Analytics</i></label></li>
            </ol>
          </div>
          ${guideHtml('archive', guideSite())}
        </article>
        <article class="way c" id="way-analytics" role="tabpanel" aria-labelledby="tab-analytics"${shut('analytics')}>
          <div class="whd">
            <b class="wtag">With Premium</b>
            <h3>X Analytics</h3>
            <p class="wsub">About a minute, on a computer</p>
          </div>
          <div class="wtxt">
            <ol>
              <li>${sn(1)}<span>Open X Analytics, pick <em>1Y</em> and press the download arrow next to it</span><a class="tlink" target="_blank" rel="noopener" href="https://x.com/i/account_analytics">Open X Analytics &rarr;</a></li>
              <li>${sn(2)}<span>Open the <em>Content</em> tab and press the arrow there too, so your recent posts and your name come in</span></li>
              <li>${sn(3)}<span>Put both files in the box</span><label class="drop" id="drop2"><input type="file" id="anf" accept=".csv,text/csv" multiple hidden /><span class="btn">Choose the files</span><i>or drag them here: account_overview_analytics.csv and the one with your posts</i></label></li>
            </ol>
          </div>
          ${guideHtml('analytics', guideSite())}
        </article>
      </div>
      <p class="fnote">The bookmark works under your own X login in your own browser. An archive has no view counts, so a report made from it leads with likes until you add the file from X Analytics. On its own, X Analytics gives the year as daily numbers and only your last few weeks of posts, so that report has no circle of people.</p>
    </section>
    <section class="wall rv" id="wallsec">
      <div class="whead">
        <h2>The wall</h2>
        <p class="wcount"><span id="wcount">0</span><small>reports opened in ${cfg.year}</small></p>
      </div>
      <div class="wgrid" id="wall"></div>
    </section>
    ${cfg.demo ? `<section class="fight rv">
      <div>
        <h2>Settle it</h2>
        <p class="lede">Two handles go seven rounds on this year's numbers, and the winner gets the poster.</p>
      </div>
      <form class="bform" id="bf2">
        <label>@<input name="a" placeholder="you" maxlength="15" autocapitalize="off" autocomplete="off" spellcheck="false" /></label>
        <span class="vs">vs</span>
        <label>@<input name="b" placeholder="them" maxlength="15" autocapitalize="off" autocomplete="off" spellcheck="false" /></label>
        <button class="btn">Fight</button>
        <p class="ferr" id="bf2err"></p>
      </form>
    </section>` : ''}
    <section class="inside">
      <div class="ihead rv"><h2>What you <em>get</em></h2><p>Drag the strip: every card in it comes from a real report</p></div>
      <div class="film" id="film"></div>
    </section>
    <section class="also" id="tools">
      <div class="ihead rv"><h2>For the rest of <em>the year</em></h2><p>Tools for the same posts, just as free and just as private</p></div>
      <ul class="rv">${TOOLS.map((t) => `<li><a href="/tools/${t.id}" data-nav><b>${t.name}</b><span>${t.line}</span><i aria-hidden="true">&rarr;</i></a></li>`).join('')}</ul>
    </section>
    ${footHtml(cfg)}
  </main>`;
  const ask = document.getElementById('ask') as HTMLFormElement | null;
  if (ask)
    ask.onsubmit = (e) => {
      e.preventDefault();
      const v = clean((ask.elements.namedItem('h') as HTMLInputElement).value);
      if (!HANDLE.test(v)) return void (document.getElementById('askerr')!.textContent = 'That does not look like an X handle');
      nav('/' + v);
    };
  const bf = document.getElementById('bf2') as HTMLFormElement | null;
  if (bf)
    bf.onsubmit = (e) => {
      e.preventDefault();
      submitBattle(bf, document.getElementById('bf2err')!);
    };
  // The collector travels inside the bookmark itself: X does not let a page load scripts from elsewhere.
  const bm = document.getElementById('bm') as HTMLAnchorElement;
  const code = collectorSrc
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'))
    .join('\n')
    .replace('__SITE__', location.origin)
    .replace('__YEAR__', String(cfg.year));
  bm.href = 'javascript:' + encodeURIComponent(code);
  bm.onclick = (e) => {
    e.preventDefault();
    document.getElementById('bmerr')!.textContent = 'Drag it up to the bookmarks bar instead of clicking it here';
  };
  document.getElementById('support')?.addEventListener('click', supportSheet);
  document.querySelectorAll('[data-privacy]').forEach((b) => b.addEventListener('click', privacySheet));
  document.querySelectorAll('[data-sendlink]').forEach((b) => b.addEventListener('click', sendLink));
  document.getElementById('remind')?.addEventListener('click', remindSheet);
  // the box for the archive and the one for the X Analytics files both take any of them
  for (const input of ['arch', 'anf']) {
    const pick = document.getElementById(input) as HTMLInputElement;
    pick.onchange = () => pick.files?.length && void ownFiles([...pick.files]);
  }
  // and a file dropped anywhere in the section counts as well, whichever way is open
  const free = document.getElementById('free')!;
  let cool = 0;
  free.ondragover = (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    const box = free.querySelector('.way:not([hidden]) .drop');
    box?.classList.add('over');
    clearTimeout(cool);
    cool = window.setTimeout(() => box?.classList.remove('over'), 160);
  };
  free.ondrop = (e) => {
    e.preventDefault();
    free.querySelector('.drop.over')?.classList.remove('over');
    const fs = [...(e.dataTransfer?.files ?? [])];
    if (fs.length) void ownFiles(fs);
  };
  const guides = mountGuides(free, guideSite());
  wayTabs(guides.restart);
  document.getElementById('tofree')!.onclick = (e) => (e.preventDefault(), free.scrollIntoView({ behavior: 'smooth' }));
  // a link to the section or to one of its ways lands there once the page has its fonts
  if (['free', ...WAYS.map((w) => w.id)].includes(location.hash.slice(1))) void document.fonts.ready.then(() => free.scrollIntoView());

  // sections rise into place as they are reached; the hero cards lean toward the pointer
  const io = new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && (x.target.classList.add('in'), io.unobserve(x.target))), { threshold: 0.12 });
  document.querySelectorAll('.rv').forEach((s) => io.observe(s));
  const hero = document.querySelector('.hero') as HTMLElement;
  hero.onpointermove = (e) => {
    const b = hero.getBoundingClientRect();
    hero.style.setProperty('--mx', ((e.clientX - b.left) / b.width - 0.5).toFixed(3));
    hero.style.setProperty('--my', ((e.clientY - b.top) / b.height - 0.5).toFixed(3));
  };
  if (WINTER) winterLanding(hero);

  const my = token;
  void fetch('/api/wall')
    .then((r) => r.json())
    .catch(() => ({ opened: 0, wall: [] }))
    .then((j: { opened: number; wall: WallItem[] }) => {
      if (my !== token) return;
      wallSection(j.opened, j.wall);
      void heroCards(j.wall[0]?.handle);
      // the newest report the server keeps doubles as the example
      const ex = document.getElementById('example') as HTMLAnchorElement | null;
      if (ex && j.wall[0]) {
        ex.href = '/' + j.wall[0].handle;
        ex.dataset.nav = '';
        ex.hidden = false;
      }
    });
}

// Phones cannot run the bookmark, and the archive takes a day: the visitor sends the link on, to a computer
// or to later.
async function sendLink(e: Event) {
  const b = e.currentTarget as HTMLButtonElement;
  const later = b.dataset.sendlink === 'later';
  const url = siteUrl(later ? '/#archive' : '/');
  const text = later ? 'Drop my X archive here when it arrives' : 'Open this on a computer to get my X year in review';
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Postmortem: your year on X', text, url });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
  }
  if (await copyText(url)) b.textContent = 'Link copied';
}

// X takes about a day to send the archive, so a calendar entry brings the visitor back (shared/remind.ts).
// The calendar this device most likely uses comes first.
function remindSheet() {
  const at = remindAt(Date.now(), -new Date().getTimezoneOffset());
  const d = new Date(at);
  const when = `${d.toLocaleDateString('en-US', { weekday: 'long' })} at ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  const apple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const file = `<a class="btn${apple ? ' red' : ''}" href="/api/remind.ics?at=${at}">Apple Calendar</a>`;
  const google = `<a class="btn${apple ? '' : ' red'}" target="_blank" rel="noopener" href="${h(googleCalendarUrl(at, siteUrl('/#archive')))}">Google Calendar</a>`;
  sheet(
    'Remind me tomorrow',
    `<p class="stext">It rings on ${h(when)} with a link back here, by which time X has usually sent the archive</p>
     <div class="sact two">${apple ? file + google : google + file}</div>
     <p class="snote">The Apple Calendar file also works in Outlook</p>`,
  );
}

// Winter on the front page: lights strung across the top, snow on the big headings, a drift at the
// foot of the first screen, and snow hanging with icicles over the dark section from the light one above.
function winterLanding(hero: HTMLElement) {
  hero.prepend(lightsEl());
  // The drift belongs to the light section under the hero and reaches up over its edge: inside
  // the hero it would be clipped along the same line as the hero's own dark ground, and the two
  // clipped edges leave a grey hairline between them
  const free = hero.nextElementSibling;
  if (free?.classList.contains('free')) {
    const drift = document.createElement('div');
    drift.className = 'hdrift';
    drift.innerHTML = driftSvg('#f3f3f1');
    free.prepend(drift);
  }
  document.querySelectorAll<HTMLElement>('.hero h1, .free h2, .inside h2, .also h2').forEach(snowHeading);
  const inside = document.querySelector('.inside');
  // (under the red battle section of the demo build the white would look pasted on)
  if (inside && !inside.previousElementSibling?.classList.contains('fight')) {
    const ice = document.createElement('div');
    ice.className = 'icicles';
    ice.innerHTML = iciclesSvg('#f3f3f1');
    inside.prepend(ice);
  }
}

function wallSection(opened: number, wall: WallItem[]) {
  // without published reports the wall has nothing to show: it stays for the demo build
  if (!cfg.demo && wall.length < 3) document.getElementById('wallsec')?.remove();
  const box = document.getElementById('wall');
  if (!box) return;
  document.getElementById('wcount')!.textContent = opened.toLocaleString('en-US');
  box.innerHTML =
    wall
      .map(
        (w) => `<a class="wtile" href="/${h(w.handle)}" data-nav>
          <span class="wph"><img loading="lazy" alt="" src="/api/avatar/${h(w.handle.toLowerCase())}" data-face /></span>
          <b>@${h(w.handle)}</b><i>${h(w.title)}</i><em>${num(w.posts)} posts</em></a>`,
      )
      .join('') + `<a class="wtile wnext" href="#free"><span class="wph"></span><b>@you</b><i>Undiagnosed</i><em>get yours above</em></a>`;
  box.querySelector('.wnext')!.addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('free')!.scrollIntoView({ behavior: 'smooth' });
  });
}

// Three real cards as a preview: from the newest file on the wall when there is one, else from a made-up account.
async function heroCards(handle?: string) {
  await loadFonts();
  const box = document.getElementById('hcards');
  if (!box) return;
  let recap: Recap | null = null;
  let avatar: HTMLImageElement | null = null;
  if (handle) {
    const j = await fetch(`/api/recap/${encodeURIComponent(handle)}?tz=${-new Date().getTimezoneOffset()}`).then((r) => r.json()).catch(() => null);
    if (j?.status === 'ready') {
      recap = j.recap as Recap;
      avatar = recap.user.avatar ? await loadImage(`/api/avatar/${recap.user.handle.toLowerCase()}`) : null;
    }
  }
  if (!recap) recap = buildRecap(demoDataset('your_handle', cfg.year), -new Date().getTimezoneOffset());
  if (!document.body.contains(box)) return;
  const cards = buildCards(recap);
  const portrait = makePortrait(avatar, recap.user.name[0] || 'Y');
  const tiles = new Map<string, HTMLCanvasElement>();
  // the people's faces as the report shows them, so the strip has no letters where faces belong
  const facesIn = Promise.all(
    recap.people.slice(0, 11).map(async (p) => {
      const url = recap!.faces?.[p.handle];
      const img = url ? await loadImage(url, true) : null;
      if (img) tiles.set(p.handle, makePortrait(img, p.handle[0], 200)());
    }),
  );
  const who = (hd: string) => tiles.get(hd) ?? makePortrait(null, hd[0] || '?', 200)();
  // every card is drawn once at full size, then kept as a small copy
  const big = document.createElement('canvas');
  big.width = W;
  big.height = H;
  // the last card is the share picture, here in the first style
  let shot: HTMLCanvasElement | null = null;
  const pic = () => {
    if (!shot) {
      shot = document.createElement('canvas');
      shot.width = W;
      shot.height = H;
      drawFinale(shot.getContext('2d')!, FINALES[0].kind, false, recap!, cfg, portrait, who);
    }
    return shot;
  };
  const small = (i: number, w: number) => {
    const g = cards[i].guess;
    cards[i].draw({ c: big.getContext('2d')!, r: recap!, cfg, th: cards[i].th, t: FINAL, pulse: 0, i, n: cards.length, portrait, who, answer: g ? g.correct : null, hits: [], live: false, avatar, pic });
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = Math.round((w * H) / W);
    cv.getContext('2d')!.drawImage(big, 0, 0, cv.width, cv.height);
    return cv;
  };
  const pick = ['cover', (recap.burst?.count ?? 0) >= 20 ? 'burst' : 'likes', 'latest', 'volume', 'calendar'].filter((id) => cards.some((c) => c.id === id)).slice(0, 3);
  for (const id of pick) {
    const i = cards.findIndex((c) => c.id === id);
    // in a frame of its own, which the snow can sit on
    const card = document.createElement('div');
    card.className = 'hc';
    card.append(small(i, 720));
    box.append(card);
  }
  guideCards([...box.querySelectorAll('canvas')]);
  // the strip is further down the page, so it can wait a moment for the faces
  await Promise.race([facesIn, new Promise((res) => setTimeout(res, 3000))]);
  const film = document.getElementById('film');
  if (!film || !document.body.contains(film)) return;
  cards.forEach((card, i) => {
    if (card.guess) return;
    const fig = document.createElement('figure');
    fig.append(small(i, 432));
    const cap = document.createElement('figcaption');
    cap.textContent = card.label;
    fig.append(cap);
    film.append(fig);
  });
  // the strip drifts on its own until someone takes hold of it
  let busy = false;
  let dir = 1;
  let down = 0;
  film.onpointerenter = () => (busy = true);
  film.onpointerleave = () => ((busy = false), (down = 0));
  film.onpointerdown = (e) => (down = e.clientX);
  film.onpointerup = () => (down = 0);
  film.onpointermove = (e) => {
    if (!down || e.pointerType !== 'mouse') return;
    film.scrollLeft -= e.clientX - down;
    down = e.clientX;
  };
  const my = token;
  const drift = () => {
    if (my !== token || !document.body.contains(film)) return;
    if (!busy) {
      film.scrollLeft += dir * 0.6;
      if (film.scrollLeft <= 0) dir = 1;
      else if (film.scrollLeft >= film.scrollWidth - film.clientWidth - 1) dir = -1;
    }
    requestAnimationFrame(drift);
  };
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) requestAnimationFrame(drift);
}
// A face that does not load leaves the letter under it to be seen. The pages may hold no code of their own
// (HEADERS in server/app.ts), so it is done from here; an image's error does not bubble, hence the capture.
document.addEventListener(
  'error',
  (e) => {
    if (e.target instanceof HTMLImageElement && e.target.dataset.face !== undefined) e.target.remove();
  },
  true,
);

document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest('a[data-nav]') as HTMLAnchorElement | null;
  if (!a || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  nav(a.getAttribute('href')!);
});

// Winter: snow falls over every page (not over a report, which has its own) and settles on the buttons.
// The debug sheets stay clear, to be read.
if (WINTER) {
  document.documentElement.classList.add('winter');
  if (!/[?&](sheet|guide)=/.test(location.search)) {
    snowfall(document.body, 'snowfall', 1, () => !!player);
    capPage();
  }
}

fetch('/api/config')
  .then((r) => r.json())
  .then((c) => (cfg = c))
  .catch(() => {})
  .finally(() => void route());
