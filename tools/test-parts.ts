// How CI's test parts are split and how long each should take, from the seconds each test last took in CI
// (tools/test-times.json). A part runs `jobs` files at a time and then, one at a time, the files runsAlone picks, so a
// file that shares the runner costs its part its seconds over `jobs` and one that runs alone costs them whole. That sum
// came within 16 s of every part's Tests step in the run on main after #807; the plain sum over two was up to 149 s out.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const TIMES = path.join(import.meta.dirname, 'test-times.json');
const CI = path.join(ROOT, '.github/workflows/ci.yml');

// Files that always run alone, after the others when --jobs is more than 1: what each one measures moves with the load
// on the machine, so a second file running beside it would fail it for a reason the app doesn't have. A file that
// samples frames, reads the clock or counts what a trace caught runs alone by what it says (MEASURES_TIME); these are the
// ones that can't be seen so.
const SERIAL: Record<string, string> = {
  'tests/panelGone.ts':
    'measures the update bar a moment after start-up, before the update check has put it in place (failed once in CI beside another file)',
  'tests/planGlide.ts':
    'spaces the events of a wheel pan in real time, and a stall between two reads as the pan ending (failed once in CI beside another file; #677 moves it to the fake clock)',
  'tests/processSimulateRuns.ts':
    'measures how long the preview is held up while it works, with the clock read in tests/support/simWorld.ts',
  'tests/updateNow.ts':
    'the update check at start-up can end after the click and write over the installer step (failed 1 run in 4 beside another file)',
};
// Adding these one at a time as each failed in CI missed the next one four times (myraBox was the fifth), so the rule reads the file.
const MEASURES_TIME =
  /requestAnimationFrame|performance\.now|frameLoop|every frame|each frame|\bframes\b|Tracing\.start/;
export const runsAlone = (file: string) =>
  file in SERIAL || MEASURES_TIME.test(fs.readFileSync(path.join(ROOT, file), 'utf8'));

// perf compares against another checkout on a quiet machine, and voice asks the real Myra, so neither runs unattended
const SKIPPED = new Set(['tests/perf.ts', 'tests/voice.ts']);

export const allTests = () =>
  fs
    .readdirSync(path.join(ROOT, 'tests'))
    .filter(f => f.endsWith('.ts'))
    .map(f => `tests/${f}`)
    .filter(f => !SKIPPED.has(f))
    .sort();

export type Times = Record<string, number>;
export type Part = { seconds: number; tests: string[] };

export function readTimes(file = TIMES): Times {
  const raw: unknown = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const out: Times = {};
  if (typeof raw === 'object' && raw !== null)
    for (const [test, s] of Object.entries(raw)) if (typeof s === 'number') out[test] = s;
  return out;
}

// The times in a run's log over the recorded ones, for the tests that still exist
export function timesFrom(log: string, tests: string[], old: Times): Times {
  const exists = new Set(tests);
  const times: Times = {};
  for (const [test, s] of Object.entries(old)) if (exists.has(test)) times[test] = s;
  for (const [, test = '', s] of log.matchAll(/(tests\/[\w.-]+\.ts) passed in ([\d.]+)s/g))
    if (exists.has(test)) times[test] = Number(s);
  return Object.fromEntries(Object.entries(times).sort(([a], [b]) => a.localeCompare(b)));
}

export function writeTimes(times: Times, file = TIMES) {
  fs.writeFileSync(file, `${JSON.stringify(times, null, 2)}\n`);
}

// A test with no recorded time counts as the median, so a new test needs no edit here and the parts drift apart only
// slowly until the times are refreshed.
function coster(tests: string[], jobs: number, times: Times): (t: string) => number {
  const known = tests.flatMap(t => times[t] ?? []).sort((a, b) => a - b);
  const median = known[known.length >> 1] ?? 1;
  const costs = new Map(tests.map(t => [t, (times[t] ?? median) / (jobs > 1 && runsAlone(t) ? 1 : jobs)]));
  return t => costs.get(t) ?? 0;
}

// Longest first, each to the part with the fewest seconds so far
export function split(tests: string[], count: number, jobs: number, times: Times): Part[] {
  const cost = coster(tests, jobs, times);
  const parts: Part[] = Array.from({ length: count }, () => ({ seconds: 0, tests: [] }));
  for (const t of [...tests].sort((a, b) => cost(b) - cost(a) || a.localeCompare(b))) {
    const lightest = parts.reduce((min, p) => (p.seconds < min.seconds ? p : min));
    lightest.seconds += cost(t);
    lightest.tests.push(t);
  }
  for (const p of parts) p.tests.sort();
  return parts;
}

export const slowest = (parts: Part[]) => Math.max(0, ...parts.map(p => p.seconds));

// Whether a new run's times are worth a pull request: the slowest part of today's split, timed by the run, is more
// than `by` away from what the recorded times say, or the split the run's times make would be more than `by` faster,
// or the run times a test that had no time.
export function drift(tests: string[], count: number, jobs: number, old: Times, fresh: Times, by = 0.1) {
  const today = split(tests, count, jobs, old);
  const predicted = slowest(today);
  const cost = coster(tests, jobs, fresh);
  const actual = Math.max(...today.map(p => p.tests.reduce((sum, t) => sum + cost(t), 0)));
  const refreshed = slowest(split(tests, count, jobs, fresh));
  const timed = tests.filter(t => old[t] === undefined && fresh[t] !== undefined);
  const refresh = Math.abs(actual - predicted) > by * predicted || actual - refreshed > by * actual || timed.length > 0;
  return { predicted, actual, refreshed, timed, refresh };
}

// How many parts the `test` job of ci.yml runs and how many files each runs at once, from the lines it writes
export function ciSplit(text = fs.readFileSync(CI, 'utf8')): { count: number; jobs: number } {
  const job = /\n {2}test:\n([\s\S]*?)\n {2}\S/.exec(text)?.[1] ?? '';
  const matrix = /\n {8}part: \[([\d, ]+)\]/.exec(job)?.[1];
  const jobs = /run-tests\.ts --jobs (\d+) --shard/.exec(job)?.[1];
  if (!matrix || !jobs) throw new Error('ci.yml: no `part: [...]` matrix or `--jobs n --shard` line in the test job');
  return { count: matrix.split(',').length, jobs: Number(jobs) };
}
