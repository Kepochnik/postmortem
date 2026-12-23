// Postmortem as a Vercel function. scripts/build-vercel.ts bundles this file with everything it imports
// into .vercel/output/functions/fn.func; Vercel serves the static site itself and sends the rest here.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handle } from './app.ts';

export default function (req: IncomingMessage, res: ServerResponse) {
  return handle(req, res);
}
