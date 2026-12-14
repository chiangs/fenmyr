import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

if (process.env.MOTION_DELAY_PROBE) {
  console.log(`PROBE ${process.env.FENMYR_MOTION_DELAY ?? 'unset'}`);
  console.log(`HOST ${process.env.FENMYR_HOST_DELAY ?? 'unset'}`);
  process.exit(0);
}

const root = path.join(import.meta.dirname, '..');

const withoutDelay = () => {
  const env = { ...process.env };
  delete env.FENMYR_MOTION_DELAY;
  delete env.FENMYR_HOST_DELAY;
  return env;
};
const runTests = (...args: string[]) =>
  spawnSync(process.execPath, ['tools/run-tests.ts', ...args], {
    cwd: root,
    env: { ...withoutDelay(), MOTION_DELAY_PROBE: '1' },
    encoding: 'utf8',
  });
const probe = (line: 'PROBE' | 'HOST', ...args: string[]) => {
  const r = runTests('motionDelay', ...args);
  assert.strictEqual(r.status, 0, `run-tests ${args.join(' ')} fails: ${r.stdout}${r.stderr}`);
  return new RegExp(`^${line} (.*)$`, 'm').exec(r.stdout)?.[1];
};
const probed = (...args: string[]) => probe('PROBE', ...args);
const probedHost = (...args: string[]) => probe('HOST', ...args);

assert.strictEqual(probed(), 'unset', 'no --lag leaves the variable out');
assert.strictEqual(probed('--lag', '250'), '250', '--lag 250 sets it');
assert.strictEqual(probed('--lag=75'), '75', '--lag=75 sets it');
assert.strictEqual(probed('--lag', '0'), '0', '--lag 0 sets it to 0, not unset');
assert.strictEqual(probed('--shard', '1/1', '--lag', '10'), '10', '--lag works beside --shard');

assert.strictEqual(probedHost(), 'unset', 'no --host-lag leaves its variable out');
assert.strictEqual(probedHost('--host-lag', '150'), '150', '--host-lag 150 sets it');
assert.strictEqual(probedHost('--host-lag=75'), '75', '--host-lag=75 sets it');
assert.strictEqual(probedHost('--host-lag', '0'), '0', '--host-lag 0 sets it to 0, not unset');
assert.strictEqual(probedHost('--lag', '50'), 'unset', '--lag alone leaves the host alone');
assert.strictEqual(probed('--host-lag', '150'), 'unset', 'and --host-lag alone leaves the motion alone');
assert.deepStrictEqual(
  [probed('--lag', '50', '--host-lag', '150'), probedHost('--lag', '50', '--host-lag', '150')],
  ['50', '150'],
  'the two combine',
);

for (const flag of ['--lag', '--host-lag']) {
  for (const bad of [[flag], [flag, 'abc'], [flag, '-5'], [flag, '2.5'], [`${flag}=`], [flag, '']]) {
    const r = runTests('motionDelay', ...bad);
    assert.notStrictEqual(r.status, 0, `run-tests ${bad.join(' ')} stops`);
    assert.match(
      r.stderr,
      new RegExp(`${flag} takes whole milliseconds such as 250`),
      `run-tests ${bad.join(' ')} says what to write`,
    );
  }
}

const launchUrl = pathToFileURL(path.join(root, 'tests/support/launch.ts')).href;
const loadLaunch = (name: string, value: string | undefined) =>
  spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(launchUrl)})`], {
    env: value === undefined ? withoutDelay() : { ...withoutDelay(), [name]: value },
    encoding: 'utf8',
  });
for (const name of ['FENMYR_MOTION_DELAY', 'FENMYR_HOST_DELAY']) {
  for (const ok of [undefined, '0', '250'])
    assert.strictEqual(loadLaunch(name, ok).status, 0, `launch takes ${name} ${ok}`);
  for (const bad of ['', 'abc', '-5', '2.5', '250ms']) {
    const r = loadLaunch(name, bad);
    assert.notStrictEqual(r.status, 0, `launch refuses ${name} "${bad}"`);
    assert.match(r.stderr, new RegExp(`${name} takes whole milliseconds such as 250`), `launch says what to write`);
  }
}
console.log('MOTION DELAY OK');
