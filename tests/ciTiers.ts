// Which jobs of .github/workflows/ci.yml each kind of run takes, read back from the `if` and `needs` lines with a small
// reader of GitHub's expressions. A pull request into a feat/* branch runs the lighter tier; a push to main, a pull
// request into main or any other branch, a release and a manual run must take the jobs they always took. Plain Node.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

type Job = { needs: string[]; condition: string | null; matrix: number; lines: string[] };
const text = fs.readFileSync(path.join(import.meta.dirname, '..', '.github/workflows/ci.yml'), 'utf8');

// Only the lines this file writes in one style: `  name:` for a job, `    if: ...`, `    needs: ...` and a fixed
// `        part: [1, 2, ...]` matrix inside it
function readJobs(source: string): Map<string, Job> {
  const jobs = new Map<string, Job>();
  let job: Job | null = null;
  let inJobs = false;
  for (const line of source.split('\n')) {
    if (/^\S/.test(line)) inJobs = line.startsWith('jobs:');
    if (!inJobs) continue;
    const header = /^ {2}([\w-]+):\s*$/.exec(line);
    if (header?.[1]) {
      job = { needs: [], condition: null, matrix: 1, lines: [] };
      jobs.set(header[1], job);
    }
    job?.lines.push(line);
    const needs = /^ {4}needs:\s*\[?([\w\s,-]+?)\]?\s*(#.*)?$/.exec(line);
    if (job && needs?.[1]) job.needs = needs[1].split(',').map(n => n.trim());
    const matrix = /^ {8}part:\s*\[([\d,\s]+)\]/.exec(line);
    if (job && matrix?.[1]) job.matrix = matrix[1].split(',').length;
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

// ||, &&, !, ==, !=, parentheses, 'strings', context paths and the functions the file uses
function evaluate(expression: string, context: Context): boolean {
  const tokens = [...expression.matchAll(/\s*(\|\||&&|==|!=|!|\(|\)|,|'[^']*'|[A-Za-z_][\w.]*)/g)].map(m => m[1] ?? '');
  assert.strictEqual(tokens.join('').length, expression.replace(/\s/g, '').length, `${expression} reads whole`);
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
      left = truthy(left) && truthy(right);
    }
    return left;
  };
  const or = (): unknown => {
    let left = and();
    while (peek() === '||') {
      next();
      const right = and();
      left = truthy(left) || truthy(right);
    }
    return left;
  };
  const result = truthy(or());
  assert.strictEqual(at, tokens.length, `${expression} is read to its end`);
  return result;
}

// What GitHub does with a job: its `if` decides, but a job whose `if` has no status function also needs every job it
// needs to have run, and is skipped when one was skipped. `outputs` are what the plan job writes when it runs.
function jobsRun(jobs: Map<string, Job>, github: Record<string, string>, outputs: Record<string, string>): string[] {
  const ran = new Set<string>();
  for (const [id, { needs, condition }] of jobs) {
    const plan = { result: ran.has('plan') ? 'success' : 'skipped', outputs: ran.has('plan') ? outputs : {} };
    const context: Context = { github, needs: { plan } };
    const seesStatus = condition !== null && /\b(always|cancelled)\(/.test(condition);
    const blocked = !seesStatus && !needs.every(n => ran.has(n));
    if (!blocked && (condition === null || evaluate(condition, context))) ran.add(id);
  }
  return [...ran];
}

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
  assert.deepStrictEqual(jobsRun(jobs, github, plan), runs, `${name} takes exactly these jobs`);

// GitHub's free plan runs 20 jobs at once and queues the rest, so a pull request into main, the widest run, fits in 20
const intoMain = jobsRun(jobs, { event_name: 'pull_request', base_ref: 'main' }, {});
const wide = intoMain.reduce((sum, id) => sum + (jobs.get(id)?.matrix ?? 1), 0);
assert.ok(wide <= 20, `a pull request into main starts ${wide} jobs at once, more than the 20 the free plan runs`);

// A matrix job's parts run side by side, so a cache key or an artifact name that doesn't name the part is written by
// every part at once: the artifact upload fails, and one part restores another's screenshots.
for (const [id, { matrix, lines }] of jobs) {
  if (matrix === 1) continue;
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

// A step written once is marked `- &name` and reused as `- *name`, so a job's own lines don't show what an alias brings
function expandAliases(source: string, lines: string[]): string[] {
  const all = source.split('\n');
  const anchors = new Map<string, string[]>();
  all.forEach((line, i) => {
    const anchor = /(?:^|\s)&([\w-]+)\s*$/.exec(line);
    if (!anchor?.[1]) return;
    const indent = line.search(/\S/);
    const end = all.findIndex((l, j) => j > i && /\S/.test(l) && l.search(/\S/) <= indent);
    anchors.set(anchor[1], all.slice(i, end === -1 ? undefined : end));
  });
  return lines.flatMap(line => {
    const alias = /(?:^|\s)\*([\w-]+)\s*(#.*)?$/.exec(line)?.[1];
    if (alias === undefined) return [line];
    const block = anchors.get(alias);
    assert.ok(block, `*${alias} names a block marked &${alias}`);
    return block;
  });
}

// `install` proves that a fresh clone installs and runs, so nothing it uses comes from a cache, aliased steps included
const install = expandAliases(text, jobs.get('install')?.lines ?? []);
assert.ok(
  install.some(l => l.includes('install.sh')),
  'the install job is read',
);
for (const line of install) assert.doesNotMatch(line, /actions\/cache/, `install restores no cache: ${line.trim()}`);

// A cache hands back only what its key names: a near match would be node_modules from an older lockfile, or another
// commit's screenshots
assert.ok(!/^\s+restore-keys:/m.test(text), 'no cache restores a near match');

const aliased = 'jobs:\n  a:\n    steps:\n      - &restore\n        uses: actions/cache/restore@v4\n      - &other\n';
const expanded = expandAliases(aliased, ['  b:', '    steps:', '      - *restore   # why']);
assert.ok(
  expanded.some(l => l.includes('actions/cache')),
  'a step reused by alias is read where it is reused',
);
assert.ok(!expanded.some(l => l.includes('&other')), 'and only that step');

// the reader itself: a false `if` on a skipped need skips the job, and a status function overrides that
const sample = readJobs(
  "jobs:\n  a:\n    if: github.base_ref == 'x'\n  b:\n    needs: a\n  c:\n    needs: [a]\n    if: always()\n",
);
assert.deepStrictEqual(jobsRun(sample, { base_ref: 'y' }, {}), ['c'], 'a job after a skipped one runs only if it asks');
assert.deepStrictEqual(jobsRun(sample, { base_ref: 'x' }, {}), ['a', 'b', 'c'], 'and after one that ran, it runs');
