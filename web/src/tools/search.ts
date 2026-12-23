// Search: everything the visitor has posted, by word, by name or by likes. Before anything is typed the page
// shows the old hits worth posting again.
import type { Tweet } from '../../../shared/types.ts';
import { SORTS, type Sort, isEmpty, matches, parseQuery, queryMarks, toCsv } from '../../../shared/search.ts';
import { type Again, measureOf, score, worthAgain } from '../../../shared/insight.ts';
import { saveFile } from '../out.ts';
import { type Room, copyRow, onRow, onSeg, openLink, plural, postRow, segHtml, selectHtml, times } from './common.ts';

type Kind = 'all' | Tweet['kind'];
// kept while the visitor looks at another tool and comes back
const was = { q: '', kind: 'all' as Kind, year: '', sort: 'new' as Sort };
const PAGE = 40;

export function searchTool({ box, posts, toPicture }: Room) {
  const years = posts.years;
  if (was.year && !years.some((y) => String(y.year) === was.year)) was.year = '';
  const views = posts.tweets.some((t) => t.views > 0);
  if (was.sort === 'views' && !views) was.sort = 'new';
  box.innerHTML = `
    <form class="tfind" role="search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>
      <input id="q" type="search" aria-label="Search your posts" placeholder="A word, a @name or &quot;a phrase&quot;" autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="search" />
    </form>
    <div class="tbar">
      ${segHtml<Kind>('kind', 'Which posts', [{ id: 'all', name: 'All' }, { id: 'post', name: 'Posts' }, { id: 'reply', name: 'Replies' }, { id: 'quote', name: 'Quotes' }], was.kind)}
      ${years.length > 1 ? selectHtml('year', 'Year', [{ v: '', name: 'All years' }, ...years.map((y) => ({ v: String(y.year), name: String(y.year) }))], was.year) : ''}
      ${selectHtml('sort', 'Order', [{ v: 'new', name: 'Newest first' }, { v: 'old', name: 'Oldest first' }, { v: 'likes', name: 'Most liked' }, ...(views ? [{ v: 'views', name: 'Most viewed' }] : [])], was.sort)}
    </div>
    <div class="thd"><div><h2 id="found"></h2><p id="about"></p></div><button class="tlink" id="csv" type="button">Save as a table</button></div>
    <div class="tlist" id="list"></div>
    <button class="btn tmore" id="more" type="button">Show more</button>`;
  const $ = <E extends HTMLElement>(s: string) => box.querySelector<E>(s)!;
  const input = $<HTMLInputElement>('#q');
  const list = $('#list');
  const more = $('#more');
  input.value = was.q;

  let again: Again[] | null = null;
  let hits: Tweet[] = [];
  let row: (t: Tweet) => string = () => '';
  let shown = 0;
  const show = () => {
    list.insertAdjacentHTML('beforeend', hits.slice(shown, shown + PAGE).map(row).join(''));
    shown = Math.min(hits.length, shown + PAGE);
    more.hidden = shown >= hits.length;
    list.hidden = !hits.length;
  };
  const start = (title: string, about: string) => {
    $('#found').textContent = title;
    $('#about').textContent = about;
    $('#csv').hidden = !hits.length || posts.demo;
    list.innerHTML = '';
    shown = 0;
    show();
  };

  const run = () => {
    was.q = input.value;
    const q = parseQuery(was.q);
    if (isEmpty(q) && was.kind === 'all' && !was.year && was.sort === 'new') {
      const own = posts.tweets.filter((t) => t.kind !== 'reply');
      const m = measureOf(own);
      again ??= worthAgain(score(own, m), m, Date.now());
      const by = new Map(again.map((a) => [a.t.id, a]));
      hits = again.map((a) => a.t);
      row = (t) =>
        postRow(t, {
          note: `${times(by.get(t.id)!.times)} times your usual`,
          tools: `<button class="tbtn red" type="button" data-do="again">Post it again</button>${copy}${openLink(posts, t)}`,
        });
      return hits.length
        ? start('Worth posting again', `Old posts of yours that did far better than usual and say nothing tied to a day`)
        : start('Type a word to start', `There are ${plural(posts.tweets.length, 'post')} to look through`);
    }
    hits = posts.tweets.filter((t) => (was.kind === 'all' || t.kind === was.kind) && (!was.year || new Date(t.t).getFullYear() === Number(was.year)) && matches(t, q)).sort(SORTS[was.sort]);
    const found = queryMarks(q);
    row = (t) => postRow(t, { marks: found, tools: `${copy}<button class="tbtn" type="button" data-do="picture">Make a picture</button>${openLink(posts, t)}` });
    const likes = hits.reduce((a, t) => a + t.likes, 0);
    start(hits.length ? plural(hits.length, 'post') : 'Nothing found', hits.length ? `${plural(likes, 'like')}${hits.length > 1 ? ' between them' : ''}` : 'Try a shorter word, or take a filter off');
  };
  const copy = '<button class="tbtn" type="button" data-do="copy">Copy</button>';

  let timer = 0;
  input.oninput = () => {
    clearTimeout(timer);
    timer = window.setTimeout(run, 130);
  };
  $<HTMLFormElement>('.tfind').onsubmit = (e) => {
    e.preventDefault();
    clearTimeout(timer);
    run();
    input.blur(); // puts a phone's keyboard away
  };
  onSeg<Kind>(box, 'kind', (v) => ((was.kind = v), run()));
  const year = box.querySelector<HTMLSelectElement>('#year');
  if (year) year.onchange = () => ((was.year = year.value), run());
  const sort = $<HTMLSelectElement>('#sort');
  sort.onchange = () => ((was.sort = sort.value as Sort), run());
  more.onclick = show;
  $('#csv').onclick = () => saveFile(`${posts.user.handle}-posts.csv`, new Blob([toCsv(hits, posts.user.handle)], { type: 'text/csv;charset=utf-8' }));
  onRow(list, (id) => hits.find((t) => t.id === id), {
    copy: copyRow,
    picture: toPicture,
    again: (t) => {
      // the old picture's link would only point back at the old post
      const text = t.text.replace(/\s*https:\/\/t\.co\/\w+/g, '').trim();
      window.open(`https://x.com/intent/post?${new URLSearchParams({ text })}`, '_blank', 'noopener');
    },
  });
  run();
}
