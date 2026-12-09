// For the Test times workflow: reads a green run of CI on main (`gh run view <id> --log`) and writes
// tools/test-times.json from it only when the test parts have drifted from what the file predicts (drift in
// tools/test-parts.ts), with the parts and the files at a time that ci.yml's test job uses. It says what it found on
// the run's page, adds `refresh=true` or `refresh=false` to $GITHUB_OUTPUT when there is one, and with `--summary file`
// writes the finding there for the pull request's body.
//   gh run view <id> --log | node tools/refresh-times.ts [--summary file]
import fs from 'node:fs';
import { allTests, ciSplit, drift, readTimes, timesFrom, writeTimes } from './test-parts.ts';

const args = process.argv.slice(2);
const summaryAt = args[0] === '--summary' ? args[1] : undefined;
if (args.length && !summaryAt)
  throw new Error('usage: gh run view <id> --log | node tools/refresh-times.ts [--summary file]');

const log = fs.readFileSync(0, 'utf8');
if (!/tests\/[\w.-]+\.ts passed in [\d.]+s/.test(log))
  throw new Error('the log has no "tests/x.ts passed in 12.3s" lines, so it is not a run of the tests');
const tests = allTests();
const old = readTimes();
const fresh = timesFrom(log, tests, old);

const { count, jobs } = ciSplit();
const d = drift(tests, count, jobs, old, fresh);
const s = (n: number) => `${n.toFixed(0)} s`;
const untimed =
  d.timed.length > 1
    ? ` ${d.timed.length} tests had no recorded time.`
    : d.timed.length
      ? ' 1 test had no recorded time.'
      : '';
const finding =
  `By tools/test-times.json the slowest of the ${count} test parts takes ${s(d.predicted)}. By the run's times it ` +
  `takes ${s(d.actual)}, and a split on the run's times would make the slowest ${s(d.refreshed)}.${untimed}`;
const verdict = d.refresh ? 'Refreshing the times.' : 'Within 10%, so the times stay as they are.';
console.log(`::notice title=Test times::${finding} ${verdict}`);
if (d.refresh) writeTimes(fresh);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `refresh=${d.refresh}\n`);
if (summaryAt) fs.writeFileSync(summaryAt, `${finding}\n`);
