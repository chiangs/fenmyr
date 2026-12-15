// Which jobs of .github/workflows/ci.yml each kind of run takes, read back from the `if` and `needs` lines with a small
// reader of GitHub's expressions. A pull request into a feat/* branch runs the lighter tier; a push to main, a pull
// request into main or any other branch, a release and a manual run must take the jobs they always took. Plain Node.
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

type Job = { needs: string[]; condition: string | null; matrix: string | null; lines: string[] };
const WORKFLOWS = path.join(import.meta.dirname, '..', '.github/workflows');
const text = fs.readFileSync(path.join(WORKFLOWS, 'ci.yml'), 'utf8');

// Only the lines this file writes in one style: `  name:` for a job, `    if: ...`, `    needs: ...` and a
// `        part: [1, 2, ...]` matrix inside it, or `        part: ${{ ... }}` worked out for each kind of run
function readJobs(source: string): Map<string, Job> {
  const jobs = new Map<string, Job>();
  let job: Job | null = null;
  let inJobs = false;
  for (const line of source.split('\n')) {
    if (/^\S/.test(line)) inJobs = line.startsWith('jobs:');
    if (!inJobs) continue;
    const header = /^ {2}([\w-]+):\s*$/.exec(line);
    if (header?.[1]) {
      job = { needs: [], condition: null, matrix: null, lines: [] };
      jobs.set(header[1], job);
    }
    job?.lines.push(line);
    const needs = /^ {4}needs:\s*\[?([\w\s,-]+?)\]?\s*(#.*)?$/.exec(line);
    if (job && needs?.[1]) job.needs = needs[1].split(',').map(n => n.trim());
    const matrix = /^ {8}part:\s*(.+?)\s*$/.exec(line);
    if (job && matrix?.[1]) job.matrix = matrix[1];
    const condition = /^ {4}if:\s*(.*?)\s*$/.exec(line);
    if (job && condition?.[1])
      job.condition = condition[1].replace(/^\$\{\{\s*|\s*\}\}(\s+#.*)?$/g, '').replace(/\s+#.*$/, '');
  }
  return jobs;
}

type Context = Record<string, unknown>;
const lookup = (context: Context, dotted: string): unknown =>
  dotted
    .split('.')
    .reduce<unknown>(
      (value, key) => (typeof value === 'object' && value !== null ? Reflect.get(value, key) : ''),
      context,
    ) ?? '';
const truthy = (v: unknown) => !(v === '' || v === false || v === null || v === undefined || v === 0);

// ||, &&, !, ==, !=, parentheses, 'strings', context paths and the functions the file uses. && and || give one of their
// sides, as GitHub's do, so `a && 'x' || 'y'` picks a value.
function read(expression: string, context: Context): unknown {
  const matches = [...expression.matchAll(/\s*(\|\||&&|==|!=|!|\(|\)|,|'[^']*'|[A-Za-z_][\w.]*)/g)];
  const tokens = matches.map(m => m[1] ?? '');
  const covered = matches.reduce((sum, m) => sum + m[0].length, 0);
  assert.strictEqual(covered, expression.trimEnd().length, `${expression} reads whole`);
  let at = 0;
  const next = () => tokens[at++] ?? '';
  const peek = () => tokens[at] ?? '';
  const primary = (): unknown => {
    const token = next();
    if (token === '(') {
      const inner = or();
      assert.strictEqual(next(), ')', 'a closing parenthesis');
      return inner;
    }
    if (token.startsWith("'")) return token.slice(1, -1);
    if (peek() !== '(') return lookup(context, token);
    next();
    const args: unknown[] = [];
    while (peek() !== ')') {
      args.push(or());
      if (peek() === ',') next();
    }
    next();
    if (token === 'startsWith') return String(args[0]).toLowerCase().startsWith(String(args[1]).toLowerCase());
    if (token === 'cancelled') return false;
    if (token === 'always') return true;
    if (token === 'fromJSON') return JSON.parse(String(args[0]));
    throw new Error(`${expression}: no function ${token}`);
  };
  const not = (): unknown => {
    if (peek() !== '!') return primary();
    next();
    return !truthy(not());
  };
  const equals = (): unknown => {
    const left = not();
    const op = peek();
    if (op !== '==' && op !== '!=') return left;
    next();
    const same = String(left).toLowerCase() === String(not()).toLowerCase();
    return op === '==' ? same : !same;
  };
  // both sides are always read, so a true left side doesn't leave the rest of the expression unread
  const and = (): unknown => {
    let left = equals();
    while (peek() === '&&') {
      next();
      const right = equals();
      left = truthy(left) ? right : left;
    }
    return left;
  };
  const or = (): unknown => {
    let left = and();
    while (peek() === '||') {
      next();
      const right = and();
      left = truthy(left) ? left : right;
    }
    return left;
  };
  const result = or();
  assert.strictEqual(at, tokens.length, `${expression} is read to its end`);
  return result;
}
const evaluate = (expression: string, context: Context) => truthy(read(expression, context));

// How many parts a job runs in: one with no matrix, the list's length, or the length of the list its expression gives
function partsOf(matrix: string | null, context: Context): number {
  if (matrix === null) return 1;
  const list: unknown = matrix.startsWith('[')
    ? JSON.parse(matrix)
    : read(matrix.replace(/^\$\{\{\s*|\s*\}\}$/g, ''), context);
  assert.ok(Array.isArray(list) && list.length > 0, `the matrix ${matrix} gives a list of parts`);
  return list.length;
}

// What GitHub does with a job: its `if` decides, but a job whose `if` has no status function also needs every job it
// needs to have run, and is skipped when one was skipped. `outputs` are what the plan job writes when it runs. Gives
// each job that runs with its number of parts.
function jobsRun(
  jobs: Map<string, Job>,
  github: Record<string, string>,
  outputs: Record<string, string>,
): Map<string, number> {
  const ran = new Map<string, number>();
  for (const [id, { needs, condition, matrix }] of jobs) {
    const plan = { result: ran.has('plan') ? 'success' : 'skipped', outputs: ran.has('plan') ? outputs : {} };
    const context: Context = { github, needs: { plan } };
    const seesStatus = condition !== null && /\b(always|cancelled)\(/.test(condition);
    const blocked = !seesStatus && !needs.every(n => ran.has(n));
    if (!blocked && (condition === null || evaluate(condition, context))) ran.set(id, partsOf(matrix, context));
  }
  return ran;
}
const width = (ran: Map<string, number>) => [...ran.values()].reduce((sum, n) => sum + n, 0);

const jobs = readJobs(text);
assert.deepStrictEqual(
  [...jobs.keys()],
  ['checks', 'test', 'plan', 'affected', 'burn-in', 'install', 'visual', 'appimage'],
  'the jobs this test reads',
);
for (const [id, { needs }] of jobs)
  for (const n of needs) assert.ok(jobs.has(n), `${id} needs ${n}, a job that exists`);

const today = ['checks', 'test', 'install', 'visual'];
const cases: { name: string; github: Record<string, string>; plan: Record<string, string>; runs: string[] }[] = [
  { name: 'a push to main', github: { event_name: 'push', ref: 'refs/heads/main' }, plan: {}, runs: today },
  {
    name: 'a pull request into main',
    github: { event_name: 'pull_request', base_ref: 'main' },
    plan: {},
    runs: [...today.slice(0, 2), 'burn-in', ...today.slice(2)],
  },
  {
    name: 'a pull request into a branch that is not main or feat/*',
    github: { event_name: 'pull_request', base_ref: 'ci/other' },
    plan: {},
    runs: [...today.slice(0, 2), 'burn-in', ...today.slice(2)],
  },
  {
    name: 'a pull request from a feat/* branch into main',
    github: { event_name: 'pull_request', base_ref: 'main', head_ref: 'feat/x' },
    plan: {},
    runs: [...today.slice(0, 2), 'burn-in', ...today.slice(2)],
  },
  { name: 'a release', github: { event_name: 'release' }, plan: {}, runs: [...today, 'appimage'] },
  { name: 'a manual run', github: { event_name: 'workflow_dispatch' }, plan: {}, runs: [...today, 'appimage'] },
  {
    name: 'a pull request into feat/x with no web change and no label',
    github: { event_name: 'pull_request', base_ref: 'feat/x' },
    plan: { tests: '40', parts: '[1]', visual: 'false' },
    runs: ['checks', 'plan', 'affected', 'burn-in'],
  },
  {
    name: 'a pull request into feat/x that changes web/ or has the full-ci label',
    github: { event_name: 'pull_request', base_ref: 'feat/x' },
    plan: { tests: '40', parts: '[1]', visual: 'true' },
    runs: ['checks', 'plan', 'affected', 'burn-in', 'visual'],
  },
];
for (const { name, github, plan, runs } of cases)
  assert.deepStrictEqual([...jobsRun(jobs, github, plan).keys()], runs, `${name} takes exactly these jobs`);

// GitHub's free plan runs 20 jobs at once and queues the rest, so a pull request into main, the widest run, fits in 20.
// One into a feat/* branch runs no test parts, so its Burn-in takes more parts, and its affected tests take at most 8.
const intoMain = width(jobsRun(jobs, { event_name: 'pull_request', base_ref: 'main' }, {}));
assert.ok(
  intoMain <= 20,
  `a pull request into main starts ${intoMain} jobs at once, more than the 20 the free plan runs`,
);
const most = { tests: '500', parts: '[1, 2, 3, 4, 5, 6, 7, 8]', visual: 'true' };
const intoFeat = width(jobsRun(jobs, { event_name: 'pull_request', base_ref: 'feat/x' }, most));
assert.ok(
  intoFeat <= 20,
  `a pull request into feat/x starts up to ${intoFeat} jobs, more than the 20 the free plan runs`,
);

// Only install.sh runs Arch's electron package; the tests and the AppImage use the Electron in node_modules, so every
// other job skips the download. A step shared by alias counts in each job that uses it.
function installsElectron(source: string): string[] {
  const lines = source.split('\n');
  const anchors = new Map<string, string[]>();
  for (const [i, line] of lines.entries()) {
    const name = /(?:^\s*-\s+|:\s+)&([\w-]+)\s*$/.exec(line)?.[1];
    if (!name) continue;
    const indent = line.search(/\S/);
    const end = lines.findIndex((l, j) => j > i && l.trim() !== '' && l.search(/\S/) <= indent);
    anchors.set(name, lines.slice(i, end === -1 ? undefined : end));
  }
  const expand = (l: string) => {
    const alias = /(?:^\s*-\s+|:\s+)\*([\w-]+)\s*$/.exec(l)?.[1];
    return alias ? (anchors.get(alias) ?? []) : [l];
  };
  return [...readJobs(source)]
    .filter(([, job]) =>
      /pacman\s+-S\w*\s.*\belectron\d*\b/.test(job.lines.flatMap(expand).join('\n').replace(/\\\n/g, ' ')),
    )
    .map(([id]) => id);
}
const electron = fs
  .readdirSync(WORKFLOWS)
  .filter(f => /\.ya?ml$/.test(f))
  .sort()
  .flatMap(f => installsElectron(fs.readFileSync(path.join(WORKFLOWS, f), 'utf8')).map(id => `${f} ${id}`));
assert.deepStrictEqual(electron, ['ci.yml install'], "only the install job installs Arch's electron package");

// A mirror or a registry that drops one connection says nothing about the change, so every download in a workflow is
// tried 3 times: through tools/retry.sh, or in a loop of its own before the checkout that brings that file. A test is
// never tried again, since a pass on the second try would hide its fault. The container's image comes from GitHub's
// registry, as the runner pulls it before any step could try again.
const DOWNLOAD = /\b(?:npm ci|node node_modules\/electron\/install\.js|pacman -S\w*)(?=\s|$)/g;
const TRIED_AGAIN = /(?:sh tools\/retry\.sh|\buntil) $/;
const commands = fs
  .readdirSync(WORKFLOWS)
  .filter(f => /\.ya?ml$/.test(f))
  .flatMap(f =>
    fs
      .readFileSync(path.join(WORKFLOWS, f), 'utf8')
      .split('\n')
      .filter(l => !/^\s*(?:#|- name:|name:)/.test(l))
      .map(line => ({ at: `${f}: ${line.trim()}`, line })),
  );
const downloads = commands.flatMap(({ at, line }) =>
  [...line.matchAll(DOWNLOAD)].map(m => ({ at, again: TRIED_AGAIN.test(line.slice(0, m.index)) })),
);
assert.ok(downloads.length >= 12, `the workflows' downloads are found: ${downloads.length}`);
assert.deepStrictEqual(
  downloads.filter(d => !d.again).map(d => d.at),
  [],
  'every download is tried again when it fails',
);
assert.deepStrictEqual(
  commands
    .filter(({ line }) => /retry\.sh.*(?:run-tests|tests\/|npm (?:test|run))/.test(line.replace(/&&.*/, '')))
    .map(c => c.at),
  [],
  'and no test is',
);
assert.deepStrictEqual(
  commands.filter(({ line }) => /^\s+image: (?!ghcr\.io\/)/.test(line)).map(c => c.at),
  [],
  'the container image comes from GitHub’s registry',
);
const RETRY = path.resolve(import.meta.dirname, '../tools/retry.sh');
const tries = (passOn: number) => {
  const count = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-retry-')), 'count');
  const run = spawnSync('sh', [RETRY, 'sh', '-c', `echo x >> "$0"; [ "$(wc -l < "$0")" -ge ${passOn} ]`, count], {
    env: { ...process.env, RETRY_WAIT: '0' },
  });
  const ran = fs.readFileSync(count, 'utf8').length / 2;
  fs.rmSync(path.dirname(count), { recursive: true });
  return { ran, status: run.status };
};
assert.deepStrictEqual(tries(1), { ran: 1, status: 0 }, 'a download that works is made once');
assert.deepStrictEqual(tries(3), { ran: 3, status: 0 }, 'one that works on the third try passes');
assert.deepStrictEqual(tries(4), { ran: 3, status: 1 }, 'and one that never does fails after 3');

// The nightly Stress run is red when a part is, and nobody reads a scheduled run, so its `tell` job is what makes someone
// know. A red scheduled run must reach it, a green or a manual one must not, and it must ask for the artifacts the parts
// write and be able to reach the repository, since it has no checkout.
const stress = readJobs(fs.readFileSync(path.join(WORKFLOWS, 'stress.yml'), 'utf8'));
assert.deepStrictEqual([...stress.keys()], ['stress', 'tell'], 'the jobs of the Stress workflow');
const tell = stress.get('tell');
assert.deepStrictEqual(tell?.needs, ['stress'], 'tell waits for the parts');
const tells = (event_name: string, result: string) =>
  evaluate(tell?.condition ?? 'false', { github: { event_name }, needs: { stress: { result } } });
assert.ok(tells('schedule', 'failure'), 'a nightly run with a red part opens the issue');
assert.ok(tells('schedule', 'cancelled'), 'and so does one whose part ran out of time');
assert.ok(!tells('schedule', 'success'), 'a green nightly run does not');
assert.ok(!tells('workflow_dispatch', 'failure'), 'a manual run is watched by whoever started it');
const written =
  /uses: actions\/upload-artifact@\S+\s+if: failure\(\)\s+with:\s+name: (stress-failed-)\$\{\{ matrix\.part \}\}/;
assert.ok(
  written.test(stress.get('stress')?.lines.join('\n') ?? ''),
  'each part uploads stress-failed-<part> when it fails',
);
const tellText = tell?.lines.join('\n') ?? '';
assert.match(tellText, /pattern: stress-failed-\*/, 'tell downloads what the parts upload');
assert.match(tellText, /merge-multiple: true/, 'into one folder, whether one part failed or several');
assert.match(
  tellText,
  /\bGH_REPO: \$\{\{ github\.repository \}\}/,
  'gh is told the repository, as there is no checkout to read it from',
);
assert.match(tellText, /issues: write/, 'tell may write the issue');

// Burn-in and Stress are the runs that find a test with a timing bug, and each delay finds a kind the other can't: late
// motion a fixed wait, and late answers from the host a read before the page has them.
for (const [name, job] of [
  ['Burn-in', jobs.get('burn-in')],
  ['Stress', stress.get('stress')],
] as const) {
  const run = job?.lines.find(l => l.includes('tools/run-tests.ts')) ?? '';
  assert.match(run, /--lag \S+/, `${name} runs with motion late`);
  assert.match(run, /--host-lag \S+/, `and with the host's answers late`);
}

// A matrix job's parts run side by side, so a cache key or an artifact name that doesn't name the part is written by
// every part at once: the artifact upload fails, and one part restores another's screenshots.
for (const [id, { matrix, lines }] of [...jobs, ...stress]) {
  if (matrix === null) continue;
  const keys = lines.filter(l => /^\s+key:/.test(l));
  const artifacts = lines.flatMap((l, i) =>
    l.includes('actions/upload-artifact')
      ? lines
          .slice(i + 1)
          .filter(n => /^\s+name:/.test(n))
          .slice(0, 1)
      : [],
  );
  for (const line of [...keys, ...artifacts])
    assert.match(
      line,
      /matrix\.part|cache-primary-key/,
      `${id}, run in ${matrix} parts, names the part in ${line.trim()}`,
    );
}

// the reader itself: a false `if` on a skipped need skips the job, and a status function overrides that
const sample = readJobs(
  "jobs:\n  a:\n    if: github.base_ref == 'x'\n  b:\n    needs: a\n  c:\n    needs: [a]\n    if: always()\n",
);
const ran = (github: Record<string, string>) => [...jobsRun(sample, github, {}).keys()];
assert.deepStrictEqual(ran({ base_ref: 'y' }), ['c'], 'a job after a skipped one runs only if it asks');
assert.deepStrictEqual(ran({ base_ref: 'x' }), ['a', 'b', 'c'], 'and after one that ran, it runs');
