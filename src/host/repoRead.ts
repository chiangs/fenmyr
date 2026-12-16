// Reading in what another computer put in a project's repo (#518): the kept boards whose copy on GitHub changed since
// this computer last read, each with the version both last had, so the page can merge them through its own save. The
// host only reads git here, and keeps a copy of each board before the page merges into it; it never writes a board. How far this computer has read is its own, kept in a file of its
// own, never in the repo.
import fs from 'node:fs';
import path from 'node:path';
import { mediaUsed } from '../shared/fenmyrStrip.ts';
import type { Incoming } from '../shared/ops.ts';
import { BOARD_COPIES } from '../shared/repos.ts';
import { fetchOrigin, pull, runGit, takeTheirs } from './git.ts';
import { keepOriginal } from './oldPictures.ts';
import P from './paths.ts';
import { flushCopies, libraryChanged } from './repoCopies.ts';
import { markRead, readAt } from './repoReadAt.ts';
import * as storage from './storage.ts';
import { isRecord, readJSONKeeping } from './util.ts';

// the output of a git command, or null when it failed
const text = async (root: string, args: string[]) => {
  const r = await runGit(root, args);
  return r.code === 0 ? r.out.toString('utf8') : null;
};
const isAncestor = async (root: string, a: string, b: string) =>
  (await runGit(root, ['merge-base', '--is-ancestor', a, b])).code === 0;
const names = (out: string | null) => (out ?? '').split('\0').filter(Boolean);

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
  file.startsWith(`${BOARD_COPIES.boards}/`) &&
  file.endsWith('.json') &&
  !file.slice(BOARD_COPIES.boards.length + 1).includes('/');

// the boards this computer's own copy of the project file says were taken out here
function goneHere(root: string): Set<string> {
  const file = readJSONKeeping(path.join(root, BOARD_COPIES.project));
  return new Set(isRecord(file) && isRecord(file.gone) ? Object.keys(file.gone) : []);
}

// Many files at given commits (`<commit>:<path>`), read by one git call: each its bytes, or null when it isn't there.
async function blobs(root: string, specs: readonly string[]): Promise<(Buffer | null)[]> {
  if (!specs.length) return [];
  const r = await runGit(root, ['cat-file', '--batch'], 30, {}, specs.map(spec => `${spec}\n`).join(''));
  const found: (Buffer | null)[] = [];
  let at = 0;
  for (let i = 0; i < specs.length; i++) {
    const end = r.out.indexOf(10, at);
    if (r.code !== 0 || end < 0) found.push(null);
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

/** The pictures and voice memos these boards hold that this computer lacks, copied in from the repo at `at`, so a board
 *  read in shows them before anyone pulls. */
async function mediaFrom(root: string, at: string, boards: readonly unknown[]) {
  const lacking = mediaUsed(boards.filter(isRecord)).filter(
      name => MEDIA_NAME.test(name) && !fs.existsSync(path.join(P.mediaDir, name)),
    ),
    found = await blobs(
      root,
      lacking.map(name => `${at}:${BOARD_COPIES.media}/${name}`),
    );
  fs.mkdirSync(P.mediaDir, { recursive: true });
  lacking.forEach((name, i) => {
    const bytes = found[i];
    if (bytes) fs.writeFileSync(path.join(P.mediaDir, name), bytes);
  });
}

/** What GitHub's branch, as last fetched, has of the kept boards that this computer hasn't read in. Nothing when there
 *  is nothing new; when only other files changed, the read is recorded and nothing is asked of the page. */
export async function incoming(root: string): Promise<Incoming> {
  const theirs = (await text(root, ['rev-parse', '--verify', '-q', '@{u}']))?.trim();
  if (!theirs) return { kind: 'none' };
  const base = await baseOf(root, theirs);
  if (!base.first && base.at === theirs) return { kind: 'none' };
  const where = [BOARD_COPIES.boards, BOARD_COPIES.project],
    changed = new Set([
      ...(base.at ? names(await text(root, ['diff', '--name-only', '-z', base.at, theirs, '--', ...where])) : []),
      ...(base.first ? names(await text(root, ['ls-tree', '-r', '--name-only', '-z', theirs, '--', ...where])) : []),
    ]);
  // On the first read, a board this computer has, or took out, shares the merge base with GitHub's; any other is new.
  const here = new Set(storage.list().map(b => b.id)),
    gone = base.first ? goneHere(root) : new Set<string>(),
    shares = (id: string) => !base.first || here.has(id) || gone.has(id),
    files = [...changed].filter(f => f === BOARD_COPIES.project || isCopy(f)),
    idOf = (f: string) => f.slice(BOARD_COPIES.boards.length + 1, -'.json'.length),
    // the project file too, once this computer has any of the repo's boards: it has been writing that file itself
    sharesProject = files.some(f => isCopy(f) && base.at !== null && shares(idOf(f)) && here.has(idOf(f))),
    bases = files.map(f => ({
      at: (f === BOARD_COPIES.project ? sharesProject : shares(idOf(f))) ? base.at : null,
      file: f,
    })),
    read = await readAll(root, [...bases, ...files.map(file => ({ at: theirs, file }))]);
  const boards: { id: string; base: unknown; theirs: unknown }[] = [];
  let project: { base: unknown; theirs: unknown } | null = null;
  for (const [i, f] of files.entries()) {
    const was = read[i] ?? null,
      now = read[files.length + i] ?? null;
    if (JSON.stringify(was) === JSON.stringify(now)) continue;
    if (f === BOARD_COPIES.project) project = { base: was, theirs: now };
    else boards.push({ id: idOf(f), base: was, theirs: now });
  }
  await mediaFrom(
    root,
    theirs,
    boards.map(b => b.theirs),
  );
  if (!boards.length && !project) {
    await markRead(root, theirs);
    return { kind: 'none' };
  }
  // each board as it is before the page merges into it, for a month: git holds what was committed, this what wasn't
  for (const b of boards) if (here.has(b.id)) keepOriginal(path.join(P.boardsDir, `${b.id}.json`));
  const when = Number((await text(root, ['show', '-s', '--format=%ct', theirs]))?.trim()) * 1000 || Date.now();
  return { kind: 'read', commit: theirs, when, boards, project };
}

/** Runs a pull or a reset with the copies set aside: they are written from the boards, so git takes GitHub's for them,
 *  and they are written again from the boards afterwards, whatever happened. */
async function copiesAside<T>(root: string, run: () => Promise<T>): Promise<T> {
  flushCopies();
  const top = BOARD_COPIES.top;
  if (fs.existsSync(path.join(root, top))) {
    await runGit(root, ['reset', '-q', 'HEAD', '--', top]);
    if ((await text(root, ['ls-tree', '--name-only', 'HEAD', '--', top]))?.trim())
      await runGit(root, ['checkout', 'HEAD', '--', top]);
    await runGit(root, ['clean', '-fdq', '--', top]);
  }
  try {
    return await run();
  } finally {
    libraryChanged();
    flushCopies();
  }
}

/** Fetches, then pulls what was fetched with the copies aside, unless GitHub has boards this computer hasn't read in:
 *  then nothing changes, and the page reads them in first. */
export async function pullAfterRead(
  root: string,
  credential: Parameters<typeof fetchOrigin>[1],
): Promise<Awaited<ReturnType<typeof pull>> | { kind: 'readFirst' }> {
  await fetchOrigin(root, credential);
  if ((await incoming(root)).kind === 'read') return { kind: 'readFirst' };
  return copiesAside(root, () => pull(root));
}

/** GitHub's version in place of this computer's commits, unless it has boards this computer hasn't read in. */
export async function takeTheirsAfterRead(
  root: string,
): Promise<Awaited<ReturnType<typeof takeTheirs>> | { kind: 'readFirst' }> {
  if ((await incoming(root)).kind === 'read') return { kind: 'readFirst' };
  return copiesAside(root, () => takeTheirs(root));
}
