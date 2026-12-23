// A public post by its link, for "Post to picture": what X's oEmbed service says about it. The service gives
// the text, the author and the day, but no counts, no pictures and only the start of a long post.

export interface PublicPost {
  id: string;
  handle: string;
  name: string;
  text: string;
  links: string[]; // the links in the text the way X shows them ("github.com/Kepochnik")
  t: number; // when it was sent, ms
  dayOnly: boolean; // an old post: the hour is not known
  media: boolean; // it has a picture or a video, which the service leaves out
  cut: boolean; // a long post, of which this is the start
}

// The number of a post from anything people paste: a link to it on x.com, twitter.com or a mirror, or the number.
export function postId(raw: string): string {
  const s = raw.trim();
  return /\/status(?:es)?\/(\d{1,20})(?!\d)/.exec(s)?.[1] ?? /^\d{2,20}$/.exec(s)?.[0] ?? '';
}

// X's numbers hold the time a post was sent since November 2010.
export const sentAt = (id: string) => (id.length >= 16 ? Number((BigInt(id) >> 22n) + 1288834974657n) : 0);

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', hellip: '…' };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? all;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });

// The service leaves out the line breaks right before a link, a name or a tag: "for free" with "site.com" under
// it comes as "for freesite.com". Nobody types it that way where spaces stand between words, so there the break
// goes back in. (Chinese, Japanese and Thai have no such spaces, and "1.@bob" and ".@bob" are how people write.)
const LINK = '\u0001'; // where a link begins, while the text is being put together
const GLUED = /(\p{L}[.,:;!?…)]|[^\P{L}\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{scx=Thai}\p{scx=Laoo}\p{scx=Khmr}\p{scx=Mymr}]|[\p{N}_])\u0001/gu;

export function postFromOembed(j: any, id: string): PublicPost | null {
  const html = String(j?.html ?? '');
  const body = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(html);
  const who = /^https:\/\/(?:x|twitter)\.com\/(\w{1,15})\/?$/i.exec(String(j?.author_url ?? ''));
  if (!body || !who) return null;
  const gap = /<br\s*\/?>\s*<br/i.test(body[1]) ? '\n\n' : '\n'; // a blank line when the post has others
  const raw = decode(body[1].replace(/<br\s*\/?>/gi, '\n').replace(/<a\b[^>]*>/gi, LINK).replace(/<[^>]*>/g, ''))
    .replace(GLUED, `$1${gap}`)
    .replaceAll(LINK, '');
  const media = /\bpic\.(?:twitter|x)\.com\/\w+/.test(raw);
  const text = raw.replace(/\bpic\.(?:twitter|x)\.com\/\w+/g, '').trim();
  const day = Date.parse((/>([A-Z][a-z]+ \d{1,2}, \d{4})<\/a>\s*<\/blockquote>/.exec(html)?.[1] ?? '') + ' 12:00 UTC');
  const t = sentAt(id) || day || 0;
  return {
    id,
    handle: who[1],
    name: decode(String(j?.author_name ?? '')).replace(/\s+/g, ' ').trim().slice(0, 60) || who[1],
    text,
    links: [],
    t,
    dayOnly: !sentAt(id),
    media,
    cut: /…$/.test(text) && text.length > 240,
  };
}

// The way X writes a link in a post: no https, and cut when it is long.
export function shownLink(url: string): string {
  const s = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
  return s.length > 27 ? s.slice(0, 26) + '…' : s;
}

export const T_CO = /https:\/\/t\.co\/[A-Za-z0-9]+/g;
const POST = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[^/]+\/status\/\d+/i;

// Puts the real addresses in place of t.co ones (to: t.co link -> where it leads, '' when unknown). A link to
// another post at the end is the post being quoted, which X shows as a box and not as a link, so it goes.
export function withLinks(p: PublicPost, to: Record<string, string>): PublicPost {
  const links: string[] = [];
  const text = p.text
    .replace(/([ \t]?)(https:\/\/t\.co\/[A-Za-z0-9]+)/g, (all, gap: string, short: string, i: number) => {
      const url = to[short] ?? '';
      if (!url || (POST.test(url) && !p.text.slice(i + all.length).trim())) return '';
      const shown = shownLink(url);
      links.push(shown);
      return gap + shown;
    })
    .replace(/[ \t]+(?=\n|$)/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { ...p, text, links };
}
