export type Failure =
  | { kind: 'test'; job: string; file: string; message: string }
  | { kind: 'job'; job: string; message: string }
  | { kind: 'unread'; message: string };

type Line = { job: string; text: string };

// gh prints `job<TAB>step<TAB>timestamp text`, the text keeping its own indentation after the one space. A line that
// the runner passes through, such as a failed step's stderr, has no timestamp, and its first word is not one. The
// first line of a log starts with a byte order mark, which \s matches.
const PREFIX = /^([^\t]+)\t[^\t]*\t(?:\s?\d{4}-\d\d-\d\dT[\d:.]+Z ?)?/;
const RUN_TESTS_FAILED = /^(tests\/[\w.-]+\.ts) failed \(.*\) in [\d.]+s/;
const RUN_TESTS_ENDED = /^tests\/[\w.-]+\.ts (?:passed|failed) /;
const GROUP = '##[group]';
const FAILED_CHECK = /^FAILED (.+)/;
const TEST_SIGNAL = /failed checks:|AssertionError|TimeoutError|Error:|locator\.|expect\(/;
const JOB_SIGNAL = /Error:|failed checks:|VISUAL CHANGED|PERF WORSE|SMOKE FAILED|Timeout/;
const RUNNER_ERROR = '##[error]';
const LOOK_BACK = 60;
const MAX_MESSAGE = 300;

function splitLines(log: string): Line[] {
  return log.split('\n').flatMap((raw): Line[] => {
    const m = PREFIX.exec(raw);
    return m?.[1] === undefined ? [] : [{ job: m[1], text: raw.slice(m[0].length) }];
  });
}

// A test that runs its checks one by one (tests/support/checks.ts) prints `FAILED <check>: <message>` for each that
// failed, and the runner shows its annotation as a bare ##[error] line, so the check is named only here. The first is
// looked for back to the start of the test's own output, which run-tests opens as a group, since a run with many
// failures puts it further up than the lookback below.
function firstFailedCheck(lines: Line[], at: number): string {
  const job = lines[at]?.job;
  let first = '';
  for (let i = at - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line || line.job !== job) continue;
    if (line.text.startsWith(GROUP) || RUN_TESTS_ENDED.test(line.text)) break;
    first = FAILED_CHECK.exec(line.text)?.[1] ?? first;
  }
  return first.slice(0, MAX_MESSAGE);
}

function testMessage(lines: Line[], at: number): string {
  const checked = firstFailedCheck(lines, at);
  if (checked) return checked;
  const job = lines[at]?.job;
  for (let i = at - 1; i >= Math.max(at - LOOK_BACK, 0); i--) {
    const line = lines[i];
    if (!line || line.job !== job || !TEST_SIGNAL.test(line.text)) continue;
    const next = lines[i + 1]?.text.trim() ?? '';
    const message = next && !next.startsWith('at ') ? `${line.text.trim()} | ${next}` : line.text.trim();
    return message.slice(0, MAX_MESSAGE);
  }
  return '';
}

// The runner wraps a failed step's stderr in ##[error], npm's warnings included, so the first line that says why is
// found by what it says. Its own last ##[error] line, the exit code, is the fallback.
function jobMessage(lines: Line[]): string {
  const said = lines.find(l => JOB_SIGNAL.test(l.text));
  const ended = lines.findLast(l => l.text.startsWith(RUNNER_ERROR));
  return (said?.text ?? ended?.text.slice(RUNNER_ERROR.length) ?? '').trim().slice(0, MAX_MESSAGE);
}

export function parseLog(log: string): Failure[] {
  const lines = splitLines(log);
  const tests = new Map<string, Failure>();
  lines.forEach((line, i) => {
    const file = RUN_TESTS_FAILED.exec(line.text)?.[1];
    if (file !== undefined) tests.set(file, { kind: 'test', job: line.job, file, message: testMessage(lines, i) });
  });
  const blamed = new Set([...tests.values()].flatMap(f => (f.kind === 'test' ? [f.job] : [])));
  const jobs = [...new Set(lines.map(l => l.job))].filter(job => !blamed.has(job));
  const failedJobs = jobs.map(
    (job): Failure => ({
      kind: 'job',
      job,
      message: jobMessage(lines.filter(l => l.job === job)),
    }),
  );
  return [...tests.values(), ...failedJobs];
}
