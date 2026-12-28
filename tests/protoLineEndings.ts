// A file git puts back has the bytes git holds, on a computer whose git changes line endings (core.autocrlf=true, which
// git for Windows sets). Real git with that setting, on any system, and no window: a build's undo, files put back, a
// folder restored, a pull, a clone that already has CRLF files on disk, a person's own prototypes/.gitattributes, and a
// binary file. Without prototypes/.gitattributes each of them gives CRLF for LF.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SHARED } from '../src/shared/repos.ts';
import { checks } from './support/checks.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-endings-')));
// the person's git, as git for Windows ships it, and nothing else of anyone's
const config = path.join(work, 'gitconfig');
fs.writeFileSync(
  config,
  '[core]\n\tautocrlf = true\n[user]\n\tname = T\n\temail = t@e.st\n[init]\n\tdefaultBranch = main\n',
);
process.env.GIT_CONFIG_GLOBAL = config;
process.env.GIT_CONFIG_NOSYSTEM = '1';
process.env.XDG_DATA_HOME = path.join(work, 'data');
process.env.XDG_CONFIG_HOME = path.join(work, 'config');
const { copy, create, filesSince, putBackExcept, restore, snapshot, undo } = await import('../src/host/prototypes.ts');
const { commit, pull, takeTheirs } = await import('../src/host/git.ts');
const { ATTRIBUTES } = await import('../src/host/protoStarter.ts');
const { default: P } = await import('../src/host/paths.ts');
const { trashProject } = await import('../src/host/projectTrash.ts');
const storage = await import('../src/host/storage.ts');

const git = (dir: string, ...args: string[]) =>
  execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const put = (repo: string, rel: string, body: string | Buffer) => {
  fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
  fs.writeFileSync(path.join(repo, rel), body);
};
// a file's bytes with the carriage returns shown, so a failure says what came back
const shown = (repo: string, rel: string) => JSON.stringify(fs.readFileSync(path.join(repo, rel)).toString('latin1'));
const bytes = (repo: string, rel: string, expected: string | Buffer, what: string) => {
  const want = Buffer.from(expected);
  const got = fs.readFileSync(path.join(repo, rel));
  assert(
    got.equals(want),
    `${what}: ${rel} came back as ${shown(repo, rel)}, not ${JSON.stringify(want.toString('latin1'))}`,
  );
};

let made = 0;
const fresh = (name: string) => path.join(work, `${name}${++made}`);
const proto = 'prototypes/checkout';
const APP = 'export const App = () => {\n  return null;\n};\n';
const STYLES = '.a {\n  color: red;\n}\n';
// a picture's bytes: a NUL, so git takes it for binary, and a CRLF in the middle that it must leave alone
const PICTURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x0d, 0x0a, 0x61, 0x0a, 0xff]);

// a repo as Fenmyr makes one: the prototype's files come from create(), with prototypes/.gitattributes among them
async function madeByFenmyr() {
  const repo = fresh('made');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q');
  const { dir } = await create(repo, 'Checkout', 'html');
  assert.strictEqual(dir, proto);
  put(repo, `${dir}/src/App.tsx`, APP);
  put(repo, `${dir}/src/styles.css`, STYLES);
  put(repo, `${dir}/logo.png`, PICTURE);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'Start');
  return repo;
}

// a repo whose prototype was committed before prototypes/.gitattributes came, with LF on disk as an editor leaves it
function madeBefore() {
  const repo = fresh('before');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q');
  put(repo, `${proto}/src/App.tsx`, APP);
  put(repo, `${proto}/src/styles.css`, STYLES);
  put(repo, `${proto}/logo.png`, PICTURE);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'Start');
  return repo;
}

// what a build does to a prototype: changes one file, removes one, adds one
function build(repo: string) {
  put(repo, `${proto}/src/App.tsx`, 'export const App = () => 1;\n');
  fs.rmSync(path.join(repo, proto, 'src/styles.css'));
  put(repo, `${proto}/src/New.tsx`, 'export const New = 1;\n');
  put(repo, `${proto}/logo.png`, Buffer.from([0x00, 0x01]));
}

// the originals, as git holds them, after undo or putting back
function original(repo: string, what: string) {
  bytes(repo, `${proto}/src/App.tsx`, APP, what);
  bytes(repo, `${proto}/src/styles.css`, STYLES, what);
  bytes(repo, `${proto}/logo.png`, PICTURE, what);
}

const c = checks();

await c.check('the setup: with this git, a file put back with no attributes comes with CRLF', () => {
  const repo = fresh('setup');
  fs.mkdirSync(repo);
  git(repo, 'init', '-q');
  put(repo, 'a.txt', 'one\ntwo\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'Start');
  fs.rmSync(path.join(repo, 'a.txt'));
  git(repo, 'checkout', '--', 'a.txt');
  assert.strictEqual(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'one\r\ntwo\r\n');
});

await c.check('undoing a build on a repo Fenmyr made gives every file back as it was', async () => {
  const repo = await madeByFenmyr();
  const snap = await snapshot(repo, proto);
  build(repo);
  await undo(repo, proto, snap);
  original(repo, 'after undo');
  assert(!fs.existsSync(path.join(repo, proto, 'src/New.tsx')), 'and the file the build added is gone');
});

await c.check(
  'undoing a build on a repo from before the file came writes it, and gives every file back as it was',
  async () => {
    const repo = madeBefore();
    const snap = await snapshot(repo, proto);
    assert.strictEqual(
      fs.readFileSync(path.join(repo, SHARED.attributes), 'utf8'),
      ATTRIBUTES,
      'the snapshot wrote it',
    );
    assert.deepStrictEqual(
      fs.readdirSync(path.join(repo, 'prototypes')).toSorted(),
      ['.gitattributes', 'checkout'],
      'and only it of the shared files',
    );
    build(repo);
    await undo(repo, proto, snap);
    original(repo, 'after undo');
  },
);

await c.check('files put back after a build, and a folder restored, come back as they were', async () => {
  const repo = madeBefore();
  const snap = await snapshot(repo, proto);
  build(repo);
  // everything but the picture goes back, as a process build's changes outside its flow do
  const back = await putBackExcept(repo, proto, snap, ['logo.png']);
  assert.deepStrictEqual(back.toSorted(), ['src/App.tsx', 'src/New.tsx', 'src/styles.css']);
  bytes(repo, `${proto}/src/App.tsx`, APP, 'after putting back');
  bytes(repo, `${proto}/src/styles.css`, STYLES, 'after putting back');
  // and a folder that is gone is restored from the last commit
  fs.rmSync(path.join(repo, proto), { recursive: true });
  assert.strictEqual(await restore(repo, proto, 'Checkout', 'html'), 'restored');
  original(repo, 'after restoring');
});

await c.check(
  'a pull that brings a change to a prototype’s file leaves the bytes the other computer committed',
  async () => {
    const remote = fresh('remote.git'),
      there = fresh('there'),
      here = fresh('here');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    fs.mkdirSync(there);
    git(there, 'init', '-q');
    await create(there, 'Checkout', 'html');
    put(there, `${proto}/src/App.tsx`, APP);
    git(there, 'add', '-A');
    git(there, 'commit', '-qm', 'Start');
    git(there, 'remote', 'add', 'origin', remote);
    git(there, 'push', '-q', '-u', 'origin', 'HEAD:main');
    execFileSync('git', ['clone', '-q', remote, here]);
    bytes(here, `${proto}/src/App.tsx`, APP, 'after the clone');
    put(there, `${proto}/src/App.tsx`, 'export const App = () => 2;\nconst b = 1;\n');
    git(there, 'commit', '-qam', 'Change');
    git(there, 'push', '-q', 'origin', 'HEAD:main');
    git(here, 'fetch', '-q');
    assert.deepStrictEqual(await pull(here), { kind: 'pulled' });
    bytes(here, `${proto}/src/App.tsx`, 'export const App = () => 2;\nconst b = 1;\n', 'after the pull');
  },
);

await c.check('undo gives back CRLF files as they were, whatever git’s settings and attributes ask', async () => {
  const MIXED = 'one\r\ntwo\nthree\r\n',
    CRLF = 'one\r\ntwo\r\n',
    was = fs.readFileSync(config, 'utf8');
  try {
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
  } finally {
    fs.writeFileSync(config, was);
  }
});

await c.check('a repo whose own top-level rules say how lines end keeps them in prototypes/ too', async () => {
  for (const [rules, ours] of [
    ['*.bat text eol=crlf\n', false],
    ['* -text\n', false],
    ['*.pdf binary\n', false],
    ['# text files\n* text=auto\n', true],
    ['*.psd filter=lfs diff=lfs merge=lfs -text\n', true],
    ['*.ts linguist-generated\n', true],
  ] as const) {
    const repo = fresh('rules');
    fs.mkdirSync(repo);
    git(repo, 'init', '-q');
    put(repo, '.gitattributes', rules);
    const { dir } = await create(repo, 'Checkout', 'html');
    await snapshot(repo, dir);
    assert.strictEqual(fs.existsSync(path.join(repo, SHARED.attributes)), ours, rules);
  }
});

await c.check('a prototype commits in a repo that ignores dotfiles', async () => {
  const repo = madeBefore();
  put(repo, '.gitignore', '.*\n!.gitignore\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'Ignore');
  await snapshot(repo, proto);
  put(repo, `${proto}/src/App.tsx`, 'x\n');
  await commit(repo, { kind: 'prototype', dir: proto }, 'Change');
  assert.strictEqual(git(repo, 'show', '--name-only', '--format='), `${proto}/src/App.tsx`);
});

await c.check(
  'a clone with CRLF files on disk shows nothing changed in prototypes/ once the file is there',
  async () => {
    const remote = fresh('remote.git'),
      there = madeBefore(),
      here = fresh('clone');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
    git(there, 'remote', 'add', 'origin', remote);
    git(there, 'push', '-q', 'origin', 'HEAD:main');
    // checked out by this git, so every text file has CRLF on disk, and git holds LF
    execFileSync('git', ['clone', '-q', remote, here]);
    assert.strictEqual(fs.readFileSync(path.join(here, proto, 'src/App.tsx'), 'utf8'), APP.replaceAll('\n', '\r\n'));
    assert.strictEqual(git(here, 'status', '--porcelain'), '', 'a clone with no attributes is clean');
    await snapshot(here, proto);
    // git trusts a file whose size and time are unchanged, so touch them all: it must read them again to say they are the same
    const later = new Date(Date.now() + 5000);
    for (const f of fs.readdirSync(path.join(here, proto), { recursive: true, encoding: 'utf8' }))
      if (fs.statSync(path.join(here, proto, f)).isFile()) fs.utimesSync(path.join(here, proto, f), later, later);
    assert.strictEqual(git(here, 'diff', '--name-only'), '', 'no file is changed');
    assert.strictEqual(
      git(here, 'status', '--porcelain', '--untracked-files=all'),
      `?? ${SHARED.attributes}`,
      'only the new file is untracked',
    );
    assert.strictEqual(fs.readFileSync(path.join(here, proto, 'src/App.tsx'), 'utf8'), APP.replaceAll('\n', '\r\n'));
  },
);

await c.check(
  'a pull comes in when both computers wrote the file, and a person’s own stops it as any file does',
  async () => {
    for (const [own, comes] of [
      [ATTRIBUTES, true],
      ['* -text\n', false],
    ] as const) {
      const here = madeBefore(),
        bare = fresh('github'),
        there = fresh('there');
      git(work, 'init', '-q', '--bare', bare);
      git(here, 'remote', 'add', 'origin', bare);
      git(here, 'push', '-q', '-u', 'origin', 'main');
      git(work, 'clone', '-q', bare, there);
      put(there, SHARED.attributes, ATTRIBUTES);
      git(there, 'add', '-A');
      git(there, 'commit', '-qm', 'Line endings');
      git(there, 'push', '-q');
      git(here, 'fetch', '-q');
      put(here, SHARED.attributes, own);
      if (comes) assert.deepStrictEqual(await pull(here), { kind: 'pulled' });
      else await assert.rejects(pull(here));
      bytes(here, SHARED.attributes, own, 'after the pull');
    }
  },
);
await c.check('a pull that clashes leaves the file there, and taking GitHub’s version brings GitHub’s in', async () => {
  const here = madeBefore(),
    bare = fresh('github'),
    there = fresh('there');
  git(work, 'init', '-q', '--bare', bare);
  git(here, 'remote', 'add', 'origin', bare);
  git(here, 'push', '-q', '-u', 'origin', 'main');
  git(work, 'clone', '-q', bare, there);
  put(there, SHARED.attributes, ATTRIBUTES);
  put(there, `${proto}/src/App.tsx`, 'theirs\n');
  git(there, 'add', '-A');
  git(there, 'commit', '-qm', 'Theirs');
  git(there, 'push', '-q');
  put(here, `${proto}/src/App.tsx`, 'mine\n');
  git(here, 'commit', '-qam', 'Mine');
  git(here, 'fetch', '-q');
  put(here, SHARED.attributes, ATTRIBUTES);
  assert.deepStrictEqual(await pull(here), { kind: 'conflict', files: [`${proto}/src/App.tsx`] });
  bytes(here, SHARED.attributes, ATTRIBUTES, 'after the clash');
  await takeTheirs(here);
  bytes(here, `${proto}/src/App.tsx`, 'theirs\n', 'after taking GitHub’s');
  assert.strictEqual(git(here, 'status', '--porcelain'), '');
});

await c.check('a person’s own prototypes/.gitattributes is left as it is', async () => {
  const own = '*.png binary\n*.tsx text eol=crlf\n';
  const repo = madeBefore();
  put(repo, SHARED.attributes, own);
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'Own attributes');
  const snap = await snapshot(repo, proto);
  await undo(repo, proto, snap);
  await restore(repo, proto, 'Checkout', 'html');
  const target = fresh('target');
  fs.mkdirSync(target);
  git(target, 'init', '-q');
  put(target, SHARED.attributes, own);
  await copy(repo, proto, target);
  for (const r of [repo, target])
    assert.strictEqual(
      fs.readFileSync(path.join(r, SHARED.attributes), 'utf8'),
      own,
      `${path.basename(r)} keeps its own`,
    );
});

await c.check('a copy writes the file into the repo it lands in, and none of the other shared files', async () => {
  const from = await madeByFenmyr(),
    target = fresh('target');
  fs.mkdirSync(target);
  git(target, 'init', '-q');
  const { dir } = await copy(from, proto, target);
  assert.deepStrictEqual(fs.readdirSync(path.join(target, 'prototypes')).toSorted(), ['.gitattributes', 'checkout']);
  assert.strictEqual(fs.readFileSync(path.join(target, SHARED.attributes), 'utf8'), ATTRIBUTES);
  // it goes in the first commit, so a file git puts back in the copy has the bytes it holds
  git(target, 'add', '-A');
  git(target, 'commit', '-qm', 'Copy');
  fs.rmSync(path.join(target, dir, 'src/App.tsx'));
  git(target, 'checkout', '--', `${dir}/src/App.tsx`);
  bytes(target, `${dir}/src/App.tsx`, APP, 'put back in the copy');
});

await c.check(
  'a repo with only what Fenmyr put there, the file among it, is still the project’s own to trash whole',
  async () => {
    const repo = madeBefore();
    // the prototype's code has gone, as a project's delete takes it first, and the build before left the file
    await snapshot(repo, proto);
    fs.rmSync(path.join(repo, proto), { recursive: true });
    for (const d of [P.boardsDir, P.templatesDir, P.mediaDir]) fs.mkdirSync(d, { recursive: true });
    storage.saveFolders({
      projects: [{ id: 'p', name: 'P', repo: { path: repo, made: true } }],
      folders: [],
      order: {},
    });
    const gone = await trashProject(repo, 'p', async at => fs.rmSync(at, { recursive: true }));
    assert.deepStrictEqual(gone, { kind: 'trashed', folder: true });
  },
);

// a folder nobody may write into, which the user running this can't make as root, and chmod can't make on Windows
await c.check('a file that can’t be written is logged, and the snapshot goes on', async () => {
  if (process.getuid?.() === 0 || process.platform === 'win32') return;
  const repo = madeBefore(),
    top = path.join(repo, 'prototypes');
  fs.chmodSync(top, 0o555);
  try {
    const snap = await snapshot(repo, proto);
    assert.match(snap, /^[0-9a-f]{40,64}$/, 'the prototype is saved');
  } finally {
    fs.chmodSync(top, 0o755);
  }
  assert(!fs.existsSync(path.join(repo, SHARED.attributes)), 'the file is not there');
  const lines = fs.readFileSync(path.join(P.logsDir, 'fenmyr.log'), 'utf8').split('\n');
  assert(
    lines.some(l => l.includes('"attributes-not-written"')),
    'and the log says so',
  );
});

fs.rmSync(work, { recursive: true, force: true });
c.done();
console.log('PROTO LINE ENDINGS OK');
