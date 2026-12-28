// Undo and putting files back give each file the bytes it had, with CRLF, LF or both, whatever git's own settings and
// prototypes/.gitattributes ask for, and what a build changed counts an edited line and not every line. Real git, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-bytes-')));
const config = path.join(work, 'gitconfig');
process.env.GIT_CONFIG_GLOBAL = config;
process.env.GIT_CONFIG_NOSYSTEM = '1';
process.env.XDG_DATA_HOME = path.join(work, 'data');
const { filesSince, putBackExcept, snapshot, undo } = await import('../src/host/snapshots.ts');

const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });
const put = (repo: string, rel: string, body: string) => {
  fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
  fs.writeFileSync(path.join(repo, rel), body);
};
const bytes = (repo: string, rel: string, expected: string, what: string) =>
  assert.strictEqual(fs.readFileSync(path.join(repo, rel), 'latin1'), expected, `${what}: ${rel}`);
let made = 0;
const fresh = (name: string) => path.join(work, `${name}${++made}`);
const proto = 'prototypes/checkout';
const APP = 'export const App = () => {\n  return null;\n};\n';

const c = checks();
await c.check('undo gives back CRLF files as they were, whatever git’s settings and attributes ask', async () => {
  const MIXED = 'one\r\ntwo\nthree\r\n',
    CRLF = 'one\r\ntwo\r\n';
  for (const core of ['', 'autocrlf = true', 'autocrlf = input', 'autocrlf = true\n\tsafecrlf = true']) {
    fs.writeFileSync(
      config,
      `[core]\n\t${core}\n[user]\n\tname = T\n\temail = t@e.st\n[init]\n\tdefaultBranch = main\n`,
    );
    const repo = fresh('exact');
    fs.mkdirSync(repo);
    git(repo, 'init', '-q');
    put(repo, `${proto}/src/App.tsx`, APP);
    put(repo, `${proto}/run.bat`, CRLF);
    git(repo, '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', 'add', '-A');
    git(repo, 'commit', '-qm', 'Start');
    put(repo, `${proto}/new.txt`, CRLF);
    put(repo, `${proto}/mixed.txt`, MIXED);
    const snap = await snapshot(repo, proto);
    assert.deepStrictEqual(await filesSince(repo, proto, snap), [], `nothing has changed yet (${core})`);
    put(repo, `${proto}/src/App.tsx`, 'x\n');
    put(repo, `${proto}/mixed.txt`, 'one\ntwo\nfour\n');
    const seen = (await filesSince(repo, proto, snap)).find(f => f.path === 'mixed.txt');
    assert.ok(seen?.kind === 'text' && seen.added === 1 && seen.removed === 1, 'only the changed line is counted');
    assert.deepStrictEqual(await putBackExcept(repo, proto, snap, ['src/App.tsx']), ['mixed.txt']);
    bytes(repo, `${proto}/mixed.txt`, MIXED, `after putting back (${core})`);
    put(repo, `${proto}/new.txt`, 'one\ntwo\n');
    assert.ok(
      (await filesSince(repo, proto, snap)).some(f => f.path === 'new.txt'),
      'new endings are a change',
    );
    await undo(repo, proto, snap);
    bytes(repo, `${proto}/src/App.tsx`, APP, `after undo (${core})`);
    for (const [f, body] of [
      ['run.bat', CRLF],
      ['new.txt', CRLF],
      ['mixed.txt', MIXED],
    ] as const)
      bytes(repo, `${proto}/${f}`, body, `after undo (${core})`);
  }
});

await c.check('a file git keeps in another form comes back right, and what a filter hides stays hidden', async () => {
  // a stand-in for encryption: letters go one on in git, and one back on disk
  fs.writeFileSync(
    config,
    `[user]\n\tname = T\n\temail = t@e.st\n[filter "rot"]\n\tclean = tr a-y b-z\n\tsmudge = tr b-z a-y\n\trequired = true\n`,
  );
  const repo = fresh('filter'),
    wide = '\ufeffone\r\ntwo\r\n';
  fs.mkdirSync(repo);
  git(repo, 'init', '-q');
  put(repo, '.gitattributes', '*.key filter=rot\n*.txt text working-tree-encoding=UTF-16LE-BOM eol=crlf\n');
  put(repo, `${proto}/s.key`, 'secret\n');
  fs.writeFileSync(path.join(repo, proto, 'w.txt'), Buffer.from(wide, 'utf16le'));
  put(repo, `${proto}/App.tsx`, APP);
  const snap = await snapshot(repo, proto);
  assert.strictEqual(git(repo, 'show', `${snap}:${proto}/s.key`).toString(), 'tfdsfu\n', 'git holds the filtered form');
  assert.deepStrictEqual(await filesSince(repo, proto, snap), []);
  put(repo, `${proto}/App.tsx`, 'x\n');
  put(repo, `${proto}/s.key`, 'changed\n');
  assert.deepStrictEqual(await putBackExcept(repo, proto, snap, ['App.tsx']), ['s.key']);
  bytes(repo, `${proto}/s.key`, 'secret\n', 'after putting back');
  await undo(repo, proto, snap);
  bytes(repo, `${proto}/s.key`, 'secret\n', 'after undo');
  bytes(repo, `${proto}/App.tsx`, APP, 'after undo');
  assert.ok(fs.readFileSync(path.join(repo, proto, 'w.txt')).equals(Buffer.from(wide, 'utf16le')), 'after undo: w.txt');
});

// Windows has no such names
if (process.platform !== 'win32')
  await c.check(
    'a name with a carriage return or a line break in it, as macOS gives a folder’s icon, is kept too',
    async () => {
      fs.writeFileSync(config, '[user]\n\tname = T\n\temail = t@e.st\n');
      const repo = fresh('names'),
        odd = ['Icon\r', 'two\nlines.txt'];
      fs.mkdirSync(repo);
      git(repo, 'init', '-q');
      for (const f of odd) put(repo, `${proto}/${f}`, 'a\r\nb\r\n');
      const snap = await snapshot(repo, proto);
      for (const f of odd) put(repo, `${proto}/${f}`, 'x\n');
      await undo(repo, proto, snap);
      for (const f of odd) bytes(repo, `${proto}/${f}`, 'a\r\nb\r\n', 'after undo');
    },
  );
c.done();
fs.rmSync(work, { recursive: true, force: true });
