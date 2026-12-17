import fs from 'node:fs';
import path from 'node:path';
import type { Board, BoardSummary, Template } from '../shared/ops.ts';
import { readProto } from '../shared/repos.ts';
import { storedBoard, storedLibrary } from '../shared/stored.ts';
import { isAside, leftAside, putBack, wait } from './aside.ts';
import { bringBack, dirOf, type Entry, gatherMedia, homeAt, relocate, settleHomes } from './boardHome.ts';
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
  namesIn,
  readBoardFile,
  removeBoardFile,
  repoBoards,
  repoMedia,
  rootOf,
  safe,
  writeBoardFile,
} from './boardPlaces.ts';
import { rewatch } from './boardWatch.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import { originalsLeft, withPicturesMoved } from './oldPictures.ts';
import P from './paths.ts';
import { noteGone, projectsInStep, sweepRepoMedia } from './repoCopies.ts';
import { isRecord, jsonSafe, readJSONKeeping, writeAtomic } from './util.ts';

const stringOr = <T>(v: unknown, otherwise: T) => (typeof v === 'string' ? v : otherwise);
const isBoard = (j: unknown): j is Board => isRecord(j) && typeof j.id === 'string';
const isTemplate = (t: unknown): t is Template =>
  isRecord(t) && typeof t.id === 'string' && t.id !== '' && typeof t.name === 'string' && Array.isArray(t.cards);
const jsonFiles = (dir: string) => fs.readdirSync(dir).filter(f => f.endsWith('.json'));
// what keepAside leaves of a file that didn't parse; no list reads these, but the sweep must still honour what they name
const keptFiles = (dir: string) => fs.readdirSync(dir).filter(f => /\.json\.bad-\d+$/.test(f));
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
function summaryOf(file: string): BoardSummary | null {
  const st = stamp(file);
  if (!st) return null;
  const key = inRepo(file) ? `${st.key}|${stamp(hereFile(path.basename(file, '.json')))?.key}` : st.key,
    known = summaries.get(file);
  if (known?.key === key) return known.row;
  const j = readBoardFile(file);
  if (!isRecord(j)) return null;
  const base = {
      id: stringOr(j.id, ''),
      name: stringOr(j.name, 'Untitled'),
      color: stringOr(j.color, 'pink'),
      folder: stringOr(j.folder, null),
      parent: stringOr(j.parent, null),
      updated: st.mtimeMs / 1000,
      ...grantSummary(j.vaultAccess),
      ...(Array.isArray(j.clashes) && j.clashes.length ? { clashes: j.clashes.length } : {}),
      ...(Array.isArray(j.clashes) && j.clashes.some(c => isRecord(c) && c.kind === 'removedThere')
        ? { goneThere: true as const }
        : {}),
    },
    proto = j.kind === 'prototype' ? readProto(j.proto) : null;
  const row: BoardSummary = proto ? { ...base, kind: 'prototype', dir: proto.dir } : base;
  summaries.set(file, { key, row });
  return row;
}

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
  if (buried) projectsInStep(library(), [...placed.values()]);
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
  const j = readBoardFile(file);
  if (!isBoard(j)) return null;
  return inRepo(file) ? j : withPicturesMoved(file, j);
}

// the repo a board file is in when that repo's boards are aside while git runs, so nothing is written there meanwhile
const asideAt = (file: string | null | undefined) =>
  file && inRepo(file) && isAside(rootOf(file)) ? rootOf(file) : null;

/** Puts a repo's boards back after git, then makes the saves and removals that waited, in order. */
export function putBackAside(root: string) {
  placed = null;
  putBack(root, change => (change.kind === 'save' ? save(change.board) : remove(change.id)));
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
  const lib = library();
  try {
    const entries = scan().map(f => f.entry);
    if (settleHomes(lib, entries)) scan();
    projectsInStep(lib, [...placements().values()]);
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
    const copy = where && where !== to ? relocate(id, where, to, board) : writeBoardFile(to, board);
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
    aside = asideAt(was) ?? asideAt(locate(id));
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
  if (left) projectsInStep(lib, [...placements().values()]);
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
  const had = linkedRoots();
  writeAtomic(P.foldersFile, jsonSafe(storedLibrary(f ?? [], readJSONKeeping(P.foldersFile))));
  forgetLibrary();
  const lib = library(),
    roots = linkedRoots(lib);
  for (const root of had) if (!roots.includes(root)) bringBack(root, lib);
  settle();
  return true;
}

// Removes the files nothing uses, except those written in the last two days. `keep` is what only the page knows of: the
// cards last copied and the stamps on the wheel. It is asked for once, as the page starts, when there is nothing to undo.
// Each linked repo's media folder is swept first, which sends what its boards no longer name back here to be judged.
export function sweepMedia(keep: readonly string[]) {
  const roots = linkedRoots();
  for (const root of roots) sweepRepoMedia(root);
  let files: string[] = [];
  try {
    files = fs.readdirSync(P.mediaDir);
  } catch {
    return;
  }
  if (!files.length) return;
  // one unreadable file or folder could be the only one that names a file, so then nothing is deleted
  let used = keep.join('\n');
  // what a repo's boards name that the repo lacks is still needed here; what it has is the repo's, and goes from here
  const wanted = new Set<string>(),
    inRepos = new Set<string>();
  // what only the originals kept for 30 days name stays here unless a repo has it, where it is found as well
  let kept = '';
  try {
    for (const dir of [P.boardsDir, P.templatesDir])
      for (const f of [...jsonFiles(dir), ...keptFiles(dir)]) used += fs.readFileSync(path.join(dir, f), 'utf8');
    for (const f of boardFilesIn(P.hereDir)) used += fs.readFileSync(f, 'utf8');
    for (const f of originalsLeft()) kept += fs.readFileSync(f, 'utf8');
    for (const root of roots) {
      // a repo folder that is away (a drive not plugged in) may name anything
      if (!fs.existsSync(root)) return;
      const have = new Set(fs.existsSync(repoMedia(root)) ? fs.readdirSync(repoMedia(root)) : []),
        dir = repoBoards(root),
        boards = fs.existsSync(dir) ? [...jsonFiles(dir), ...keptFiles(dir)] : [];
      for (const f of boards) {
        const names = namesIn(path.join(dir, f));
        if (!names) return;
        for (const n of names) if (!have.has(n)) wanted.add(n);
      }
      for (const n of have) inRepos.add(n);
    }
  } catch {
    return;
  }
  const old = Date.now() - 2 * 86400 * 1000;
  for (const f of files)
    if (!used.includes(f) && !wanted.has(f) && (inRepos.has(f) || !kept.includes(f))) {
      try {
        const full = path.join(P.mediaDir, f);
        if (fs.statSync(full).mtimeMs < old) fs.rmSync(full);
        // ignores on purpose: a file that can't be removed stays until the next sweep
      } catch {}
    }
}
