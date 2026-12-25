// A save swaps its new file in with a rename, which Windows refuses while something has the old one open. It is tried again
// for about half a second there, and once everywhere else. The renames here are made up, except the last, which are real:
// on Windows a file is held open by another program.
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-rename-'));
process.env.XDG_DATA_HOME = dir;
const { readJSONKeeping, renameOver, writeAtomic } = await import('../src/host/util.ts');

/** Renames with one that is refused `times` times, and says how it went. */
function tried(platform: NodeJS.Platform, code: string, times: number) {
  let calls = 0,
    waited = 0,
    threw: unknown = null;
  const rename = () => {
    if (++calls <= times) throw Object.assign(new Error(`${code}: refused`), { code });
  };
  const wait = (ms: number) => {
    waited += ms;
  };
  try {
    renameOver('a.tmp', 'a', platform, { rename, wait });
  } catch (e) {
    threw = e instanceof Error ? e.message : e;
  }
  return { calls, waited, threw };
}

for (const code of ['EPERM', 'EACCES', 'EBUSY']) {
  const passing = tried('win32', code, 3);
  assert.strictEqual(passing.threw, null, `Windows: a file held for a moment (${code}) is saved`);
  assert.strictEqual(passing.calls, 4, `Windows: ${code} is tried until it works, then no more`);
  const lasting = tried('win32', code, Infinity);
  assert.strictEqual(lasting.threw, `${code}: refused`, `Windows: ${code} that lasts is thrown as it came`);
  assert.ok(
    lasting.waited >= 400 && lasting.waited <= 600,
    `Windows: gives up after ${lasting.waited} ms, not about 500`,
  );
  for (const platform of ['linux', 'darwin'] as const)
    assert.deepStrictEqual(
      tried(platform, code, 1),
      { calls: 1, waited: 0, threw: `${code}: refused` },
      `${platform}: a refused rename is tried once`,
    );
}
assert.deepStrictEqual(
  tried('win32', 'ENOSPC', 1),
  { calls: 1, waited: 0, threw: 'ENOSPC: refused' },
  'Windows: any other error is thrown at once',
);

const file = path.join(dir, 'board.json');
writeAtomic(file, 'old');
writeAtomic(file, 'new');
assert.strictEqual(fs.readFileSync(file, 'utf8'), 'new', 'a save replaces the file');

if (process.platform === 'win32') {
  // the real wait, with a file held open here for longer than it lasts
  const held = fs.openSync(file, 'r');
  const began = Date.now();
  assert.throws(() => writeAtomic(file, 'newer'), { code: 'EPERM' }, 'a file held open for good refuses the save');
  const took = Date.now() - began;
  assert.ok(took >= 400, `the save gave up after ${took} ms`);
  fs.closeSync(held);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), 'new', 'the old file is still there after a save that failed');

  // held by another program, which lets go while the save waits
  const HOLDS = `const fd = require('node:fs').openSync(process.argv[1], 'r');
    require('node:fs').writeSync(1, 'held');
    setTimeout(() => require('node:fs').closeSync(fd), 150);
    setTimeout(() => {}, 1500);`;
  const holder = spawn(process.execPath, ['-e', HOLDS, file], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => holder.stdout.once('data', res));
  writeAtomic(file, 'newest');
  assert.strictEqual(fs.readFileSync(file, 'utf8'), 'newest', 'a save waits for a file another program lets go of');
  holder.kill();

  // a damaged file held the same way is still moved aside, so the next save can't replace it
  const damaged = path.join(dir, 'folders.json');
  fs.writeFileSync(damaged, '{ not json');
  fs.utimesSync(damaged, new Date(0), new Date(0));
  const again = spawn(process.execPath, ['-e', HOLDS, damaged], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(res => again.stdout.once('data', res));
  assert.strictEqual(readJSONKeeping(damaged), undefined, 'a damaged file reads as missing');
  const aside = fs.readdirSync(dir).filter(f => f.startsWith('folders.json.bad-'));
  assert.strictEqual(aside.length, 1, 'a damaged file that was held is kept aside');
  again.kill();
}

fs.rmSync(dir, { recursive: true, force: true });
console.log('renameRetry ok');
