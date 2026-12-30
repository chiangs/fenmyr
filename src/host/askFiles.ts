import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FILE_KINDS,
  type FileKind,
  kindOf,
  MAX_CHAT_SKETCHES,
  MAX_FILE_NAME,
  MAX_FILES,
  NOT_SENT,
  tooBig,
  tooMany,
  wrongKind,
} from '../shared/askFiles.ts';
import { MAX_PICTURES } from '../shared/contextFit.ts';
import { HostError } from '../shared/hostError.ts';
import type { NoPicture } from '../shared/ops.ts';
import { isRecord, strings, text } from './util.ts';

// The files a person added to one message, checked by their bytes and written where only that request's Claude Code
// can read them. Every request runs in the same folder, so Claude Code keeps one project for Myra rather than one per
// question.
export const ASK_ROOT = path.join(os.tmpdir(), askFolder(os.userInfo()));

/** The name of that folder, one for each person on the computer. Windows gives everyone the uid -1, so there it comes from
 *  the user name, as a sum and not as it is, since the path can end up in the log that goes with a bug report. */
export function askFolder({ uid, username }: { uid: number; username: string }) {
  if (uid !== -1) return `fenmyr-ask-${uid}`;
  return `fenmyr-ask-${createHash('sha256').update(username).digest('hex').slice(0, 16)}`;
}

export type Added = { name: string; kind: FileKind; ext: string; bytes: Buffer };
/** A picture of a card on the board, with the card's id. */
export type CardFile = Added & { id: string };
type Written<T> = { dir: string; files: (T & { path: string })[] };

const PICTURES: { ext: string; is: (b: Buffer) => boolean }[] = [
  { ext: 'png', is: b => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) },
  { ext: 'jpg', is: b => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) },
  { ext: 'gif', is: b => b.subarray(0, 4).toString('latin1') === 'GIF8' },
  {
    ext: 'webp',
    is: b => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
];
const utf8 = new TextDecoder('utf-8', { fatal: true });
const isText = (b: Buffer) => {
  try {
    return !utf8.decode(b).includes('\0');
  } catch {
    return false;
  }
};
const DATA_URL = /^data:[^,]*;base64,([A-Za-z0-9+/=]*)$/;

const refuse = (why: string) => new HostError('not-sent', `${NOT_SENT} ${why}`);

// A data: URL's bytes, 'big' when there are more than `max`, or null when it isn't base64. base64 is a third longer than
// the bytes it holds, so a far longer string is too big before it is decoded.
function bytesOf(data: string, max: number): Buffer | 'big' | null {
  if (data.length > max * 1.4 + 200) return 'big';
  const b64 = DATA_URL.exec(data)?.[1];
  if (b64 === undefined) return null;
  const bytes = Buffer.from(b64, 'base64');
  return bytes.length > max ? 'big' : bytes;
}

// the kind of picture the bytes are, by their first bytes and not by any name, or undefined for anything else
const pictureExt = (bytes: Buffer) => PICTURES.find(p => p.is(bytes))?.ext;

function parseOne(f: unknown): Added {
  const name = path.basename(text(isRecord(f) ? f.name : '')).slice(0, MAX_FILE_NAME) || 'file',
    kind = kindOf(name);
  if (!kind) throw refuse(wrongKind(name));
  const bytes = bytesOf(text(isRecord(f) ? f.data : ''), FILE_KINDS[kind].maxBytes);
  if (bytes === 'big') throw refuse(tooBig(name, kind));
  if (bytes === null) throw refuse(`“${name}” couldn’t be read.`);
  if (kind === 'text') {
    if (!isText(bytes)) throw refuse(`“${name}” isn’t plain text.`);
    return { name, kind, ext: 'txt', bytes };
  }
  const ext = pictureExt(bytes);
  if (!ext) throw refuse(`“${name}” isn’t a PNG, JPEG, WebP or GIF picture.`);
  return { name, kind, ext, bytes };
}

/** Reads the files from the renderer, or throws the reason one can't go, in words for the person. */
export function parseFiles(list: unknown): Added[] {
  const raw = Array.isArray(list) ? list : [];
  if (raw.length > MAX_FILES) throw refuse(tooMany);
  return raw.map(parseOne);
}

/** Reads the pictures of pen strokes the window drew for a question. The app made them, not the person, so one that is
 *  wrong is left out without a word, and there are never more than MAX_CHAT_SKETCHES. Never throws. */
export function parseSketches(list: unknown): Added[] {
  const kept: Added[] = [];
  for (const f of Array.isArray(list) ? list : []) {
    if (kept.length >= MAX_CHAT_SKETCHES) break;
    try {
      const one = parseOne(f);
      if (one.ext === 'png') kept.push(one);
      // ignores on purpose: a sketch that can't be read is left out and the others are kept
    } catch (_e) {}
  }
  return kept;
}

/** Reads the pictures of the selected image cards and wireframe screens the window made for a question, each with its
 *  card's id. The app made them, so one that isn't a PNG, JPEG, GIF or WebP within the picture size limit, by its bytes,
 *  is left out without a word, and there are never more than MAX_PICTURES. Never throws. */
export function parseCardPictures(list: unknown): CardFile[] {
  const kept: CardFile[] = [];
  for (const p of Array.isArray(list) ? list : []) {
    if (kept.length >= MAX_PICTURES) break;
    if (!isRecord(p) || typeof p.id !== 'string' || !p.id || typeof p.name !== 'string' || !p.name) continue;
    const bytes = bytesOf(text(p.data), FILE_KINDS.picture.maxBytes),
      ext = bytes instanceof Buffer ? pictureExt(bytes) : undefined;
    if (bytes instanceof Buffer && ext)
      kept.push({ id: p.id.slice(0, 80), name: p.name.slice(0, 120), kind: 'picture', ext, bytes });
  }
  return kept;
}

/** The selected cards whose picture the window didn't send, by why, each list cut to a size a prompt can carry. */
export function parseNoPicture(x: unknown): NoPicture {
  const ids = (key: string) =>
    strings(isRecord(x) ? x[key] : [])
      .slice(0, 100)
      .map(id => id.slice(0, 80));
  return { unseen: ids('unseen'), sketched: ids('sketched'), tooBig: ids('tooBig'), over: ids('over') };
}

/** Writes the files into a folder of their own under ASK_ROOT, named by number so a name can't reach outside it. */
export function writeFiles<T extends Added>(files: readonly T[]): Written<T> {
  const dir = path.join(ASK_ROOT, randomUUID());
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return {
    dir,
    files: files.map((f, i) => {
      const file = path.join(dir, `${i + 1}.${f.ext}`);
      fs.writeFileSync(file, f.bytes, { mode: 0o600 });
      return { ...f, path: file };
    }),
  };
}
