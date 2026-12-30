// Reading in what another computer put in a project's repo (#518): the boards whose file on GitHub changed since this
// computer last read, each with the version both last had, so the page can merge them through its own save. The host
// only reads git here, and keeps a copy of each board before the page merges into it; it never writes a board's content.
// How far this computer has read is its own, kept in a file of its own, never in the repo.
import fs from 'node:fs';
import path from 'node:path';
import { upgradeBoard } from '../shared/boardFormat.ts';
import { mergeBoards } from '../shared/boardMerge.ts';
import { mediaUsed } from '../shared/fenmyrStrip.ts';
import { HostError } from '../shared/hostError.ts';
import type { Incoming } from '../shared/ops.ts';
import { BOARD_HOME, tooBigFile } from '../shared/repos.ts';
import { hold } from './aside.ts';
import { noteFile } from './bigPictures.ts';
import { boardFilesIn, findMedia, inRepo, isFile, readBoardFile, repoBoards, repoMedia } from './boardPlaces.ts';
import { thrownFields } from './callLog.ts';
import { fetchOrigin, runGit } from './git.ts';
import { HalfDone, pull, refuseMidRebase, takeTheirs } from './gitPull.ts';
import { blobs, idOf, isAncestor, isCopy, list, readAll, text, theirsOf } from './gitRead.ts';
import { gitPath } from './inside.ts';
import { log } from './log.ts';
import { keepOriginal } from './oldPictures.ts';
import P from './paths.ts';
import { boardsAtHead, goneHere, heldIn, lastShared, withoutUnknown } from './repoAgain.ts';
import { clearAgain, isAgain, markRead, readAt } from './repoReadAt.ts';
import * as storage from './storage.ts';
import { isRecord, readJSON } from './util.ts';

// again: the project was linked to this repo again and hasn't read it since (repoAgain.ts). known: a commit whose boards
// this computer had read; unknown: there is none, so `at` is only where the branch meets GitHub's
type Base = { first: boolean; at: string | null; again?: 'known' | 'unknown' };

// The version both computers last had: the newer of where this computer last read and where its branch meets GitHub's,
// since the branch only ever moves past the last read by this computer's own commits (a pull reads in first). `first`:
// it has never read this repo, or what it read is gone from GitHub's history.
async function baseOf(root: string, theirs: string): Promise<Base> {
  const met = (await text(root, ['merge-base', 'HEAD', theirs]))?.trim() || null;
  if (isAgain(root)) {
    const at = await lastShared(root, theirs);
    return at ? { first: false, at, again: 'known' } : { first: true, at: met, again: 'unknown' };
  }
  const read = readAt(root);
  if (!read || !(await isAncestor(root, read, theirs))) return { first: true, at: met };
  return { first: false, at: met && (await isAncestor(root, read, met)) ? met : read };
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

// whether this computer's board, as a repo would hold it, is still `was`
function sameHere(id: string, was: unknown) {
  const file = storage.locate(id),
    ours = file ? readBoardFile(file) : null;
  // an older Fenmyr may have written either, so they are compared in today's format
  return isRecord(ours) && isRecord(was) && !mergeBoards(null, upgradeBoard(ours), upgradeBoard(was)).clashes.length;
}

/** What GitHub's branch, as last fetched, has of the kept boards that this computer hasn't read in. Nothing when there
 *  is nothing new; when only other files changed, the read is recorded and nothing is asked of the page. */
export async function incoming(root: string): Promise<Incoming> {
  if (isAgain(root))
    storage.noteNotSynced(
      root,
      (await heldIn(root)).boards.map(b => b.id),
    );
  const theirs = await theirsOf(root);
  if (!theirs) {
    // nothing to merge with, so the boards here are the project's
    clearAgain(root);
    return { kind: 'none' };
  }
  const base = await baseOf(root, theirs);
  if (!base.first && !base.again && base.at === theirs) {
    // only this computer's own push is new, and what it pushed is read
    if (readAt(root) !== theirs) await markRead(root, theirs);
    return { kind: 'none' };
  }
  const where = [BOARD_HOME.boards, BOARD_HOME.project],
    changed = new Set([
      ...(base.at ? await list(root, ['diff', '--name-only', '-z', base.at, theirs, '--', ...where]) : []),
      ...(base.first || base.again
        ? await list(root, ['ls-tree', '-r', '--name-only', '-z', theirs, '--', ...where])
        : []),
    ]);
  // On the first read, or the first since the project was linked again, a board this computer has, or took out, shares
  // the base with GitHub's; any other is new.
  const here = storage.ownBoards(),
    fresh = base.first || !!base.again,
    gone = fresh ? goneHere(root) : new Set<string>(),
    shares = (id: string) => !fresh || here.has(id) || gone.has(id),
    files = [...changed].filter(f => f === BOARD_HOME.project || isCopy(f)),
    // the project file too, once this computer has any of the repo's boards: it has been writing that file itself
    sharesProject =
      !!base.again || files.some(f => isCopy(f) && base.at !== null && shares(idOf(f)) && here.has(idOf(f))),
    // a board that differs from a version not known to be the last both had has no shared version
    sharedOf = (f: string, was: unknown) => {
      if (!base.again) return was;
      if (f === BOARD_HOME.project) return withoutUnknown(was, storage.folderIds());
      return base.again === 'known' || !here.has(idOf(f)) || sameHere(idOf(f), was) ? was : null;
    },
    bases = files.map(f => ({
      at: (f === BOARD_HOME.project ? sharesProject : shares(idOf(f))) ? base.at : null,
      file: f,
    })),
    read = await readAll(root, [...bases, ...files.map(file => ({ at: theirs, file }))]);
  const boards: { id: string; base: unknown; theirs: unknown }[] = [];
  let project: { base: unknown; theirs: unknown } | null = null;
  for (const [i, f] of files.entries()) {
    const was = sharedOf(f, read[i] ?? null),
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
  // git is then left partway, and going back from there by hand resets the boards too, so a copy stays beside
  let stuck = false;
  try {
    if (there) {
      await runGit(root, ['reset', '-q', 'HEAD', '--', top]);
      if ((await text(root, ['ls-tree', '--name-only', 'HEAD', '--', top]))?.trim())
        await runGit(root, ['checkout', 'HEAD', '--', top]);
      await runGit(root, ['clean', '-fdq', '--', top]);
    }
    return await run();
  } catch (e) {
    stuck = e instanceof HalfDone;
    throw e;
  } finally {
    storage.putBackAside(root, stuck);
    storage.settle();
  }
}

/** Refuses to commit or push a project's boards while what GitHub has of them is still to be read in after a link: the
 *  ones here may be older, and would take the place of GitHub's with nothing said. */
export async function refuseUnread(root: string) {
  if (!isAgain(root) || !(await theirsOf(root)) || (await incoming(root)).kind === 'none') return;
  throw new HostError(
    'refused',
    'The boards on GitHub haven’t been read in since this project was linked, so nothing was committed or pushed. Fenmyr is reading them now. Try again in a moment.',
  );
}

/** This computer has read what it just pushed: GitHub takes a push only when it holds everything GitHub had. Not in a repo
 *  it was linked to again and hasn't read since, nor in one it never read that holds another computer's boards: those are
 *  read in first. The push went through, so a record that can't be made is only logged, and the next fetch makes it. */
export async function readOwnPush(root: string, pushed: string | null) {
  if (!pushed || isAgain(root)) return;
  try {
    const known = new Set([...storage.ownBoards(), ...goneHere(root)]);
    if (readAt(root) || (await boardsAtHead(root)).every(id => known.has(id))) await markRead(root, pushed);
  } catch (e) {
    log('push-not-recorded', thrownFields(e));
  }
}

/** Fetches, then pulls what was fetched with the boards aside, unless GitHub has boards this computer hasn't read in:
 *  then nothing changes, and the page reads them in first. */
export async function pullAfterRead(
  root: string,
  credential: Parameters<typeof fetchOrigin>[1],
): Promise<Awaited<ReturnType<typeof pull>> | { kind: 'readFirst' }> {
  refuseMidRebase(root);
  await fetchOrigin(root, credential);
  if ((await incoming(root)).kind === 'read') return { kind: 'readFirst' };
  return boardsAside(root, () => pull(root));
}

/** GitHub's version in place of this computer's commits, unless it has boards this computer hasn't read in. */
export async function takeTheirsAfterRead(
  root: string,
): Promise<Awaited<ReturnType<typeof takeTheirs>> | { kind: 'readFirst' }> {
  if ((await incoming(root)).kind === 'read') return { kind: 'readFirst' };
  return boardsAside(root, () => takeTheirs(root));
}
