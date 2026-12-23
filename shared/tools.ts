// The tools for one's own posts: what each is called in the switch, on its page, in the list on the front
// page and in the browser tab.
export type ToolId = 'picture' | 'search' | 'time' | 'cleanup' | 'voice' | 'years';

export interface Tool {
  id: ToolId;
  name: string; // in the switch
  head: [string, string]; // the heading, its second part in red
  line: string; // what it does, under the heading and in the list
  about: string; // for link previews
}

export const TOOLS: Tool[] = [
  {
    id: 'picture',
    name: 'Post to picture',
    head: ['Post to', 'picture'],
    line: 'Paste a link to any post on X and get a clean picture of it for a story or a slide',
    about: 'Paste a link to any post on X and get a clean picture of it. Free, with no sign-in.',
  },
  {
    id: 'search',
    name: 'Search',
    head: ['Search your', 'posts'],
    line: 'Find anything you have posted by a word or a name, and the old hits worth posting again',
    about: 'Search everything you have posted on X, right in your browser, and find the old hits worth posting again. Free, with no sign-in.',
  },
  {
    id: 'time',
    name: 'Best time',
    head: ['Your best', 'time'],
    line: 'The hours of the week your own posts do best at, and what the good ones have in common',
    about: 'See which hours of the week your own posts on X do best at, and what the good ones have in common. Free, with no sign-in.',
  },
  {
    id: 'cleanup',
    name: 'Clean-up',
    head: ['Clean up old', 'posts'],
    line: 'Old posts you may not want up any more, sorted into groups you can go through one by one',
    about: 'Find old posts on X you may not want up any more, sorted into groups, right in your browser. Free, with no sign-in.',
  },
  {
    id: 'voice',
    name: 'Write like me',
    head: ['Write like', 'me'],
    line: 'A prompt that teaches ChatGPT or Claude your voice, made from the way you already post',
    about: 'Get a prompt that teaches ChatGPT or Claude to write in your voice, made from your own posts on X. Free, with no sign-in.',
  },
  {
    id: 'years',
    name: 'Past years',
    head: ['Your past', 'years'],
    line: 'The same report for every year you have been on X, out of one archive',
    about: 'Open a year in review for every year you have been on X, out of one archive. Free, with no sign-in.',
  },
];

export const toolOf = (id?: string): Tool => TOOLS.find((t) => t.id === id) ?? TOOLS[0];
export const toolTitle = (t: Tool) => `${t.head.join(' ')} · Postmortem`;
