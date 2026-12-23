// Profile pictures by handle from unavatar.io, asked by this browser (see shared/faces.ts).
import { unavatarPic } from '../../shared/faces.ts';
import { loadImage } from './kit.ts';

// An address on X's image host, '' when it knows of none, and null when it did not answer, as when the 25
// asks a day it allows one visitor are used up. What was found is not asked for twice.
const known = new Map<string, string>();
export async function picOf(handle: string): Promise<string | null> {
  const key = handle.toLowerCase();
  const had = known.get(key);
  if (had !== undefined) return had;
  const r = await fetch(`https://unavatar.io/x/${encodeURIComponent(handle)}?json&fallback=false`).catch(() => null);
  if (!r || (!r.ok && r.status !== 404)) return null;
  const pic = r.ok ? unavatarPic(await r.json().catch(() => null)) : '';
  known.set(key, pic);
  return pic;
}

// The picture itself, in X's biggest size when it is there; null when there is none to show.
export async function faceOf(handle: string): Promise<HTMLImageElement | null> {
  const pic = await picOf(handle);
  if (!pic) return null;
  const big = pic.replace(/_(normal|bigger|mini|x96|200x200)(\.\w+)$/i, '_400x400$2');
  return (await loadImage(big, true)) ?? (big === pic ? null : loadImage(pic, true));
}
