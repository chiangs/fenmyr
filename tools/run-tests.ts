// Runs every test in tests/, or the ones named, each as its own node process, one at a time, and keeps going past a
// failure. `--shard 2/4` runs the second of four parts, balanced on the seconds each test last took in CI
// (tools/test-parts.ts), and in CI says how long it took beside what the times predicted. `--lag 50`
// starts every CSS transition and animation 50 ms late, so a test that waits a fixed time for motion fails.
// `--host-lag 150` makes the host answer every call 150 ms late, so a test that reads the page before the host's answer
// has reached it fails. It combines with `--lag`.
// `--changed origin/main` takes only the test files added or changed since that ref, and `--repeat 5` runs each one five
// times in a row: CI's Burn-in job uses both, so a new test is tried on a slow machine before it can flake there.
// `--jobs 2` runs two files at once, each one's output held back and printed whole when it ends, so the files of a runner
// that mostly waits overlap; the files runsAlone picks run alone afterwards.
// `--affected origin/feat/x` takes the files a change since that ref can break, the way tools/affected-tests.ts reads it,
// or the whole suite when the change is to something every test depends on. CI runs it for a pull request into a
// feature branch. `--with-node` adds every test that starts no Electron window, `--why` lists each pick with what
// linked it to the change, and `--parts` says how many parts of about 10 minutes the pick needs, up to 8.
// `--list --predict 12 --jobs 2` prints how long each of 12 parts should take, two files at a time, as CI's test job runs.
//   node tools/run-tests.ts [--shard i/n] [--lag ms] [--host-lag ms] [--changed ref | --affected ref [--with-node]] [--repeat n] [--jobs n] [name ...]    run them
//   node tools/run-tests.ts --list [--shard i/n] [--jobs n] [--changed ref | --affected ref [--with-node] [--why | --parts]]   print the files a run would take, one per line
//   node tools/run-tests.ts --list --predict n [--jobs n] [--changed ref | --affected ref [--with-node]]   print each of n parts' predicted seconds
//   gh run view <id> --log | node tools/run-tests.ts --write-times    refresh tools/test-times.json from a run's log
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { readDescriptions } from './code-map/descriptions.ts';
import { withOwnData } from './own-data.ts';
import { allTests, type Part, readTimes, runsAlone, slowest, split, timesFrom, writeTimes } from './test-parts.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

// About how long one CI part should take by the recorded times, and the most parts a pick is split into
const PART_SECONDS = 600;
const MAX_PARTS = 8;

type Shard = { index: number; count: number };
// Which files a run or a list starts from: all of them, the ones changed since a ref, or the ones a change can break.
// How many run at once changes what a part costs, so it changes which files a shard takes.
type Select = {
  shard: Shard | null;
  jobs: number;
  changed: string | null;
  affected: { ref: string; withNode: boolean } | null;
};
// How late each kind of answer is made, in milliseconds, or null to leave it alone: a CSS transition or animation starts
// late (--lag, FENMYR_MOTION_DELAY), and the host's answer to a call from the page arrives late (--host-lag,
// FENMYR_HOST_DELAY)
type Lag = { motion: number | null; host: number | null };
type Show = { kind: 'files' } | { kind: 'why' } | { kind: 'parts' } | { kind: 'predict'; count: number };
type Mode =
  | { kind: 'run'; select: Select; lag: Lag; repeat: number; names: string[] }
  | { kind: 'list'; select: Select; show: Show }
  | { kind: 'write-times' };

function parseShard(text: string | undefined): Shard {
  const m = /^(\d+)\/(\d+)$/.exec(text ?? '');
  const index = Number(m?.[1]),
    count = Number(m?.[2]);
  if (!m || count < 1 || index < 1 || index > count) throw new Error(`--shard takes i/n with 1 <= i <= n, not ${text}`);
  return { index, count };
}

function parseLag(flag: string, text: string | undefined): number {
  if (!/^\d+$/.test(text ?? '')) throw new Error(`${flag} takes whole milliseconds such as 250, not ${text}`);
  return Number(text);
}

function parseRepeat(text: string | undefined): number {
  if (!/^\d+$/.test(text ?? '') || Number(text) < 1)
    throw new Error(`--repeat takes a whole number of runs such as 5, not ${text}`);
  return Number(text);
}

function parseJobs(text: string | undefined): number {
  if (!/^\d+$/.test(text ?? '') || Number(text) < 1)
    throw new Error(`--jobs takes a whole number of files to run at once such as 2, not ${text}`);
  return Number(text);
}

function parseCount(text: string | undefined): number {
  if (!/^\d+$/.test(text ?? '') || Number(text) < 1)
    throw new Error(`--predict takes a whole number of parts such as 10, not ${text}`);
  return Number(text);
}

function parseRef(flag: string, text: string | undefined): string {
  if (!text || text.startsWith('--')) throw new Error(`${flag} takes a git ref such as origin/main, not ${text}`);
  return text;
}

function parseArgs(args: string[]): Mode {
  let shard: Shard | null = null,
    lag: Lag = { motion: null, host: null },
    changed: string | null = null,
    affected: string | null = null,
    withNode = false,
    show: Show = { kind: 'files' },
    repeat = 1,
    jobs = 1,
    list = false;
  const names: string[] = [],
    rest = [...args];
  for (let arg = rest.shift(); arg !== undefined; arg = rest.shift()) {
    if (arg === '--write-times') return { kind: 'write-times' };
    if (arg === '--list') list = true;
    else if (arg === '--shard') shard = parseShard(rest.shift());
    else if (arg.startsWith('--shard=')) shard = parseShard(arg.slice('--shard='.length));
    else if (arg === '--lag') lag.motion = parseLag(arg, rest.shift());
    else if (arg.startsWith('--lag=')) lag.motion = parseLag('--lag', arg.slice('--lag='.length));
    else if (arg === '--host-lag') lag.host = parseLag(arg, rest.shift());
    else if (arg.startsWith('--host-lag=')) lag.host = parseLag('--host-lag', arg.slice('--host-lag='.length));
    else if (arg === '--repeat') repeat = parseRepeat(rest.shift());
    else if (arg.startsWith('--repeat=')) repeat = parseRepeat(arg.slice('--repeat='.length));
    else if (arg === '--jobs') jobs = parseJobs(rest.shift());
    else if (arg.startsWith('--jobs=')) jobs = parseJobs(arg.slice('--jobs='.length));
    else if (arg === '--changed') changed = parseRef(arg, rest.shift());
    else if (arg.startsWith('--changed=')) changed = parseRef('--changed', arg.slice('--changed='.length));
    else if (arg === '--affected') affected = parseRef(arg, rest.shift());
    else if (arg.startsWith('--affected=')) affected = parseRef('--affected', arg.slice('--affected='.length));
    else if (arg === '--with-node') withNode = true;
    else if (arg === '--why') show = { kind: 'why' };
    else if (arg === '--parts') show = { kind: 'parts' };
    else if (arg === '--predict') show = { kind: 'predict', count: parseCount(rest.shift()) };
    else if (arg.startsWith('--')) throw new Error(`unknown option ${arg}`);
    else names.push(arg);
  }
  if (changed !== null && affected !== null) throw new Error('--changed and --affected are two ways to pick; use one');
  if (withNode && affected === null)
    throw new Error('--with-node adds to what --affected picks, so give --affected too');
  if (show.kind !== 'files' && !list) throw new Error('--why, --parts and --predict only go with --list');
  if ((show.kind === 'parts' || show.kind === 'predict') && shard)
    throw new Error(`--${show.kind} counts the whole pick, so no --shard with it`);
  const select = { shard, jobs, changed, affected: affected === null ? null : { ref: affected, withNode } };
  return list ? { kind: 'list', select, show } : { kind: 'run', select, lag, repeat, names };
}

// Three dots: what this branch changed since it left `ref`, not what `ref` has gained since. A deleted file has nothing to run.
// A file git reads as renamed or copied from another is new to run too (R, C): zipHost.ts, rewritten from fenmyrZip.ts, was missed.
function changedTests(ref: string): string[] {
  const r = spawnSync('git', ['diff', '--name-only', '--diff-filter=AMRC', `${ref}...HEAD`, '--', 'tests'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error(`git diff against ${ref} failed: ${r.stderr.trim() || r.error?.message}`);
  const all = new Set(allTests());
  return r.stdout.split('\n').filter(f => all.has(f));
}

function pick(tests: string[], names: string[]): string[] {
  const wanted = names.map(n => `tests/${path.basename(n).replace(/\.ts$/, '')}.ts`);
  const unknown = wanted.filter(w => !tests.includes(w));
  if (unknown.length) throw new Error(`no such test: ${unknown.join(', ')}`);
  return [...new Set(wanted)];
}

type Outcome = { file: string; ok: boolean };

// One run of one file. Held, its output is printed whole when it ends, so two files' lines never mix; alone, it goes
// straight to the terminal as it is written.
function runFile(file: string, title: string, env: NodeJS.ProcessEnv, hold: boolean): Promise<Outcome> {
  const inActions = process.env.GITHUB_ACTIONS === 'true';
  const out: Buffer[] = [];
  const begin = performance.now();
  const header = inActions ? `::group::${title}` : `\n${title}`;
  if (!hold) console.log(header);
  return new Promise(resolve => {
    const child = spawn(process.execPath, [file], {
      cwd: ROOT,
      env,
      stdio: hold ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    });
    child.stdout?.on('data', (d: Buffer) => out.push(d));
    child.stderr?.on('data', (d: Buffer) => out.push(d));
    let spawnError = '';
    child.on('error', e => {
      spawnError = e.message;
    });
    child.on('close', (code, signal) => {
      const seconds = ((performance.now() - begin) / 1000).toFixed(1);
      const ok = code === 0 && !spawnError;
      const outcome = ok ? 'passed' : `failed (${spawnError || signal || `exit ${code}`})`;
      if (hold) {
        console.log(header);
        if (out.length) process.stdout.write(Buffer.concat(out));
      }
      if (inActions) console.log('::endgroup::');
      console.log(`${file} ${outcome} in ${seconds}s`);
      if (!ok && inActions) console.log(`::error title=${file} failed::${title}`);
      resolve({ file, ok });
    });
  });
}

// At most `jobs` at once, taken in order.
async function inPool<T>(items: T[], jobs: number, work: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(jobs, items.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
    }),
  );
}

async function run(tests: string[], lag: Lag, repeat: number, jobs: number): Promise<number> {
  const env = {
    ...process.env,
    ...(lag.motion === null ? {} : { FENMYR_MOTION_DELAY: String(lag.motion) }),
    ...(lag.host === null ? {} : { FENMYR_HOST_DELAY: String(lag.host) }),
  };
  const descriptions = readDescriptions().files;
  const failedRuns = new Map<string, number>();
  const started = performance.now();
  const runs = (files: string[]) =>
    files.flatMap(file => Array.from({ length: repeat }, (_, i) => ({ file, i: i + 1 })));
  const one = async ({ file, i }: { file: string; i: number }, hold: boolean) => {
    const described = `${file}: ${descriptions[file] ?? 'no description'}`;
    const title = repeat > 1 ? `${described} (run ${i} of ${repeat})` : described;
    const { result, left } = await withOwnData(own => runFile(file, title, { ...env, ...own }, hold));
    if (left.length) {
      const why = `${file} wrote ${left.join(', ')} where Fenmyr keeps its own files, so run by itself it writes to yours. Set its home before it imports from src/host.`;
      console.log(process.env.GITHUB_ACTIONS === 'true' ? `::error title=${file} failed::${why}` : why);
    }
    if (!result.ok || left.length) failedRuns.set(file, (failedRuns.get(file) ?? 0) + 1);
  };
  const alone = jobs > 1 ? tests.filter(runsAlone) : [];
  await inPool(runs(tests.filter(t => !alone.includes(t))), jobs, r => one(r, jobs > 1));
  await inPool(runs(alone), 1, r => one(r, false));
  const total = (performance.now() - started) / 1000;
  console.log(`\nPassed ${tests.length - failedRuns.size}, failed ${failedRuns.size}, in ${total.toFixed(0)}s.`);
  if (!failedRuns.size) return total;
  const lines = [...failedRuns].map(([f, n]) => (repeat > 1 ? `  ${f} (${n} of ${repeat} runs)` : `  ${f}`));
  console.log(`Failed:\n${lines.join('\n')}`);
  process.exitCode = 1;
  return total;
}

// The files `--affected` takes, each with what linked it to the change; the whole suite when the change is to something
// every test depends on. The import is late because it reads the code map, which needs the TypeScript compiler.
async function affectedTests(ref: string, withNode: boolean, all: string[]) {
  const { affectedSince } = await import('./affected-tests.ts');
  const picks = affectedSince(ROOT, ref, all, withNode);
  if (picks.kind === 'all')
    return {
      tests: all,
      reasons: new Map<string, string[]>(),
      note: `the whole suite, because ${picks.file} changed: ${picks.why}`,
    };
  const tests = [...picks.reasons.keys()];
  const left = picks.unmatched.length
    ? `; no test is linked to ${picks.unmatched.slice(0, 6).join(', ')}${picks.unmatched.length > 6 ? ` and ${picks.unmatched.length - 6} more` : ''}`
    : '';
  return { tests, reasons: picks.reasons, note: `${tests.length} of ${all.length} test files${left}${uncommitted()}` };
}

// The pick reads commits only, so that `--affected HEAD` is empty whatever the checkout holds; a change not yet committed
// is left out of it, which is said, since a pick made before committing silently misses what the change can break
function uncommitted(): string {
  const r = spawnSync('git', ['status', '--porcelain', '--untracked-files=all', '--', 'src', 'tests', 'tools', 'web'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const files = r.status === 0 ? r.stdout.split('\n').filter(Boolean).length : 0;
  return files ? `; ${files} files with changes not committed are left out, so commit them first` : '';
}

// Names choose among the files the other options took, so `--changed` with a name that did not change runs nothing.
async function chosen(names: string[], { shard, jobs, changed, affected }: Select) {
  const all = allTests();
  const found = affected === null ? null : await affectedTests(affected.ref, affected.withNode, all);
  const base = found?.tests ?? (changed === null ? all : changedTests(changed));
  const named = names.length ? pick(all, names).filter(t => base.includes(t)) : base;
  const note = found && affected ? `--affected ${affected.ref}: ${found.note}` : null;
  const parts = shard ? split(named, shard.count, jobs, readTimes()) : null;
  const tests = shard ? (parts?.[shard.index - 1]?.tests ?? []) : named;
  return { tests, parts, reasons: found?.reasons ?? new Map<string, string[]>(), note };
}

// Enough parts that each takes about PART_SECONDS by the recorded times, and no more than a full run uses
function partsFor(tests: string[], jobs: number): number {
  const seconds = split(tests, 1, jobs, readTimes())[0]?.seconds ?? 0;
  return tests.length ? Math.min(MAX_PARTS, Math.max(1, Math.ceil(seconds / PART_SECONDS))) : 0;
}

function predict(tests: string[], count: number, jobs: number) {
  const times = readTimes();
  const parts = split(tests, count, jobs, times);
  const untimed = tests.filter(t => times[t] === undefined).length;
  const at = jobs > 1 ? `${jobs} files at a time` : 'one file at a time';
  console.log(`${count} parts, ${at}, by tools/test-times.json (${untimed} of ${tests.length} files untimed):`);
  for (const [i, p] of parts.entries())
    console.log(`  part ${i + 1}: ${p.seconds.toFixed(0)} s, ${p.tests.length} files`);
  const fastest = Math.min(...parts.map(p => p.seconds));
  console.log(`slowest ${slowest(parts).toFixed(0)} s, fastest ${fastest.toFixed(0)} s`);
}

// In CI, a line on the run's page with this part's time beside the prediction, so parts that drift apart show
function notice(parts: Part[], { index, count }: Shard, took: number) {
  const predicted = parts[index - 1]?.seconds ?? 0;
  const range = `${Math.min(...parts.map(p => p.seconds)).toFixed(0)} to ${slowest(parts).toFixed(0)} s`;
  console.log(
    `::notice title=Part ${index}/${count}::took ${took.toFixed(0)} s; tools/test-times.json predicted ${predicted.toFixed(0)} s for it and ${range} for the ${count} parts`,
  );
}

const mode = parseArgs(process.argv.slice(2));
switch (mode.kind) {
  case 'write-times': {
    const tests = allTests();
    const times = timesFrom(fs.readFileSync(0, 'utf8'), tests, readTimes());
    writeTimes(times);
    console.log(`tools/test-times.json: ${Object.keys(times).length} of ${tests.length} tests timed`);
    break;
  }
  case 'list': {
    const { tests, reasons, note } = await chosen([], mode.select);
    const { show } = mode;
    if (note) console.error(note);
    if (show.kind === 'parts') console.log(partsFor(tests, mode.select.jobs));
    else if (show.kind === 'predict') predict(tests, show.count, mode.select.jobs);
    else
      for (const t of tests)
        console.log(show.kind === 'why' && reasons.has(t) ? `${t}: ${reasons.get(t)?.join('; ')}` : t);
    break;
  }
  case 'run': {
    const { tests, parts, note } = await chosen(mode.names, mode.select);
    const part = mode.select.shard ? ` in part ${mode.select.shard.index}/${mode.select.shard.count}` : '';
    if (note) console.log(note);
    if (mode.select.changed !== null && !tests.length)
      console.log(`No test files added or changed since ${mode.select.changed}${part}.`);
    else if (mode.select.affected !== null && !tests.length)
      console.log(`No test files affected by the changes since ${mode.select.affected.ref}${part}.`);
    else {
      const took = await run(tests, mode.lag, mode.repeat, mode.select.jobs);
      const { shard } = mode.select;
      if (parts && shard && mode.repeat === 1 && process.env.GITHUB_ACTIONS === 'true') notice(parts, shard, took);
    }
    break;
  }
  default: {
    const never: never = mode;
    throw new Error(`unknown mode ${JSON.stringify(never)}`);
  }
}
