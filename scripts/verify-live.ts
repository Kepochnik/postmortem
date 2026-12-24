// Is the live site made from this code? Builds the code the way a deploy does and compares the result, byte
// for byte, with what the address serves: every page, script, style and font, and the bookmark. It also looks
// whether the pages come with the rules that keep the browser from talking to anyone else (HEADERS in
// server/app.ts). GitHub runs it after every change and once a day (.github/workflows/check.yml), and anyone
// can run it at home:
//
//   npm ci
//   npm run verify
//
// Another address, and how many minutes to keep trying (a change here and its deploy come minutes apart):
//
//   npm run verify -- https://example.com 15
//
// The part that runs on the server cannot be compared from outside. What is sent to it can be seen in the
// network panel of any browser, and the README lists it.
import { createHash } from 'node:crypto';
import { COUNTER, buildSite } from './site.ts';

const site = (process.argv[2] || 'https://xpostmortem.vercel.app').replace(/\/$/, '');
const until = Date.now() + (Number(process.argv[3]) || 0) * 60_000;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
// A request that fails is sent twice more, so that a hiccup on the way is not taken for a missing file.
async function get(at: string) {
  for (let left = 2; ; left--) {
    const r = await fetch(site + at, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (r?.ok || !left) return r;
    await pause(1500);
  }
}

// The year and the account on the pages are settings of the live site, so they come from there.
const answer = await get('/api/config');
if (!answer?.ok) {
  console.error(`${site} does not answer`);
  process.exit(1);
}
const live = await answer.json();
for (const k of ['DEMO', 'DATA_DIR', 'WEB_DIST', 'PORT']) delete process.env[k];
Object.assign(process.env, { PUBLIC_URL: site, YEAR: String(live.year), PROMO_HANDLE: live.promo, REPO_URL: live.repo || 'none' });
const app = await import('../server/app.ts');
const { files } = await buildSite(app, site);
const rules = app.HEADERS['content-security-policy'];

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const address = (name: string) => (name === 'index.html' ? '/' : '/' + name.replace(/^(tools\/\w+|battle|20\d\d)\.html$/, '$1'));
async function compare() {
  return Promise.all(
    [...files].map(async ([name, body]) => {
      const mine = Buffer.from(body);
      const r = await get(address(name));
      const theirs = r?.ok ? Buffer.from(await r.arrayBuffer()) : null;
      const ruled = !name.endsWith('.html') || r?.headers.get('content-security-policy') === rules;
      return { at: address(name), mine, theirs, ruled, same: ruled && !!theirs?.equals(mine) };
    }),
  );
}

let rows = await compare();
while (rows.some((r) => !r.same) && Date.now() < until) {
  console.log('Not the same yet, looking again in 30 seconds');
  await pause(30_000);
  rows = await compare();
}
console.log(`\n${site}, year ${live.year}, made by @${live.promo}\n`);
for (const r of rows) {
  const what = r.same ? 'same   ' : r.theirs ? 'DIFFERS' : 'MISSING';
  console.log(`${what}  ${sha(r.mine).slice(0, 16)}  ${String(r.mine.length).padStart(8)} bytes  ${r.at}`);
  if (!r.same && r.theirs) console.log(`         ${sha(r.theirs).slice(0, 16)}  ${String(r.theirs.length).padStart(8)} bytes  is what the site serves`);
  if (r.theirs && !r.ruled) console.log('         and it comes without the rules for the browser');
}
console.log(`\nRules for the browser: ${rules}`);
const bad = rows.filter((r) => !r.same).length;
console.log(bad ? `\n${bad} of ${rows.length} files are not the ones this code makes.` : `\nAll ${rows.length} files the site serves are the ones this code makes.`);
console.log(`Not in this code: ${COUNTER}, Vercel's visit counter.`);
process.exit(bad ? 1 : 0); // app.ts keeps a cleanup timer
