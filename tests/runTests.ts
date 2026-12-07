import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const runTests = (...args: string[]) =>
  spawnSync(process.execPath, ['tools/run-tests.ts', ...args], {
    cwd: root,
    encoding: 'utf8',
  });

for (const bad of [['--repeat', '0'], ['--repeat', 'x'], ['--repeat'], ['--repeat=2.5'], ['--repeat', '-1']]) {
  const r = runTests(...bad);
  assert.notStrictEqual(r.status, 0, `run-tests ${bad.join(' ')} stops`);
  assert.match(
    r.stderr,
    /--repeat takes a whole number of runs such as 5/,
    `run-tests ${bad.join(' ')} says what to write`,
  );
}

const noRef = runTests('--changed');
assert.notStrictEqual(noRef.status, 0, '--changed with no ref stops');
assert.match(noRef.stderr, /--changed takes a git ref/, '--changed says what to write');

const noSuchRef = runTests('--list', '--changed', 'no-such-ref-anywhere');
assert.notStrictEqual(noSuchRef.status, 0, 'a ref git does not know stops');
assert.match(noSuchRef.stderr, /git diff against no-such-ref-anywhere failed/, 'and says which ref');

// HEAD...HEAD is empty, so nothing is added or changed whatever the checkout holds
const listed = runTests('--list', '--changed', 'HEAD');
assert.strictEqual(listed.status, 0, `--list --changed HEAD works: ${listed.stderr}`);
assert.strictEqual(listed.stdout, '', '--list --changed HEAD prints nothing');

const empty = runTests('--changed', 'HEAD', '--repeat', '5', '--lag', '50');
assert.strictEqual(empty.status, 0, `--changed HEAD exits 0: ${empty.stderr}`);
assert.strictEqual(
  empty.stdout.trim(),
  'No test files added or changed since HEAD.',
  'and says there is nothing to run',
);

for (const bad of [['--jobs', '0'], ['--jobs', 'x'], ['--jobs'], ['--jobs=1.5']]) {
  const r = runTests(...bad);
  assert.notStrictEqual(r.status, 0, `run-tests ${bad.join(' ')} stops`);
  assert.match(r.stderr, /--jobs takes a whole number of files/, `run-tests ${bad.join(' ')} says what to write`);
}

// two files at once: each one's output comes whole, under its own heading, and both are counted
const two = runTests('--jobs', '2', 'askFirst', 'boardFormat');
assert.strictEqual(two.status, 0, `--jobs 2 passes two plain tests: ${two.stdout}${two.stderr}`);
assert.match(two.stdout, /Passed 2, failed 0/, '--jobs 2 counts both');
for (const file of ['askFirst', 'boardFormat'])
  assert.match(two.stdout, new RegExp(`tests/${file}\\.ts passed in [\\d.]+s`), `and says ${file} passed`);
