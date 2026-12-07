// Quitting Fenmyr during a build stops Claude Code: a stand-in that writes App.tsx, then waits before writing again, is
// gone once the app has closed, and its second write never happens. The stopped build isn't counted, so no temporary
// index is left behind. A quit the page cancels stops nothing: the stand-in is still there after one.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { launch } from './support/launch.ts';
import { catchRefusedClose } from './support/refusedClose.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-build-quit-')));
const repo = path.join(work, 'acme'),
  bin = path.join(work, 'bin'),
  pidFile = path.join(work, 'pid'),
  late = path.join(work, 'late.txt'),
  tmp = path.join(work, 'tmp');
const [pidAt, lateAt] = [pidFile, late].map(f => JSON.stringify(f));
fs.mkdirSync(repo);
fs.mkdirSync(bin);
fs.mkdirSync(tmp);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
// One process with no children of its own. What Fenmyr spawns inherits the app's descriptors, and closing the app
// waits until every process holding them has ended: a child left behind by a shell stand-in would hold it open.
fs.writeFileSync(
  path.join(bin, 'claude'),
  `#!/usr/bin/env node
const fs = require('node:fs');
const say = j => console.log(JSON.stringify(j));
if (!process.argv.includes('stream-json')) {
  say({ type: 'result', is_error: false, result: '{"say": "ok"}' });
  process.exit(0);
}
fs.writeFileSync(${pidAt}, String(process.pid));
fs.writeFileSync('src/App.tsx', 'export function App() { return <h1>Half built</h1>; }\\n');
say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: process.cwd() + '/src/App.tsx' } }] } });
setTimeout(() => {
  fs.writeFileSync(${lateAt}, 'late');
  say({ type: 'result', is_error: false, result: 'I built it.\\nCARDS: none' });
}, 20000);
`,
  { mode: 0o755 },
);
// a process that has ended but not yet been reaped still has a /proc entry, in state Z
const alive = (pid: number) => {
  try {
    return !/\) [ZX] /.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'));
  } catch {
    return false;
  }
};

const l = await launch({ env: { PATH: `${bin}:${process.env.PATH ?? ''}`, TMPDIR: tmp } });
let pid = 0;
try {
  const dir = await l.page.evaluate(async repo => {
    const F = window.Fenmyr;
    const { dir } = await F.protoCreate({ root: repo, name: 'Checkout', stack: 'react' });
    await F.protoBuild({
      root: repo,
      dir,
      stack: 'react',
      request: 'Build it',
      purpose: '',
      device: '',
      cards: [],
      guides: { rules: { text: '', ignoreRepo: false }, design: { text: '', ignoreRepo: false } },
      vibe: false,
      errors: '',
      pictures: [],
      unseen: [],
      tooBig: [],
      over: [],
      build: '',
      board: '',
    });
    return dir;
  }, repo);
  const app = path.join(repo, dir, 'src/App.tsx');
  for (let end = Date.now() + 15000; Date.now() < end && !pid; await sleep(100))
    if (fs.existsSync(pidFile) && fs.readFileSync(app, 'utf8').includes('Half built'))
      pid = Number(fs.readFileSync(pidFile, 'utf8'));
  assert(pid && alive(pid), 'Claude Code is partway through the build when Fenmyr quits');
  // A quit the page cancels, as it does while something records, is no quit: Claude Code is not stopped for it.
  catchRefusedClose(l.page);
  await l.page.mouse.click(720, 450);
  await l.page.evaluate(() => {
    let held = 0;
    Reflect.set(window, '__refuse', true);
    addEventListener('beforeunload', e => {
      if (!Reflect.get(window, '__refuse')) return;
      e.preventDefault();
      e.returnValue = '';
      Reflect.set(window, '__refused', ++held);
    });
  });
  await l.app.evaluate(({ app }) => app.quit());
  await l.page.waitForFunction(() => Reflect.get(window, '__refused') === 1);
  await l.page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  assert(alive(pid), 'a quit the page cancels leaves Claude Code running');
} finally {
  // the page would go on refusing, and the close would wait for an answer
  await l.page.evaluate(() => Reflect.set(window, '__refuse', false)).catch(() => {});
  await l.close();
}
const left = alive(pid);
if (left) process.kill(pid);
assert(!left, 'quitting Fenmyr stopped Claude Code');
assert(!fs.existsSync(late), 'and it wrote nothing after Fenmyr quit');
assert.deepStrictEqual(
  fs.readdirSync(tmp).filter(f => f.startsWith('fenmyr-index-')),
  [],
  'and no temporary index was left behind',
);
fs.rmSync(work, { recursive: true, force: true });
console.log('BUILD QUIT OK');
