import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseRuns } from '../tools/flakes-gh.ts';
import { buildLedger, isRerun, type Run, renderLedger } from '../tools/flakes-ledger.ts';
import { type Failure, parseLog } from '../tools/flakes-log.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const FIXTURES = path.join(import.meta.dirname, 'fixtures', 'flakes');
const read = (...parts: string[]) => fs.readFileSync(path.join(FIXTURES, ...parts), 'utf8');
const log = (id: number) => parseLog(read('logs', `${id}.txt`));

const all = parseRuns(read('runs.json'));
assert.strictEqual(all.length, 12, 'every run in the saved list is read');
assert.throws(() => parseRuns('{}'), /not a list/, 'a reply that is not a list is refused');
const whole = {
  databaseId: 1,
  headSha: 'a',
  headBranch: 'b',
  event: 'push',
  createdAt: '2026-11-21T00:00:00Z',
  attempt: 2,
};
assert.throws(
  () => parseRuns(JSON.stringify([{ ...whole, databaseId: undefined }])),
  /databaseId is not a whole number/,
);
assert.throws(() => parseRuns(JSON.stringify([{ ...whole, attempt: '2' }])), /attempt is not a whole number/);
assert.throws(
  () => parseRuns(JSON.stringify([whole])),
  /conclusion is not text/,
  'a run without a conclusion is refused',
);
assert.strictEqual(
  parseRuns(JSON.stringify([{ ...whole, conclusion: '' }]))[0]?.conclusion,
  'running',
  'gh leaves the conclusion empty until the latest attempt ends',
);

const runs = all;
assert.deepStrictEqual(
  runs.filter(isRerun).map(r => r.id),
  [44844589049, 44842706165, 44574277480, 44533956512, 43974954420, 43888404670, 43709534045, 42672774908],
  'the reruns are the runs on a second attempt or later',
);

const MESSAGE =
  'with a frame held back as she takes off, her hop is still as quick: Expected values to be strictly equal:';
assert.deepStrictEqual(
  log(44533956512),
  [{ kind: 'test', job: 'Tests 2/4', file: 'tests/protoHopPath.ts', message: MESSAGE }],
  'a failed test is named by the line run-tests prints, and by the first check it says failed, not by "every check passes"',
);
assert.deepStrictEqual(
  log(44842706165),
  [
    {
      kind: 'test',
      job: 'Tests 2/4',
      file: 'tests/settingsFrame.ts',
      message: 'AssertionError [ERR_ASSERTION]: the tab strip | + actual - expected',
    },
  ],
  'the next line is added to the message unless it starts with "at "',
);
assert.deepStrictEqual(
  log(43974954420),
  [{ kind: 'test', job: 'Tests 3/4', file: 'tests/link.ts', message: "name: 'TimeoutError' | }" }],
  'a message is the nearest line that names an error, even when a better one is a line further up',
);
assert.deepStrictEqual(
  log(44844589049),
  [{ kind: 'job', job: 'install', message: 'page.evaluate: Error: no input #vpQ' }],
  'a failed job with no test to blame gives the first line that says why, not the npm warnings above it',
);
assert.deepStrictEqual(
  log(44574277480),
  [{ kind: 'job', job: 'install', message: 'failed checks: deleteCurrent.nextDown' }],
  'the install job also fails on a smoke check, which is a different line',
);
assert.deepStrictEqual(
  log(43709534045),
  [{ kind: 'job', job: 'test', message: 'TypeError: terminated' }],
  'a job that failed before any test ran is named, with its first error',
);
assert.deepStrictEqual(log(42672774908), [], 'an empty log gives no failure');

const several = log(43888404670);
assert.deepStrictEqual(
  several.flatMap(f => (f.kind === 'test' ? [`${f.job} ${f.file}`] : f.kind === 'job' ? [`${f.job} job`] : [])),
  ['Tests 4/4 tests/buildExplain.ts', 'Tests 1/4 tests/buildChecksQueue.ts', 'visual job'],
  'one log can name two tests in two jobs and a failed job beside them',
);
const queue = several.find(f => f.kind === 'test' && f.file === 'tests/buildChecksQueue.ts');
assert.strictEqual(queue?.message.length, 300, 'a message is cut at 300 characters');
const visual = several.find(f => f.kind === 'job');
assert.match(visual?.message ?? '', /^VISUAL CHANGED: 17 of 51 states differ/, 'the visual job says what changed');

const madeUp = (job: string, text: string) => `${job}\tUNKNOWN STEP\t2026-11-21T00:00:00.0000000Z ${text}`;
const failedLine = (job: string) => madeUp(job, 'tests/x.ts failed (exit 1) in 1.0s');
const filler = (job: string, n: number) => Array.from({ length: n }, (_, i) => madeUp(job, `line ${i}`));
const said = (...lines: string[]) => parseLog(lines.join('\n'))[0]?.message;
const err = (job: string) => madeUp(job, 'locator.click: Timeout 5000ms exceeded.');
assert.strictEqual(
  said(err('A'), madeUp('A', '    at file:///x.ts:1:1'), failedLine('A')),
  'locator.click: Timeout 5000ms exceeded.',
);
assert.strictEqual(
  said(err('A'), ...filler('A', 59), failedLine('A')),
  'locator.click: Timeout 5000ms exceeded. | line 0',
  'a message is looked for 60 lines up',
);
assert.strictEqual(said(err('A'), ...filler('A', 60), failedLine('A')), '', 'and no further than that');
assert.strictEqual(said(err('B'), failedLine('A')), '', 'and only in the failing test’s own job');
// a test that runs its checks one by one prints a FAILED line for each that failed, inside its own group
const groupOf = (job: string, file: string) => madeUp(job, `##[group]${file}: a test`);
const failedCheck = (job: string, text: string) => madeUp(job, `FAILED ${text}`);
const endedAs = (job: string, file: string) => madeUp(job, `${file} failed (exit 1) in 1.0s`);
const thrown = (job: string) => [
  madeUp(job, 'AssertionError [ERR_ASSERTION]: 2 of 5 checks failed:'),
  madeUp(job, '  a'),
  madeUp(job, '  b'),
];
const withChecks = (job: string, between: string[] = []) => [
  groupOf(job, 'tests/x.ts'),
  madeUp(job, '##[error]boom'),
  failedCheck(job, 'the first check: boom'),
  ...between,
  madeUp(job, '##[error]bang'),
  failedCheck(job, 'the second check: bang'),
  ...thrown(job),
  madeUp(job, '##[endgroup]'),
  failedLine(job),
];
assert.strictEqual(
  said(...withChecks('A')),
  'the first check: boom',
  'a test with failed checks is named by the first, not by the assertion that lists them',
);
assert.strictEqual(
  said(...withChecks('A', filler('A', 80))),
  'the first check: boom',
  'however far up it is, since many failed checks and the stack under them fill more than 60 lines',
);
assert.strictEqual(
  said(...withChecks('A').slice(0, 2), ...thrown('A'), madeUp('A', '##[endgroup]'), failedLine('A')),
  'AssertionError [ERR_ASSERTION]: 2 of 5 checks failed: | a',
  'a test that crashed before any check failed is named as before',
);
const two = parseLog(
  [
    groupOf('A', 'tests/one.ts'),
    failedCheck('A', 'one’s check: boom'),
    madeUp('A', '##[endgroup]'),
    endedAs('A', 'tests/one.ts'),
    groupOf('A', 'tests/two.ts'),
    err('A'),
    madeUp('A', '    at file:///x.ts:1:1'),
    madeUp('A', '##[endgroup]'),
    endedAs('A', 'tests/two.ts'),
    groupOf('A', 'tests/three.ts'),
    failedCheck('A', 'three’s check: bang'),
    madeUp('A', '##[endgroup]'),
    endedAs('A', 'tests/three.ts'),
  ].join('\n'),
);
assert.deepStrictEqual(
  two.map(f => f.message),
  ['one’s check: boom', 'locator.click: Timeout 5000ms exceeded.', 'three’s check: bang'],
  'each test is named from its own group: another test’s failed check is not borrowed, and one with none keeps its error',
);
const jobSays = (...lines: string[]) => parseLog(lines.map(l => madeUp('build', l)).join('\n'))[0]?.message;
assert.strictEqual(
  jobSays('##[error]npm warn deprecated rimraf@2.6.3', '##[error]Process completed with exit code 1.'),
  'Process completed with exit code 1.',
  'a job with nothing that says why ends on the runner’s own last error line, not on stderr wrapped as one',
);

const firstAttemptFailures = new Map<number, Failure[]>(runs.filter(isRerun).map(r => [r.id, log(r.id)]));
const ledger = buildLedger({ runs, firstAttemptFailures });
assert.strictEqual(ledger.runs, 12, 'the ledger counts every run it is given');
assert.strictEqual(ledger.reruns.length, 8, 'eight runs needed a rerun');
assert.deepStrictEqual(
  Object.fromEntries(ledger.reruns.map(r => [r.run.id, r.passed])),
  {
    44844589049: 'on the rerun',
    44842706165: 'no',
    44533956512: 'on the rerun',
    43974954420: 'on the rerun',
    43888404670: 'in another run',
    44574277480: 'on the rerun',
    43709534045: 'no',
    42672774908: 'no',
  },
  'a rerun is proven when its last attempt passed; one that failed again but passed in a later run on the same commit is not',
);
assert.strictEqual(ledger.proven, 4, 'four are proven flakes');
assert.strictEqual(ledger.elsewhere, 1, 'one more passed on the same commit in another run');
assert.deepStrictEqual(
  ledger.byTest,
  [
    { label: 'install job', count: 2 },
    { label: 'link', count: 1 },
    { label: 'protoHopPath', count: 1 },
  ],
  'the proven are counted by what failed on attempt 1, most first, and a run that failed again counts for nothing',
);

// a log gh could not give is its own line, and counts as its own label, not as nothing found
const lone: Run = {
  id: 1,
  sha: 'a',
  branch: 'b',
  event: 'push',
  created: '2026-11-21T00:00:00Z',
  attempts: 2,
  conclusion: 'success',
};
const unread = buildLedger({
  runs: [lone],
  firstAttemptFailures: new Map<number, Failure[]>([[1, [{ kind: 'unread', message: 'gh: HTTP 410' }]]]),
});
assert.deepStrictEqual(unread.byTest, [{ label: 'log not read', count: 1 }]);
assert.match(renderLedger(unread), /^ {2}log not read: gh: HTTP 410$/m);
assert.match(
  renderLedger(buildLedger({ runs: [lone], firstAttemptFailures: new Map() })),
  /no failure found in attempt 1's log/,
);

const table = renderLedger(ledger);
const expected = read('table.txt');
assert.strictEqual(
  table,
  expected,
  `the table is as saved in ${path.join('tests', 'fixtures', 'flakes', 'table.txt')}`,
);

const usage = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'flakes.ts'), '--days', 'soon'], {
  encoding: 'utf8',
});
assert.strictEqual(usage.status, 1, 'a bad --days stops before asking GitHub anything');
assert.match(usage.stderr, /--days takes a whole number of days/, 'and says what it takes');

console.log('FLAKES OK');
