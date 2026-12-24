// The visitor's own report lives in their browser: the posts and the face, kept in IndexedDB
// so a reload or a later visit opens it again without collecting anything twice. An X archive holds
// every year, so all of its posts are kept next to the report, for the tools and the past years.
import type { Dataset, Tweet, XUser } from '../../shared/types.ts';

export interface Saved {
  data: Dataset;
  face: Blob | null;
}
export interface AllYears {
  user: XUser;
  tweets: Tweet[];
  face: Blob | null;
}

const open = () =>
  new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open('postmortem', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

async function write(change: (kv: IDBObjectStore) => void): Promise<void> {
  const db = await open();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction('kv', 'readwrite');
    change(tx.objectStore('kv'));
    tx.oncomplete = () => res();
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
  db.close();
}

async function read<T>(key: string): Promise<T | null> {
  try {
    const db = await open();
    const v = await new Promise<T | null>((res) => {
      const r = db.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => res((r.result as T) ?? null);
      r.onerror = () => res(null);
    });
    db.close();
    return v;
  } catch {
    return null;
  }
}

// Tells whether what is kept here has changed since it was last read.
const touch = () => localStorage.setItem('pm-at', String(Date.now()));
export const savedMark = () => ['pm-mine', 'pm-all', 'pm-at'].map((k) => localStorage.getItem(k) ?? '').join('|');

const sameAs = (key: string, handle: string) => (localStorage.getItem(key) ?? '').toLowerCase() === handle.toLowerCase();

export async function saveMine(s: Saved): Promise<void> {
  const handle = s.data.user.handle;
  try {
    // another account's archive does not belong next to this report
    const stray = !!localStorage.getItem('pm-all') && !sameAs('pm-all', handle);
    await write((kv) => {
      kv.put(s, 'mine');
      if (stray) kv.delete('all');
    });
    localStorage.setItem('pm-mine', handle);
    if (stray) localStorage.removeItem('pm-all');
    touch();
  } catch {}
}
export const loadMine = () => read<Saved>('mine');
export const mineHandle = () => localStorage.getItem('pm-mine') || '';

// Every post of the archive. A browser short of room keeps the report and goes without the past years.
export async function saveAll(a: AllYears): Promise<void> {
  try {
    await write((kv) => kv.put(a, 'all'));
    localStorage.setItem('pm-all', a.user.handle);
    touch();
  } catch {}
}
export const loadAll = async (): Promise<AllYears | null> => (localStorage.getItem('pm-all') ? read<AllYears>('all') : null);

// Pictures found for the people in the circles of past years, by handle ('' when there is none to find).
export const loadFaces = async () => (await read<Record<string, string>>('faces')) ?? {};
export async function saveFaces(found: Record<string, string>): Promise<void> {
  const had = await loadFaces();
  await write((kv) => kv.put({ ...had, ...found }, 'faces')).catch(() => {});
}

// Removes the report and everything kept with it from this browser.
export async function clearMine(): Promise<void> {
  try {
    await write((kv) => {
      for (const k of ['mine', 'all', 'faces']) kv.delete(k);
    });
  } catch {}
  for (const k of ['pm-mine', 'pm-all', 'pm-at', 'pm-vs', 'pm-foes', 'pm-keep']) localStorage.removeItem(k);
}
