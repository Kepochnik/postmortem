// What every tool shares: whose posts it reads, how a post looks in a list, and the small controls.
import type { SiteConfig, Tweet, XUser } from '../../../shared/types.ts';
import { demoDataset } from '../../../shared/demo.ts';
import { yearsIn } from '../../../shared/archive.ts';
import { marks, postUrl } from '../../../shared/search.ts';
import { num } from '../../../shared/stats.ts';
import { hasMedia } from '../../../shared/insight.ts';
import { copyText } from '../out.ts';
import { loadAll, loadMine } from '../store.ts';

export const h = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------- the posts ----------
export interface Posts {
  user: XUser;
  tweets: Tweet[]; // newest first
  years: { year: number; posts: number }[]; // newest first
  demo: boolean; // nobody's: made up, so the tools can be tried
  every: boolean; // out of an X archive, so all the years are here
  recent: boolean; // out of X Analytics alone, which lists the last weeks only
  face: Blob | null;
}

const zone = () => -new Date().getTimezoneOffset();
// [years back, month, day, hour, likes, text]
const REGRETS: [number, number, number, number, number, string][] = [
  [2, 2, 14, 21, 3, 'my new boss is an idiot and I hope he never finds this app'],
  [2, 3, 9, 19, 12, 'mark my words this coin will hit $10 by summer'],
  [2, 3, 28, 12, 1, 'giveaway! retweet and follow, winner on friday'],
  [2, 6, 2, 23, 4, 'whoever designed this parking app is a moron'],
  [2, 11, 5, 20, 7, 'I have a take on the election and it is a long one'],
  [1, 1, 19, 16, 9, 'easy 100x, screenshot this'],
  [1, 4, 3, 13, 0, 'use my code GMGM for 10% off a hoodie I have never worn'],
  [1, 5, 22, 18, 5, 'undervalued. not financial advice but also I have never been wrong'],
  [1, 9, 8, 22, 2, 'the losers at the next table are talking about their morning routine'],
];

// The posts of the report saved in this browser together with those of the archive, when there is one. A post
// that is in both takes the numbers of the one that has views and the longer of the two texts.
export async function loadPosts(cfg: SiteConfig): Promise<Posts> {
  const [mine, all] = await Promise.all([loadMine(), loadAll()]);
  const own = mine && !mine.data.demo ? mine : null;
  const user = own?.data.user ?? all?.user;
  const byId = new Map<string, Tweet>();
  for (const t of all?.tweets ?? []) byId.set(t.id, t);
  for (const t of own?.data.tweets ?? []) {
    const old = byId.get(t.id);
    const best = old && !t.views ? old : t;
    byId.set(t.id, old ? { ...best, text: old.text.length > t.text.length ? old.text : t.text, media: old.media ?? t.media } : t);
  }
  if (user && byId.size) {
    const tweets = [...byId.values()].sort((a, b) => b.t - a.t);
    return { user, tweets, years: yearsIn(tweets, zone()), demo: false, every: !!all, recent: !all && own?.data.source === 'analytics', face: own?.face ?? all?.face ?? null };
  }
  // Three made-up years, each with posts of its own, and a few old ones for the clean-up to find.
  const made = [0, 1, 2].map((back) => demoDataset('your_handle' + '_'.repeat(back), cfg.year - back));
  const old = REGRETS.map(([back, month, day, hr, likes, text], i): Tweet => ({ id: `old${i}`, t: new Date(cfg.year - back, month - 1, day, hr, 7 + i * 5).getTime(), text, kind: 'post', likes, views: likes * 90 + 210, replies: i % 3, reposts: i % 2, quotes: 0, bookmarks: 0, mentions: [], tags: [], links: 0 }));
  const tweets = [...made.flatMap((d) => d.tweets.map((t) => ({ ...t, id: `${d.year}${t.id}` }))), ...old].sort((a, b) => b.t - a.t);
  return { user: made[0].user, tweets, years: yearsIn(tweets, zone()), demo: true, every: true, recent: false, face: null };
}

// ---------- the page a tool is drawn on ----------
export interface Room {
  box: HTMLElement;
  cfg: SiteConfig;
  posts: Posts;
  go: (path: string) => void;
  toPicture: (t: Tweet) => void; // opens one of the visitor's posts in "Post to picture"
  bring: () => void; // asks for the visitor's own posts
  alive: () => boolean; // whether this tool is still the one on the page
}

// ---------- words ----------
const day = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const hour = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const when = (t: number) => `${day(t)}, ${hour(t)}`;
export const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const times = (v: number) => (v >= 9.95 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, ''));

// ---------- a post in a list ----------
const words = (t: Tweet) => (t.kind === 'reply' ? t.text.replace(/^(@\w+\s+)+/, '') : t.text).replace(/\s*https:\/\/t\.co\/\w+\s*$/g, '').trim();

function marked(text: string, found: RegExp[]): string {
  let out = '';
  let at = 0;
  for (const [a, b] of marks(text, found)) {
    out += `${h(text.slice(at, a))}<mark>${h(text.slice(a, b))}</mark>`;
    at = b;
  }
  return out + h(text.slice(at));
}

export interface RowOpt {
  marks?: RegExp[];
  note?: string; // in place of the kind of post, in front of the date
  tools: string; // the links and buttons on the right
}
export function postRow(t: Tweet, o: RowOpt): string {
  const kind = o.note ?? (t.kind === 'reply' ? `Reply${t.to ? ` to @${t.to}` : ''}` : t.kind === 'quote' ? 'Quote' : 'Post');
  const text = words(t);
  const facts = [plural(t.likes, 'like'), ...(t.views > 0 ? [`${num(t.views)} views`] : []), ...(hasMedia(t) ? ['has a picture or a video'] : [])];
  return `<article class="tp" data-id="${h(t.id)}">
    <p class="tp-m"><b>${h(kind)}</b> <span>${h(when(t.t))}</span></p>
    <p class="tp-t" dir="auto">${text ? marked(text, o.marks ?? []) : '<i>(a post without words)</i>'}</p>
    <p class="tp-f">${facts.join(' · ')}</p>
    <div class="tp-a">${o.tools}</div>
  </article>`;
}
export const openLink = (p: Posts, t: Tweet, label = 'Open on X') => (p.demo ? '' : `<a class="tbtn" target="_blank" rel="noopener" data-open href="${h(postUrl(p.user.handle, t.id))}">${label}</a>`);

// Buttons in the rows work through the list, which knows its posts by number.
export function onRow(list: HTMLElement, find: (id: string) => Tweet | undefined, act: Record<string, (t: Tweet, b: HTMLElement) => void>) {
  list.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]');
    const t = b && find(b.closest<HTMLElement>('.tp')?.dataset.id ?? '');
    if (b && t) act[b.dataset.do!]?.(t, b);
  });
}
export const copyRow = async (t: Tweet, b: HTMLElement) => flash(b, (await copyText(words(t))) ? 'Copied' : 'Could not copy');

// A button that says how it went, then goes back to its own label.
export function flash(b: HTMLElement, said: string) {
  b.dataset.label ??= b.textContent ?? '';
  b.textContent = said;
  clearTimeout(Number(b.dataset.timer));
  b.dataset.timer = String(setTimeout(() => (b.textContent = b.dataset.label!), 1800));
}

// ---------- controls ----------
export interface Pick<T extends string> {
  id: T;
  name: string;
  html?: string; // in place of the name
}
// A row of choices of which one is on.
export const segHtml = <T extends string>(id: string, label: string, list: Pick<T>[], on: T) =>
  `<div class="seg" id="${id}" role="radiogroup" aria-label="${h(label)}">${list
    .map((x) => `<button type="button" role="radio" aria-checked="${x.id === on}" class="${x.id === on ? 'on' : ''}" data-v="${x.id}"${x.html ? ` aria-label="${h(x.name)}"` : ''}>${x.html ?? h(x.name)}</button>`)
    .join('')}</div>`;
export function onSeg<T extends string>(root: HTMLElement, id: string, change: (v: T) => void) {
  const seg = root.querySelector<HTMLElement>('#' + id);
  if (!seg) return;
  const set = (b: HTMLElement) => {
    seg.querySelectorAll('button').forEach((x) => {
      x.classList.toggle('on', x === b);
      x.setAttribute('aria-checked', String(x === b));
    });
    change(b.dataset.v as T);
  };
  seg.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b) set(b);
  });
}
export const selectHtml = (id: string, label: string, list: { v: string; name: string }[], on: string) =>
  `<label class="tsel"><span>${h(label)}</span><select id="${id}">${list.map((x) => `<option value="${h(x.v)}"${x.v === on ? ' selected' : ''}>${h(x.name)}</option>`).join('')}</select></label>`;
