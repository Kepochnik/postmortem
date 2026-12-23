// Write like me: a prompt that teaches a chat model the visitor's voice, made of habits measured on their
// posts and of the posts themselves. It is put together here, and goes to an AI only when they paste it.
import { examples, readVoice, voicePrompt } from '../../../shared/voice.ts';
import { copyText, saveFile } from '../out.ts';
import { type Room, flash, h, onSeg, segHtml } from './common.ts';

type What = 'posts' | 'replies';
const was = { what: 'posts' as What, topic: '', count: '40' };
const CHATS = [
  ['Claude', 'https://claude.ai/new'],
  ['ChatGPT', 'https://chatgpt.com/'],
  ['Grok', 'https://grok.com/'],
];

export function voiceTool({ box, posts }: Room) {
  const own = posts.tweets.filter((t) => t.kind !== 'reply');
  const replies = posts.tweets.filter((t) => t.kind === 'reply');
  const can = own.length >= 5 && replies.length >= 5;
  if (!can) was.what = own.length >= replies.length ? 'posts' : 'replies';
  const voices = new Map<What, ReturnType<typeof readVoice>>();
  const voice = () => {
    if (!voices.has(was.what)) voices.set(was.what, readVoice(was.what === 'posts' ? own : replies));
    return voices.get(was.what)!;
  };

  box.innerHTML = `
    <div class="tvoice">
      <div class="tv-set">
        <h2>How you <em>sound</em></h2>
        <ul class="tv-facts" id="facts"></ul>
        ${can ? segHtml<What>('what', 'What to write', [{ id: 'posts', name: 'Posts' }, { id: 'replies', name: 'Replies' }], was.what) : ''}
        <label class="tfield"><span>What to write about</span><input id="topic" autocomplete="off" placeholder="leave it empty and the AI will ask" /></label>
        <div class="tfield"><span>Posts of yours in the prompt</span>${segHtml('count', 'Posts of yours in the prompt', [{ id: '20', name: '20' }, { id: '40', name: '40' }, { id: '80', name: '80' }], was.count)}</div>
      </div>
      <div class="tv-out">
        <pre id="prompt" tabindex="0" aria-label="The prompt"></pre>
        <div class="tv-act"><button class="btn red" type="button" id="copy">Copy the prompt</button><button class="btn lite" type="button" id="save">Save as a file</button></div>
        <p>Then paste it into ${CHATS.map(([name, url]) => `<a target="_blank" rel="noopener" href="${url}">${name}</a>`).join(', ')} or any other chat. That is when these posts leave your browser, and not before.</p>
      </div>
    </div>`;
  const $ = <E extends HTMLElement>(s: string) => box.querySelector<E>(s)!;
  let text = '';
  const draw = () => {
    const v = voice();
    text = voicePrompt(v, { topic: was.topic, count: Math.min(Number(was.count), examples(v, 80).length), what: was.what });
    $('#prompt').textContent = text;
    $('#facts').innerHTML = v.facts.map((f) => `<li><b>${h(f.value)}</b><span>${h(was.what === 'replies' ? f.label.replace('usual post', 'usual reply').replace('your posts', 'your replies') : f.label)}</span></li>`).join('');
  };
  onSeg<What>(box, 'what', (v) => ((was.what = v), draw()));
  onSeg(box, 'count', (v) => ((was.count = v), draw()));
  const topic = $<HTMLInputElement>('#topic');
  topic.value = was.topic;
  topic.oninput = () => ((was.topic = topic.value), draw());
  $('#copy').onclick = async () => flash($('#copy'), (await copyText(text)) ? 'Copied, now paste it' : 'Could not copy, save it instead');
  $('#save').onclick = () => saveFile(`write-like-${posts.user.handle}.txt`, new Blob([text], { type: 'text/plain;charset=utf-8' }));
  draw();
}
