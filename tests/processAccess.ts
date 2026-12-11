// What Claude Code is run with for a build. A process build may edit src/flow.json and src/tweaks.json and no other file:
// its permission mode is named default, the file tools are offered, a rule allows reading and one Edit rule for each of the
// two files, and no Write rule, no acceptEdits and no other tool is left on; and it runs in the prototype's folder, which
// the rules' relative paths are read from. A screens build is run as it was, with acceptEdits and every file tool allowed.
// With a stand-in Claude Code that logs the arguments and folder of each run, through the host's own build.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BuildEvent } from '../src/shared/build.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-process-access-')));
// read as the host modules load: the stand-in is found at ~/.local/bin/claude, and usage is kept under XDG_DATA_HOME
process.env.HOME = work;
process.env.XDG_DATA_HOME = work;
const log = path.join(work, 'runs.jsonl');
fs.mkdirSync(path.join(work, '.local/bin'), { recursive: true });
fs.writeFileSync(
  path.join(work, '.local/bin/claude'),
  `#!${process.execPath}
require('node:fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }) + '\\n');
console.log(JSON.stringify({ type: 'result', is_error: false, result: 'ok' }));
`,
  { mode: 0o755 },
);
const { startBuild } = await import('../src/host/build.ts');

const repo = path.join(work, 'acme'),
  dir = 'prototypes/leave';
fs.mkdirSync(path.join(repo, dir, 'src'), { recursive: true });
fs.writeFileSync(path.join(repo, dir, 'src/flow.json'), '{}\n');
const git = (...args: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@e.st', ...args]);
git('init', '-q', '-b', 'main');
git('add', '-A');
git('commit', '-qm', 'Start');

// the arguments and folder of the one run of Claude Code that a build makes
async function run(more: Record<string, unknown>) {
  fs.rmSync(log, { force: true });
  const ended = Promise.withResolvers<BuildEvent>();
  const started = startBuild({ root: repo, dir, stack: 'react', request: 'Change it', ...more }, e => {
    if (e.type === 'done' || e.type === 'error') ended.resolve(e);
  });
  assert.equal(started.kind, 'started');
  const end = await ended.promise;
  assert.equal(end.type, 'done', 'the build ended well');
  const runs = fs.readFileSync(log, 'utf8').trim().split('\n');
  assert.equal(runs.length, 1, 'one run of Claude Code');
  const one: unknown = JSON.parse(runs[0] ?? '');
  assert(typeof one === 'object' && one !== null && 'argv' in one && Array.isArray(one.argv) && 'cwd' in one);
  const argv = one.argv.map(String);
  const mode = argv.indexOf('--permission-mode');
  return { argv, access: argv.slice(mode, mode + 9), cwd: String(one.cwd) };
}

const c = checks();

await c.check('a process build may edit its flow and its controls and no other file', async () => {
  const { argv, access, cwd } = await run({ kind: 'process' });
  assert.deepStrictEqual(
    access,
    [
      '--permission-mode',
      'default',
      '--tools',
      'Read,Write,Edit,MultiEdit,Glob,Grep',
      '--allowedTools',
      'Read,Glob,Grep,Edit(src/flow.json),Edit(src/tweaks.json)',
      '--disallowedTools',
      'Bash,WebFetch,WebSearch,Task',
      '--strict-mcp-config',
    ],
    'the mode is named, the file tools offered, two Edit rules allowed and the other tools turned down',
  );
  assert(!argv.some(a => a.includes('Write(')), 'no Write rule, which Claude Code ignores');
  assert(!argv.includes('acceptEdits'), 'and no mode that accepts edits');
  assert.strictEqual(cwd, path.join(repo, dir), 'it runs in the prototype’s folder, where the rules’ paths start');
});

await c.check('a screens build is run as it was, accepting edits', async () => {
  for (const more of [{}, { kind: 'flowchart' }]) {
    const { access } = await run(more);
    assert.deepStrictEqual(access, [
      '--permission-mode',
      'acceptEdits',
      '--tools',
      'Read,Write,Edit,MultiEdit,Glob,Grep',
      '--allowedTools',
      'Read,Write,Edit,MultiEdit,Glob,Grep',
      '--disallowedTools',
      'Bash,WebFetch,WebSearch,Task',
      '--strict-mcp-config',
    ]);
  }
});

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('PROCESS ACCESS OK');
