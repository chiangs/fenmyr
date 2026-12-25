import fs from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { LinkPreview } from '../shared/ops.ts';
import { renameOver } from './util.ts';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Myra';

// Reads a body chunk by chunk and stops at `max` bytes, cancelling the rest, so a huge or endless answer costs no more than
// the cap. `cut` says the body went past it. A signal that aborts the request makes this throw, which is how a stalled body ends.
export async function readBody(res: Response, max: number): Promise<{ bytes: Buffer; cut: boolean }> {
  if (!res.body) return { bytes: Buffer.alloc(0), cut: false };
  const reader = res.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return { bytes: Buffer.concat(chunks), cut: false };
      chunks.push(value);
      size += value.length;
      if (size > max) return { bytes: Buffer.concat(chunks).subarray(0, max), cut: true };
    }
  } finally {
    // after a normal end this does nothing; after a cut or an abort it frees the connection
    // ignores on purpose: a reader that has ended or failed has no connection left to free
    reader.cancel().catch(() => {});
  }
}

// One deadline of `timeout` seconds covers the headers and the whole body, because a server that sends its headers and then
// trickles the body would otherwise hold the caller for ever. At most `max` bytes are read; `cut` says there was more.
export async function getBytes(url: string | URL, timeout: number, max: number, headers: Record<string, string> = {}) {
  const ctl = new AbortController(),
    t = setTimeout(() => ctl.abort(), timeout * 1000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers, redirect: 'follow' });
    return { status: r.status, ok: r.ok, headers: r.headers, ...(await readBody(r, max)) };
  } finally {
    clearTimeout(t);
  }
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', lt: '<', gt: '>', apos: "'", '#39': "'", '#x27': "'" };
const decode = (x: string) =>
  x.replace(/&(amp|quot|lt|gt|apos|#39|#x27);/gi, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all).trim();

// Every <meta> in a page as its property or name and its content, in page order. Each attribute is read on its own, so the
// order they come in doesn't matter and a quote of the other kind inside the content belongs to it.
function metaTags(html: string): [name: string, content: string][] {
  const found: [string, string][] = [];
  for (const [, attrs = ''] of html.matchAll(/<meta\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)) {
    const read = new Map<string, string>();
    for (const [, key = '', double, single, bare] of attrs.matchAll(
      /([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g,
    ))
      read.set(key.toLowerCase(), double ?? single ?? bare ?? '');
    const name = read.get('property') ?? read.get('name'),
      content = read.get('content');
    if (name !== undefined && content !== undefined) found.push([name.toLowerCase(), content]);
  }
  return found;
}

// what a page says about music, for the cards that read it (src/shared/spotifyPage.ts): the music:* tags, which repeat
// once for each artist or song, and the title and description Spotify packs its facts into. A page could send any number
// of them, so each name keeps a few values, each cut short, and a few names are kept.
const TAG_NAMES = 40;
const TAG_VALUES = 20;
const TAG_CHARS = 500;
function pageTags(metas: readonly [string, string][]) {
  const tags: Record<string, string[]> = {};
  for (const [name, content] of metas) {
    const value = decode(content).slice(0, TAG_CHARS);
    if (!value || !(name.startsWith('music:') || name === 'og:description' || name === 'og:title')) continue;
    let list = tags[name];
    if (!list) {
      if (Object.keys(tags).length >= TAG_NAMES) continue;
      list = tags[name] = [];
    }
    if (list.length < TAG_VALUES) list.push(value);
  }
  return tags;
}

// the head of a page holds its tags, so the rest is never read
const PAGE_BYTES = 400_000;
// a picture bigger than this is more than a board should hold as data
const IMAGE_BYTES = 25_000_000;

export async function linkPreview(s: string): Promise<LinkPreview> {
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return { title: s, desc: s, image: '', tags: {} };
  }
  let html = '';
  try {
    html = (await getBytes(url, 10, PAGE_BYTES, { 'User-Agent': UA })).bytes.toString('utf8');
    // ignores on purpose: a page that can't be fetched still gets a card, titled by its address
  } catch {}
  const metas = metaTags(html);
  const meta = (keys: string[]) => {
    for (const k of keys) {
      const hit = metas.find(([name]) => name === k);
      if (hit) return hit[1];
    }
    return null;
  };
  let title = meta(['og:title', 'twitter:title']) || '';
  if (!title) title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? title;
  let image = meta(['og:image', 'twitter:image']) || '';
  if (image) {
    try {
      image = new URL(image, url).href;
      // ignores on purpose: an address that doesn't parse stays as the page wrote it
    } catch {}
  }
  return {
    title: decode(title || url.host || s),
    desc: decode(meta(['og:description', 'description']) ?? (url.host || s)),
    image,
    tags: pageTags(metas),
  };
}

// links from Mobbin or Higgsfield come home as data, so the pictures are saved with the board
export async function fetchImage(s: string): Promise<string | null> {
  try {
    const r = await getBytes(new URL(s), 30, IMAGE_BYTES),
      data = r.bytes;
    if (r.cut || data.length <= 200) return null;
    const type = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
    return `data:${type};base64,${data.toString('base64')}`;
  } catch {
    return null;
  }
}

// Straight to disk, never all in memory, and it only appears at `file` once it's complete. These are big files, so there is no
// total deadline: `timeout` seconds without a byte ends it, and so does going past `maxBytes`. Either way no part is left.
export async function download(
  url: string,
  file: string,
  timeout: number,
  maxBytes: number,
  headers: Record<string, string> = {},
) {
  const ctl = new AbortController(),
    part = `${file}.part`;
  let idle: NodeJS.Timeout | undefined,
    seen = 0;
  const restart = () => {
    clearTimeout(idle);
    idle = setTimeout(() => ctl.abort(), timeout * 1000);
  };
  restart();
  try {
    const r = await fetch(url, { signal: ctl.signal, headers, redirect: 'follow' });
    if (!r.ok || !r.body) throw new Error(`download failed (${r.status})`);
    if (Number(r.headers.get('content-length')) > maxBytes) throw new Error('download too big');
    const count = new Transform({
      transform(chunk: Buffer, _enc, done) {
        seen += chunk.length;
        restart();
        done(seen > maxBytes ? new Error('download too big') : null, chunk);
      },
    });
    await pipeline(Readable.from(r.body), count, fs.createWriteStream(part));
    renameOver(part, file);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  } finally {
    clearTimeout(idle);
    ctl.abort();
  }
}
