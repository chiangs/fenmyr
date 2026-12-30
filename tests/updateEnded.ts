// How the Fenmyr that opens after an update knows that it stopped, with no window: the note Update now leaves is read
// against the build that opens and whether the installer still works. One that stopped is told of once, with the
// installer's last words; one that finished, or a note that can't be read, says nothing and leaves no note.
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { noteBegan, runs, whenEnded } from '../src/host/updateEnded.ts';
import { appBuildOf, buildId, readStamp } from '../src/shared/buildStamp.ts';
import { checks } from './support/checks.ts';

const c = checks();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-ended-'));
const note = path.join(dir, 'update-began.json');
const log = path.join(dir, 'update.log');
const SAID = '  Building Fenmyr…\n  The new Fenmyr couldn’t be put in place.\n    mv: a detail\n  (an aside)\n';
const WORDS = `The last update stopped before it finished. The new Fenmyr couldn’t be put in place. Everything it did is in ${log}.`;
const OLD = 'aaaa 2026-12-01',
  NEW = 'bbbb 2026-12-02';
const working =
  (...pids: number[]) =>
  (pid: number) =>
    pids.includes(pid);
const opens = (build: string, alive = working(), wait = 0) => whenEnded({ note, log, build, runs: alive }, wait);
const left = () => fs.existsSync(note);
const began = (said = SAID) => {
  fs.writeFileSync(log, said);
  noteBegan(note, OLD, 41);
};

await c.check('with no note there is nothing to tell', async () => {
  assert.strictEqual(await opens(OLD), null);
});
await c.check('the same build, its installer gone: it stopped, and is told of once', async () => {
  began();
  assert.strictEqual(await opens(OLD), WORDS);
  assert.ok(!left(), 'the note is gone');
  assert.strictEqual(await opens(OLD), null, 'so the next copy says nothing');
});
await c.check('while its installer works there is nothing to tell yet, and the note stays', async () => {
  began();
  assert.strictEqual(await opens(OLD, working(41)), null);
  assert.ok(left(), 'for the copy that opens after it has ended');
  assert.strictEqual(await opens(OLD), WORDS);
});
await c.check('an installer that ends just after it opened Fenmyr is waited for, with what it said last', async () => {
  began('  Building Fenmyr…\n');
  let asked = 0;
  const ending = () => {
    asked++;
    if (asked === 2) fs.appendFileSync(log, '  The new Fenmyr couldn’t be put in place.\n');
    return asked < 3;
  };
  assert.strictEqual(await opens(OLD, ending, 5000), WORDS);
});
await c.check('on Windows a second installer goes on when the first has ended with Fenmyr', async () => {
  began('  Getting the newest Fenmyr…\r\n  (Installer 42)\r\n  Building Fenmyr…\r\n');
  assert.strictEqual(await opens(OLD, working(42)), null);
  assert.ok(left(), 'the note stays while it works');
  assert.match((await opens(OLD)) ?? '', /finished\. Building Fenmyr… Everything/, 'and its number is never a step');
});
await c.check('another build opened: the update finished', async () => {
  began();
  assert.strictEqual(await opens(NEW, working(41)), null, 'also while the installer writes its last lines');
  assert.ok(!left(), 'the note is gone');
});
await c.check('a note that can’t be read is removed and says nothing', async () => {
  for (const bad of ['not JSON', '[]', '{"build":"aaaa 2026-12-01"}', '{"pid":41}']) {
    fs.writeFileSync(note, bad);
    assert.strictEqual(await opens(OLD), null, bad);
    assert.ok(!left(), `${bad}: removed`);
  }
});
await c.check('an installer that said nothing, or left no log, still gets an answer', async () => {
  began('');
  const silent = `The last update stopped before it finished. Everything it did is in ${log}.`;
  assert.strictEqual(await opens(OLD), silent);
  began();
  fs.rmSync(log);
  assert.strictEqual(await opens(OLD), silent);
});
await c.check('a process is known to run', () => {
  assert.strictEqual(runs(process.pid), true);
  assert.strictEqual(runs(2 ** 30), false, 'a number no process has');
});
if (process.platform === 'linux')
  await c.check('one that has ended and was never collected, as in a container, does not run', async () => {
    // the shell becomes `sleep`, which never asks after the child it was given
    const parent = spawn('sh', ['-c', 'sh -c "exit 0" & echo $!; exec sleep 20'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const [line] = await once(parent.stdout, 'data');
    const pid = Number(String(line));
    for (const end = Date.now() + 5000; runs(pid) && Date.now() < end; )
      // sleeps on purpose: a program of the test's own is awaited, and there is no page
      await new Promise(done => setTimeout(done, 20));
    assert.ok(fs.existsSync(`/proc/${pid}`), 'its number is still taken');
    assert.strictEqual(runs(pid), false);
    parent.kill('SIGKILL');
  });
await c.check('one commit built twice is two builds, and a build with no commit goes by its version', () => {
  const of = (stamp: unknown) =>
    buildId(
      appBuildOf('1.1.0', readStamp(stamp), {
        install: 'clone',
        platform: 'linux',
        arch: null,
        electron: null,
        chrome: null,
      }),
    );
  const built = (builtAt: string) => of({ commit: 'abcdef0', builtAt });
  assert.strictEqual(built('2026-12-01T10:00:00Z'), built('2026-12-01T10:00:00Z'));
  assert.notStrictEqual(built('2026-12-01T10:00:00Z'), built('2026-12-01T10:05:00Z'));
  assert.strictEqual(of(null), '1.1.0');
});
fs.rmSync(dir, { recursive: true, force: true });
c.done();
