// A linked repo's boards set aside while git resets its fenmyr/ folder for a pull (repoRead.ts). What git would take
// away is held on disk in Fenmyr's folder before any git command runs, and goes only once it is back in the repo, so a
// failure or the app stopping part-way loses none of it: a stop leaves it for the next start. A save or a removal of
// that repo's boards made meanwhile waits here too, on disk, and is made after the held files are back, in order, so
// git never writes over it and the older files held from before never write over it either.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { copyFile } from './boardPlaces.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import P from './paths.ts';
import { isRecord, jsonSafe, readJSON, writeAtomic } from './util.ts';

export type Waiting = { kind: 'save'; board: Record<string, unknown> } | { kind: 'remove'; id: string };

const folderOf = (root: string) =>
  path.join(P.asideDir, crypto.createHash('sha256').update(root).digest('hex').slice(0, 16));
const listOf = (folder: string) => path.join(folder, 'aside.json');
const WAITING = /^wait-(\d+)\.json$/;
// a folder of held files, and not one kept beside
const FOLDER = /^[0-9a-f]{16}$/;

// the repos whose boards are aside while git runs in this run of the app, each with the number its next change takes
const running = new Map<string, number>();
// the repos being put back now, whose waiting changes are being made through the save they waited for
const puttingBack = new Set<string>();

const strings = (v: unknown) => (Array.isArray(v) && v.every(s => typeof s === 'string') ? v : null);
// What a folder holds: the repo, the files held (each kept as its place in the list), and what was deleted there.
function heldIn(folder: string) {
  const j = readJSON(listOf(folder));
  if (!isRecord(j) || typeof j.root !== 'string') return null;
  const files = strings(j.files),
    deleted = strings(j.deleted);
  return files && deleted ? { root: j.root, files, deleted } : null;
}
const isWaiting = (w: unknown): w is Waiting =>
  isRecord(w) && ((w.kind === 'save' && isRecord(w.board)) || (w.kind === 'remove' && typeof w.id === 'string'));

// held files that can't all go back, or whose list can't be read, are kept under another name to recover by hand: never
// put back later, where they could write over a newer save, and never taken away
function keepBeside(folder: string) {
  fs.renameSync(folder, `${folder}.kept-${Date.now()}`);
  log('aside-kept', { name: path.basename(folder) });
}

/** Whether a repo's boards are aside while git runs. */
export const isAside = (root: string) => running.has(root);

/** The repos whose boards are still aside from a run of the app that stopped part-way. A folder with no list of what it
 *  holds was stopped before git ran, so it is only taken away. */
export function leftAside(): string[] {
  let folders: string[] = [];
  try {
    folders = fs.readdirSync(P.asideDir).filter(name => FOLDER.test(name));
  } catch {
    return [];
  }
  const roots: string[] = [];
  for (const name of folders) {
    const folder = path.join(P.asideDir, name),
      held = heldIn(folder);
    if (held) {
      if (!running.has(held.root) && !puttingBack.has(held.root)) roots.push(held.root);
    } else if (fs.existsSync(listOf(folder))) keepBeside(folder);
    else fs.rmSync(folder, { recursive: true, force: true });
  }
  return roots;
}

/** Holds these files of a repo (paths in it), and the list of those deleted there, before git runs. */
export function hold(root: string, files: readonly string[], deleted: readonly string[]) {
  const folder = folderOf(root);
  if (running.has(root) || fs.existsSync(listOf(folder)))
    throw new Error('This project’s boards are already set aside.');
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder, { recursive: true });
  files.forEach((rel, i) => {
    copyFile(path.join(root, rel), path.join(folder, String(i)));
  });
  writeAtomic(listOf(folder), JSON.stringify({ root, files, deleted }));
  running.set(root, 0);
}

/** Keeps a save or a removal of a board of a repo that is aside, to make once it is back. */
export function wait(root: string, change: Waiting) {
  const n = running.get(root) ?? 0;
  running.set(root, n + 1);
  writeAtomic(path.join(folderOf(root), `wait-${n}.json`), jsonSafe(change));
}

/** Puts the held files back in the repo and deletes again what was deleted there, then makes each change that waited,
 *  in order, through `make`. What was held goes once all of it is back; if a file can't go back, it is all kept beside. */
export function putBack(root: string, make: (change: Waiting) => void) {
  const folder = folderOf(root),
    held = heldIn(folder);
  running.delete(root);
  if (!held) {
    if (fs.existsSync(listOf(folder))) keepBeside(folder);
    else fs.rmSync(folder, { recursive: true, force: true });
    return;
  }
  let whole = true;
  held.files.forEach((rel, i) => {
    try {
      copyFile(path.join(folder, String(i)), path.join(root, rel));
    } catch (e) {
      whole = false;
      log('aside-not-put-back', { file: rel, ...thrownFields(e) });
    }
  });
  for (const rel of held.deleted) if (!held.files.includes(rel)) fs.rmSync(path.join(root, rel), { force: true });
  const changes = fs
    .readdirSync(folder)
    .flatMap(f => {
      const n = WAITING.exec(f)?.[1];
      return n === undefined ? [] : [{ n: Number(n), change: readJSON(path.join(folder, f)) }];
    })
    .sort((a, b) => a.n - b.n);
  if (!whole) keepBeside(folder);
  puttingBack.add(root);
  try {
    for (const { change } of changes)
      try {
        if (isWaiting(change)) make(change);
      } catch (e) {
        log('aside-change-not-made', thrownFields(e));
      }
  } finally {
    puttingBack.delete(root);
  }
  if (whole) fs.rmSync(folder, { recursive: true, force: true });
}
