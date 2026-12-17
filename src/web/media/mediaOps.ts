import { call } from '../hostCall.ts';

type Progress = (share: number) => void;
const VIDEO_EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/x-m4v': 'm4v',
};
const extOf = (blob: Blob) =>
  VIDEO_EXT[(blob.type || '').split(';')[0] ?? ''] || (blob instanceof File ? blob.name : '').split('.').pop() || 'mp4';
const b64 = (slice: Blob) =>
  new Promise<string>((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1] || '');
    fr.onerror = rej;
    fr.readAsDataURL(slice);
  });
async function saveMediaNative(blob: Blob, onProgress?: Progress) {
  const name = await call('mediaBegin', { ext: extOf(blob) }),
    STEP = 3 * 1024 * 1024;
  for (let i = 0; i < blob.size; i += STEP) {
    await call('mediaChunk', { name, data: await b64(blob.slice(i, i + STEP)) });
    onProgress?.(Math.min(1, (i + STEP) / blob.size));
  }
  return call('mediaEnd', { name });
}
// in a browser: IndexedDB keeps the video; the card stores "idbmedia:<id>" and gets a blob URL when it's shown
const idb = () =>
  new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open('fenmyr-media', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('media');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
const blobURLs = new Map<string, string>();
async function saveMediaBrowser(blob: Blob) {
  const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
    db = await idb();
  await new Promise<void>((res, rej) => {
    const t = db.transaction('media', 'readwrite');
    t.objectStore('media').put(blob, id);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
  blobURLs.set(`idbmedia:${id}`, URL.createObjectURL(blob));
  return `idbmedia:${id}`;
}
async function mediaURL(src: string) {
  if (!src || !String(src).startsWith('idbmedia:')) return src;
  const made = blobURLs.get(src);
  if (made) return made;
  const db = await idb(),
    blob = await new Promise<Blob | null>(res => {
      const r = db.transaction('media').objectStore('media').get(src.slice(9));
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    });
  if (!blob) return '';
  const u = URL.createObjectURL(blob);
  blobURLs.set(src, u);
  return u;
}

export const mediaOps = {
  saveMedia: (blob: Blob, onProgress?: Progress) => saveMediaNative(blob, onProgress),
  mediaURL: async (src: string) => src,
  mediaKeep: (data: string) => call('mediaKeep', { data }),
  mediaSweep: (keep: string[]) => call('mediaSweep', { keep }),
  pictureGone: (name: string) => call('pictureGone', { name }),
  commitNotes: (root: string) => call('commitNotes', { root }),
};

export const mediaFallbacks: typeof mediaOps = {
  saveMedia: (blob: Blob, _onProgress?: Progress) => saveMediaBrowser(blob),
  mediaURL,
  // a browser has no folder for it, so the picture stays where it is
  mediaKeep: async (data: string) => data,
  mediaSweep: async () => true,
  // a browser keeps every picture it has, and links no repo
  pictureGone: async () => ({ kind: 'unknown' }),
  commitNotes: async () => ({ tooBig: [], firstTime: [] }),
};
