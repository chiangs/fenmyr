// Deleting a project linked to a repo (#518) moves what Fenmyr keeps of it to the system's trash, so it can be got back
// from there. The prototypes' code went first, a prototype at a time (protoRemove.ts). In the repo, fenmyr/ goes: the
// boards, their pictures and the files that say how the project sits. The whole repo folder goes instead only when
// Fenmyr made it and nothing of anyone else's is in it. In Fenmyr's folder, the project's own boards (those in Not synced)
// and this computer's part of each repo board go together, in one folder named for the project.
import fs from 'node:fs';
import path from 'node:path';
import { projectOf } from '../shared/boardHome.ts';
import { mediaUsed } from '../shared/fenmyrStrip.ts';
import { HostError } from '../shared/hostError.ts';
import type { Ops } from '../shared/ops.ts';
import { BOARD_HOME, PROTOTYPES } from '../shared/repos.ts';
import { isAside } from './aside.ts';
import { boardFilesIn, copyFile, fileIn, findMedia, hereFile, isFile, library, repoBoards } from './boardPlaces.ts';
import { rewatch, unwatch } from './boardWatch.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import P from './paths.ts';
import { SHARED_FILES } from './protoStarter.ts';
import { forgetBoards, list } from './storage.ts';
import { isRecord, readJSON } from './util.ts';

type Trashed = Ops['projectTrash']['result'];

// What a new prototype's files leave in prototypes/ beside its own folder, and what installing and building add there.
const SCAFFOLD = new Set([...Object.keys(SHARED_FILES('')), 'node_modules', 'package-lock.json', 'dist']);

const entries = (dir: string) => {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
};

/** Whether a folder holds nothing but git's own and what Fenmyr put there, once the prototypes' code has gone. */
function onlyFenmyrs(root: string) {
  return entries(root).every(name => {
    if (name === '.git' || name === BOARD_HOME.top) return true;
    if (name !== PROTOTYPES) return false;
    const inside = path.join(root, PROTOTYPES);
    return entries(inside).every(n => SCAFFOLD.has(n) || (n === 'assets' && !entries(path.join(inside, n)).length));
  });
}

// a project's name as a folder's: no slashes, and nothing that hides it
const folderName = (name: string) =>
  `Fenmyr boards of ${
    name
      .replace(/[/\\\0]/g, '-')
      .replace(/^\.+/, '')
      .trim()
      .slice(0, 80) || 'a project'
  }`;

// The board files in Fenmyr's folder the project holds, and this computer's part of each of its boards in the repo.
function ownFiles(id: string, root: string, lib: ReturnType<typeof library>) {
  const rows = list(),
    boards = rows.flatMap(b =>
      projectOf(lib, rows, b.id) === id && isFile(fileIn(P.boardsDir, b.id)) ? [fileIn(P.boardsDir, b.id)] : [],
    ),
    here = boardFilesIn(repoBoards(root), false)
      .map(f => hereFile(path.basename(f, '.json')))
      .filter(isFile);
  return { boards, here, ids: rows.filter(b => projectOf(lib, rows, b.id) === id).map(b => b.id) };
}

// Gathers the files into `box`, as boards/ and here/, with a copy of each picture the boards name in media/. `moved` gets
// each file's new place and old one as it goes, so a stop part-way can put them back.
function gather(box: string, boards: readonly string[], here: readonly string[], moved: [string, string][]) {
  const put = (file: string, sub: string) => {
    const to = path.join(box, sub, path.basename(file));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(file, to);
    moved.push([to, file]);
  };
  for (const f of boards) {
    const board = readJSON(f);
    put(f, 'boards');
    for (const name of isRecord(board) ? mediaUsed([board]) : []) {
      const found = findMedia(name);
      if (found) copyFile(found, path.join(box, 'media', name));
    }
  }
  for (const f of here) put(f, 'here');
}

// The project's files in Fenmyr's folder, gathered and moved to the trash as one folder. When that fails, each file goes
// back where it was.
async function trashHere(
  name: string,
  boards: readonly string[],
  here: readonly string[],
  toTrash: (at: string) => Promise<void>,
) {
  const outer = fs.mkdtempSync(path.join(P.support, 'leaving-')),
    box = path.join(outer, name);
  const moved: [string, string][] = [];
  try {
    gather(box, boards, here, moved);
    await toTrash(box);
  } catch {
    for (const [now, was] of moved)
      try {
        fs.renameSync(now, was);
      } catch (e) {
        log('board-not-put-back', thrownFields(e));
      }
    throw new Error('The boards in Not synced couldn’t be moved to the trash, so they’re still here.');
  } finally {
    fs.rmSync(path.join(box, 'media'), { recursive: true, force: true });
    for (const dir of [path.join(box, 'boards'), path.join(box, 'here'), box, outer])
      try {
        fs.rmdirSync(dir);
        // ignores on purpose: a folder still holding a file that couldn't go back is left for the person to find
      } catch {}
  }
}

/** Moves a linked project's files to the trash. The repo side goes first: when it can't, nothing has changed. */
export async function trashProject(root: string, id: string, toTrash: (at: string) => Promise<void>): Promise<Trashed> {
  const lib = library(),
    project = lib.projects.find(p => p.id === id && p.repo?.path === root);
  if (!project?.repo) throw new HostError('missing', 'That project isn’t linked to that repo.');
  if (isAside(root)) return { kind: 'busy' };
  // read before the repo goes: its boards name the parts of them kept here
  const { boards, here, ids } = ownFiles(id, root, lib),
    whole = project.repo.made === true && onlyFenmyrs(root),
    inRepo = whole ? root : path.join(root, BOARD_HOME.top);
  if (fs.existsSync(inRepo))
    try {
      // Windows won't move a folder while one inside it is watched. Elsewhere the watch goes with the folder, and hears of
      // it again if the person puts it back
      if (process.platform === 'win32') unwatch(inRepo);
      await toTrash(inRepo);
    } catch {
      rewatch();
      throw new Error(
        whole
          ? 'The project’s folder couldn’t be moved to the trash, so the project is still here.'
          : 'The project’s boards in its repo couldn’t be moved to the trash, so the project is still here.',
      );
    }
  if (boards.length || here.length) await trashHere(folderName(project.name), boards, here, toTrash);
  forgetBoards(ids);
  return { kind: 'trashed', folder: whole };
}
