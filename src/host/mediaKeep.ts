// Keeps a picture or a sound that comes as a data: URL as a file in the media folder, named by what is in it, so the same
// picture is one file however many cards show it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import { findMedia } from './boardPlaces.ts';
import { EXT_OF } from './mediaTypes.ts';
import P from './paths.ts';
import { renameOver } from './util.ts';

const DATA_URL = /^data:([a-z]+\/[a-z0-9.+-]+)((?:;[^;,]*)*),/i;

const unpadded = (b64: string) => b64.replace(/=+$/, '');

function bytesIn(data: string): { ext: string; bytes: Buffer } {
  const head = DATA_URL.exec(data.slice(0, 200)),
    ext = EXT_OF[head?.[1]?.toLowerCase() ?? ''];
  if (!head || !ext) throw new HostError('bad-args', 'data must be a picture or a sound as a data: URL.');
  const body = data.slice(head[0].length),
    base64 = head[2]?.toLowerCase().endsWith(';base64') === true;
  let bytes: Buffer;
  try {
    bytes = base64 ? Buffer.from(body, 'base64') : Buffer.from(decodeURIComponent(body));
  } catch {
    throw new HostError('bad-args', 'data could not be read as a data: URL.');
  }
  // Node skips what isn't base64 and stops at a stray =, so a damaged picture would be kept short without a word
  if (base64 && unpadded(bytes.toString('base64')) !== unpadded(body))
    throw new HostError('bad-args', 'data is not whole base64.');
  if (!bytes.length) throw new HostError('bad-args', 'data has no picture or sound in it.');
  return { ext, bytes };
}

const holds = (file: string, bytes: Buffer) => {
  try {
    return fs.readFileSync(file).equals(bytes);
  } catch {
    return false;
  }
};

const touch = (file: string) => {
  // it may be an old file nothing uses any more, which the next sweep would take before a board that names it is saved
  const now = new Date();
  fs.utimesSync(file, now, now);
};

/** A file just written to the media folder as `name`, which was called `old` where it came from and holds `hash`. When
 *  `old` is the name its content gives it here, it goes by that one, and is dropped for the file of that name if there is
 *  one. isNew: a file was made under the name it answers with, beside the one written. */
export function adoptMedia(name: string, old: string, hash: string): { name: string; isNew: boolean } {
  const ext = path.extname(old).slice(1);
  if (old !== `${hash}.${ext}` || !Object.values(EXT_OF).includes(ext)) return { name, isNew: false };
  const from = path.join(P.mediaDir, name),
    there = findMedia(old);
  if (there && holds(there, fs.readFileSync(from))) {
    touch(there);
    fs.rmSync(from);
    return { name: old, isNew: false };
  }
  renameOver(from, path.join(P.mediaDir, old));
  return { name: old, isNew: true };
}

/** Writes the file and answers with its address. A board drops its own copy for that address, so the file is on the disk
 *  and reads back the same before it has its name. */
export function keepMedia(data: string): string {
  const { ext, bytes } = bytesIn(data),
    name = `${crypto.createHash('sha256').update(bytes).digest('hex')}.${ext}`,
    file = path.join(P.mediaDir, name),
    there = findMedia(name);
  // a picture a repo's board already holds is that one, wherever it is
  if (there && holds(there, bytes)) touch(there);
  else {
    const tmp = `${file}.tmp`;
    fs.mkdirSync(P.mediaDir, { recursive: true });
    fs.writeFileSync(tmp, bytes, { flush: true });
    if (!holds(tmp, bytes)) {
      fs.rmSync(tmp, { force: true });
      throw new Error("Couldn't save that picture.");
    }
    renameOver(tmp, file);
  }
  return `fenmyrmedia://media/${name}`;
}
