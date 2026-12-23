// Clean-up: old posts worth a second look, in groups. The site cannot delete anything: every post opens on
// X, and what is fine to stay is marked here and leaves the list.
import type { Tweet } from '../../../shared/types.ts';
import { GROUPS, type GroupId, groupMarks, splitWords, sweep } from '../../../shared/cleanup.ts';
import { type Room, h, onRow, openLink, postRow } from './common.ts';

const KEEP = 'pm-keep'; // the posts marked as fine
const kept = (): Set<string> => {
  try {
    return new Set((localStorage.getItem(KEEP) ?? '').split(',').filter(Boolean));
  } catch {
    return new Set();
  }
};
const was = { group: '' as GroupId | '', own: '' };
const PAGE = 30;

export function cleanupTool({ box, posts }: Room) {
  const keep = posts.demo ? new Set<string>() : kept();
  let found = {} as Record<GroupId, Tweet[]>;
  const look = () => (found = sweep(posts.tweets, Date.now(), (t) => new Date(t).getHours(), splitWords(was.own)));
  look();
  const left = (id: GroupId) => found[id].filter((t) => !keep.has(t.id));
  // opens on the first group that has something in it
  if (!was.group) was.group = GROUPS.find((g) => left(g.id).length)?.id ?? 'rude';

  box.innerHTML = `
    <div class="tclean">
      <div class="tgroups" role="tablist" aria-label="Groups of posts">${GROUPS.map((g) => `<button type="button" role="tab" data-g="${g.id}"><b>${h(g.name)}</b><i></i></button>`).join('')}</div>
      <div class="tpile">
        <div class="thd"><div><h2 id="gname"></h2><p id="gabout"></p></div></div>
        <form class="rform" id="own" hidden><input id="words" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="old job, @someone, a project" aria-label="Words to look for, with commas between them" /><button class="btn">Look</button></form>
        <div class="tlist" id="list"></div>
        <button class="btn tmore" id="more" type="button">Show more</button>
        <p class="tnote">Nothing gets deleted from here. A post opens on X, where its own menu has Delete, and one that is fine to stay leaves this list when you press Keep.</p>
      </div>
    </div>`;
  const $ = <E extends HTMLElement>(s: string) => box.querySelector<E>(s)!;
  const list = $('#list');
  const more = $('#more');
  let pile: Tweet[] = [];
  let shown = 0;
  const counts = () =>
    box.querySelectorAll<HTMLElement>('[data-g]').forEach((b) => {
      const id = b.dataset.g as GroupId;
      const n = left(id).length;
      b.setAttribute('aria-selected', String(id === was.group));
      b.querySelector('i')!.textContent = id === 'own' && !was.own ? 'Add' : n.toLocaleString('en-US');
    });
  const show = () => {
    const found = groupMarks(was.group as GroupId, splitWords(was.own));
    const rows = pile.slice(shown, shown + PAGE);
    list.insertAdjacentHTML('beforeend', rows.map((t) => postRow(t, { marks: found, tools: `${openLink(posts, t, 'Open to delete')}<button class="tbtn" type="button" data-do="keep">Keep</button>` })).join(''));
    shown += rows.length;
    more.hidden = shown >= pile.length;
    list.hidden = !pile.length;
  };
  const open = (id: GroupId) => {
    was.group = id;
    const g = GROUPS.find((x) => x.id === id)!;
    pile = left(id);
    $('#gname').textContent = g.name;
    $('#gabout').textContent = pile.length ? g.about : id === 'own' ? (was.own ? 'None of your posts have these words' : `${g.about}: type them with commas between`) : 'Nothing here, which is the good outcome';
    $('#own').hidden = id !== 'own';
    list.innerHTML = '';
    shown = 0;
    counts();
    show();
  };
  $('.tgroups').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-g]');
    if (b) open(b.dataset.g as GroupId);
  });
  more.onclick = show;
  const words = $<HTMLInputElement>('#words');
  words.value = was.own;
  $<HTMLFormElement>('#own').onsubmit = (e) => {
    e.preventDefault();
    was.own = words.value.trim();
    look();
    open('own');
  };
  onRow(list, (id) => pile.find((t) => t.id === id), {
    keep: (t, b) => {
      keep.add(t.id);
      // the newest five thousand marks are plenty, and a browser's storage is small
      if (!posts.demo)
        try {
          localStorage.setItem(KEEP, [...keep].slice(-5000).join(','));
        } catch {}
      b.closest('.tp')!.remove();
      pile = pile.filter((x) => x !== t);
      shown--;
      counts();
      if (!list.children.length) open(was.group as GroupId);
    },
  });
  // a post that was opened stays marked, so the visitor can see how far they got
  list.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('[data-open]');
    if (a) a.closest('.tp')!.classList.add('seen');
  });
  open(was.group as GroupId);
}
