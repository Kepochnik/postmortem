// Best time: a map of the week made of the visitor's own posts, each hour coloured by how the posts sent
// then did against the usual, and what the good ones have in common.
import { type Measure, type Slot, bestTimes, measureOf, score, whatWorks } from '../../../shared/insight.ts';
import { WEEKDAYS, hourLabel } from '../../../shared/stats.ts';
import { type Room, h, onSeg, plural, segHtml, times } from './common.ts';

const at = (t: number) => {
  const d = new Date(t);
  return { day: (d.getDay() + 6) % 7, hour: d.getHours() };
};
const DAY3 = WEEKDAYS.map((d) => d.slice(0, 3));
// Five steps of one red, from an hour that does worse than usual to one that does twice as well.
const STEPS = [0.9, 1.1, 1.35, 1.75];
const step = (lift: number) => STEPS.filter((s) => lift >= s).length;
const against = (lift: number) => (Math.abs(lift - 1) < 0.05 ? 'about your usual' : `${times(lift)} times your usual`);

type Span = 'year' | 'all';
const was = { span: 'year' as Span, by: '' as Measure | '' };

export function timeTool({ box, posts }: Room) {
  const own = posts.tweets.filter((t) => t.kind !== 'reply');
  const yearAgo = (own[0]?.t ?? Date.now()) - 365 * 86_400_000;
  const last = own.filter((t) => t.t >= yearAgo);
  // the last year by itself only when there is more than that and enough of it
  const spans = own.length > last.length * 1.15 && last.length >= 60;
  const both = own.some((t) => t.views > 0) && measureOf(own) === 'views';

  const draw = () => {
    const set = spans && was.span === 'year' ? last : own;
    const m: Measure = both && was.by !== 'likes' ? 'views' : 'likes';
    const scored = score(set, m);
    const map = bestTimes(scored, at);
    const works = whatWorks(scored);
    const [first, ...rest] = map.top;
    const slot = (s: Slot) => `${WEEKDAYS[s.day]} at ${hourLabel(s.hour)}`;
    const rank = new Map(map.top.map((s, i) => [`${s.day}-${s.hour}`, i + 1]));
    const label = (d: number, hr: number) => {
      const c = map.cells[d][hr];
      return { head: `${WEEKDAYS[d]}, ${hourLabel(hr)} to ${hourLabel((hr + 1) % 24)}`, what: c.n ? against(c.lift) : 'no posts yet', n: c.n };
    };
    box.innerHTML = `
      <section class="tcard tbest">
        <div class="tb-top">
          <div>
            ${
              first
                ? `<p class="eyebrow">Your best hour</p><h2>${slot(first)}</h2>
                   <p class="tb-say">Your posts do ${times(first.lift)} times their usual ${m} then, going by the ${plural(set.length, 'post')} you sent${spans && was.span === 'year' ? ' in the last year' : ''}</p>`
                : `<p class="eyebrow">Your best hour</p><h2>No clear winner</h2>
                   <p class="tb-say">${set.length < 40 ? `${plural(set.length, 'post')} is too few to tell one hour from another` : 'Your posts do about as well at any hour, so post when it suits you'}</p>`
            }
          </div>
          ${rest.length ? `<ol class="tb-next">${rest.map((s) => `<li><b>${slot(s)}</b><span>${times(s.lift)} times your usual, ${plural(s.n, 'post')}</span></li>`).join('')}</ol>` : ''}
        </div>
        ${
          spans || both
            ? `<div class="tbar">${spans ? segHtml<Span>('span', 'Which posts', [{ id: 'year', name: 'Last 12 months' }, { id: 'all', name: 'All years' }], was.span) : ''}${both ? segHtml<Measure>('by', 'Measured by', [{ id: 'views', name: 'By views' }, { id: 'likes', name: 'By likes' }], m) : ''}</div>`
            : ''
        }
        <div class="tmap" role="grid" aria-label="How your posts do by day and hour">
          ${Array.from({ length: 24 }, (_, hr) => `<span class="th-h${hr % 3 ? ' off' : ''}" style="--h:${hr}">${hourLabel(hr)}</span>`).join('')}
          ${map.cells
            .map(
              (row, d) => `<span class="th-d" style="--d:${d}">${DAY3[d]}</span>${row
                .map((c, hr) => {
                  const l = label(d, hr);
                  const r = rank.get(`${d}-${hr}`);
                  return `<button type="button" role="gridcell" class="tc${c.n ? ` s${step(c.lift)}` : ''}" style="--d:${d};--h:${hr}" data-d="${d}" data-h="${hr}" tabindex="${d === (first?.day ?? 0) && hr === (first?.hour ?? 9) ? 0 : -1}" aria-label="${h(`${l.head}: ${l.what}${l.n ? `, ${plural(l.n, 'post')}` : ''}`)}">${r ?? ''}</button>`;
                })
                .join('')}`,
            )
            .join('')}
        </div>
        <div class="tkey" aria-hidden="true"><p><span>Below usual</span>${[0, 1, 2, 3, 4].map((s) => `<i class="tc s${s}"></i>`).join('')}<span>Twice the usual</span></p><p><i class="tc"></i><span>No posts then</span></p></div>
        <p class="tnote">The hours are in this device's time zone. Replies are left out, every post is held against the forty around it, and an hour with few posts is pulled toward the usual, so one lucky hit does not win the week.</p>
        <details class="ttable"><summary>See it as a table</summary>
          <div><table><thead><tr><th scope="col">Hour</th>${DAY3.map((d) => `<th scope="col">${d}</th>`).join('')}</tr></thead>
          <tbody>${Array.from({ length: 24 }, (_, hr) => `<tr><th scope="row">${hourLabel(hr)}</th>${map.cells.map((row) => `<td>${row[hr].n ? `${times(row[hr].lift)}x <i>(${row[hr].n})</i>` : ''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        </details>
      </section>
      ${
        works.length
          ? `<section class="tcard twork"><h2>What your good posts <em>have</em></h2>
             <p class="tb-say">Each line holds the posts that have it against the ones that do not</p>
             <ul>${works
               .map((w) => {
                 const pct = Math.round((w.lift - 1) * 100);
                 // the bar goes by doublings, so half and twice are the same length
                 const len = Math.min(1, Math.abs(Math.log2(w.lift)) / 1.2) * 50;
                 return `<li><b>${w.name}</b><span class="tw-bar"><i class="${pct < 0 ? 'less' : ''}" style="--len:${len.toFixed(1)}%"></i></span><span class="tw-v">${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}% ${m}</span><small>${plural(w.n, 'post')}</small></li>`;
               })
               .join('')}</ul></section>`
          : ''
      }`;

    onSeg<Span>(box, 'span', (v) => ((was.span = v), draw()));
    onSeg<Measure>(box, 'by', (v) => ((was.by = v), draw()));

    // every cell says its hour in a tip under the pointer or the keyboard's focus
    const grid = box.querySelector<HTMLElement>('.tmap')!;
    const tip = document.createElement('div');
    tip.className = 'ttip';
    tip.hidden = true;
    grid.append(tip);
    const cell = (d: number, hr: number) => grid.querySelector<HTMLElement>(`[data-d="${(d + 7) % 7}"][data-h="${(hr + 24) % 24}"]`)!;
    const say = (b: HTMLElement | null) => {
      grid.querySelector('.tc.at')?.classList.remove('at');
      tip.hidden = !b;
      if (!b) return;
      b.classList.add('at');
      const l = label(Number(b.dataset.d), Number(b.dataset.h));
      const strong = document.createElement('b');
      strong.textContent = l.what[0].toUpperCase() + l.what.slice(1);
      const line = document.createElement('span');
      line.textContent = `${l.head}${l.n ? `, ${plural(l.n, 'post')}` : ''}`;
      tip.replaceChildren(strong, line);
      // over the cell, and inside the map at its edges
      const x = Math.max(tip.offsetWidth / 2, Math.min(grid.clientWidth - tip.offsetWidth / 2, b.offsetLeft + b.offsetWidth / 2));
      const up = b.offsetTop - tip.offsetHeight - 8;
      tip.style.left = `${x}px`;
      tip.style.top = `${up < -40 ? b.offsetTop + b.offsetHeight + 8 : up}px`;
    };
    const over = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('.tc[data-d]');
    grid.onpointerover = (e) => say(over(e));
    grid.onpointerleave = () => say(null);
    grid.addEventListener('focusin', (e) => say(over(e)));
    grid.addEventListener('focusout', () => say(null));
    grid.onkeydown = (e) => {
      const b = over(e);
      const go = ({ ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] } as Record<string, [number, number]>)[e.key];
      if (!b || !go) return;
      e.preventDefault();
      // on a phone the map stands on its side: the days run across and the hours down
      const side = getComputedStyle(grid).getPropertyValue('--side').trim() === '1';
      const [dd, dh] = side ? [go[1], go[0]] : go;
      const next = cell(Number(b.dataset.d) + dd, Number(b.dataset.h) + dh);
      b.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    };
  };
  draw();
}
