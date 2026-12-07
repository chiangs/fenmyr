// Every program the host starts is stopped when Fenmyr quits, and what it started with it. No app runs here: the rule is a
// scan of src/host, and the behaviour is real programs started through util.ts, which imports in plain Node.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const host = path.join(import.meta.dirname, '..', 'src', 'host');

// A program meant to outlive Fenmyr is started where it can't be tracked, and each is listed here with why.
const OUTLIVES = [
  {
    file: 'update.ts',
    has: "spawn('/bin/sh'",
    why: 'the helper that waits for this Fenmyr to close, then swaps in the new AppImage and reopens it',
  },
  {
    file: 'update.ts',
    has: "spawn('/bin/bash'",
    why: 'the installer Update now starts: it closes this Fenmyr itself, builds the new one and reopens it',
  },
];

// the rule
const CALL = /(?<![.\w$])(spawn|spawnSync|execFile|execFileSync|exec|execSync)\(/;
const found: string[] = [];
const used = new Set<(typeof OUTLIVES)[number]>();
for (const name of fs.readdirSync(host, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts'))) {
  let inside = false;
  fs.readFileSync(path.join(host, name), 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (name === 'util.ts' && line.startsWith('export function spawnTracked(') && line.endsWith('{')) inside = true;
      const here = inside;
      if (inside && line === '}') inside = false;
      if (here || !CALL.test(line) || /^\s*(\/\/|\*)/.test(line)) return;
      const ok = OUTLIVES.find(o => o.file === name && line.includes(o.has));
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
  OUTLIVES.filter(o => !used.has(o)).map(o => `${o.file}: ${o.has}`),
  [],
  'an entry in OUTLIVES matches no call',
);

// the behaviour
process.env.XDG_DATA_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-children-'));
const { run, spawnTracked, stopChildren } = await import('../src/host/util.ts');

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

// the group stops: the program and what it started
const p = spawnTracked('sh', ['-c', 'sleep 60 & echo $!; wait'], { stdio: ['ignore', 'pipe', 'pipe'] });
const first = await new Promise<string>(res => {
  let said = '';
  p.stdout.on('data', (d: Buffer) => {
    said += d.toString('utf8');
    if (said.includes('\n')) res(said);
  });
});
const grandchild = Number(first.trim());
const child = p.pid ?? 0;
assert.ok(grandchild > 0 && child > 0, `no pids: ${first}`);
try {
  assert.ok(!gone(grandchild), 'the started program should be running before it is stopped');
  stopChildren();
  assert.ok(await until(() => gone(child), 2000), 'the program is still running 2 s after stopChildren');
  assert.ok(
    await until(() => gone(grandchild), 2000),
    'what the program started is still running 2 s after it stopped',
  );
} finally {
  for (const pid of [child, grandchild]) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {}
  }
}

// a program that ignores the polite stop is killed
const began = Date.now();
const r = await run('sh', ['-c', 'trap "" TERM; sleep 60'], 1);
const took = Date.now() - began;
assert.ok(took < 8000, `a program that ignores SIGTERM took ${took} ms to be stopped`);
assert.ok(r.code !== 0, 'a killed program does not end well');

console.log('childProcesses ok');
