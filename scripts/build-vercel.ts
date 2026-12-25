// Builds the site for Vercel in its Build Output API v3 layout (.vercel/output); deploy/vercel.ps1 then
// uploads it with `vercel deploy --prebuilt`. Vercel's CDN serves the site, the showcase answers and the
// link pictures as files, so the home page costs no function call. Everything else (challenge pages and
// their pictures, circle faces, the image proxy) goes to one function that runs server/app.ts.
//
//   PUBLIC_URL=https://xpostmortem.vercel.app node scripts/build-vercel.ts
//
// Settings that may come from .env: PROMO_HANDLE, PROMO_CHALLENGE, REPO_URL, YEAR, SHOWCASE_TZ and the WALLET_*
// addresses.
// Nothing else is read from it: no key ever lands in the output.
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { build } from 'vite';
import { buildSite, root } from './site.ts';

const out = path.join(root, '.vercel', 'output');
const fnDir = path.join(out, 'functions', 'fn.func');
const staticDir = path.join(out, 'static');

const site = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
if (!/^https:\/\/[a-z0-9.-]+$/i.test(site)) throw new Error('Set PUBLIC_URL to the site address, like https://xpostmortem.vercel.app');
const SETTINGS = ['PROMO_HANDLE', 'PROMO_CHALLENGE', 'REPO_URL', 'YEAR', 'SHOWCASE_TZ', 'WALLET_EVM', 'WALLET_SOL', 'WALLET_BTC', 'WALLET_TON'];
const fromFile = existsSync(path.join(root, '.env')) ? parseEnv(await readFile(path.join(root, '.env'), 'utf8')) : {};
const settings: Record<string, string> = { PUBLIC_URL: site };
for (const k of SETTINGS) {
  const v = (process.env[k] ?? fromFile[k] ?? '').trim();
  if (v) settings[k] = v;
}
// app.ts reads its settings when it loads, so they go in first; nothing else from .env does.
for (const k of [...SETTINGS, 'DEMO', 'DATA_DIR', 'WEB_DIST', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'X_CLIENT_ID', 'X_CLIENT_SECRET']) delete process.env[k];
Object.assign(process.env, settings);
const app = await import('../server/app.ts');
const og = await import('../server/og.ts');
const { TOOLS } = await import('../shared/tools.ts');
await app.init();
const host = new URL(site).host;

// 1. The site itself: its pages, scripts, styles and fonts, and the bookmark.
const { template, files } = await buildSite(app, site);

// 2. The function: server/vercel.ts with everything it imports in one folder.
await rm(out, { recursive: true, force: true });
await build({
  configFile: false,
  root,
  logLevel: 'warn',
  define: { 'process.env.POSTMORTEM_BUNDLE': JSON.stringify('1') },
  ssr: { noExternal: true },
  build: {
    ssr: path.join(root, 'server', 'vercel.ts'),
    outDir: fnDir,
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: { output: { format: 'es', entryFileNames: 'index.mjs', chunkFileNames: '[name]-[hash].mjs' } },
  },
});
await writeFile(
  path.join(fnDir, '.vc-config.json'),
  // TRUST_PROXY: Vercel sets x-forwarded-for to the visitor's address, so the hourly limits count visitors, not Vercel.
  JSON.stringify({ runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, supportsResponseStreaming: false, maxDuration: 30, environment: { ...settings, TRUST_PROXY: '1' } }, null, 2),
);
await writeFile(path.join(fnDir, 'package.json'), '{ "type": "module" }\n');

// Next to the function: the page template, the showcase reports and what the pictures are drawn with.
await mkdir(path.join(fnDir, 'web'), { recursive: true });
await writeFile(path.join(fnDir, 'web', 'index.html'), template);
const showcase = app.showcase();
// Pictures for the showcase circles, saved into data/cache before the reports are copied and written out.
const faces = await app.showcaseFaces();
await mkdir(path.join(fnDir, 'data', 'cache'), { recursive: true });
await copyFile(path.join(root, 'data', 'wall.json'), path.join(fnDir, 'data', 'wall.json')).catch(() => {});
for (const h of showcase) await copyFile(path.join(app.cfg.dataDir, 'cache', `${h}-${app.cfg.year}.json`), path.join(fnDir, 'data', 'cache', `${h}-${app.cfg.year}.json`));
await mkdir(path.join(fnDir, 'og'), { recursive: true });
for (const [name, from] of Object.entries(og.OG_FILES)) await copyFile(path.join(root, from), path.join(fnDir, 'og', name));

// 3. Static files: the site, the pictures its links show, and the answers that never change.
for (const [name, body] of files) {
  await mkdir(path.dirname(path.join(staticDir, name)), { recursive: true });
  await writeFile(path.join(staticDir, name), body);
}
await writeFile(path.join(staticDir, 'apple-touch-icon.png'), await og.touchIcon());
await mkdir(path.join(staticDir, 'og', 'tools'), { recursive: true });
// (X may keep pictures by address too: one that got a new look gets a new name, and the old name still works)
for (const name of ['og/home.png', 'og.png']) await writeFile(path.join(staticDir, name), await og.siteCard(app.cfg.year));
await writeFile(path.join(staticDir, 'og', 'battle.png'), await og.battleCard(app.cfg.year));
for (const t of TOOLS) await writeFile(path.join(staticDir, 'og', 'tools', `${t.id}.png`), await og.toolCard(t, app.cfg.year, host));
await mkdir(path.join(staticDir, 'api', 'recap'), { recursive: true });
await mkdir(path.join(staticDir, 'api', 'avatar'), { recursive: true });
await writeFile(path.join(staticDir, 'api', 'config.json'), JSON.stringify(app.configBody()));
await writeFile(path.join(staticDir, 'api', 'wall.json'), JSON.stringify(app.wallBody()));
const anyCase = (h: string) => h.replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);
const showRoutes: object[] = [];
for (const h of showcase) {
  const body = await app.recapBody(h, 0);
  if (!body) continue;
  await writeFile(path.join(staticDir, 'api', 'recap', `${h}.json`), JSON.stringify(body));
  showRoutes.push({ src: `/api/recap/@?${anyCase(h)}`, dest: `/api/recap/${h}.json` });
  const pic = await app.avatarOf(h).catch(() => null);
  if (pic && pic.type === 'image/jpeg') {
    await writeFile(path.join(staticDir, 'api', 'avatar', `${h}.jpg`), pic.body);
    showRoutes.push({ src: `/api/avatar/${anyCase(h)}`, dest: `/api/avatar/${h}.jpg` });
  }
}

// 4. Routing: files first, then the function, then the page for every other address.
const config = {
  version: 3,
  routes: [
    { src: '/(.*)', headers: app.HEADERS, continue: true },
    { src: '/assets/(.*)', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
    { src: '/bookmark\\.js', headers: { 'content-type': 'text/plain; charset=utf-8' }, continue: true },
    { src: '/api/config', dest: '/api/config.json' },
    { src: '/api/wall', dest: '/api/wall.json' },
    ...showRoutes,
    { src: `/tools/(${TOOLS.map((t) => t.id).join('|')})/?`, dest: '/tools/$1.html' },
    { src: '/tools/?', dest: `/tools/${TOOLS[0].id}.html` },
    { src: '/battle/?', dest: '/battle.html' },
    ...app.homes.map((at) => ({ src: `/${at}/?`, dest: `/${at}.html` })),
    { handle: 'filesystem' },
    { src: '/(api|og|auth)/(.*)', dest: '/fn' },
    { src: '/c/[^/]+/?', dest: '/fn' },
    { src: '/healthz', dest: '/fn' },
    { src: '/[^.]*', dest: '/index.html' },
  ],
};
await writeFile(path.join(out, 'config.json'), JSON.stringify(config, null, 2));
console.log(`Built .vercel/output for ${site}: showcase ${showcase.join(', ') || 'none'} (${faces} new circle pictures), settings ${Object.keys(settings).join(', ')}`);
process.exit(0); // app.ts keeps a cleanup timer
