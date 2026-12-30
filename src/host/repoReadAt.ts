// How far this computer has read each linked repo (#518): the commit on GitHub's branch whose boards it last read in.
// This computer's alone, in a file of its own and never in the repo, so a computer that has never read a repo doesn't
// take another computer's copies there for boards it took out. Beside it, the folders a project was linked to and hasn't
// read since: its boards may be older or newer than the repo's, which git can't tell once the link is made.
import fs from 'node:fs';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import { runGit } from './git.ts';
import P from './paths.ts';
import { isRecord, readJSONKeeping, writeAtomic } from './util.ts';

const COMMIT = /^[0-9a-f]{40,64}$/;
const key = (root: string) => path.resolve(root);

function records(): Record<string, string> {
  const file = readJSONKeeping(P.repoReadFile);
  return isRecord(file)
    ? Object.fromEntries(Object.entries(file).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])))
    : {};
}

/** Every commit this computer has read some repo's boards at. */
export const readCommits = () => [...new Set(Object.values(records()))].filter(c => COMMIT.test(c));

/** The commit this computer last read the repo at, if it ever has. */
export const readAt = (root: string): string | undefined => records()[key(root)];

/** This computer has read the repo up to `at`, a commit the repo holds. */
export async function markRead(root: string, at: string): Promise<true> {
  if (!COMMIT.test(at)) throw new HostError('bad-args', "That isn't a commit.");
  if ((await runGit(root, ['cat-file', '-e', `${at}^{commit}`])).code !== 0)
    throw new HostError('missing', "That commit isn't in this repo.");
  writeAtomic(P.repoReadFile, `${JSON.stringify({ ...records(), [key(root)]: at }, null, 2)}\n`);
  clearAgain(root);
  return true;
}

function agains(): string[] {
  const file = readJSONKeeping(P.repoAgainFile);
  return Array.isArray(file) ? file.filter(x => typeof x === 'string') : [];
}
const writeAgains = (roots: readonly string[]) => writeAtomic(P.repoAgainFile, `${JSON.stringify(roots, null, 2)}\n`);

/** Whether a project was linked to this repo and hasn't read it in since. */
export const isAgain = (root: string) => agains().includes(key(root));

// Whether nobody has committed to a repo yet, here or in what was fetched. A repo that keeps its branches some other way
// than as files in .git, such as a linked worktree, is taken to have commits.
function neverCommitted(root: string) {
  const at = path.join(root, '.git');
  try {
    // a HEAD that names a commit and not a branch has one
    if (!fs.readFileSync(path.join(at, 'HEAD'), 'utf8').startsWith('ref:')) return false;
    if (fs.existsSync(path.join(at, 'packed-refs'))) return false;
    const refs = fs.readdirSync(path.join(at, 'refs'), { recursive: true, withFileTypes: true });
    return !refs.some(f => f.isFile() && f.name !== 'HEAD');
  } catch {
    return false;
  }
}

/** A project took up this repo. One with no commit of anyone's yet has nothing to read. */
export function noteAgain(root: string) {
  if (!neverCommitted(root)) writeAgains([...new Set([...agains(), key(root)])]);
}

/** The repo has been read since, or there is nothing in it to read. */
export function clearAgain(root: string) {
  if (isAgain(root)) writeAgains(agains().filter(r => r !== key(root)));
}
