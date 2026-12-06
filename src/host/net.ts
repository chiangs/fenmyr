import fs from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { LinkPreview } from '../shared/ops.ts';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Myra';

export async function get(url: string | URL, timeout: number, headers: Record<string, string> = {}) {
  const ctl = new AbortController(),
    t = setTimeout(() => ctl.abort(), timeout * 1000);
  try {
    return await fetch(url, { signal: ctl.signal, headers, redirect: 'follow' });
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

export async function linkPreview(s: string): Promise<LinkPreview> {
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return { title: s, desc: s, image: '', tags: {} };
  }
  let html = '';
  try {
    const r = await get(url, 10, { 'User-Agent': UA });
    html = Buffer.from(await r.arrayBuffer())
      .subarray(0, 400000)
      .toString('utf8');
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
    const r = await get(new URL(s), 30),
      data = Buffer.from(await r.arrayBuffer());
    if (data.length <= 200) return null;
    const type = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
    return `data:${type};base64,${data.toString('base64')}`;
  } catch {
    return null;
  }
}

// straight to disk, never all in memory, and it only appears at `file` once it's complete
export async function download(url: string, file: string, timeout: number, headers: Record<string, string> = {}) {
  const r = await get(url, timeout, headers);
  if (!r.ok || !r.body) throw new Error(`download failed (${r.status})`);
  const part = `${file}.part`;
  try {
    await pipeline(Readable.from(r.body), fs.createWriteStream(part));
    fs.renameSync(part, file);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
}
