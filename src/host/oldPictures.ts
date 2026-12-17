// A board or a template saved before pictures had files of their own holds them in its JSON. When one is read, each picture
// in it is moved to a file and the JSON keeps the address. The file as it was is kept beside, for ORIGINAL_DAYS.
import fs from 'node:fs';
import path from 'node:path';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import { keepMedia } from './mediaKeep.ts';
import P from './paths.ts';
import { isRecord, jsonSafe, writeAtomic } from './util.ts';

const ORIGINAL_DAYS = 30;

// a card's own picture or sound, a video's still and a picture in a doc, wherever in the card it is; what can't be kept as
// a file stays as it is
function atFiles(v: unknown, moved: { n: number }): unknown {
  if (Array.isArray(v)) return v.map(x => atFiles(x, moved));
  if (!isRecord(v)) return v;
  return Object.fromEntries(
    Object.entries(v).map(([k, x]) => {
      if ((k !== 'src' && k !== 'poster') || typeof x !== 'string' || !x.startsWith('data:'))
        return [k, atFiles(x, moved)];
      try {
        const address = keepMedia(x);
        moved.n++;
        return [k, address];
      } catch (e) {
        log('picture-kept-in-board', thrownFields(e));
        return [k, x];
      }
    }),
  );
}

/** Keeps `file` as it is now in the originals folder, under its folder's name and the time, for ORIGINAL_DAYS: as `whole`
 *  holds it when given, which for a board in a repo is the board with this computer's part joined. */
export function keepOriginal(file: string, whole?: unknown) {
  const dir = path.join(P.originalsDir, path.basename(path.dirname(file))),
    stamp = new Date().toISOString().replace(/[:.]/g, '-'),
    copy = path.join(dir, `${path.basename(file, '.json')}.${stamp}.json`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(copy, isRecord(whole) ? jsonSafe(whole) : fs.readFileSync(file), { flush: true });
}

/** What `file` holds, with its pictures in files. Each is on the disk before the JSON that names it is written, so a stop
 *  at any point leaves a file that has its pictures, and the next read goes on from there. */
export function withPicturesMoved<T extends Record<string, unknown>>(file: string, stored: T): T {
  const moved = { n: 0 },
    out: T = { ...stored };
  for (const k of ['cards', 'tray']) if (Array.isArray(stored[k])) Reflect.set(out, k, atFiles(stored[k], moved));
  if (!moved.n) return stored;
  try {
    const { atime, mtime } = fs.statSync(file);
    keepOriginal(file);
    writeAtomic(file, jsonSafe(out));
    // the lists of boards go by when a person last changed one
    fs.utimesSync(file, atime, mtime);
    return out;
  } catch (e) {
    log('pictures-not-moved', thrownFields(e));
    return stored;
  }
}

/** Removes the originals kept long enough, and answers with those that are left, which can name files of their own. */
export function originalsLeft(): string[] {
  if (!fs.existsSync(P.originalsDir)) return [];
  const files = fs
      .readdirSync(P.originalsDir, { recursive: true, withFileTypes: true })
      .filter(e => e.isFile())
      .map(e => path.join(e.parentPath, e.name)),
    old = Date.now() - ORIGINAL_DAYS * 86400 * 1000;
  return files.filter(f => {
    if (fs.statSync(f).mtimeMs >= old) return true;
    fs.rmSync(f);
    return false;
  });
}
