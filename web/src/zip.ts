// A small zip reader that pulls single files out of a huge archive without loading it:
// it reads the directory at the end of the file, then only the entries asked for.
// Handles zip64 (X archives with media run to many gigabytes).

export interface ZipEntry {
  name: string;
  method: number;
  size: number; // compressed
  offset: number; // of the local header
}

const u64 = (v: DataView, at: number) => Number(v.getBigUint64(at, true));
const view = async (f: Blob, from: number, to: number) => new DataView(await f.slice(from, to).arrayBuffer());

export async function zipEntries(file: Blob): Promise<ZipEntry[]> {
  const tailFrom = Math.max(0, file.size - 66_000);
  const tail = await view(file, tailFrom, file.size);
  let e = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) {
      e = i;
      break;
    }
  }
  if (e < 0) throw new Error('That file is not a zip archive');
  let count = tail.getUint16(e + 10, true);
  let size = tail.getUint32(e + 12, true);
  let start = tail.getUint32(e + 16, true);
  if (e >= 20 && tail.getUint32(e - 20, true) === 0x07064b50) {
    const at = u64(tail, e - 20 + 8);
    const z = await view(file, at, at + 56);
    if (z.getUint32(0, true) === 0x06064b50) {
      count = u64(z, 32);
      size = u64(z, 40);
      start = u64(z, 48);
    }
  }
  const dir = await view(file, start, start + size);
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count && p + 46 <= dir.byteLength; i++) {
    if (dir.getUint32(p, true) !== 0x02014b50) break;
    const method = dir.getUint16(p + 10, true);
    let csize = dir.getUint32(p + 20, true);
    let usize = dir.getUint32(p + 24, true);
    const nlen = dir.getUint16(p + 28, true);
    const xlen = dir.getUint16(p + 30, true);
    const clen = dir.getUint16(p + 32, true);
    let offset = dir.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(dir.buffer, dir.byteOffset + p + 46, nlen)).replace(/\\/g, '/');
    // zip64 extra field: the 0xFFFFFFFF values are replaced, in this order
    let x = p + 46 + nlen;
    const xend = x + xlen;
    while (x + 4 <= xend) {
      const id = dir.getUint16(x, true);
      const len = dir.getUint16(x + 2, true);
      if (id === 1) {
        let q = x + 4;
        if (usize === 0xffffffff) (usize = u64(dir, q)), (q += 8);
        if (csize === 0xffffffff) (csize = u64(dir, q)), (q += 8);
        if (offset === 0xffffffff) offset = u64(dir, q);
      }
      x += 4 + len;
    }
    out.push({ name, method, size: csize, offset });
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

export async function zipBlob(file: Blob, e: ZipEntry): Promise<Blob> {
  const head = await view(file, e.offset, e.offset + 30);
  if (head.getUint32(0, true) !== 0x04034b50) throw new Error('The archive looks damaged');
  const from = e.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const raw = file.slice(from, from + e.size);
  if (e.method === 0) return raw;
  if (e.method !== 8) throw new Error('The archive uses a compression this page cannot read');
  return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
}

export const zipText = async (file: Blob, e: ZipEntry) => (await zipBlob(file, e)).text();
