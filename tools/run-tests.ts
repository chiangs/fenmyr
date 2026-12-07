// Runs every test in tests/, or the ones named, each as its own node process, one at a time, and keeps going past a
// failure. `--shard 2/4` runs the second of four parts, balanced on the seconds each test last took in CI. `--lag 50`
// starts every CSS transition and animation 50 ms late, so a test that waits a fixed time for motion fails.
// `--changed origin/main` takes only the test files added or changed since that ref, and `--repeat 5` runs each one five
// times in a row: CI's Burn-in job uses both, so a new test is tried on a slow machine before it can flake there.
// `--jobs 2` runs two files at once, each one's output held back and printed whole when it ends, so the files of a runner
// that mostly waits overlap; the files in SERIAL run alone afterwards.
//   node tools/run-tests.ts [--shard i/n] [--lag ms] [--changed ref] [--repeat n] [--jobs n] [name ...]    run them
//   node tools/run-tests.ts --list [--shard i/n] [--changed ref]   print the files a run would take, one per line
//   gh run view <id> --log | node tools/run-tests.ts --write-times    refresh tools/test-times.json from a run's log
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { readDescriptions } from './code-map/descriptions.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const TIMES = path.join(import.meta.dirname, 'test-times.json');
// perf compares against another checkout on a quiet machine, and voice asks the real Myra, so neither runs unattended
const SKIPPED = new Set(['tests/perf.ts', 'tests/voice.ts']);
// Files that always run alone, after the others when --jobs is more than 1: what each one measures moves with the load
// on the machine, so a second file running beside it would fail it for a reason the app doesn't have.
const SERIAL: Record<string, string> = {
  'tests/smoke.ts': 'one long script over the whole app, with waits sized for a quiet machine',
  'tests/idle.ts': 'counts the frames and timers a window draws in a stretch of time',
  'tests/idleScenes.ts': 'counts compositor frames per scene, and a busy neighbour draws some',
  'tests/away.ts': 'times how soon the page rests and wakes, in frames and milliseconds',
  'tests/gooLoop.ts': 'counts the frames Myra draws in a window of time',
  'tests/glideStaleFrame.ts': 'reads the view on every frame after a long task, so the frames must come on time',
  'tests/protoHop.ts': 'samples where Myra is on every frame of a hop',
  'tests/protoHopPath.ts': 'samples every frame of a hop and checks its path',
  'tests/contextBar.ts':
    'reads the opacity of the bar on each frame of a fade, so a stalled frame jumps it from 1 to 0 (failed once in CI beside another file)',
  'tests/zoom.ts':
    'sends a pinch and a flick as timed wheel events, and a busy machine drops steps of them (failed once in CI beside another file)',
  'tests/panelGone.ts':
    'measures the update bar a moment after start-up, before the update check has put it in place (failed once in CI beside another file)',
  'tests/myraBusyLooks.ts':
    'draws her prop 60 and 100 ms into its slide, so a stall of the page between the two moves it (failed 1 run in 4 beside another file)',
  'tests/updateNow.ts':
    'the update check at start-up can end after the click and write over the installer step (failed 1 run in 4 beside another file)',
};
const RESULT = /(tests\/[\w.-]+\.ts) passed in ([\d.]+)s/g;

type Shard = { index: number; count: number };
type Mode =
  | {
      kind: 'run';
      shard: Shard | null;
      lag: number | null;
      changed: string | null;
      repeat: number;
      jobs: number;
      names: string[];
    }
  | { kind: 'list'; shard: Shard | null; changed: string | null }
  | { kind: 'write-times' };
type Load = { seconds: number; tests: string[] };

function parseShard(text: string | undefined): Shard {
  const m = /^(\d+)\/(\d+)$/.exec(text ?? '');
  const index = Number(m?.[1]),
    count = Number(m?.[2]);
  if (!m || count < 1 || index < 1 || index > count) throw new Error(`--shard takes i/n with 1 <= i <= n, not ${text}`);
  return { index, count };
}

function parseLag(text: string | undefined): number {
  if (!/^\d+$/.test(text ?? '')) throw new Error(`--lag takes whole milliseconds such as 250, not ${text}`);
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

function parseRef(text: string | undefined): string {
  if (!text || text.startsWith('--')) throw new Error(`--changed takes a git ref such as origin/main, not ${text}`);
  return text;
}

function parseArgs(args: string[]): Mode {
  let shard: Shard | null = null,
    lag: number | null = null,
    changed: string | null = null,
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
    else if (arg === '--lag') lag = parseLag(rest.shift());
    else if (arg.startsWith('--lag=')) lag = parseLag(arg.slice('--lag='.length));
    else if (arg === '--repeat') repeat = parseRepeat(rest.shift());
    else if (arg.startsWith('--repeat=')) repeat = parseRepeat(arg.slice('--repeat='.length));
    else if (arg === '--jobs') jobs = parseJobs(rest.shift());
    else if (arg.startsWith('--jobs=')) jobs = parseJobs(arg.slice('--jobs='.length));
    else if (arg === '--changed') changed = parseRef(rest.shift());
    else if (arg.startsWith('--changed=')) changed = parseRef(arg.slice('--changed='.length));
    else if (arg.startsWith('--')) throw new Error(`unknown option ${arg}`);
    else names.push(arg);
  }
  return list ? { kind: 'list', shard, changed } : { kind: 'run', shard, lag, changed, repeat, jobs, names };
}

const allTests = () =>
  fs
    .readdirSync(path.join(ROOT, 'tests'))
    .filter(f => f.endsWith('.ts'))
    .map(f => `tests/${f}`)
    .filter(f => !SKIPPED.has(f))
    .sort();

// Three dots: what this branch changed since it left `ref`, not what `ref` has gained since. A deleted file has nothing to run.
function changedTests(ref: string): string[] {
  const r = spawnSync('git', ['diff', '--name-only', '--diff-filter=AM', `${ref}...HEAD`, '--', 'tests'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error(`git diff against ${ref} failed: ${r.stderr.trim() || r.error?.message}`);
  const all = new Set(allTests());
  return r.stdout.split('\n').filter(f => all.has(f));
}

function readTimes(): Record<string, number> {
  const raw: unknown = fs.existsSync(TIMES) ? JSON.parse(fs.readFileSync(TIMES, 'utf8')) : {};
  const out: Record<string, number> = {};
  if (typeof raw === 'object' && raw !== null)
    for (const [file, s] of Object.entries(raw)) if (typeof s === 'number') out[file] = s;
  return out;
}

// Longest first, each to the part with the fewest seconds so far. A test with no recorded time counts as the median,
// so a new test needs no edit here and the parts drift apart only slowly until the times are refreshed.
function shardOf(tests: string[], { index, count }: Shard): string[] {
  const times = readTimes();
  const known = tests.flatMap(t => times[t] ?? []).sort((a, b) => a - b);
  const median = known[known.length >> 1] ?? 1;
  const weight = (t: string) => times[t] ?? median;
  const loads: Load[] = Array.from({ length: count }, () => ({ seconds: 0, tests: [] }));
  for (const t of [...tests].sort((a, b) => weight(b) - weight(a) || a.localeCompare(b))) {
    const lightest = loads.reduce((min, l) => (l.seconds < min.seconds ? l : min));
    lightest.seconds += weight(t);
    lightest.tests.push(t);
  }
  return loads[index - 1]?.tests.sort() ?? [];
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

async function run(tests: string[], lag: number | null, repeat: number, jobs: number) {
  const env = lag === null ? process.env : { ...process.env, FENMYR_MOTION_DELAY: String(lag) };
  const descriptions = readDescriptions().files;
  const failedRuns = new Map<string, number>();
  const started = performance.now();
  const runs = (files: string[]) =>
    files.flatMap(file => Array.from({ length: repeat }, (_, i) => ({ file, i: i + 1 })));
  const one = async ({ file, i }: { file: string; i: number }, hold: boolean) => {
    const described = `${file}: ${descriptions[file] ?? 'no description'}`;
    const title = repeat > 1 ? `${described} (run ${i} of ${repeat})` : described;
    const r = await runFile(file, title, env, hold);
    if (!r.ok) failedRuns.set(file, (failedRuns.get(file) ?? 0) + 1);
  };
  const alone = jobs > 1 ? tests.filter(t => t in SERIAL) : [];
  await inPool(runs(tests.filter(t => !alone.includes(t))), jobs, r => one(r, jobs > 1));
  await inPool(runs(alone), 1, r => one(r, false));
  const total = ((performance.now() - started) / 1000).toFixed(0);
  console.log(`\nPassed ${tests.length - failedRuns.size}, failed ${failedRuns.size}, in ${total}s.`);
  if (!failedRuns.size) return;
  const lines = [...failedRuns].map(([f, n]) => (repeat > 1 ? `  ${f} (${n} of ${repeat} runs)` : `  ${f}`));
  console.log(`Failed:\n${lines.join('\n')}`);
  process.exitCode = 1;
}

function writeTimes(log: string) {
  const tests = new Set(allTests());
  const times: Record<string, number> = {};
  for (const [file, s] of Object.entries(readTimes())) if (tests.has(file)) times[file] = s;
  for (const [, file = '', s] of log.matchAll(RESULT)) if (tests.has(file)) times[file] = Number(s);
  const sorted = Object.fromEntries(Object.entries(times).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(TIMES, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`${path.relative(ROOT, TIMES)}: ${Object.keys(sorted).length} of ${tests.size} tests timed`);
}

// Names choose among the files the other options took, so `--changed` with a name that did not change runs nothing.
function chosen(names: string[], changed: string | null, shard: Shard | null): string[] {
  const all = allTests();
  const base = changed === null ? all : changedTests(changed);
  const named = names.length ? pick(all, names).filter(t => base.includes(t)) : base;
  return shard ? shardOf(named, shard) : named;
}

const mode = parseArgs(process.argv.slice(2));
switch (mode.kind) {
  case 'write-times':
    writeTimes(fs.readFileSync(0, 'utf8'));
    break;
  case 'list':
    for (const t of chosen([], mode.changed, mode.shard)) console.log(t);
    break;
  case 'run': {
    const tests = chosen(mode.names, mode.changed, mode.shard);
    const part = mode.shard ? ` in part ${mode.shard.index}/${mode.shard.count}` : '';
    if (mode.changed !== null && !tests.length)
      console.log(`No test files added or changed since ${mode.changed}${part}.`);
    else await run(tests, mode.lag, mode.repeat, mode.jobs);
    break;
  }
  default: {
    const never: never = mode;
    throw new Error(`unknown mode ${JSON.stringify(never)}`);
  }
}
