// The tools: /tools and /tools/<id>. One page with a switch at the top; picking another tool changes the
// heading and what is under the switch and leaves the rest where it is.
import './tools.css';
import type { SiteConfig } from '../../shared/types.ts';
import { TOOLS, type ToolId, toolOf, toolTitle } from '../../shared/tools.ts';
import { codeButton, codeLink, footHtml } from './frame.ts';
import { makerHtml } from './maker.ts';
import { mineHandle, savedMark } from './store.ts';
import { WINTER, lightsEl, snowHeading } from './snow.ts';
import { type Posts, type Room, h, loadPosts, plural } from './tools/common.ts';
import { cleanupTool } from './tools/cleanup.ts';
import { pictureTool, sendToPicture } from './tools/picture.ts';
import { searchTool } from './tools/search.ts';
import { timeTool } from './tools/time.ts';
import { voiceTool } from './tools/voice.ts';
import { yearsTool } from './tools/years.ts';

export interface Site {
  cfg: SiteConfig;
  nav: (path: string) => void;
  sheet: (title: string, body: string) => HTMLElement;
  files: (files: File[], back: string) => void; // reads the visitor's files, then goes back to that page
  privacy: () => void;
  alive: () => boolean; // false once the visitor has moved on
}

const DRAW: Record<ToolId, (r: Room) => void> = { picture: pictureTool, search: searchTool, time: timeTool, cleanup: cleanupTool, voice: voiceTool, years: yearsTool };

let posts: Posts | null = null;
let readFor = ''; // the mark of the saved posts those are, to read them again when they change

export async function toolsPage(id: string | undefined, site: Site) {
  const { cfg, nav } = site;
  const tool = toolOf(id);
  document.title = toolTitle(tool);
  let page = document.querySelector<HTMLElement>('main.tools');
  if (!page) {
    document.getElementById('app')!.innerHTML = `<main class="tools">
      <section class="thero">
        <header class="top">
          <a class="logo" href="/" data-nav>postmortem</a>
          <nav>
            ${mineHandle() ? '<a class="tlink" href="/me" data-nav>My report</a>' : '<a class="tlink" href="/#free" data-nav>Get my report</a>'}
            ${codeButton(cfg)}
            ${makerHtml(cfg.promo)}
          </nav>
        </header>
        <div class="thead"><h1></h1><p class="lede"></p></div>
      </section>
      <nav class="tnav" aria-label="Tools"><div class="tn-in"><i class="tn-on"></i>${TOOLS.map((t) => `<a href="/tools/${t.id}" data-nav data-tool="${t.id}">${t.name}</a>`).join('')}</div></nav>
      <section class="troom"><div class="tsrc" id="src"></div><div id="tool"></div></section>
      ${footHtml(cfg)}
    </main>`;
    page = document.querySelector<HTMLElement>('main.tools')!;
    page.querySelectorAll('[data-privacy]').forEach((b) => b.addEventListener('click', site.privacy));
    if (WINTER) page.querySelector('.thero')!.prepend(lightsEl());
    new ResizeObserver(slide).observe(page.querySelector('.tn-in')!);
    window.scrollTo(0, 0);
    document.body.scrollTo(0, 0);
  }

  // the heading, set anew so the snow on it is made for these words
  const h1 = document.createElement('h1');
  h1.innerHTML = `${h(tool.head[0])} <em>${h(tool.head[1])}</em>`;
  page.querySelector('.thead h1')!.replaceWith(h1);
  if (WINTER) snowHeading(h1);
  page.querySelector('.thead .lede')!.textContent = tool.line;
  page.querySelectorAll<HTMLElement>('[data-tool]').forEach((a) => (a.dataset.tool === tool.id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  slide();

  const box = document.createElement('div');
  box.id = 'tool';
  box.className = 't-' + tool.id;
  const now = savedMark();
  if (!posts || readFor !== now) {
    page.querySelector('#tool')!.innerHTML = '<p class="twait">Reading your posts…</p>';
    posts = await loadPosts(cfg);
    readFor = now;
    if (!site.alive()) return;
  }
  const mine = posts;
  page.querySelector('#tool')!.replaceWith(box);
  const bring = () => bringSheet(site, `/tools/${tool.id}`);
  source(page.querySelector('#src')!, mine, tool.id, bring, cfg);
  DRAW[tool.id]({
    box, cfg, posts: mine, bring,
    go: nav,
    alive: () => site.alive() && box.isConnected,
    toPicture: (t) => {
      sendToPicture(t);
      nav('/tools/picture');
    },
  });
  // picked from deep in a list, a tool still opens at its beginning
  const bar = page.querySelector<HTMLElement>('.tnav')!;
  if (bar.getBoundingClientRect().bottom < 0) bar.scrollIntoView({ block: 'start' });
}

// The pill under the name of the open tool. The names differ in length, so it is measured.
function slide() {
  const row = document.querySelector<HTMLElement>('.tn-in');
  const on = row?.querySelector<HTMLElement>('[aria-current]');
  if (!row || !on) return;
  for (const [k, v] of [['--x', on.offsetLeft], ['--y', on.offsetTop], ['--w', on.offsetWidth], ['--h', on.offsetHeight]] as const) row.style.setProperty(k, v + 'px');
  // it slides from tool to tool, but starts out where it belongs
  requestAnimationFrame(() => requestAnimationFrame(() => row.classList.add('set')));
}

// Whose posts the tool is reading, and the way to bring in one's own or the other years.
function source(el: HTMLElement, p: Posts, id: ToolId, bring: () => void, cfg: SiteConfig) {
  el.hidden = id === 'picture' || id === 'years';
  if (el.hidden) return void (el.innerHTML = '');
  const last = p.years[0]?.year;
  const first = p.years[p.years.length - 1]?.year;
  const span = first === last ? `from ${last}` : `from ${first} to ${last}`;
  el.classList.toggle('made', p.demo);
  el.innerHTML = p.demo
    ? `<p><b>This is a made-up account</b><span>Bring in your own posts and every tool works on them, in this browser only</span></p><button class="btn red" type="button">Use my posts</button>`
    : `<p><b>@${h(p.user.handle)}</b><span>${plural(p.tweets.length, 'post')} ${p.recent ? 'that X Analytics lists for the last weeks' : span}, read in this browser only ${codeLink(cfg, 'See how')}</span></p>${p.every ? '' : '<button class="tlink" type="button">Add your archive for the other years</button>'}`;
  const b = el.querySelector('button');
  if (b) b.onclick = bring;
}

function bringSheet(site: Site, back: string) {
  const s = site.sheet(
    'Use your own posts',
    `<p class="stext">The zip X sends you has every post since your first one, so it suits the tools best. It is opened on this device and goes nowhere from it</p>
     <label class="drop sdrop"><input type="file" accept=".zip,.js,.json,.csv" multiple hidden /><span class="btn red">Choose a file</span><i>or drag it here: the zip from X, or the file the bookmark saved</i></label>
     <p class="snote">No file yet? <a href="/#free" data-nav>Three ways to get your posts</a>, the quickest takes two minutes</p>`,
  );
  const take = (fs?: FileList | null) => fs?.length && site.files([...fs], back);
  const pick = s.querySelector<HTMLInputElement>('input')!;
  pick.onchange = () => take(pick.files);
  const drop = s.querySelector<HTMLElement>('.drop')!;
  drop.ondragover = (e) => (e.preventDefault(), drop.classList.add('over'));
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => (e.preventDefault(), take(e.dataTransfer?.files));
}
