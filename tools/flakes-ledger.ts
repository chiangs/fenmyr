import type { Failure } from './flakes-log.ts';

export type Run = {
  id: number;
  sha: string;
  branch: string;
  event: string;
  created: string;
  attempts: number;
  conclusion: string;
};

export type Passed = 'on the rerun' | 'in another run' | 'no';
export type Rerun = { run: Run; failures: Failure[]; passed: Passed };
export type FirstTry = { run: Run; failures: Failure[] };
export type Count = { label: string; count: number };
export type Ledger = {
  runs: number;
  reruns: Rerun[];
  proven: number;
  elsewhere: number;
  byTest: Count[];
  main: { pushes: number; red: FirstTry[]; byTest: Count[] };
  pullsNeverRerun: number;
};
export type Input = {
  runs: Run[];
  firstAttemptFailures: ReadonlyMap<number, Failure[]>;
};

export const isRerun = (run: Run) => run.attempts > 1;

const NONE_FOUND = 'no failure found';

function passedOn(run: Run, runs: Run[]): Passed {
  if (run.conclusion === 'success') return 'on the rerun';
  const later = runs.some(
    other =>
      other.sha === run.sha && other.conclusion === 'success' && Date.parse(other.created) > Date.parse(run.created),
  );
  return later ? 'in another run' : 'no';
}

function labelOf(failure: Failure): string {
  switch (failure.kind) {
    case 'test':
      return failure.file.replace(/^tests\//, '').replace(/\.ts$/, '');
    case 'job':
      return `${failure.job} job`;
    case 'unread':
      return 'log not read';
    default: {
      const never: never = failure;
      throw new Error(`unknown failure ${JSON.stringify(never)}`);
    }
  }
}

function countBy(runs: { failures: Failure[] }[]): Count[] {
  const counts = new Map<string, number>();
  for (const { failures } of runs)
    for (const label of failures.length ? failures.map(labelOf) : [NONE_FOUND])
      counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

const newestFirst = (a: Run, b: Run) => Date.parse(b.created) - Date.parse(a.created) || b.id - a.id;

// The change may have been at fault, so these are counted apart from the reruns and never called flakes.
const isPullNeverRerun = (run: Run) =>
  run.event === 'pull_request' && run.attempts === 1 && run.conclusion === 'failure';

// A tag, a release and a run that was cancelled or is still going are not a push to main that passed or failed.
const isFinishedPush = (run: Run) =>
  run.event === 'push' && run.branch === 'main' && (run.conclusion === 'success' || run.conclusion === 'failure');

/** The runs whose first attempt the ledger names: the rest are only counted, so their logs are not fetched. */
export const firstTryToRead = (run: Run) => isRerun(run) || (isFinishedPush(run) && run.conclusion === 'failure');

// Red on the first try: the only attempt failed, or attempt 1 of a rerun run had a failure in its log.
function mainOf({ runs, firstAttemptFailures }: Input): Ledger['main'] {
  const pushes = runs.filter(isFinishedPush).sort(newestFirst);
  const red = pushes
    .map((run): FirstTry => ({ run, failures: firstAttemptFailures.get(run.id) ?? [] }))
    .filter(({ run, failures }) => (run.attempts > 1 ? failures.length > 0 : run.conclusion === 'failure'));
  return { pushes: pushes.length, red, byTest: countBy(red) };
}

export function buildLedger(input: Input): Ledger {
  const { runs, firstAttemptFailures } = input;
  const reruns = runs
    .filter(isRerun)
    .sort(newestFirst)
    .map((run): Rerun => ({ run, failures: firstAttemptFailures.get(run.id) ?? [], passed: passedOn(run, runs) }));
  // issue #375 counts a flake as proven only when the run's own last attempt passed; a pass in another run on the
  // same commit is counted apart
  const proven = reruns.filter(r => r.passed === 'on the rerun');
  return {
    runs: runs.length,
    reruns,
    proven: proven.length,
    elsewhere: reruns.filter(r => r.passed === 'in another run').length,
    byTest: countBy(proven),
    main: mainOf(input),
    pullsNeverRerun: runs.filter(isPullNeverRerun).length,
  };
}

const WIDTH = 110;
const cut = (text: string) => (text.length > WIDTH ? `${text.slice(0, WIDTH - 1)}…` : text);
const verdict = (passed: Passed) => (passed === 'no' ? passed : `yes, ${passed}`);

function table(rows: string[][]): string[] {
  const widths = (rows[0] ?? []).map((_, c) => Math.max(...rows.map(r => (r[c] ?? '').length)));
  return rows.map(r => r.map((cell, c) => (c === r.length - 1 ? cell : cell.padEnd(widths[c] ?? 0))).join('  '));
}

const failureLines = (failures: Failure[]) =>
  failures.length ? failures.map(f => cut(`  ${labelOf(f)}: ${f.message}`)) : [`  ${NONE_FOUND} in attempt 1's log`];
const countLines = (counts: Count[]) => table(counts.map(c => [`  ${c.label}`, String(c.count)]));

function renderMain({ pushes, red, byTest }: Ledger['main']): string[] {
  if (pushes === 0) return ['No pushes to main.'];
  const rows = table(red.map(({ run }) => [String(run.id), run.created.slice(0, 10), run.sha.slice(0, 7)]));
  const percent = Math.round((100 * red.length) / pushes);
  return [
    ...red.flatMap(({ failures }, i) => [rows[i] ?? '', ...failureLines(failures)]),
    `Red on the first try: ${red.length} of ${pushes} pushes to main (${percent}%).`,
    ...(byTest.length ? ['By what failed on the first try:', ...countLines(byTest)] : []),
  ];
}

function renderReruns(reruns: Rerun[]): string[] {
  const head = ['run', 'created', 'event', 'branch', 'attempts', 'last attempt', 'same commit passed'];
  const rows = reruns.map(({ run, passed }) => [
    String(run.id),
    run.created.slice(0, 10),
    run.event,
    run.branch,
    String(run.attempts),
    run.conclusion,
    verdict(passed),
  ]);
  const lines = table([head, ...rows]);
  return [lines[0] ?? '', ...reruns.flatMap(({ failures }, i) => [lines[i + 1] ?? '', ...failureLines(failures)])];
}

export function renderLedger(ledger: Ledger): string {
  const summary = [
    `Reruns: ${ledger.reruns.length} of ${ledger.runs} runs.`,
    `Proven flakes: ${ledger.proven}, where the last attempt of the same run passed on the same commit.`,
    `Passed on the same commit in another run only: ${ledger.elsewhere}.`,
    ...(ledger.byTest.length ? ['Proven, by what failed on attempt 1:', ...countLines(ledger.byTest)] : []),
    `Pull request runs that failed on the first try and were never rerun: ${ledger.pullsNeverRerun}.`,
    'The change may have been at fault, so they are not counted as flakes.',
  ];
  const blocks = [renderMain(ledger.main), ledger.reruns.length ? renderReruns(ledger.reruns) : [], summary];
  return `${blocks
    .filter(b => b.length)
    .map(b => b.join('\n'))
    .join('\n\n')}\n`;
}
