// What a visitor's browser gets, made from this code: the pages, the script, the style, the fonts and the
// bookmark. A deploy writes these files out (build-vercel.ts) and the check compares them with what the
// address serves (verify-live.ts), so the two cannot mean different things.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { TOOLS } from '../shared/tools.ts';

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Vercel's visit counter, without cookies: the one script on the pages that is not in this code.
export const COUNTER = '/_vercel/insights/script.js';

export interface Site {
  template: string; // the page before the address is filled in
  files: Map<string, Buffer | string>; // by path, like assets/index-….js or tools/search.html
}

// app is server/app.ts, loaded by the caller once the settings it reads are in place.
export async function buildSite(app: typeof import('../server/app.ts'), site: string): Promise<Site> {
  await build({ configFile: path.join(root, 'vite.config.ts'), logLevel: 'warn' });
  const dist = path.join(root, 'web', 'dist');
  const files: Site['files'] = new Map();
  for (const f of (await readdir(dist, { recursive: true, withFileTypes: true })).filter((x) => x.isFile())) {
    const at = path.join(f.parentPath, f.name);
    files.set(path.relative(dist, at).replaceAll('\\', '/'), await readFile(at));
  }
  const template = String(files.get('index.html')).replace('</head>', `    <script defer src="${COUNTER}"></script>\n  </head>`);
  const page = app.fillPage(template, site);
  files.set('index.html', page);
  // each tool has an address of its own, and so have the battles, with a title and a link picture to match
  for (const t of TOOLS) files.set(`tools/${t.id}.html`, app.toolPage(page, site, t.id));
  files.set('battle.html', app.battlePage(page, site));
  for (const at of app.homes) files.set(`${at}.html`, app.homePage(page, site, at));
  files.set('bookmark.js', await app.bookmarkSource(site));
  files.set('robots.txt', app.robots());
  return { template, files };
}
