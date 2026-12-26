// Where boards and pictures are on disk (#518). A board lives in Fenmyr's own folder or, when its home is a linked
// project's repo, in that repo's fenmyr/boards/, with this computer's part of it in Fenmyr's folder (herePart.ts). A
// picture lives in Fenmyr's media folder or in a repo's fenmyr/media/. Everything that turns a picture's name into a file
// asks findMedia, so a card's address stays the same wherever its picture goes.
import fs from 'node:fs';
import path from 'node:path';
import { copyParts } from '../shared/boardCopy.ts';
import { joinBoard, splitBoard } from '../shared/herePart.ts';
import { parseLibrary } from '../shared/model.ts';
import { BOARD_HOME } from '../shared/repos.ts';
import P from './paths.ts';
import { isRecord, jsonSafe, readJSON, readJSONKeeping, renameOver, writeAtomic } from './util.ts';

export type Library = ReturnType<typeof parseLibrary>;

/** A file's size and time, or '' when it isn't there: the same stamp means the same file. */
export const stamp = (file: string) => {
  try {
    const s = fs.statSync(file);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return '';
  }
};
export const isFile = (file: string) => {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
};

// read on every save, so it is parsed again only when the file changed
let cached: { at: string; lib: Library } | null = null;

/** The library as this computer last saved it. */
export function library(): Library {
  const at = stamp(P.foldersFile);
  if (cached?.at === at) return cached.lib;
  const lib = parseLibrary(readJSONKeeping(P.foldersFile) ?? []);
  cached = { at, lib };
  return lib;
}
/** The library was written: two writes in the same moment can share a stamp. */
export const forgetLibrary = () => {
  cached = null;
};

/** The folders of the linked projects' repos, once each. */
export const linkedRoots = (lib = library()) => [...new Set(lib.projects.flatMap(p => (p.repo ? [p.repo.path] : [])))];
export const repoBoards = (root: string) => path.join(root, BOARD_HOME.boards);
export const repoMedia = (root: string) => path.join(root, BOARD_HOME.media);
/** The repo a board file in a repo belongs to. */
export const rootOf = (file: string) =>
  path.resolve(path.dirname(file), ...BOARD_HOME.boards.split('/').map(() => '..'));
/** Every folder a board can be in. Fenmyr's own comes first, so it is the one that counts when a board is in two. */
export const boardDirs = (lib = library()) => [P.boardsDir, ...linkedRoots(lib).map(repoBoards)];

export const safe = (v: unknown) => String(v ?? 'x').replace(/[^\p{L}\p{N}-]/gu, '');
export const fileIn = (dir: string, id: string) => path.join(dir, `${safe(id)}.json`);
export const hereFile = (id: string) => fileIn(P.hereDir, id);
/** Whether a board's file is in a repo, and so keeps this computer's part apart. */
export const inRepo = (file: string) => path.dirname(file) !== P.boardsDir;
const idOf = (file: string) => path.basename(file, '.json');

// What Fenmyr itself last left of each board file, so the watcher can tell its own writes from anyone else's.
const left = new Map<string, string>();
const record = (file: string) => left.set(file, stamp(file));
/** Fenmyr itself just left this file as it is, as when it puts back what it set aside around git. */
export const noteLeft = record;
/** Whether a file isn't as Fenmyr last wrote it, without taking the change as seen. False for one it hasn't written. */
export const changedSince = (file: string) => left.has(file) && left.get(file) !== stamp(file);
/** Whether a board file isn't as Fenmyr last left it. It is taken as seen, so the same change is told once. */
export function fromOutside(file: string) {
  const now = stamp(file);
  if (left.get(file) === now) return false;
  left.set(file, now);
  return true;
}

/** A board from its file, with this computer's part joined when the file is in a repo. */
export function readBoardFile(file: string): unknown {
  const j = readJSONKeeping(file);
  return isRecord(j) && inRepo(file) ? joinBoard(j, readJSON(hereFile(idOf(file)))) : j;
}

let written: (file: string, board: Record<string, unknown>) => void = () => {};
/** Sets what hears of each board file Fenmyr writes, with the board it now holds. */
export const onBoardWritten = (fn: typeof written) => {
  written = fn;
};

/** Writes a board as its file: whole in Fenmyr's folder, and in a repo as every computer has it, with this computer's
 *  part apart. Answers with what the repo holds, or null in Fenmyr's folder. */
export function writeBoardFile(file: string, board: Record<string, unknown>): Record<string, unknown> | null {
  if (!inRepo(file)) {
    writeAtomic(file, jsonSafe(board));
    record(file);
    written(file, board);
    return null;
  }
  const { copy, here } = splitBoard(board);
  writeAtomic(hereFile(idOf(file)), jsonSafe(here));
  writeAtomic(file, copyParts(copy));
  record(file);
  written(file, board);
  return copy;
}

/** Takes a board's file away, and its part for this computer unless the board is still in a repo somewhere else. */
export function removeBoardFile(file: string, keepHere = false) {
  fs.rmSync(file, { force: true });
  record(file);
  if (inRepo(file) && !keepHere) fs.rmSync(hereFile(idOf(file)), { force: true });
}

/** The file a picture, a sound or a video of that name is, in Fenmyr's media folder or a linked repo's; null when it is
 *  in neither. */
export function findMedia(name: string): string | null {
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) return null;
  for (const dir of [P.mediaDir, ...linkedRoots().map(repoMedia)]) {
    const file = path.join(dir, name);
    if (isFile(file)) return file;
  }
  return null;
}

/** Copies a file whole: the copy has its name only once it is all there. */
export function copyFile(from: string, to: string) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const tmp = `${to}.tmp`;
  fs.copyFileSync(from, tmp);
  renameOver(tmp, to);
}

/** Moves a file: a rename on one drive; across drives a whole copy first and the old one taken away after, so a stop
 *  part-way leaves it in one place or both, never in neither. */
export function moveFile(from: string, to: string) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    renameOver(from, to);
  } catch (e) {
    if (!isRecord(e) || e.code !== 'EXDEV') throw e;
    copyFile(from, to);
    fs.rmSync(from);
  }
}

const MEDIA_URL = /fenmyrmedia:\/\/media\/([A-Za-z0-9][A-Za-z0-9_.-]*)/g;
const named = new Map<string, { at: string; names: Set<string> }>();

/** Every picture, sound or video a file names anywhere in it, read again only when the file changed. null when it can't
 *  be read, which a caller about to take a file away must take as naming anything. */
export function namesIn(file: string): Set<string> | null {
  const at = stamp(file),
    had = named.get(file);
  if (had && had.at === at) return had.names;
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  const names = new Set([...text.matchAll(MEDIA_URL)].map(m => m[1] ?? ''));
  named.set(file, { at, names });
  return names;
}

/** The board files in a folder, with what keepAside left of those that didn't parse; none when it can't be read. */
export function boardFilesIn(dir: string, kept = true) {
  try {
    return fs
      .readdirSync(dir)
      .filter(f => f.endsWith('.json') || (kept && /\.json\.bad-\d+$/.test(f)))
      .map(f => path.join(dir, f));
  } catch {
    return [];
  }
}
