import fs from 'node:fs';
import path from 'node:path';
import { projectOf } from '../shared/boardHome.ts';
import { parseLibrary } from '../shared/model.ts';
import type { Board, BoardSummary, Template } from '../shared/ops.ts';
import { readProto } from '../shared/repos.ts';
import { storedBoard, storedLibrary } from '../shared/stored.ts';
import { anyAside, asideBoard, isAside, leftAside, putBack, wait } from './aside.ts';
import { dirOf, type Entry, gatherMedia, homeAt, relocate, settleHomes } from './boardHome.ts';
import { readFrom, writeRepoBoard } from './boardOutside.ts';
import {
  boardDirs,
  boardFilesIn,
  fileIn,
  forgetLibrary,
  hereFile,
  inRepo,
  isFile,
  library,
  linkedRoots,
  onBoardWritten,
  readBoardFile,
  removeBoardFile,
  rootOf,
  safe,
  writeBoardFile,
} from './boardPlaces.ts';
import { rewatch } from './boardWatch.ts';
import { thrownFields } from './callLog.ts';
import { gitPath } from './inside.ts';
import { log } from './log.ts';
import { sweepUnused } from './mediaSweep.ts';
import { withPicturesMoved } from './oldPictures.ts';
import P from './paths.ts';
import { noteGone, projectsInStep, sweepRepoMedia } from './repoCopies.ts';
import { noteAgain } from './repoReadAt.ts';
import { bringBackFirst, clearRepo } from './unlinkMove.ts';
import { isRecord, jsonSafe, readJSONKeeping, writeAtomic } from './util.ts';

const stringOr = <T>(v: unknown, otherwise: T) => (typeof v === 'string' ? v : otherwise);
const isBoard = (j: unknown): j is Board => isRecord(j) && typeof j.id === 'string';
const isTemplate = (t: unknown): t is Template =>
  isRecord(t) && typeof t.id === 'string' && t.id !== '' && typeof t.name === 'string' && Array.isArray(t.cards);
const jsonFiles = (dir: string) => fs.readdirSync(dir).filter(f => f.endsWith('.json'));
const stamp = (f: string) => {
  try {
    const st = fs.statSync(f);
    return { mtimeMs: st.mtimeMs, key: `${st.mtimeMs}:${st.size}` };
  } catch {
    return null;
  }
};

// boards with pictures can be many MB, so each board's summary is kept until its file changes (same size and time = same
// board); a repo board's part for this computer counts too, since its grants and clashes are there
const summaries = new Map<string, { key: string; row: BoardSummary }>();
// which vaults a board may read on its own (only those with a folder ticked), for the list in Settings → Connections → Obsidian vaults
function grantSummary(raw: unknown): Pick<BoardSummary, 'vaultAccess'> {
  if (!Array.isArray(raw)) return {};
  const out: { vault: string; ai: boolean }[] = [];
  for (const g of raw)
    if (isRecord(g) && typeof g.vault === 'string' && Array.isArray(g.folders) && g.folders.length)
      out.push({ vault: g.vault, ai: g.ai === true });
  return { vaultAccess: out };
}
function rowOf(j: Record<string, unknown>, mtimeMs: number): BoardSummary {
  const base = {
      id: stringOr(j.id, ''),
      name: stringOr(j.name, 'Untitled'),
      color: stringOr(j.color, 'pink'),
      folder: stringOr(j.folder, null),
      parent: stringOr(j.parent, null),
      updated: mtimeMs / 1000,
      ...grantSummary(j.vaultAccess),
      ...(Array.isArray(j.clashes) && j.clashes.length ? { clashes: j.clashes.length } : {}),
      ...(Array.isArray(j.clashes) && j.clashes.some(c => isRecord(c) && c.kind === 'removedThere')
        ? { goneThere: true as const }
        : {}),
    },
    proto = j.kind === 'prototype' ? readProto(j.proto) : null;
  return proto ? { ...base, kind: 'prototype', dir: proto.dir } : base;
}
const keyOf = (file: string, st: { key: string }) =>
  inRepo(file) ? `${st.key}|${stamp(hereFile(path.basename(file, '.json')))?.key}` : st.key;
function summaryOf(file: string): BoardSummary | null {
  const st = stamp(file);
  if (!st) return null;
  const key = keyOf(file, st),
    known = summaries.get(file);
  if (known?.key === key) return known.row;
  const j = readBoardFile(file);
  if (!isRecord(j)) return null;
  const row = rowOf(j, st.mtimeMs);
  summaries.set(file, { key, row });
  return row;
}
// a board Fenmyr has just written is summed up from what it wrote, so the list asked for after each save doesn't read a
// big board's file back
onBoardWritten((file, board) => {
  const st = stamp(file);
  if (st) summaries.set(file, { key: keyOf(file, st), row: rowOf(board, st.mtimeMs) });
});

// Boards deleted while their repo's folder was away (a drive not plugged in, a folder renamed): their files are taken
// away when it is back.
const deletedAway = new Set<string>();
// where each board was last seen, kept while its folder is away
const lastSeen = new Map<string, string>();

// Where each board's file is and how it sits, by id, for working out homes on each save without reading every board.
// Kept up to date by Fenmyr's own saves and removals; forgotten when boards change from outside.
let placed: Map<string, Entry> | null = null;

// Every board file in every home, a board in two places twice, Fenmyr's folder first.
function scan(): { entry: Entry; row: BoardSummary }[] {
  const found: { entry: Entry; row: BoardSummary }[] = [],
    seen = new Set<string>();
  let buried = false;
  for (const dir of boardDirs())
    for (const file of boardFilesIn(dir, false)) {
      if (deletedAway.delete(file)) {
        removeBoardFile(file);
        noteGone(rootOf(file), path.basename(file, '.json'), 'deleted');
        buried = true;
        continue;
      }
      seen.add(file);
      const row = summaryOf(file);
      if (row) found.push({ entry: { id: row.id, file, folder: row.folder, parent: row.parent }, row });
    }
  // a repo whose folder is away (a drive not plugged in, a folder moved) keeps its boards in the list as they were last
  // seen, so they don't vanish until it is back; they open once it is
  const away = new Set(linkedRoots().filter(r => !fs.existsSync(r)));
  for (const [file, { row }] of summaries)
    if (!seen.has(file) && away.has(rootOf(file)) && !deletedAway.has(file)) {
      seen.add(file);
      found.push({ entry: { id: row.id, file, folder: row.folder, parent: row.parent }, row });
    }
  for (const f of summaries.keys()) if (!seen.has(f)) summaries.delete(f);
  placed = new Map();
  for (const { entry } of found)
    if (!placed.has(entry.id)) {
      placed.set(entry.id, entry);
      lastSeen.set(entry.id, entry.file);
    }
  if (buried) inStep();
  return found;
}
function placements(): Map<string, Entry> {
  if (!placed) scan();
  return placed ?? new Map();
}

/** Boards changed from outside: where they are is read again. */
export const forget = () => {
  placed = null;
};

/** The boards this computer has saved itself: in Fenmyr's folder, or in a repo with this computer's part beside. One
 *  that is in a repo's folder only because git put it there is another computer's until it is read in. */
export const ownBoards = () =>
  new Set(scan().flatMap(({ entry }) => (!inRepo(entry.file) || isFile(hereFile(entry.id)) ? [entry.id] : [])));

export function list(): BoardSummary[] {
  const rows = new Map<string, BoardSummary>();
  for (const { row } of scan()) if (!rows.has(row.id)) rows.set(row.id, row);
  return [...rows.values()].sort((a, b) => b.updated - a.updated);
}

/** The board's file, in whichever home it is; Fenmyr's folder first, as the list has it. */
export const locate = (id: string) =>
  boardDirs()
    .map(dir => fileIn(dir, id))
    .find(f => fs.existsSync(f)) ?? null;

export function load(id: string): Board | null {
  const file = locate(id);
  if (!file) return null;
  if (!inRepo(file)) {
    const j = readBoardFile(file);
    return isBoard(j) ? withPicturesMoved(file, j) : null;
  }
  // while git runs in its repo, the file there may be git's: the board is what was set aside
  const root = rootOf(file),
    held = asideBoard(root, gitPath(root, file), id);
  if (held !== undefined) return isBoard(held) ? held : null;
  const j = readBoardFile(file);
  if (!isBoard(j)) return null;
  readFrom(file, j);
  return j;
}

// the repo a board file is in when that repo's boards are aside while git runs, so nothing is written there meanwhile
const asideAt = (file: string | null | undefined) =>
  file && inRepo(file) && isAside(rootOf(file)) ? rootOf(file) : null;

// While a repo's boards are aside, settling, writing the project files and sweeping pictures wait: each reads or writes
// the repo's folder, which is git's until the boards are back. What waited runs once no repo's boards are aside.
const later: { settle: boolean; sweep: readonly string[] | null } = { settle: false, sweep: null };
function inStep(lib = library()) {
  if (anyAside()) later.settle = true;
  else projectsInStep(lib, [...placements().values()]);
}
function afterAside() {
  if (anyAside()) return;
  const { settle: settleNow, sweep } = later;
  later.settle = false;
  later.sweep = null;
  if (settleNow) settle();
  if (sweep) sweepMedia(sweep);
}

/** Puts a repo's boards back after git, then makes the saves and removals that waited, in order, and what else waited.
 *  `keep` leaves a copy of what was held beside, as when some can't go back. */
export function putBackAside(root: string, keep = false) {
  placed = null;
  putBack(root, change => (change.kind === 'save' ? save(change.board) : remove(change.id)), keep);
  afterAside();
}

/** Puts back what is still aside from a run of the app that stopped while git ran, for each repo that is here, before
 *  anything else is written there. */
export function putBackLeft() {
  for (const root of leftAside()) if (fs.existsSync(root)) putBackAside(root);
}

// Every board at its home, and each linked project's file in step. Run at start, which is how a linked project's boards
// saved before they lived in its repo move there, when the library changes, and when a save moves a board.
export function settle() {
  putBackLeft();
  if (anyAside()) {
    later.settle = true;
    return;
  }
  const lib = library();
  try {
    const entries = scan().map(f => f.entry);
    if (settleHomes(lib, entries)) scan();
    inStep(lib);
  } catch (e) {
    log('boards-not-settled', thrownFields(e));
  }
  rewatch();
}

export function save(board: unknown): true {
  // a board with no id would be written as x.json, over whichever board had no id before it
  if (!isRecord(board) || typeof board.id !== 'string' || !board.id) throw new Error('bad board');
  putBackLeft();
  const id = board.id,
    lib = library(),
    map = placements(),
    was = map.get(id),
    where = was && fs.existsSync(was.file) ? was.file : locate(id),
    now: Entry = { id, file: where ?? '', folder: stringOr(board.folder, null), parent: stringOr(board.parent, null) };
  map.set(id, now);
  const to = fileIn(dirOf(homeAt(lib, map, id, where)), id),
    aside = asideAt(was?.file) ?? asideAt(where) ?? asideAt(to);
  if (aside) {
    if (was) map.set(id, was);
    else map.delete(id);
    wait(aside, { kind: 'save', board });
    return true;
  }
  try {
    const copy =
      where && where !== to
        ? relocate(id, where, to, board)
        : inRepo(to)
          ? writeRepoBoard(to, board)
          : writeBoardFile(to, board);
    now.file = to;
    if (copy) gatherMedia(rootOf(to), copy);
  } catch (e) {
    // a repo that can't be written never loses a save: the board waits in Fenmyr's folder, and settles once it can
    if (!inRepo(to)) throw e;
    log('board-saved-in-fenmyr', { id, ...thrownFields(e) });
    now.file = fileIn(P.boardsDir, id);
    writeBoardFile(now.file, board);
  }
  lastSeen.set(id, now.file);
  if (!was || where !== now.file || was.folder !== now.folder || was.parent !== now.parent) {
    settle();
    if (where && inRepo(where) && where !== now.file) sweepRepoMedia(rootOf(where));
  }
  return true;
}
export function remove(id: string): true {
  putBackLeft();
  const lib = library(),
    was = lastSeen.get(id),
    // a board in two places, one of them a repo whose boards are aside, waits too
    aside = [
      was,
      ...boardDirs(lib)
        .map(dir => fileIn(dir, id))
        .filter(f => fs.existsSync(f)),
    ]
      .map(asideAt)
      .find(root => root !== null);
  if (aside) {
    wait(aside, { kind: 'remove', id });
    return true;
  }
  let left = false,
    found = false;
  for (const dir of boardDirs(lib)) {
    const file = fileIn(dir, id);
    if (!fs.existsSync(file)) continue;
    removeBoardFile(file);
    found = true;
    if (!inRepo(file)) continue;
    noteGone(rootOf(file), id, 'deleted');
    sweepRepoMedia(rootOf(file));
    left = true;
  }
  if (!found && was && inRepo(was) && !fs.existsSync(rootOf(was))) deletedAway.add(was);
  fs.rmSync(hereFile(id), { force: true });
  lastSeen.delete(id);
  placements().delete(id);
  if (left) inStep(lib);
  return true;
}
export function templates(): Template[] {
  let files: string[] = [];
  try {
    files = jsonFiles(P.templatesDir);
    // ignores on purpose: a templates folder that can't be read lists no templates, as before the first one is saved
  } catch {}
  const made = (t: Template) => Number(t.made) || 0;
  return files
    .flatMap(f => {
      const file = path.join(P.templatesDir, f),
        t = readJSONKeeping(file);
      return isTemplate(t) ? [withPicturesMoved(file, t)] : [];
    })
    .sort((a, b) => made(a) - made(b));
}
export function saveTemplate(t: unknown): true {
  if (!isRecord(t) || !t.id) throw new Error('bad template');
  writeAtomic(path.join(P.templatesDir, `${safe(t.id)}.json`), jsonSafe(storedBoard(t)));
  return true;
}
export function removeTemplate(id: string): true {
  fs.rmSync(path.join(P.templatesDir, `${safe(id)}.json`), { force: true });
  return true;
}
export const folders = (): unknown => readJSONKeeping(P.foldersFile) ?? [];
export function saveFolders(f: unknown): true {
  const next = storedLibrary(f ?? [], readJSONKeeping(P.foldersFile)),
    // a project that lets go of its repo has its boards written back here before the library says so
    was = library(),
    now = parseLibrary(next),
    moving = bringBackFirst(was, now);
  writeAtomic(P.foldersFile, jsonSafe(next));
  forgetLibrary();
  for (const m of moving) clearRepo(m);
  for (const p of now.projects)
    if (p.repo && p.repo.path !== was.projects.find(x => x.id === p.id)?.repo?.path) noteAgain(p.repo.path);
  settle();
  return true;
}

/** The folders this computer's library has, by id. */
export const folderIds = () => new Set(library().folders.map(f => f.id));

/** Of the boards a repo holds, the ones its project keeps in Not synced here left it, and the project file says so. */
export function noteNotSynced(root: string, held: readonly string[]) {
  const lib = library(),
    project = lib.projects.find(p => p.repo?.path === root);
  if (!project) return;
  const boards = [...placements().values()],
    left = held.filter(
      id => projectOf(lib, boards, id) === project.id && homeAt(lib, placements(), id, null).kind === 'fenmyr',
    );
  if (!left.length) return;
  for (const id of left) noteGone(root, id, 'notSynced');
  inStep(lib);
}

/** Boards whose files went to the trash with their project: nothing is kept of where they were. */
export function forgetBoards(ids: readonly string[]) {
  for (const id of ids) lastSeen.delete(id);
  placed = null;
}

/** Removes the media files nothing uses (mediaSweep.ts), once no repo's boards are aside: those aside are git's
 *  meanwhile, and may not name what this computer's do. */
export function sweepMedia(keep: readonly string[]) {
  if (anyAside()) later.sweep = keep;
  else sweepUnused(keep);
}
