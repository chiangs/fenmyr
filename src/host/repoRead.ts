// Reading in what another computer put in a project's repo (#518): the boards whose file on GitHub changed since this
// computer last read, each with the version both last had, so the page can merge them through its own save. The host
// only reads git here, and keeps a copy of each board before the page merges into it; it never writes a board's content.
// How far this computer has read is its own, kept in a file of its own, never in the repo.
import fs from 'node:fs';
import path from 'node:path';
import { mediaUsed } from '../shared/fenmyrStrip.ts';
import type { Incoming } from '../shared/ops.ts';
import { BOARD_HOME, tooBigFile } from '../shared/repos.ts';
import { hold } from './aside.ts';
import { noteFile } from './bigPictures.ts';
import { boardFilesIn, findMedia, inRepo, isFile, readBoardFile, repoBoards, repoMedia } from './boardPlaces.ts';
import { fetchOrigin, runGit, unanswered } from './git.ts';
import { goBack, halfDone, pull, takeTheirs } from './gitPull.ts';
import { gitPath } from './inside.ts';
import { keepOriginal } from './oldPictures.ts';
import P from './paths.ts';
import { markRead, readAt } from './repoReadAt.ts';
import * as storage from './storage.ts';
import { isRecord, readJSON, readJSONKeeping } from './util.ts';

const NO_ANSWER = 'Git couldn’t read this project’s repo. Try again in a minute.';
// An answer that never came, taken for a no, would have what GitHub has marked as read when it never was.
const ask = async (root: string, args: string[], input?: string) => {
  const r = await runGit(root, args, 30, {}, input);
  if (unanswered(r)) throw new Error(NO_ANSWER);
  return r;
};
// the output of a git command, or null when it failed
const text = async (root: string, args: string[]) => {
  const r = await ask(root, args);
  return r.code === 0 ? r.out.toString('utf8') : null;
};
// the names a git command lists, where failing is never the same as listing none
const list = async (root: string, args: string[]) => {
  const out = await text(root, args);
  if (out === null) throw new Error(NO_ANSWER);
  return out.split('\0').filter(Boolean);
};
const isAncestor = async (root: string, a: string, b: string) =>
  (await ask(root, ['merge-base', '--is-ancestor', a, b])).code === 0;

// The version both computers last had: the newer of where this computer last read and where its branch meets GitHub's,
// since the branch only ever moves past the last read by this computer's own commits (a pull reads in first). `first`:
// it has never read this repo, or what it read is gone from GitHub's history.
async function baseOf(root: string, theirs: string) {
  const read = readAt(root),
    met = (await text(root, ['merge-base', 'HEAD', theirs]))?.trim() || null;
  if (!read || !(await isAncestor(root, read, theirs))) return { first: true, at: met };
  return { first: false, at: met && (await isAncestor(root, read, met)) ? met : read };
}

// a board's copy, fenmyr/boards/<id>.json, and not a file in a folder under it
const isCopy = (file: string) =>
  file.startsWith(`${BOARD_HOME.boards}/`) &&
  file.endsWith('.json') &&
  !file.slice(BOARD_HOME.boards.length + 1).includes('/');

// the boards this computer's own copy of the project file says were taken out here
function goneHere(root: string): Set<string> {
  const file = readJSONKeeping(path.join(root, BOARD_HOME.project));
  return new Set(isRecord(file) && isRecord(file.gone) ? Object.keys(file.gone) : []);
}

// Many files at given commits (`<commit>:<path>`), read by one git call: each its bytes, or null when it isn't there.
async function blobs(root: string, specs: readonly string[]): Promise<(Buffer | null)[]> {
  if (!specs.length) return [];
  const r = await ask(root, ['cat-file', '--batch'], specs.map(spec => `${spec}\n`).join(''));
  if (r.code !== 0) throw new Error(NO_ANSWER);
  const found: (Buffer | null)[] = [];
  let at = 0;
  for (let i = 0; i < specs.length; i++) {
    const end = r.out.indexOf(10, at);
    if (end < 0) found.push(null);
    else {
      const head = r.out.toString('utf8', at, end).split(' ');
      at = end + 1;
      if (head[1] !== 'blob') found.push(null);
      else {
        const size = Number(head[2]);
        found.push(r.out.subarray(at, at + size));
        at += size + 1;
      }
    }
  }
  return found;
}

const parsed = (b: Buffer | null): unknown => {
  try {
    return b ? JSON.parse(b.toString('utf8')) : null;
  } catch {
    return null;
  }
};

// files at given commits, each parsed as JSON; null when it isn't there, isn't JSON, or has no commit to read it at
async function readAll(root: string, wanted: { at: string | null; file: string }[]): Promise<unknown[]> {
  const asked = wanted.filter(w => w.at !== null),
    found = (
      await blobs(
        root,
        asked.map(w => `${w.at}:${w.file}`),
      )
    ).map(parsed);
  return wanted.map(w => (w.at === null ? null : (found.shift() ?? null)));
}

// a media file's name as Fenmyr gives one: a hash and an extension, never a place
const MEDIA_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*(\.[A-Za-z0-9]+)?$/;

// whether a board lives in Fenmyr's own folder here, as one this computer keeps in Not synced does
const inFenmyr = (id: string) => {
  const file = storage.locate(id);
  return file !== null && !inRepo(file);
};

/** The pictures and voice memos these boards hold that this computer lacks, copied in from the repo at `at`, so a board
 *  read in shows them before anyone pulls. Each goes where the boards that name it live: the repo's media folder, or
 *  Fenmyr's when they all live there. */
async function mediaFrom(root: string, at: string, boards: readonly { id: string; theirs: unknown }[]) {
  const all = boards.flatMap(b => (isRecord(b.theirs) ? [b.theirs] : [])),
    inRepoNames = new Set(mediaUsed(boards.flatMap(b => (isRecord(b.theirs) && !inFenmyr(b.id) ? [b.theirs] : [])))),
    lacking = mediaUsed(all).filter(name => MEDIA_NAME.test(name) && !findMedia(name)),
    found = await blobs(
      root,
      lacking.map(name => `${at}:${BOARD_HOME.media}/${name}`),
    );
  lacking.forEach((name, i) => {
    const bytes = found[i],
      dir = inRepoNames.has(name) ? repoMedia(root) : P.mediaDir;
    if (!bytes) return;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), bytes);
  });
  // what the repo holds in place of a picture too big for it, so the board says why that picture isn't here
  const left = lacking.filter((name, i) => !found[i] && inRepoNames.has(name)),
    notes = await blobs(
      root,
      left.map(name => `${at}:${tooBigFile(name)}`),
    );
  left.forEach((name, i) => {
    const bytes = notes[i];
    if (!bytes || isFile(noteFile(root, name))) return;
    fs.mkdirSync(repoMedia(root), { recursive: true });
    fs.writeFileSync(noteFile(root, name), bytes);
  });
}

/** What GitHub's branch, as last fetched, has of the kept boards that this computer hasn't read in. Nothing when there
 *  is nothing new; when only other files changed, the read is recorded and nothing is asked of the page. */
export async function incoming(root: string): Promise<Incoming> {
  const theirs = (await text(root, ['rev-parse', '--verify', '-q', '@{u}']))?.trim();
  if (!theirs) return { kind: 'none' };
  const base = await baseOf(root, theirs);
  if (!base.first && base.at === theirs) return { kind: 'none' };
  const where = [BOARD_HOME.boards, BOARD_HOME.project],
    changed = new Set([
      ...(base.at ? await list(root, ['diff', '--name-only', '-z', base.at, theirs, '--', ...where]) : []),
      ...(base.first ? await list(root, ['ls-tree', '-r', '--name-only', '-z', theirs, '--', ...where]) : []),
    ]);
  // On the first read, a board this computer has, or took out, shares the merge base with GitHub's; any other is new.
  const here = storage.ownBoards(),
    gone = base.first ? goneHere(root) : new Set<string>(),
    shares = (id: string) => !base.first || here.has(id) || gone.has(id),
    files = [...changed].filter(f => f === BOARD_HOME.project || isCopy(f)),
    idOf = (f: string) => f.slice(BOARD_HOME.boards.length + 1, -'.json'.length),
    // the project file too, once this computer has any of the repo's boards: it has been writing that file itself
    sharesProject = files.some(f => isCopy(f) && base.at !== null && shares(idOf(f)) && here.has(idOf(f))),
    bases = files.map(f => ({
      at: (f === BOARD_HOME.project ? sharesProject : shares(idOf(f))) ? base.at : null,
      file: f,
    })),
    read = await readAll(root, [...bases, ...files.map(file => ({ at: theirs, file }))]);
  const boards: { id: string; base: unknown; theirs: unknown }[] = [];
  let project: { base: unknown; theirs: unknown } | null = null;
  for (const [i, f] of files.entries()) {
    const was = read[i] ?? null,
      now = read[files.length + i] ?? null;
    if (JSON.stringify(was) === JSON.stringify(now)) continue;
    // a board git put in the folder as GitHub has it, as in a fresh clone, has nothing to read in
    if (
      f !== BOARD_HOME.project &&
      !here.has(idOf(f)) &&
      JSON.stringify(readJSON(path.join(root, f))) === JSON.stringify(now)
    )
      continue;
    if (f === BOARD_HOME.project) project = { base: was, theirs: now };
    else boards.push({ id: idOf(f), base: was, theirs: now });
  }
  await mediaFrom(root, theirs, boards);
  if (!boards.length && !project) {
    await markRead(root, theirs);
    return { kind: 'none' };
  }
  // each board as it is before the page merges into it, for a month: git holds what was committed, this what wasn't. One
  // in a repo is kept whole, with this computer's part of it.
  for (const b of boards) {
    const file = here.has(b.id) ? storage.locate(b.id) : null;
    if (file) keepOriginal(file, inRepo(file) ? readBoardFile(file) : undefined);
  }
  const when = Number((await text(root, ['show', '-s', '--format=%ct', theirs]))?.trim()) * 1000 || Date.now();
  return { kind: 'read', commit: theirs, when, boards, project };
}

/** Runs a pull or a reset with the project's boards set aside. They are this computer's, with what GitHub has merged in
 *  already by the read in, so git takes GitHub's for fenmyr/ and they are put back afterwards, whatever happened: the
 *  boards, the project file and everything else there not committed yet, and what was deleted here is deleted again. They
 *  are held on disk before git runs (aside.ts), so the app stopping part-way loses none of them, and a save or a removal
 *  meanwhile is made after them. */
async function boardsAside<T>(root: string, run: () => Promise<T>): Promise<T> {
  const top = BOARD_HOME.top,
    there = fs.existsSync(path.join(root, top));
  storage.putBackLeft();
  let files: string[] = [],
    deleted: string[] = [];
  if (there) {
    const uncommitted = await list(root, ['ls-files', '-z', '--others', '--modified', '--', top]);
    files = [
      ...new Set([
        ...boardFilesIn(repoBoards(root), false).map(f => gitPath(root, f)),
        BOARD_HOME.project,
        ...uncommitted,
      ]),
    ].filter(rel => isFile(path.join(root, rel)));
    deleted = await list(root, ['ls-files', '-z', '--deleted', '--', top]);
  }
  hold(root, files, deleted);
  try {
    if (there) {
      await runGit(root, ['reset', '-q', 'HEAD', '--', top]);
      if ((await text(root, ['ls-tree', '--name-only', 'HEAD', '--', top]))?.trim())
        await runGit(root, ['checkout', 'HEAD', '--', top]);
      await runGit(root, ['clean', '-fdq', '--', top]);
    }
    return await run();
  } finally {
    storage.putBackAside(root);
    storage.settle();
  }
}

// a pull that stopped partway is finished going back from first, with the boards safe beside
async function finishGoingBack(root: string) {
  if (halfDone(root)) await boardsAside(root, () => goBack(root));
}

/** What GitHub has that this computer doesn't, as fetchOrigin reads it, after any pull that stopped partway is undone. */
export async function fetchAfterGoingBack(root: string, credential: Parameters<typeof fetchOrigin>[1]) {
  await finishGoingBack(root);
  return fetchOrigin(root, credential);
}

/** Fetches, then pulls what was fetched with the boards aside, unless GitHub has boards this computer hasn't read in:
 *  then nothing changes, and the page reads them in first. */
export async function pullAfterRead(
  root: string,
  credential: Parameters<typeof fetchOrigin>[1],
): Promise<Awaited<ReturnType<typeof pull>> | { kind: 'readFirst' }> {
  await fetchAfterGoingBack(root, credential);
  if ((await incoming(root)).kind === 'read') return { kind: 'readFirst' };
  return boardsAside(root, () => pull(root));
}

/** GitHub's version in place of this computer's commits, unless it has boards this computer hasn't read in. */
export async function takeTheirsAfterRead(
  root: string,
): Promise<Awaited<ReturnType<typeof takeTheirs>> | { kind: 'readFirst' }> {
  await finishGoingBack(root);
  if ((await incoming(root)).kind === 'read') return { kind: 'readFirst' };
  return boardsAside(root, () => takeTheirs(root));
}
