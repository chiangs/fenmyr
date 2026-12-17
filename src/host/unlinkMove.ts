// A project let go of its repo (#518): its boards come back into Fenmyr's folder whole, with this computer's part of each
// and the pictures they name, and their files leave the repo, so each board is in one place again. The prototypes' code is
// the repo's, and stays. Fenmyr's folder is written before the library lets go of the repo, and the repo's files are
// taken away only after, so a failure part-way leaves the project linked, or a board in two places, never in none.
import fs from 'node:fs';
import path from 'node:path';
import { homeOf } from '../shared/boardHome.ts';
import { mediaUsed } from '../shared/fenmyrStrip.ts';
import { HostError } from '../shared/hostError.ts';
import { BOARD_HOME, TOO_BIG } from '../shared/repos.ts';
import { isAside } from './aside.ts';
import {
  boardFilesIn,
  copyFile,
  fileIn,
  hereFile,
  isFile,
  type Library,
  moveFile,
  namesIn,
  readBoardFile,
  repoBoards,
  repoMedia,
  writeBoardFile,
} from './boardPlaces.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import P from './paths.ts';
import { isRecord } from './util.ts';

/** The boards on their way back from a repo: written in Fenmyr's folder, still in the repo. */
export type Moving = { root: string; ids: string[]; files: string[] };

const text = (v: unknown) => (typeof v === 'string' ? v : null);

// Each project still here whose repo no project links any more. A deleted project's files went to the trash first
// (projectTrash.ts), so it has none to bring back.
function letGo(was: Library, now: Library) {
  const linked = new Set(now.projects.flatMap(p => (p.repo ? [p.repo.path] : [])));
  return was.projects.flatMap(p =>
    p.repo && !linked.has(p.repo.path) && now.projects.some(x => x.id === p.id) ? [p.repo.path] : [],
  );
}

const rmQuietly = (file: string) => {
  try {
    fs.rmSync(file, { force: true });
  } catch (e) {
    log('file-not-removed', thrownFields(e));
  }
};

// Writes in Fenmyr's folder each board the repo holds for its project, whole, and each picture they name that Fenmyr's
// folder lacks. A board another computer put there, in a folder this one doesn't know, isn't this project's here, and
// stays. All or nothing: what it wrote is taken away again when any of it fails.
function bringBack(root: string, was: Library): Moving {
  const read = boardFilesIn(repoBoards(root), false)
      .sort()
      .flatMap(file => {
        const board = readBoardFile(file);
        return isRecord(board) && typeof board.id === 'string' ? [{ file, id: board.id, board }] : [];
      }),
    placed = read.map(({ id, board }) => ({ id, folder: text(board.folder), parent: text(board.parent) })),
    mine = read.filter(({ id }) => {
      const home = homeOf(was, placed, id);
      return home.kind === 'repo' && home.root === root;
    }),
    wrote: string[] = [];
  try {
    for (const { id, board } of mine) {
      for (const name of mediaUsed([board])) {
        const there = path.join(repoMedia(root), name),
          here = path.join(P.mediaDir, name);
        if (isFile(here) || !isFile(there)) continue;
        copyFile(there, here);
        wrote.push(here);
      }
      const back = fileIn(P.boardsDir, id);
      // one there already is newer, left by a move that stopped part-way, as settleHomes takes it
      if (isFile(back)) continue;
      writeBoardFile(back, board);
      wrote.push(back);
    }
  } catch (e) {
    log('boards-not-brought-back', thrownFields(e));
    for (const f of wrote) rmQuietly(f);
    throw new HostError(
      'failed',
      'Fenmyr couldn’t move this project’s boards back to its own folder, so the project is still linked to its repo.',
    );
  }
  return { root, ids: mine.map(m => m.id), files: mine.map(m => m.file) };
}

/** Brings back the boards of each project that lets go of its repo in `now`, before the library that says so is written.
 *  Throws, with nothing written, when any can't be: the project then stays linked. */
export function bringBackFirst(was: Library, now: Library): Moving[] {
  const done: Moving[] = [];
  for (const root of letGo(was, now)) {
    if (isAside(root))
      throw new HostError('failed', 'Git is still working in this project’s repo. Try again once it has finished.');
    done.push(bringBack(root, was));
  }
  return done;
}

// what the boards left in the repo name, or 'anything' when one can't be read
function namedBy(files: readonly string[]) {
  const named = new Set<string>();
  for (const f of files) {
    const names = namesIn(f);
    if (!names) return 'anything';
    for (const n of names) named.add(n);
  }
  return named;
}

/** Once the library has let go of the repo: the boards brought back leave it, with this computer's parts, and so do the
 *  pictures and notes nothing left there names, and the files that say how the project sits. A picture no board names
 *  goes to Fenmyr's folder, whose own sweep decides on it. Each failure is logged and leaves that file where it was. */
export function clearRepo({ root, ids, files }: Moving) {
  for (const [i, file] of files.entries()) {
    rmQuietly(file);
    rmQuietly(hereFile(ids[i] ?? ''));
  }
  const left = boardFilesIn(repoBoards(root)),
    named = namedBy(left),
    media = repoMedia(root);
  let names: string[] = [];
  try {
    names = fs.readdirSync(media);
    // ignores on purpose: a repo with no pictures has no media folder
  } catch {}
  for (const name of names) {
    const picture = name.endsWith(TOO_BIG) ? name.slice(0, -TOO_BIG.length) : name,
      file = path.join(media, name);
    if (named === 'anything' || named.has(picture)) continue;
    try {
      if (name !== picture || isFile(path.join(P.mediaDir, name))) fs.rmSync(file, { force: true });
      else moveFile(file, path.join(P.mediaDir, name));
    } catch (e) {
      log('picture-left-in-repo', thrownFields(e));
    }
  }
  if (!left.length) for (const rel of [BOARD_HOME.project, BOARD_HOME.attributes]) rmQuietly(path.join(root, rel));
  for (const rel of [BOARD_HOME.boards, BOARD_HOME.media, BOARD_HOME.top])
    try {
      fs.rmdirSync(path.join(root, rel));
      // ignores on purpose: a folder with anything left in it stays, and one already gone is fine
    } catch {}
}
