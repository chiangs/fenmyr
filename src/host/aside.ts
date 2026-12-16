// A linked repo's boards set aside while git resets its fenmyr/ folder for a pull (repoRead.ts). What git would take
// away is held on disk in Fenmyr's folder before any git command runs, and goes only once it is back in the repo, so a
// failure or the app stopping part-way loses none of it: a stop leaves it for the next start.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { copyFile } from './boardPlaces.ts';
import { thrownFields } from './callLog.ts';
import { log } from './log.ts';
import P from './paths.ts';
import { isRecord, readJSON, writeAtomic } from './util.ts';

const folderOf = (root: string) =>
  path.join(P.asideDir, crypto.createHash('sha256').update(root).digest('hex').slice(0, 16));
const listOf = (folder: string) => path.join(folder, 'aside.json');
// a folder of held files; one kept beside because it couldn't all go back has more to its name, and is never put back
const FOLDER = /^[0-9a-f]{16}$/;

// the repos whose boards are aside while git runs in this run of the app
const running = new Set<string>();

const strings = (v: unknown) => (Array.isArray(v) && v.every(s => typeof s === 'string') ? v : null);
// What a folder holds: the repo, the files held (each kept as its place in the list), and what was deleted there.
function heldIn(folder: string) {
  const j = readJSON(listOf(folder));
  if (!isRecord(j) || typeof j.root !== 'string') return null;
  const files = strings(j.files),
    deleted = strings(j.deleted);
  return files && deleted ? { root: j.root, files, deleted } : null;
}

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
    if (held && !running.has(held.root)) roots.push(held.root);
    else if (!fs.existsSync(listOf(folder))) fs.rmSync(folder, { recursive: true, force: true });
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
  running.add(root);
}

/** Puts the held files back in the repo and deletes again what was deleted there. What was held goes once all of it is
 *  back. If a file can't go back, everything held stays in
 *  Fenmyr's folder under another name, to recover by hand, and is never put back later over a newer save. */
export function putBack(root: string) {
  const folder = folderOf(root),
    held = heldIn(folder);
  running.delete(root);
  if (!held) {
    fs.rmSync(folder, { recursive: true, force: true });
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
  if (!whole) fs.renameSync(folder, `${folder}.kept-${Date.now()}`);
  else fs.rmSync(folder, { recursive: true, force: true });
}
