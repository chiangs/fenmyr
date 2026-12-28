// Every program the host starts is stopped when Fenmyr quits, and what it started with it. No app runs here: the rule is a
// scan of src/host, and the behaviour is real programs started through util.ts, which imports in plain Node.
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const host = path.join(import.meta.dirname, '..', 'src', 'host');

// A program that must not be tracked, because it outlives Fenmyr or is what stops the others, is listed here with why.
const UNTRACKED = [
  {
    file: 'update.ts',
    has: "spawn('/bin/sh'",
    why: 'the helper that waits for this Fenmyr to close, then swaps in the new AppImage and reopens it',
  },
  {
    file: 'update.ts',
    has: 'spawn(installer.program',
    why: 'the installer Update now starts: it closes this Fenmyr itself, builds the new one and reopens it',
  },
  {
    file: 'util.ts',
    has: 'spawn(file, args, { windowsHide: true',
    why: "Windows' taskkill, which ends one program and what it started",
  },
  {
    file: 'util.ts',
    has: 'spawnSync(file, args, { windowsHide: true',
    why: "Windows' taskkill as Fenmyr quits, waited for",
  },
];

// the rule
const CALL = /(?<![.\w$])(spawn|spawnSync|execFile|execFileSync|exec|execSync)\(/;
const found: string[] = [];
const used = new Set<(typeof UNTRACKED)[number]>();
for (const name of fs.readdirSync(host, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts'))) {
  let inside = false;
  fs.readFileSync(path.join(host, name), 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (name === 'util.ts' && line.startsWith('export function spawnTracked(') && line.endsWith('{')) inside = true;
      const here = inside;
      if (inside && line === '}') inside = false;
      if (here || !CALL.test(line) || /^\s*(\/\/|\*)/.test(line)) return;
      const ok = UNTRACKED.find(o => o.file === name && line.includes(o.has));
      if (ok) used.add(ok);
      else found.push(`src/host/${name}:${i + 1}`);
    });
}
assert.deepStrictEqual(
  found,
  [],
  `a program is started outside run and spawnTracked at ${found.join(', ')}; Fenmyr can't stop it when it quits`,
);
assert.deepStrictEqual(
  UNTRACKED.filter(o => !used.has(o)).map(o => `${o.file}: ${o.has}`),
  [],
  'an entry in UNTRACKED matches no call',
);

// the behaviour
process.env.XDG_DATA_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-children-'));
const { run, spawnTracked, stopChildren, stopGroup } = await import('../src/host/util.ts');

// A zombie counts as gone: it has exited, but in a container whose first process never reaps orphans (CI's) it keeps its
// pid, and kill(pid, 0) still succeeds on it.
const zombie = (pid: number) => {
  try {
    return /^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'));
  } catch {
    return false;
  }
};
const gone = (pid: number) => {
  try {
    process.kill(pid, 0);
    return zombie(pid);
  } catch (e) {
    return e instanceof Error && 'code' in e && e.code === 'ESRCH';
  }
};
const until = async (ok: () => boolean, ms: number) => {
  for (const end = Date.now() + ms; Date.now() < end && !ok(); )
    // sleeps on purpose: a process has no event for another one's exit, so this polls for it
    await new Promise(r => setTimeout(r, 25));
  return ok();
};

// what gh's sign-in check and a new repo on GitHub go by to tell a program that took too long from one that failed
const slow = await run(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], 0.5);
assert.strictEqual(slow.code, null, 'a program stopped for taking too long has no code, on Windows too');
const failed = await run(process.execPath, ['-e', 'process.exit(1)'], 20);
assert.strictEqual(failed.code, 1, 'one that failed by itself has its own');

// A program that starts another, says its pid and waits. Both are Node, which every system the tests run on has.
const WAITS = 'setTimeout(() => {}, 60000)';
const STARTS = `
  const { spawn } = require('node:child_process');
  console.log(spawn(process.execPath, ['-e', ${JSON.stringify(WAITS)}], { stdio: 'ignore' }).pid);
  ${WAITS}`;
const line = (from: NodeJS.ReadableStream) =>
  new Promise<string>(res => {
    let said = '';
    from.on('data', (d: Buffer) => {
      said += d.toString('utf8');
      if (said.includes('\n')) res(said.trim());
    });
    from.on('end', () => res(said.trim()));
  });
async function startPair() {
  const p = spawnTracked(process.execPath, ['-e', STARTS], { stdio: ['ignore', 'pipe', 'pipe'] });
  const said = await line(p.stdout);
  const child = p.pid ?? 0,
    grandchild = Number(said);
  assert.ok(grandchild > 0 && child > 0, `no pids: ${said}`);
  return { p, child, grandchild };
}

// this file started again as a Fenmyr that quits: it stops what it started and is gone at once
if (process.argv[2] === 'quit') {
  const { child, grandchild } = await startPair();
  fs.writeSync(1, `${child} ${grandchild}\n`);
  stopChildren();
  process.exit(0);
}

async function bothGo(child: number, grandchild: number, after: string) {
  try {
    assert.ok(await until(() => gone(child), 2000), `the program is still running 2 s after ${after}`);
    assert.ok(
      await until(() => gone(grandchild), 2000),
      `what the program started is still running 2 s after ${after}`,
    );
  } finally {
    for (const pid of [child, grandchild]) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {}
    }
  }
}

// the program stops, and what it started with it: when it is stopped, when all are, and when Fenmyr is gone right after
for (const how of ['stopGroup', 'stopChildren'] as const) {
  const { p, child, grandchild } = await startPair();
  assert.ok(!gone(grandchild), 'the started program should be running before it is stopped');
  if (how === 'stopGroup') stopGroup(p);
  else stopChildren();
  await bothGo(child, grandchild, how);
}
const quits = spawn(process.execPath, [import.meta.filename, 'quit'], { stdio: ['ignore', 'pipe', 'inherit'] });
const quit = new Promise(res => quits.on('exit', res));
const [child = 0, grandchild = 0] = (await line(quits.stdout)).split(' ').map(Number);
assert.ok(child > 0 && grandchild > 0, 'the Fenmyr that quits started nothing');
assert.strictEqual(await quit, 0, 'the Fenmyr that quits ended badly');
await bothGo(child, grandchild, 'Fenmyr quit');

// a program that ends while what it started still holds its output is not waited for past the time limit. On
// Windows that one is detached, or it would end with the program.
const LEAVES = `
  const { spawn } = require('node:child_process');
  const left = spawn(process.execPath, ['-e', ${JSON.stringify(WAITS)}], { stdio: ['ignore', 'inherit', 'inherit'], detached: process.platform === 'win32' });
  console.log(left.pid);
  left.unref();`;
const leftFrom = Date.now();
const leaves = await run(process.execPath, ['-e', LEAVES], 1);
const left = Number(leaves.out.toString('utf8').trim());
try {
  process.kill(left, 'SIGKILL');
} catch {}
assert.ok(Date.now() - leftFrom < 5000, 'a program that has ended is still waited for, for its output');

// a program that ignores the polite stop is killed, and on Windows, which has none, one that runs too long is ended
const [cmd, ...args] =
  process.platform === 'win32' ? [process.execPath, '-e', WAITS] : ['sh', '-c', 'trap "" TERM; sleep 60'];
const began = Date.now();
const r = await run(cmd, args, 1);
const took = Date.now() - began;
assert.ok(took < 8000, `a program that ignores SIGTERM took ${took} ms to be stopped`);
assert.ok(r.code !== 0, 'a killed program does not end well');

console.log('childProcesses ok');
