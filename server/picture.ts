// Pictures the server fetches for a visitor or for a link preview: a JPEG, PNG, WebP, GIF or AVIF from the
// hosts named, up to `max` bytes, and null for anything else. An SVG is turned away because it can carry a
// script, which would run under this site's name when opened by itself. A redirect is followed only to one
// of the same hosts, so nobody can send the server to ask somewhere else.
const RASTER = /^image\/(jpeg|png|webp|gif|avif)$/;
export const X_PICTURES = /\.twimg\.com$/;

export interface Picture {
  type: string;
  body: Buffer;
}
export async function pictureAt(address: string, hosts = X_PICTURES, max = 5_000_000, wait = 15_000): Promise<Picture | null> {
  let at = address;
  for (let hops = 0; hops < 4; hops++) {
    if (!URL.canParse(at)) return null;
    const u = new URL(at);
    if (u.protocol !== 'https:' || !hosts.test(u.hostname)) return null;
    const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(wait) }).catch(() => null);
    const next = r && r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (next) {
      at = URL.canParse(next, u.href) ? new URL(next, u).href : '';
      continue;
    }
    const type = (r?.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!r?.ok || !RASTER.test(type) || Number(r.headers.get('content-length')) > max) return null;
    const body = await r.arrayBuffer().catch(() => null);
    return body && body.byteLength <= max ? { type, body: Buffer.from(body) } : null;
  }
  return null;
}
