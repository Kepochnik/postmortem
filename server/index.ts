// Postmortem as a plain Node server: a VPS, Docker, or any Node host (Railway, Render, Fly).
// Everything it answers lives in app.ts; server/vercel.ts runs the same handler on Vercel.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { cfg, demo, handle, init, showcaseFaces } from './app.ts';

await init();
if (!demo) void showcaseFaces().catch((e) => console.error('[showcase faces]', e));
createServer(handle).listen(cfg.port, () => {
  console.log(`Postmortem ${cfg.year} on http://localhost:${cfg.port}`);
  console.log(demo ? '  data: DEMO accounts (made up)' : '  data: none read here; visitors bring their own archive or collector file');
  console.log(cfg.ai ? `  roast: ${cfg.aiModel}` : '  roast: template jokes (set ANTHROPIC_API_KEY for AI)');
  if (!existsSync(path.join(cfg.webDist, 'index.html'))) console.log('  site is not built: run npm run build');
});
