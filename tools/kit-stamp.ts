// Keeps the process kit's version in step with its code. src/kit/process/kit.json holds the kit's version `v` and `sum`,
// a hash of its code (kitSum in src/host/kitSum.ts). Each prototype gets a copy of kit.json with the kit, so a prototype
// whose `v` is below the app's holds an older kit and can be offered this one.
//
//   node tools/kit-stamp.ts            writes the sum, and raises v by one when it replaces a different sum
//   node tools/kit-stamp.ts --check    fails when the sum is not the kit's code (part of check:fast)
//   --kit <dir>                        works on another copy of the kit, as tests/kitStamp.ts does
//
// A kit.json with no sum yet is given one at the version it has: there is no earlier sum to say the code changed.
import fs from 'node:fs';
import path from 'node:path';
import { kitSum, readKit } from '../src/host/kitSum.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--kit');
const KIT =
  at >= 0 ? path.resolve(args[at + 1] ?? '') : path.resolve(import.meta.dirname, '..', 'src', 'kit', 'process');
const STAMP = path.join(KIT, 'kit.json');

function fail(why: string): never {
  console.error(why);
  process.exit(1);
}

const parsed: unknown = JSON.parse(fs.readFileSync(STAMP, 'utf8'));
if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) fail(`${STAMP} is not a JSON object`);
const stamp: Record<string, unknown> = { ...parsed };
const v = stamp.v;
if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) fail(`${STAMP} has no version v of 1 or more`);
const was = typeof stamp.sum === 'string' ? stamp.sum : undefined;
const sum = kitSum(readKit(KIT));

if (args.includes('--check')) {
  if (was !== sum) fail(`The process kit's code changed since kit.json was stamped: run node tools/kit-stamp.ts`);
  console.log(`The process kit is version ${v}, stamped from this code`);
} else if (was === sum) {
  console.log(`The process kit is version ${v}, stamped from this code`);
} else {
  const next = was === undefined ? v : v + 1;
  fs.writeFileSync(STAMP, `${JSON.stringify({ ...stamp, v: next, sum }, null, 2)}\n`);
  console.log(`The process kit is now version ${next}, with sum ${sum}`);
}
