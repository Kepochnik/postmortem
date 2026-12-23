// Past years: the same report for every year an X archive holds.
import { type Room, plural } from './common.ts';

export function yearsTool({ box, cfg, posts, bring }: Room) {
  const mine = !posts.demo && posts.every;
  if (mine) {
    const most = Math.max(...posts.years.map((y) => y.posts));
    box.innerHTML = `<div class="tyears">${posts.years
      .map(
        (y) => `<a class="tyear" href="${y.year === cfg.year ? '/me' : `/me/${y.year}`}" data-nav style="--fill:${((y.posts / most) * 100).toFixed(1)}%">
          <b>${y.year}</b><span>${plural(y.posts, 'post')}</span><i aria-hidden="true"></i></a>`,
      )
      .join('')}</div>
      <p class="tnote">Each year opens as a report of its own, made from the archive kept in this browser. An archive has no view counts, so the years lead with likes.</p>`;
    return;
  }
  // only an archive has the past years, so without one the page says how to get it
  box.innerHTML = `
    <section class="tcard task">
      <div>
        <h2>Past years need your <em>archive</em></h2>
        <p class="tb-say">${posts.demo ? '' : `Your report covers ${cfg.year}. `}The zip X keeps for you has every post since your first one. Asking for it takes a minute, and X usually sends it within a day.</p>
      </div>
      <div class="tk-act">
        <button class="btn red" type="button" id="have">I have the zip</button>
        <a class="btn" target="_blank" rel="noopener" href="https://x.com/settings/download_your_data">Ask X for it</a>
        <a class="tlink" href="/#archive" data-nav>How it works, step by step</a>
      </div>
    </section>`;
  box.querySelector<HTMLElement>('#have')!.onclick = bring;
}
