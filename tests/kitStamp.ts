// The process kit's sum and the tool that keeps its version in step with it. The sum leaves out the kit's data files and
// follows its code; tools/kit-stamp.ts raises the version once over the branch it is based on and --check fails on a
// stale sum. The tool runs on copies of the kit in a temporary folder, one of them in a throwaway git repo, never on the
// kit itself or this repo.
import assert from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kitSum, readKit } from '../src/host/kitSum.ts';
import { checks } from './support/checks.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const KIT = path.join(ROOT, 'src', 'kit', 'process');
const TOOL = path.join(ROOT, 'tools', 'kit-stamp.ts');
const c = checks();

const files = readKit(KIT);
const sum = kitSum(files);
const code = 'engine/flow.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-stamp-'));
const copy = path.join(tmp, 'process');
fs.cpSync(KIT, copy, { recursive: true });
// No GIT_ variable from a hook that runs this test may point git at this repo, and git looks for no repo above tmp.
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))),
  GIT_CEILING_DIRECTORIES: tmp,
};
const toolOn = (kit: string, ...args: string[]) =>
  spawnSync(process.execPath, [TOOL, '--kit', kit, ...args], { encoding: 'utf8', env });
const tool = (...args: string[]) => toolOn(copy, ...args);
const stamp = () => {
  const parsed: unknown = JSON.parse(fs.readFileSync(path.join(copy, 'kit.json'), 'utf8'));
  assert.ok(typeof parsed === 'object' && parsed !== null);
  const out: Record<string, unknown> = { ...parsed };
  return out;
};
const versionOf = () => stamp().v;
const edit = (line: string) => fs.appendFileSync(path.join(copy, code), `${line}\n`);

try {
  await c.check('the sum leaves out kit.json, flow.json and tweaks.json', () => {
    for (const data of ['kit.json', 'flow.json', 'tweaks.json']) {
      assert.ok(data in files, `the kit has ${data}`);
      assert.equal(kitSum({ ...files, [data]: `${files[data]} changed` }), sum, `changing ${data}`);
      const { [data]: _, ...without } = files;
      assert.equal(kitSum(without), sum, `leaving out ${data}`);
    }
  });

  await c.check('changing, adding or removing a code file changes the sum', () => {
    assert.notEqual(kitSum({ ...files, [code]: `${files[code]}// x\n` }), sum, 'a changed file');
    assert.notEqual(kitSum({ ...files, 'engine/new.ts': '' }), sum, 'an added file');
    const { [code]: _, ...without } = files;
    assert.notEqual(kitSum(without), sum, 'a removed file');
    const moved = Object.fromEntries(
      Object.entries(files).map(([f, text]) => [f === code ? 'engine/flow2.ts' : f, text]),
    );
    assert.notEqual(kitSum(moved), sum, 'a renamed file');
  });

  await c.check('the sum is the same with \\r\\n line ends and in any key order', () => {
    const crlf = Object.fromEntries(Object.entries(files).map(([f, text]) => [f, text.replace(/\n/g, '\r\n')]));
    assert.equal(kitSum(crlf), sum);
    assert.equal(kitSum(Object.fromEntries(Object.entries(files).reverse())), sum);
  });

  await c.check('readKit gives paths with / and skips dot files', () => {
    assert.ok(code in files, `readKit lists ${code}`);
    fs.writeFileSync(path.join(copy, 'engine', '.DS_Store'), 'x');
    assert.equal(kitSum(readKit(copy)), sum);
  });

  await c.check('a kit.json with no sum is given one at its version', () => {
    fs.writeFileSync(path.join(copy, 'kit.json'), '{ "v": 1 }\n');
    assert.notEqual(tool('--check').status, 0, '--check fails with no sum');
    assert.equal(tool().status, 0);
    assert.deepEqual(stamp(), { v: 1, sum });
    assert.equal(tool('--check').status, 0, '--check passes once stamped');
  });

  await c.check('--check fails on a stale sum and names the fix', () => {
    edit('// a change');
    const run = tool('--check');
    assert.equal(run.status, 1);
    assert.match(run.stderr, /run node tools\/kit-stamp\.ts/);
    assert.equal(versionOf(), 1, '--check writes nothing');
  });

  await c.check('with no git the tool says so and raises v for each change to the code, never for none', () => {
    const kept: [string, string][] = ['kit.json', code].map(f => [f, fs.readFileSync(path.join(copy, f), 'utf8')]);
    edit('// a third change');
    const run = tool();
    assert.equal(run.status, 0);
    assert.match(run.stdout, /no git base/i, 'says it fell back');
    assert.equal(versionOf(), 2);
    for (const [f, text] of kept) fs.writeFileSync(path.join(copy, f), text);
  });

  await c.check('the tool raises v once for each change to the code, never for none', () => {
    assert.equal(tool().status, 0);
    assert.equal(versionOf(), 2, 'after the first change');
    assert.equal(tool().status, 0);
    assert.equal(versionOf(), 2, 'run again with no change');
    assert.equal(tool('--check').status, 0, '--check passes once stamped');
    edit('// another change');
    assert.equal(tool().status, 0);
    assert.deepEqual(stamp(), { v: 3, sum: kitSum(readKit(copy)) });
    fs.writeFileSync(path.join(copy, 'flow.json'), '{}\n');
    assert.equal(tool().status, 0);
    assert.equal(versionOf(), 3, 'a change to flow.json alone');
  });

  await c.check('the tool keeps kit.json’s other keys and refuses a version below 1', () => {
    fs.writeFileSync(path.join(copy, 'kit.json'), JSON.stringify({ v: 3, sum: 'old', note: 'kept' }));
    assert.equal(tool().status, 0);
    assert.deepEqual(stamp(), { v: 4, sum: kitSum(readKit(copy)), note: 'kept' });
    fs.writeFileSync(path.join(copy, 'kit.json'), JSON.stringify({ v: 0, sum: 'old' }));
    assert.notEqual(tool().status, 0);
  });

  // main: c0 (v5), then c2 changes the kit (v6). feat/x: c1 off c0 changes it (v6), then c3 (v7). Parts branch off both.
  const repo = path.join(tmp, 'repo');
  const kit = path.join(repo, 'process');
  fs.cpSync(KIT, kit, { recursive: true });
  const git = (...a: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Kit', '-c', 'user.email=kit@example.com', '-c', 'commit.gpgsign=false', ...a],
      { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
  const kitJson = () => {
    const parsed: unknown = JSON.parse(fs.readFileSync(path.join(kit, 'kit.json'), 'utf8'));
    assert.ok(typeof parsed === 'object' && parsed !== null);
    const out: Record<string, unknown> = { ...parsed };
    return out;
  };
  const stampAs = (v: number) =>
    fs.writeFileSync(path.join(kit, 'kit.json'), `${JSON.stringify({ v, sum: kitSum(readKit(kit)) })}\n`);
  const change = (file: string, line: string) => fs.appendFileSync(path.join(kit, file), `${line}\n`);
  const commit = (message: string) => {
    git('add', '-A');
    git('commit', '-q', '--no-verify', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const stampIn = () => {
    const run = toolOn(kit);
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  };
  const vIn = () => kitJson().v;
  const part = 'views/Time.tsx';

  await c.check('in a git repo with no origin/main or origin/feat/* the tool says so and raises v as before', () => {
    assert.ok(fs.existsSync(path.join(kit, part)), `the kit has ${part}`);
    stampAs(5);
    git('init', '-q', '-b', 'main');
    commit('c0');
    change(part, '// no base');
    assert.match(stampIn(), /no git base/i);
    assert.equal(vIn(), 6);
  });

  const c0 = git('rev-parse', 'HEAD');
  git('checkout', '-q', '-f', '-b', 'feat');
  change('engine/flow.ts', '// part a');
  stampAs(6);
  const c1 = commit('c1');
  git('update-ref', 'refs/remotes/origin/feat/x', c1);
  git('checkout', '-q', 'main');
  change('engine/parse.ts', '// on main');
  stampAs(6);
  const c2 = commit('c2');
  git('update-ref', 'refs/remotes/origin/main', c2);
  assert.notEqual(c0, c2);

  await c.check('a branch off main raises v once over main, however often it is stamped', () => {
    git('checkout', '-q', '-f', '-b', 'p1', c2);
    change(part, '// p1 first');
    stampIn();
    assert.equal(vIn(), 7, 'the first stamp');
    commit('p1');
    change(part, '// p1 fix');
    stampIn();
    assert.equal(vIn(), 7, 'stamped again after a fix');
    assert.match(stampIn(), /version 7/);
    assert.equal(vIn(), 7, 'stamped again with no change');
    assert.equal(toolOn(kit, '--check').status, 0);
  });

  await c.check('a branch whose code goes back to its base’s returns to the base’s version and sum', () => {
    git('checkout', '-q', c2, '--', `process/${part}`);
    stampIn();
    assert.deepEqual(kitJson(), { v: 6, sum: kitSum(readKit(kit)) });
  });

  await c.check('a branch off a feature branch raises the feature branch’s version, not main’s', () => {
    git('checkout', '-q', '-f', '-b', 'p2', c1);
    change(part, '// p2 first');
    stampIn();
    assert.equal(vIn(), 7, 'the first stamp');
    commit('p2');
    change(part, '// p2 fix');
    const out = stampIn();
    assert.equal(vIn(), 7, 'stamped again after a fix');
    assert.match(out, /origin\/feat\/x/, 'names the base');
    git('commit', '-q', '-a', '--amend', '--no-edit', '--no-verify');
  });

  await c.check('a kit.json clash in a rebase is settled by taking either side and stamping', () => {
    git('checkout', '-q', '-f', 'feat');
    change('engine/parse.ts', '// part c');
    stampAs(7);
    const c3 = commit('c3');
    git('update-ref', 'refs/remotes/origin/feat/x', c3);
    git('checkout', '-q', '-f', 'p2');
    assert.throws(() => git('rebase', c3), 'kit.json clashes');
    assert.deepEqual(git('diff', '--name-only', '--diff-filter=U'), 'process/kit.json');
    git('checkout', '-q', '--theirs', '--', 'process/kit.json');
    stampIn();
    assert.deepEqual(kitJson(), { v: 8, sum: kitSum(readKit(kit)) });
    git('add', 'process/kit.json');
    git('-c', 'core.editor=true', 'rebase', '--continue');
    assert.match(stampIn(), /version 8/);
  });
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
c.done();
