import fs from 'node:fs';
import path from 'node:path';
import { readOwnCases } from '../kit/process/engine/ownCases.ts';
import { HostError } from '../shared/hostError.ts';
import { OWN_CASES_FILE, READ_BACK_FILE } from './processFiles.ts';
import { inRepo } from './prototypes.ts';
import { readJSON } from './util.ts';

// What the person checks their process against, in the prototype's checks/ folder, which no build writes:
// - the readings of the board they said are right, before Simulate first ran it (the kit's views/readBack.ts), each by its
//   key, a hash of its words, in checks/read-back.json. The page sends the whole list for the flow it shows, so a key for a
//   reading the flow no longer has goes;
// - the cases they wrote with the ends they expect (the kit's engine/ownCases.ts), in checks/cases.json, read by the kit's
//   own reader. The page sends the whole list, and one that doesn't read in full is refused, so nothing of the person's is
//   dropped on the way.
// A file that is missing or doesn't read has none.

const KEY = /^[0-9a-z]{1,16}$/;
const MOST = 2000;
// a file of the most cases there can be, with room to spare
const MOST_BYTES = 1_000_000;

const keysIn = (x: unknown): string[] =>
  typeof x === 'object' && x !== null && 'yes' in x && Array.isArray(x.yes)
    ? x.yes.filter((k): k is string => typeof k === 'string' && KEY.test(k)).slice(0, MOST)
    : [];

// the prototype's folder, which has to be there for anything to be kept in it
async function folderOf(root: string, dir: string) {
  const folder = path.join(await inRepo(root, dir), dir);
  if (!fs.existsSync(folder)) throw new HostError('missing', 'That prototype isn’t there any more.');
  return folder;
}

function write(folder: string, file: string, value: unknown) {
  const to = path.join(folder, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, `${JSON.stringify(value, null, 2)}\n`);
  return { kind: 'written' } as const;
}

/** The keys of the readings said to be right, none when nobody has said one is. */
export async function readBackYes(root: string, dir: string): Promise<string[]> {
  return keysIn(readJSON(path.join(await inRepo(root, dir), dir, READ_BACK_FILE)));
}

/** Keeps `yes` as the keys said to be right, sorted, each once. */
export async function writeReadBackYes(root: string, dir: string, yes: string[]) {
  if (yes.length > MOST || yes.some(k => !KEY.test(k))) throw new HostError('bad-args', 'yes must be a list of keys.');
  return write(await folderOf(root, dir), READ_BACK_FILE, { yes: [...new Set(yes)].sort() });
}

/** The person's own cases, as the kit reads them, leaving out any that doesn't read; none when there is no file. */
export async function ownCases(root: string, dir: string): Promise<unknown[]> {
  const file = path.join(await inRepo(root, dir), dir, OWN_CASES_FILE);
  if (!fs.existsSync(file) || fs.statSync(file).size > MOST_BYTES) return [];
  const got = readJSON(file);
  return readOwnCases(typeof got === 'object' && got !== null && 'cases' in got ? got.cases : undefined).cases;
}

/** Keeps `json`, the whole list of the person's own cases, when every one of them reads. */
export async function writeOwnCases(root: string, dir: string, json: string) {
  const unread = new HostError('bad-args', 'Those cases aren’t valid.');
  if (json.length > MOST_BYTES) throw unread;
  let list: unknown;
  try {
    list = JSON.parse(json);
  } catch {
    throw unread;
  }
  const read = readOwnCases(list);
  if (read.refused > 0) throw unread;
  return write(await folderOf(root, dir), OWN_CASES_FILE, { cases: read.cases });
}
