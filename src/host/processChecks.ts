import fs from 'node:fs';
import path from 'node:path';
import { HostError } from '../shared/hostError.ts';
import { READ_BACK_FILE } from './processFiles.ts';
import { inRepo } from './prototypes.ts';
import { readJSON } from './util.ts';

// The readings of the board a person said are right, before Simulate first ran their process (the kit's views/readBack.ts):
// each by its key, a hash of its words, in the prototype's checks/read-back.json, a file no build writes. The page sends the
// whole list for the flow it shows, so a key for a reading the flow no longer has goes. A file that is missing or doesn't
// read has none.

const KEY = /^[0-9a-z]{1,16}$/;
const MOST = 2000;

const keysIn = (x: unknown): string[] =>
  typeof x === 'object' && x !== null && 'yes' in x && Array.isArray(x.yes)
    ? x.yes.filter((k): k is string => typeof k === 'string' && KEY.test(k)).slice(0, MOST)
    : [];

/** The keys of the readings said to be right, none when nobody has said one is. */
export async function readBackYes(root: string, dir: string): Promise<string[]> {
  return keysIn(readJSON(path.join(await inRepo(root, dir), dir, READ_BACK_FILE)));
}

/** Keeps `yes` as the keys said to be right, sorted, each once. */
export async function writeReadBackYes(root: string, dir: string, yes: string[]) {
  if (yes.length > MOST || yes.some(k => !KEY.test(k))) throw new HostError('bad-args', 'yes must be a list of keys.');
  const folder = path.join(await inRepo(root, dir), dir);
  if (!fs.existsSync(folder)) throw new HostError('missing', 'That prototype isn’t there any more.');
  const file = path.join(folder, READ_BACK_FILE);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ yes: [...new Set(yes)].sort() }, null, 2)}\n`);
  return { kind: 'written' } as const;
}
