// Keeps the process kit's version in step with its code. src/kit/process/kit.json holds the kit's version `v` and `sum`,
// a hash of its code (kitSum in src/host/kitSum.ts). Each prototype gets a copy of kit.json with the kit, so a prototype
// whose `v` is below the app's holds an older kit and can be offered this one.
//
//   node tools/kit-stamp.ts            writes the sum, and sets v from the kit.json of the branch this one is based on
//   node tools/kit-stamp.ts --check    fails when the sum is not the kit's code (part of check:fast); it never checks v,
//                                      since a feature's final pull request into main carries each part's raise
//   --kit <dir>                        works on another copy of the kit, as tests/kitStamp.ts does
//
// A branch raises v once over its base, however often it is stamped: v is the base's when the code's sum is the base's,
// and the base's plus one otherwise. The base is kit.json at the nearest merge-base of HEAD with origin/main and each
// origin/feat/*. Every such merge-base is an ancestor of HEAD, so the nearest is the one the others lie behind, the one
// with the most commits in its history. A kit.json clash in a rebase is settled by taking either side and running this
// again, which lands on the new base's v plus one.
//
// With no git, no such branch or no kit.json at the base (a tarball, a copy of the kit), it says so and falls back to
// raising v by one whenever it replaces a different sum. A kit.json with no sum, here or at the base, is given one at
// the version it has: there is no earlier sum to say the code changed.
import { execFileSync } from 'node:child_process';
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

type Stamp = { v: number; sum: string | undefined; rest: Record<string, unknown> };

function readStamp(text: string, from: string): Stamp {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) fail(`${from} is not a JSON object`);
  const rest: Record<string, unknown> = { ...parsed };
  const v = rest.v;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) fail(`${from} has no version v of 1 or more`);
  return { v, sum: typeof rest.sum === 'string' ? rest.sum : undefined, rest };
}

const git = (...a: string[]) =>
  execFileSync('git', ['-C', KIT, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

type Base = { kind: 'base'; ref: string; commit: string; stamp: Stamp } | { kind: 'none'; why: string };

function findBase(): Base {
  let refs: string[];
  try {
    refs = git('for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/main', 'refs/remotes/origin/feat')
      .split('\n')
      .filter(Boolean);
  } catch {
    return { kind: 'none', why: 'the kit is not in a git repo' };
  }
  let best: { ref: string; commit: string; depth: number } | undefined;
  for (const ref of refs) {
    try {
      const commit = git('merge-base', 'HEAD', ref);
      const depth = Number(git('rev-list', '--count', commit));
      if (best === undefined || depth > best.depth) best = { ref, commit, depth };
    } catch {
      // ignores on purpose: a branch with no history in common with HEAD is no base for it
    }
  }
  if (best === undefined) return { kind: 'none', why: 'HEAD shares no history with origin/main or any origin/feat/*' };
  let text: string;
  try {
    text = git('show', `${best.commit}:./kit.json`);
  } catch {
    return { kind: 'none', why: `${best.ref}'s merge-base ${best.commit.slice(0, 7)} has no kit.json` };
  }
  const stamp = readStamp(text, `kit.json at ${best.commit.slice(0, 7)}`);
  return { kind: 'base', ref: best.ref, commit: best.commit, stamp };
}

const here = readStamp(fs.readFileSync(STAMP, 'utf8'), STAMP);
const sum = kitSum(readKit(KIT));

if (args.includes('--check')) {
  if (here.sum !== sum) fail(`The process kit's code changed since kit.json was stamped: run node tools/kit-stamp.ts`);
  console.log(`The process kit is version ${here.v}, stamped from this code`);
} else {
  const base = findBase();
  let next: number;
  if (base.kind === 'base') {
    const { stamp } = base;
    next = stamp.sum === undefined || stamp.sum === sum ? stamp.v : stamp.v + 1;
    console.log(`Based on ${base.ref} at ${base.commit.slice(0, 7)}, where the kit is version ${stamp.v}`);
  } else {
    next = here.sum === undefined || here.sum === sum ? here.v : here.v + 1;
    console.log(`No git base (${base.why}), so v rises by one whenever the sum changes`);
  }
  if (next === here.v && here.sum === sum) {
    console.log(`The process kit is version ${next}, stamped from this code`);
  } else {
    fs.writeFileSync(STAMP, `${JSON.stringify({ ...here.rest, v: next, sum }, null, 2)}\n`);
    console.log(`The process kit is now version ${next}, with sum ${sum}`);
  }
}
