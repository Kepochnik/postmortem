// Post to picture: a link to any public post, or one of the visitor's own, becomes a picture of it.
import type { Tweet } from '../../../shared/types.ts';
import { type PublicPost, postId } from '../../../shared/post.ts';
import { hasMedia, wordCount } from '../../../shared/insight.ts';
import { loadFonts, loadImage, makePortrait, short } from '../kit.ts';
import { faceOf } from '../faces.ts';
import { copyPicture, savePicture } from '../out.ts';
import { type Field, type PicLook, type PicPost, SHAPES, type Shape, drawPic } from '../postpic.ts';
import { WINTER } from '../snow.ts';
import { type Posts, type Room, flash, h, onSeg, segHtml } from './common.ts';

// The first post there ever was stands in until a link is pasted.
const FIRST: PublicPost = { id: '20', handle: 'jack', name: 'jack', text: 'just setting up my twttr', links: [], t: Date.UTC(2006, 2, 21, 20, 50, 14), dayOnly: true, media: false, cut: false };

const fromLink = (p: PublicPost): PicPost => ({
  id: p.id, text: p.text, date: p.t, likes: 0, views: 0, replies: 0, reposts: 0, bookmarks: 0, kind: 'post',
  by: { name: p.name, handle: p.handle, verified: false }, links: p.links, cut: p.cut, dayOnly: p.dayOnly, media: p.media, counted: false,
});
const fromOwn = (posts: Posts, t: Tweet): PicPost => ({
  id: t.id, text: t.text, date: t.t, likes: t.likes, views: t.views, replies: t.replies, reposts: t.reposts, bookmarks: t.bookmarks, kind: t.kind, to: t.to,
  by: { name: posts.user.name, handle: posts.user.handle, verified: posts.user.verified }, links: [], cut: false, dayOnly: false, media: hasMedia(t), counted: true,
});

const look: PicLook = { shape: 'tall', look: 'post', field: 'ink', date: true, counts: true, snow: WINTER };
let post: PicPost = fromLink(FIRST); // kept while the visitor looks at another tool
let face: HTMLImageElement | null = null;
let mine: Tweet | null = null; // the visitor's post another tool sent here
export const sendToPicture = (t: Tweet) => (mine = t);

export function pictureTool({ box, cfg, posts, alive }: Room) {
  const best = posts.demo
    ? []
    : posts.tweets
        .filter((t) => t.kind !== 'reply' && wordCount(t.text) >= 3)
        .sort((a, b) => b.likes - a.likes)
        .filter((t, i, all) => all.findIndex((x) => x.text === t.text) === i)
        .slice(0, 5);
  const shape = (s: (typeof SHAPES)[number]) => ({ id: s.id, name: s.name, html: `<i class="tshape" style="--w:${Math.round((s.w / Math.max(s.w, s.h)) * 18)}px;--h:${Math.round((s.h / Math.max(s.w, s.h)) * 18)}px"></i>${s.name}` });
  const tick = (id: string, name: string, on: boolean) => `<label class="tswitch"><input type="checkbox" id="${id}"${on ? ' checked' : ''} /><i></i><span>${name}</span></label>`;
  box.innerHTML = `
    <form class="tfind tpaste" id="ask">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 14.5 14.5 9.5M8 11l-2.6 2.6a3.7 3.7 0 0 0 5.2 5.2L13 16.2M16 13l2.6-2.6a3.7 3.7 0 0 0-5.2-5.2L11 7.8"/></svg>
      <input id="link" inputmode="url" aria-label="Link to a post" placeholder="https://x.com/…/status/…" autocapitalize="off" autocomplete="off" spellcheck="false" enterkeyhint="go" />
      <button class="btn red" id="get">Make a picture</button>
    </form>
    <p class="ferr" id="err" role="status"></p>
    ${best.length ? `<div class="tquick"><span>or one of yours</span>${best.map((t) => `<button type="button" data-id="${h(t.id)}">${h(short(t.text.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim(), 36))}</button>`).join('')}</div>` : ''}
    <div class="tpic">
      <div class="tp-out"><canvas id="pic" role="img" aria-label="The picture"></canvas></div>
      <div class="tp-set">
        <div class="tfield"><span>Look</span>${segHtml('look', 'Look', [{ id: 'post', name: 'As on X' }, { id: 'poster', name: 'Poster' }], look.look)}</div>
        <div class="tfield"><span>Size</span>${segHtml<Shape>('shape', 'Size', SHAPES.map(shape), look.shape)}</div>
        <div class="tfield"><span>Colour</span><div class="tfields" id="field" role="radiogroup" aria-label="Colour">${(['ink', 'snow', 'red'] as Field[])
          .map((f) => `<button type="button" role="radio" class="f-${f}${f === look.field ? ' on' : ''}" aria-checked="${f === look.field}" aria-label="${{ ink: 'Black', snow: 'Light', red: 'Red' }[f]}" data-v="${f}"></button>`)
          .join('')}</div></div>
        <div class="tticks">${tick('date', 'Date', look.date)}${tick('counts', 'Likes and views', look.counts)}${WINTER ? tick('snow', 'Snow', look.snow) : ''}</div>
        <div class="sact"><button class="btn red" type="button" id="copy">Copy image</button><button class="btn" type="button" id="save">Save</button><a class="btn" id="onx" target="_blank" rel="noopener" href="https://x.com/intent/post?${h(new URLSearchParams({ text: `\n\nvia @${cfg.promo}` }).toString())}">Post on X</a></div>
        <p class="snote" id="note"></p>
      </div>
    </div>`;
  const $ = <E extends HTMLElement>(s: string) => box.querySelector<E>(s)!;
  const cv = $<HTMLCanvasElement>('#pic');
  const err = $('#err');

  const draw = () => {
    const letter = post.by.name.trim()[0] || post.by.handle[0];
    drawPic(cv, post, makePortrait(face, letter), look, cfg.host || location.host);
    cv.dataset.shape = look.shape;
    $<HTMLInputElement>('#counts').closest('label')!.hidden = !post.counted;
    const missing = [post.media && 'its picture or video', post.cut && 'the rest of a long post'].filter(Boolean).join(' and ');
    $('#note').textContent = missing ? (post.counted ? 'The picture or video of the post stays out of it' : `X does not hand out ${missing}, so the words are all there is here`) : 'Copy the image and paste it anywhere, or save it as a file';
  };
  // the words first, then the author's picture as soon as it is found
  const put = async (p: PicPost, pic: () => Promise<HTMLImageElement | null>) => {
    post = p;
    face = null;
    draw();
    const got = await pic();
    if (!alive() || post !== p || !got) return;
    face = got;
    draw();
  };
  const own = (t: Tweet) => put(fromOwn(posts, t), async () => (posts.face ? loadImage(URL.createObjectURL(posts.face)) : posts.demo ? null : faceOf(posts.user.handle)));

  const ask = async (raw: string) => {
    const id = postId(raw);
    err.textContent = '';
    if (!id) return void (err.textContent = raw.trim() ? 'That is not a link to a post: on X press Share under one, then Copy link' : 'Paste a link to a post first');
    // one of the visitor's own posts is here already, with its likes
    const t = posts.demo ? undefined : posts.tweets.find((x) => x.id === id);
    if (t) return void own(t);
    const b = $<HTMLButtonElement>('#get');
    b.disabled = true;
    const r = await fetch('/api/post?id=' + id).catch(() => null);
    const p = r?.ok ? ((await r.json().catch(() => null)) as PublicPost | null) : null;
    if (!alive()) return;
    b.disabled = false;
    if (p) return void put(fromLink(p), () => faceOf(p.handle));
    err.textContent =
      r?.status === 404
        ? 'X does not show that post to anyone but its author and followers, or it is gone'
        : r?.status === 429
          ? 'That is a lot of posts for one hour, so try again a little later'
          : 'X did not answer, so try again in a minute';
  };
  const link = $<HTMLInputElement>('#link');
  $<HTMLFormElement>('#ask').onsubmit = (e) => {
    e.preventDefault();
    link.blur();
    void ask(link.value);
  };
  link.onpaste = () => setTimeout(() => postId(link.value) && void ask(link.value));
  box.querySelector('.tquick')?.addEventListener('click', (e) => {
    const t = best.find((x) => x.id === (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id);
    if (t) void own(t);
  });

  onSeg<PicLook['look']>(box, 'look', (v) => ((look.look = v), draw()));
  onSeg<Shape>(box, 'shape', (v) => ((look.shape = v), draw()));
  onSeg<Field>(box, 'field', (v) => ((look.field = v), draw()));
  for (const k of ['date', 'counts', 'snow'] as const) {
    const t = box.querySelector<HTMLInputElement>('#' + k);
    if (t) t.onchange = () => ((look[k] = t.checked), draw());
  }
  const name = () => `post-${post.by.handle}-${post.id}`;
  $('#copy').onclick = async () => {
    const ok = await copyPicture(cv);
    if (ok) flash($('#copy'), 'Copied');
    else $('#note').textContent = 'This browser cannot copy images, so use Save instead';
  };
  $('#save').onclick = async () => void ((await savePicture(cv, name())) && flash($('#save'), 'Saved'));

  void loadFonts().then(() => {
    if (!alive()) return;
    const t = mine;
    mine = null;
    if (t) return void own(t);
    if (face || post.id !== FIRST.id) return draw();
    void put(post, () => faceOf(post.by.handle));
  });
}
