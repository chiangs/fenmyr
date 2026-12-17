// The folder a project's repo is offered, ~/fenmyr-projects/<name>, so nobody has to make up a place for it. Not ~/Fenmyr:
// the README's clone of the app is ~/fenmyr, and a Mac's drive ignores case. No space, which trips some build tools, and
// not Documents, which a Mac may sync to iCloud, offloading files inside .git.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RepoSuggestion } from '../shared/ops.ts';
import { repoNameFor } from '../shared/repos.ts';

const PROJECTS = 'fenmyr-projects';
// enough for any one person's projects of one name; past it, the person chooses
const TRIES = 99;

const entries = (dir: string) => {
  try {
    return fs.readdirSync(dir);
  } catch {
    return null;
  }
};

// git finds a repo from any folder below its top, so a folder under one would be in that repo's working tree, where a
// `git clean` or a fresh clone would take it
function inRepo(dir: string) {
  for (let at = dir; ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, '.git'))) return true;
    if (path.dirname(at) === at) return false;
  }
}

// A name a case-blind drive would take for another one already there: on a Mac, `fenmyr-projects` beside
// `Fenmyr-Projects` is that folder, so what is made in one lands in the other.
function clashes(dir: string) {
  const name = path.basename(dir),
    there = entries(path.dirname(dir)) ?? [];
  return !there.includes(name) && there.some(e => e.toLowerCase() === name.toLowerCase());
}

/** Why a folder won't do for a new repo, or null when it will: not in a repo, no other name there that differs only in
 *  case, and empty or not there yet. `empty: false` for a folder that holds others, such as ~/fenmyr-projects. */
export function problemWith(dir: string, empty = true): string | null {
  if (!path.isAbsolute(dir)) return 'Choose the folder by its full path.';
  const parts = path.relative(path.parse(dir).root, dir).split(path.sep).filter(Boolean);
  for (let i = 1; i <= parts.length; i++)
    if (clashes(path.join(path.parse(dir).root, ...parts.slice(0, i))))
      return 'A folder there has the same name in other capitals, which some computers take for the same folder.';
  if (inRepo(dir)) return 'That folder is inside a git repo already.';
  if (!fs.existsSync(dir)) return null;
  if (!fs.statSync(dir).isDirectory()) return 'Something that isn’t a folder has that name.';
  return empty && entries(dir)?.length !== 0 ? 'That folder isn’t empty.' : null;
}

/** The suggestion in a given home folder, for a project or a GitHub repo called `name`. */
export function suggestIn(home: string, name: string): RepoSuggestion {
  const top = path.join(home, PROJECTS);
  if (problemWith(top, false)) return { kind: 'none' };
  const base = repoNameFor(name).slice(0, 60);
  for (let n = 1; n <= TRIES; n++) {
    const dir = path.join(top, n === 1 ? base : `${base}-${n}`);
    if (!problemWith(dir)) return { kind: 'free', path: dir, shown: path.join('~', path.relative(home, dir)) };
  }
  return { kind: 'none' };
}

// the home folder as git will report paths under it, so the folder Fenmyr made is recognised when git names its root
const home = () => {
  try {
    return fs.realpathSync(os.homedir());
  } catch {
    return os.homedir();
  }
};

export const suggest = (name: string) => suggestIn(home(), name);

/** Makes a folder for a new repo, refusing one the suggestion wouldn't offer, so nothing is made inside another repo. */
export function makeFolder(dir: string) {
  const why = problemWith(dir);
  if (why) throw new Error(why);
  fs.mkdirSync(dir, { recursive: true });
}
