// The panels that come up over a page, and the one every picture is shared from.
import { copyPicture, copyText, saveFile, savePicture } from './out.ts';
import { artReady } from './art.ts';
import type { Clip, Progress } from './film.ts';

const h = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function sheet(title: string, body: string): HTMLElement {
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

export interface ShareOpt {
  title: string;
  name: string;
  text: string;
  url: string;
  kinds?: { kind: string; name: string }[];
  orient?: boolean;
  render: (kind: string, wide: boolean) => HTMLCanvasElement;
  video?: (onProgress: Progress, wide: boolean) => Promise<Clip>;
  seconds?: number; // how long that video is
  textFor?: (kind: string, called: string[]) => string; // the post text when it depends on the picture or on who is named
  start?: string; // the picture to open on
  wide?: boolean; // and its orientation, as picked on the last card
  link?: boolean; // the link is worth sending on its own: a button copies it
  call?: string[]; // handles to name in the post, up to three of them
  note?: string; // a line under the buttons
  whole?: () => void; // on the sheet of a single card: the way to the pictures of the whole report
}

const CALLED = 3;

export function shareSheet(o: ShareOpt) {
  const pick = !!o.kinds || !!o.orient;
  let kind = o.kinds?.find((k) => k.kind === o.start)?.kind ?? o.kinds?.[0].kind ?? '';
  let wide = pick && (o.wide ?? true); // unless picked, the wide one: an X post shows it uncropped
  const called: string[] = [];
  const film = `Save a ${Math.round(o.seconds ?? 0)}-second video with music`;
  const s = sheet(
    o.title,
    `${o.kinds ? `<div class="seg" id="kinds">${o.kinds.map((k) => `<button data-k="${k.kind}" class="${k.kind === kind ? 'on' : ''}">${k.name}</button>`).join('')}</div>` : ''}
     ${pick ? `<div class="seg" id="orient"><button data-w="1" class="${wide ? 'on' : ''}">Wide, for a post</button><button data-w="0" class="${wide ? '' : 'on'}">Tall, for stories</button></div>` : ''}
     <div class="sprev" id="sprev"></div>
     ${o.call?.length ? `<div class="scall"><p>Name up to three people in the post</p><div>${o.call.map((x) => `<button type="button" data-c="${h(x)}" aria-pressed="false">@${h(x)}</button>`).join('')}</div></div>` : ''}
     <p class="snote say" id="snote">Copy the image, press Post on X and paste it into the post</p>
     <div class="sact${o.link ? ' four' : ''}">
       <button class="btn red" id="scopy">Copy image</button>
       <a class="btn" id="spost" target="_blank" rel="noopener">Post on X</a>
       ${o.link ? '<button class="btn" id="slink">Copy link</button>' : ''}
       <button class="btn" id="ssave">Save</button>
       ${o.video ? `<button class="btn svideo" id="svideo">${film}</button>` : ''}
     </div>
     ${o.note ? `<p class="snote">${o.note}</p>` : ''}
     ${o.whole ? '<button class="swhole" id="swhole">Share the whole report instead</button>' : ''}`,
  );
  const prev = s.querySelector('#sprev')!;
  const note = s.querySelector('#snote')!;
  let cv: HTMLCanvasElement;
  const text = () => o.textFor?.(kind, called) ?? o.text;
  const post = () => ((s.querySelector('#spost') as HTMLAnchorElement).href = `https://x.com/intent/post?${new URLSearchParams({ text: text(), url: o.url })}`);
  let turn = 0;
  const draw = () => {
    const mine = ++turn;
    const put = () => {
      cv = o.render(kind, wide);
      prev.replaceChildren(cv);
      prev.classList.toggle('wide', cv.width > cv.height);
    };
    put();
    // the things on it may still be on their way: then it is drawn once more
    void artReady().then((late) => late && mine === turn && s.isConnected && put());
    post();
  };
  draw();
  const seg = (id: string, set: (b: HTMLElement) => void) =>
    s.querySelector(id)?.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      set(b);
      s.querySelectorAll(id + ' button').forEach((x) => x.classList.toggle('on', x === b));
      draw();
    });
  seg('#kinds', (b) => (kind = b.dataset.k!));
  seg('#orient', (b) => (wide = b.dataset.w === '1'));
  s.querySelector('.scall')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const at = called.indexOf(b.dataset.c!);
    if (at >= 0) called.splice(at, 1);
    else if (called.length < CALLED) called.push(b.dataset.c!);
    s.querySelectorAll<HTMLElement>('.scall button').forEach((x) => x.setAttribute('aria-pressed', String(called.includes(x.dataset.c!))));
    post();
  });
  (s.querySelector('#scopy') as HTMLElement).onclick = async () => {
    note.textContent = (await copyPicture(cv)) ? 'Copied, now press Post on X and paste it' : 'This browser cannot copy images, so use Save instead';
  };
  const lb = s.querySelector('#slink') as HTMLElement | null;
  if (lb) lb.onclick = async () => (note.textContent = (await copyText(o.url)) ? 'Link copied' : o.url);
  (s.querySelector('#ssave') as HTMLElement).onclick = async () => {
    if (await savePicture(cv, o.name, `${text()} ${o.url}`)) note.textContent = 'Saved';
  };
  s.querySelector('#swhole')?.addEventListener('click', () => o.whole!());
  const vb = s.querySelector('#svideo') as HTMLButtonElement | null;
  if (vb)
    vb.onclick = async () => {
      vb.disabled = true;
      note.textContent = 'The video is made right here in your browser and takes a few seconds';
      try {
        const v = await o.video!((p, live) => {
          vb.textContent = `${live ? 'Recording' : 'Making the video'} ${Math.round(p * 100)}%`;
          if (live) note.textContent = `Recording takes about ${Math.round(o.seconds ?? 0)} seconds, so keep this tab in front`;
        }, wide);
        saveFile(`${o.name}.${v.ext}`, v.blob);
        note.textContent = v.ext === 'mp4' ? 'Video saved: attach it to your post and it autoplays in the timeline' : 'Saved as WebM, which X does not take: convert it to MP4 or record in Chrome';
      } catch (e) {
        note.textContent = (e as Error).message || 'Recording did not work in this browser';
      }
      vb.textContent = film;
      vb.disabled = false;
    };
}
