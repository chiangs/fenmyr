// Videos and the media folder's files, served to the page through fenmyrmedia://. A video arrives in chunks, so a big
// file never passes through JSON again, and is served with byte ranges, so it can seek.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { findMedia } from './boardPlaces.ts';
import { MIME } from './mediaTypes.ts';
import P from './paths.ts';

export function mediaBegin(ext: string): string {
  const clean = (ext || 'mp4').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 5) || 'mp4';
  const name = `${crypto.randomUUID()}.${clean}`;
  fs.writeFileSync(path.join(P.mediaDir, name), '');
  return name;
}
export function mediaChunk(name: string, data: string): true {
  const file = name.replace(/\//g, '');
  if (!file || !data) throw new Error("Couldn't save that video.");
  fs.appendFileSync(path.join(P.mediaDir, file), Buffer.from(data, 'base64'));
  return true;
}
export const mediaEnd = (name: string) => `fenmyrmedia://media/${name.replace(/\//g, '')}`;

// byte ranges, so videos can seek
export function serveMedia(req: Request): Response {
  const name = decodeURIComponent(new URL(req.url).pathname.split('/').pop() || ''),
    f = findMedia(name);
  let size = 0;
  try {
    if (f) size = fs.statSync(f).size;
    // ignores on purpose: a file that can't be read has no size, which is the 404 just below
  } catch {}
  if (!f || !size) return new Response('not found', { status: 404 });
  let start = 0,
    end = size - 1,
    partial = false;
  const r = req.headers.get('range');
  if (r?.startsWith('bytes=')) {
    const [a = '', b = ''] = r.slice(6).split('-', 2);
    partial = true;
    if (!a && b)
      start = Math.max(0, size - (Number(b) || 0)); // "bytes=-500": the last 500
    else {
      start = Number(a) || 0;
      if (b) end = Math.min(Number(b), size - 1);
    }
  }
  if (start > end) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const head: Record<string, string> = {
    'Content-Type': MIME[path.extname(name).slice(1).toLowerCase()] || 'application/octet-stream',
    'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
  };
  if (partial) head['Content-Range'] = `bytes ${start}-${end}/${size}`;
  const file = fs.createReadStream(f, { start, end });
  const chunks = file[Symbol.asyncIterator]();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await chunks.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel() {
      file.destroy();
    },
  });
  return new Response(body, {
    status: partial ? 206 : 200,
    headers: head,
  });
}
