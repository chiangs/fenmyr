// install.sh --to moves a clone to one release: it checks the name before it runs any git command, checks the tag out
// detached in place of pulling, and records that commit. --update from a tag goes back to main and pulls. The real
// script runs against a bare repo standing in for GitHub, with Electron and npm replaced by programs that do nothing.
// A node, then an npm, that is on the PATH but won't start stops it before any git command, naming it and quoting
// what it printed. The Fenmyr that is open closes before the new one opens, however long it takes to quit: the open
// one holds the one-Fenmyr lock, so a new one opened while it is still quitting closes at once.
import assert from 'node:assert';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isRecord } from '../src/shared/model.ts';
import { ROOT } from './support/launch.ts';
import { makeRepo } from './support/updateRepo.ts';

const r = makeRepo();
const home = path.join(r.tmp, 'home');
const bin = path.join(r.tmp, 'bin');
const gitLog = path.join(r.tmp, 'git.log');
fs.mkdirSync(home);
fs.mkdirSync(bin);
const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
const program = (name: string, body: string) =>
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
program('git', `echo "$*" >> "${gitLog}"\nexec "${realGit}" "$@"`);
// the version the clone's package.json pins, so the installer takes it as the system's Electron
program('electron', '[ "$1" = --version ] && echo v1.0.0\nexit 0');
program('pacman', 'exit 1');
program('npm', 'exit 0');

// what a clone of Fenmyr holds: the files the installer copies, with the release's name in one of them
const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(r.repo, file)), { recursive: true });
  fs.writeFileSync(path.join(r.repo, file), text);
};
const release = (name: string) => {
  put('web/release.txt', name);
  r.git('add', '-A');
  r.git('commit', '-qm', name);
  r.git('push', '-q');
  return r.git('rev-parse', 'HEAD');
};
fs.copyFileSync(path.join(ROOT, 'install.sh'), path.join(r.repo, 'install.sh'));
fs.chmodSync(path.join(r.repo, 'install.sh'), 0o755);
put('package.json', JSON.stringify({ version: '1.0.0', devDependencies: { electron: '1.0.0' } }));
for (const file of [
  'LICENSE',
  'NOTICE',
  'THIRD-PARTY-NOTICES.md',
  'dist/main.cjs',
  'assets/icon.png',
  'packaging/fenmyr.desktop',
])
  put(file, 'x\n');
const one = release('v1.0.0');
const two = release('v1.1.0');
const ahead = release('after v1.1.0');
r.tag('v1.0.0', one);
r.tag('v1.1.0', two);

const install = (...args: string[]) =>
  spawnSync('bash', [path.join(r.repo, 'install.sh'), '--no-open', '--yes', ...args], {
    env: {
      ...process.env,
      HOME: home,
      PATH: `${bin}:${process.env.PATH}`,
      XDG_DATA_HOME: path.join(home, '.local/share'),
    },
    encoding: 'utf8',
  });
const installed = () => {
  const text = fs.readFileSync(path.join(home, '.local/lib/fenmyr/app/install.json'), 'utf8');
  const json: unknown = JSON.parse(text);
  return isRecord(json) ? json.commit : undefined;
};
const copy = () => fs.readFileSync(path.join(home, '.local/lib/fenmyr/app/web/release.txt'), 'utf8');
const branch = () => {
  try {
    return r.git('symbolic-ref', '--short', '-q', 'HEAD');
  } catch {
    return null;
  }
};
const gitCommands = () =>
  fs.existsSync(gitLog) ? fs.readFileSync(gitLog, 'utf8').trim().split('\n').filter(Boolean) : [];

// a clone on main, a release behind the newest commit
assert.strictEqual(branch(), 'main', 'the clone starts on main');
assert.strictEqual(r.git('rev-parse', 'HEAD'), ahead, 'with the newest commit');
const to = install('--update', '--to', 'v1.1.0');
assert.strictEqual(to.status, 0, `--to v1.1.0 installs: ${to.stderr}`);
assert.strictEqual(r.git('rev-parse', 'HEAD'), two, 'it lands on exactly the tagged commit');
assert.strictEqual(branch(), null, 'detached, not on a branch');
assert.strictEqual(installed(), two, 'and install.json records that commit');
assert.strictEqual(copy(), 'v1.1.0', 'with that release in what was installed');
const commands = gitCommands();
assert.ok(commands.includes('fetch --tags origin'), 'it fetches the tags first');
assert.ok(commands.includes('checkout --quiet --detach refs/tags/v1.1.0'), 'and checks the tag out');
assert.ok(!commands.some(c => c.startsWith('pull')), 'in place of pulling');

// Every change from a release: back onto main, then the pull
const back = install('--update');
assert.strictEqual(back.status, 0, `--update from a release installs: ${back.stderr}`);
assert.strictEqual(branch(), 'main', 'it goes back to main');
assert.strictEqual(r.git('rev-parse', 'HEAD'), ahead, 'and pulls the newest commit');
assert.strictEqual(installed(), ahead, 'which is the commit recorded');
assert.strictEqual(copy(), 'after v1.1.0', 'and installed');

// a name that isn't a release stops before any git command, and nothing changes
const before = gitCommands().length;
for (const bad of [
  'v1.1',
  'main',
  'v1.1.0beta',
  '1.1.0',
  'v1.1.0; touch pwned',
  'v1.1.0$(touch pwned)',
  '--update',
  '',
]) {
  const run = install('--to', bad);
  assert.notStrictEqual(run.status, 0, `--to "${bad}" is refused`);
  assert.match(run.stdout, /isn't a release, so nothing was changed/, `--to "${bad}" says so`);
}
const noName = install('--to');
assert.notStrictEqual(noName.status, 0, '--to with no name is refused');
assert.match(noName.stdout, /--to needs a release/, 'and says what it needs');
assert.strictEqual(gitCommands().length, before, 'none of them ran a git command');
assert.ok(!fs.existsSync(path.join(r.repo, 'pwned')), 'and nothing in a name ran as a command');
assert.strictEqual(installed(), ahead, 'the install is as it was');

// a release that doesn't exist stops at the checkout, with nothing replaced
const missing = install('--update', '--to', 'v9.9.9');
assert.notStrictEqual(missing.status, 0, 'a release GitHub doesn’t have stops the install');
assert.strictEqual(branch(), 'main', 'the clone stays on main');
assert.strictEqual(installed(), ahead, 'and the install is as it was');

// a node or npm that is on the PATH but won't start (a library it was built against moved) stops the installer before
// it fetches or checks out anything, says which one and quotes what it printed
const library = 'libsimdjson.so.37';
const gitBefore = gitCommands().length;
const unmoved = (run: ReturnType<typeof install>, words: RegExp, quoted: string, what: string) => {
  assert.notStrictEqual(run.status, 0, `${what} stops the installer`);
  assert.match(run.stdout, words, `${what} says which one won't start`);
  assert.ok(run.stdout.includes(quoted), `${what} quotes what it printed`);
  assert.strictEqual(r.git('rev-parse', 'HEAD'), ahead, `${what} leaves HEAD where it was`);
  assert.strictEqual(branch(), 'main', `${what} leaves the clone on main`);
  assert.strictEqual(gitCommands().length, gitBefore, `${what} runs no git command`);
  assert.strictEqual(installed(), ahead, `${what} leaves the install as it was`);
};
const loader = `node: error while loading shared libraries: ${library}: cannot open shared object file: No such file or directory`;
program('node', `echo "${loader}" >&2\nexit 127`);
const brokenNode = install('--update', '--to', 'v1.1.0');
unmoved(
  brokenNode,
  /Node\.js is installed but won't start, so nothing was changed/,
  library,
  'a node that won’t start',
);
fs.rmSync(path.join(bin, 'node'));

program('npm', 'echo "npm error something broke" >&2\nexit 1');
const brokenNpm = install('--update', '--to', 'v1.1.0');
unmoved(
  brokenNpm,
  /npm is installed but won't start, so nothing was changed/,
  'npm error something broke',
  'an npm that won’t start',
);
program('npm', 'exit 0');

// an open Fenmyr that takes 2 s to quit, as one does when its page was stopped with it and comes back first (#784)
const app = path.join(home, '.local/lib/fenmyr/app');
const opened = path.join(r.tmp, 'opened.txt');
program('oldelectron', `trap 'sleep 2; exit 0' TERM\nwhile :; do sleep 0.1; done`);
// the whole command line: a process that has quit but isn't yet reaped has none, and pgrep -f falls back to its name
program(
  'electron',
  `[ "$1" = --version ] && echo v1.0.0 && exit 0\ncase "$*" in *"${app}"*) pgrep -f "oldelectron ${app}" >/dev/null && echo still-open > "${opened}" || echo closed > "${opened}";; esac`,
);
const old = spawn(path.join(bin, 'oldelectron'), [app], { stdio: 'ignore' });
const reopen = spawnSync('bash', [path.join(r.repo, 'install.sh'), '--yes', '--update'], {
  env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, DISPLAY: ':99' },
  encoding: 'utf8',
});
assert.strictEqual(reopen.status, 0, `the update installs: ${reopen.stderr}`);
const deadline = Date.now() + 10_000;
// sleeps on purpose: the installer opens Fenmyr in the background, and this test runs no page to wait on
while (!fs.existsSync(opened) && Date.now() < deadline) spawnSync('sleep', ['0.1']);
assert.strictEqual(
  fs.readFileSync(opened, 'utf8').trim(),
  'closed',
  'the new Fenmyr opens only once the old one has quit',
);
old.kill('SIGKILL');

r.remove();
console.log('UPDATE INSTALL OK');
