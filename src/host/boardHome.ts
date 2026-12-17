// Keeps each board's file at its home (#518; src/shared/boardHome.ts says which home that is). When a board's home
// changes, its file moves, with this computer's part and the pictures it names, so a board is in one place only. Every
// move writes the new file before the old one goes, so a stop or a failure part-way leaves a board in two places, never
// in none, and the next settle keeps the one at its home.
import fs from 'node:fs';
import path from 'node:path';
import { type Home, homeOf } from '../shared/boardHome.ts';
import { mediaUsed } from '../shared/fenmyrStrip.ts';
import { leaveOut, tooBig } from './bigPictures.ts';
import {
  boardFilesIn,
  copyFile,
  fileIn,
  findMedia,
  hereFile,
  inRepo,
  isFile,
  type Library,
  linkedRoots,
  moveFile,
  namesIn,
  readBoardFile,
  removeBoardFile,
  repoBoards,
  repoMedia,
  rootOf,
  writeBoardFile,
} from './boardPlaces.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import { keepOriginal, withPicturesMoved } from './oldPictures.ts';
import P from './paths.ts';
import { noteGone } from './repoCopies.ts';
import { isRecord, readJSONKeeping } from './util.ts';

/** A board's file, and how the board sits. */
export type Entry = { id: string; file: string; folder: string | null; parent: string | null };

const FENMYR: Home = { kind: 'fenmyr' };
export const dirOf = (home: Home) => (home.kind === 'repo' ? repoBoards(home.root) : P.boardsDir);

function outermost(placed: ReadonlyMap<string, Entry>, id: string) {
  const seen = new Set<string>();
  let outer = placed.get(id);
  for (let up = outer; up && !seen.has(up.id); up = up.parent ? placed.get(up.parent) : undefined) {
    seen.add(up.id);
    outer = up;
  }
  return outer;
}

/** Where a board's file belongs, given where it is now (`where`, or null for a board not saved yet). */
export function homeAt(lib: Library, placed: ReadonlyMap<string, Entry>, id: string, where: string | null): Home {
  // A folder this computer doesn't know yet is another computer's, or one the page hasn't saved yet: the board stays put.
  const folder = outermost(placed, id)?.folder;
  if (folder && !lib.folders.some(f => f.id === folder)) {
    const root = where && inRepo(where) ? rootOf(where) : null,
      project = root ? lib.projects.find(p => p.repo?.path === root) : undefined;
    return root && project ? { kind: 'repo', project: project.id, root } : FENMYR;
  }
  const home = homeOf(lib, [...placed.values()], id);
  // a repo folder that is gone gets no folders made where it was; the board waits in Fenmyr's until it is back
  return home.kind === 'repo' && !fs.existsSync(home.root) ? FENMYR : home;
}

// a board as it is read to move: one from before pictures had files of their own has them as files first
function readToMove(file: string): Record<string, unknown> | null {
  if (inRepo(file)) {
    const j = readBoardFile(file);
    return isRecord(j) ? j : null;
  }
  const j = readJSONKeeping(file);
  return isRecord(j) && typeof j.id === 'string' ? withPicturesMoved(file, j) : null;
}

/** Moves a board from `from` to `to`, writing `board` there when given and what `from` holds when not. A board leaving
 *  Fenmyr's folder for a repo is kept as it was for 30 days first. Answers with what the repo holds of it, or null. */
export function relocate(id: string, from: string, to: string, board?: Record<string, unknown>) {
  const moving = board ?? readToMove(from);
  if (!moving) return null;
  if (!inRepo(from) && inRepo(to) && isFile(from)) keepOriginal(from);
  const copy = writeBoardFile(to, moving);
  try {
    removeBoardFile(from, inRepo(to));
  } catch (e) {
    // in both places now; the next settle keeps the one at its home
    log('board-left-behind', { id, ...thrownFields(e) });
  }
  if (inRepo(from) && (!inRepo(to) || rootOf(from) !== rootOf(to))) noteGone(rootOf(from), id, 'notSynced');
  if (inRepo(to)) noteGone(rootOf(to), id, null);
  return copy;
}

// What names a picture outside this repo: boards in Fenmyr's folder and in the other repos, templates, and files kept
// aside. A file that can't be read could name anything. The originals kept for 30 days are left out: a picture they
// name is still found wherever it goes.
function namedOutside(root: string): Set<string> | 'anything' {
  const out = new Set<string>(),
    others = linkedRoots()
      .filter(r => r !== root)
      .map(repoBoards);
  for (const dir of [P.boardsDir, P.templatesDir, ...others])
    for (const f of boardFilesIn(dir)) {
      const names = namesIn(f);
      if (!names) return 'anything';
      for (const n of names) out.add(n);
    }
  return out;
}

const sameBytes = (a: string, b: string) => {
  try {
    return fs.statSync(a).size === fs.statSync(b).size && fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch {
    return false;
  }
};

/** Puts each picture a repo board names into that repo when it isn't there yet: moved from Fenmyr's media folder when
 *  nothing else names it, copied when something does, since each repo has to be whole without the others. A copy left in
 *  Fenmyr's folder beside one the repo has, as the copies before boards lived in repos left them, goes the same way. A
 *  picture over the repo's limit stays in Fenmyr's folder, with a note in the repo in its place. */
export function gatherMedia(root: string, copy: Record<string, unknown>) {
  let outside: Set<string> | 'anything' | null = null;
  for (const name of mediaUsed([copy])) {
    const to = path.join(repoMedia(root), name),
      here = path.join(P.mediaDir, name),
      found = findMedia(name);
    if (found && tooBig(found)) {
      try {
        leaveOut(root, name);
      } catch (e) {
        log('picture-not-left-out', { name, ...thrownFields(e) });
      }
      continue;
    }
    if (isFile(to)) {
      if (!isFile(here)) continue;
      outside ??= namedOutside(root);
      if (outside !== 'anything' && !outside.has(name) && sameBytes(here, to)) fs.rmSync(here, { force: true });
      continue;
    }
    if (!found) continue;
    outside ??= namedOutside(root);
    try {
      if (path.dirname(found) === P.mediaDir && outside !== 'anything' && !outside.has(name)) moveFile(found, to);
      else copyFile(found, to);
    } catch (e) {
      log('picture-not-moved-home', { name, ...thrownFields(e) });
    }
  }
}

/** Moves every board that isn't at its home there. Of a board in two places, the one in Fenmyr's folder is the one kept:
 *  a move that stopped part-way, or a save that couldn't reach its repo, left the newest there. The other is kept as it
 *  was for 30 days. True when a file moved. */
export function settleHomes(lib: Library, entries: readonly Entry[]): boolean {
  const placed = new Map<string, Entry>(),
    others = new Map<string, Entry[]>();
  for (const e of entries)
    if (!placed.has(e.id)) placed.set(e.id, e);
    else others.set(e.id, [...(others.get(e.id) ?? []), e]);
  let moved = false;
  for (const e of placed.values()) {
    try {
      const to = fileIn(dirOf(homeAt(lib, placed, e.id, e.file)), e.id);
      for (const extra of others.get(e.id) ?? []) {
        if (extra.file === to) continue;
        keepOriginal(extra.file);
        removeBoardFile(extra.file, true);
        if (inRepo(extra.file) && (!inRepo(to) || rootOf(extra.file) !== rootOf(to)))
          noteGone(rootOf(extra.file), e.id, 'notSynced');
        moved = true;
      }
      if (e.file !== to) {
        const copy = relocate(e.id, e.file, to);
        if (copy) gatherMedia(rootOf(to), copy);
        moved = true;
      }
      if (!inRepo(to)) fs.rmSync(hereFile(e.id), { force: true });
    } catch (e2) {
      log('board-not-moved-home', { id: e.id, ...thrownFields(e2) });
    }
  }
  return moved;
}

/** A project let go of its repo: each of its boards this computer knows comes back to Fenmyr's folder, whole. The repo
 *  keeps its files, which are the person's now. */
export function bringBack(root: string, lib: Library) {
  const known = new Set(lib.folders.map(f => f.id));
  for (const file of boardFilesIn(repoBoards(root), false)) {
    const board = readBoardFile(file);
    if (!isRecord(board) || typeof board.id !== 'string') continue;
    const back = fileIn(P.boardsDir, board.id);
    if (typeof board.folder === 'string' && !known.has(board.folder)) continue;
    try {
      // its pictures too, as copies: once the repo isn't linked, nothing looks for them there
      for (const name of mediaUsed([board])) {
        const there = path.join(repoMedia(root), name);
        if (!findMedia(name) && isFile(there)) copyFile(there, path.join(P.mediaDir, name));
      }
      if (!isFile(back)) writeBoardFile(back, board);
      fs.rmSync(hereFile(board.id), { force: true });
    } catch (e) {
      log('board-not-brought-back', { id: board.id, ...thrownFields(e) });
    }
  }
}
