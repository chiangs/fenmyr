// How npm is started: Node won't start npm.cmd on Windows without a shell, so there it starts Node with npm's own script,
// found beside npm.cmd. The choice is worked out for a made-up machine, so it runs anywhere, and then one real install runs
// through a stand-in npm in a folder with a space in its name, for a repo with a space in its path, to show the arguments
// arrive whole. Plain Node, no window.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PROTOTYPES } from '../src/shared/repos.ts';
import { checks } from './support/checks.ts';
import { standIn } from './support/standIn.ts';

const work = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-npm-start-')));
process.env.XDG_DATA_HOME = path.join(work, 'data');
const { install, npmStart } = await import('../src/host/packages.ts');

const FOLDER = 'C:\\Program Files\\nodejs';
const SCRIPT = `${FOLDER}\\node_modules\\npm\\bin\\npm-cli.js`;
const CANT_START = 'Fenmyr can’t start the npm on this computer. Install Node.js from nodejs.org, then try again.';
// a computer with these files and these programs
const machine = (files: string[], programs: Record<string, string> = {}) => ({
  exists: (file: string) => files.includes(file),
  which: (name: string) => programs[name] ?? null,
});
const nowhere = machine([]);

const c = checks();
try {
  await c.check('on Windows npm.cmd is started as Node running npm’s own script, and Node is the one beside it', () => {
    const ask = machine([SCRIPT, `${FOLDER}\\node.exe`], { node: 'D:\\other\\node.exe' });
    assert.deepStrictEqual(npmStart('win32', [`${FOLDER}\\npm.cmd`], ask), {
      file: `${FOLDER}\\node.exe`,
      lead: [SCRIPT],
    });
    assert.deepStrictEqual(
      npmStart('win32', [`${FOLDER}\\NPM.CMD`], ask).lead,
      [SCRIPT],
      'whatever the case of its ending',
    );
  });

  await c.check('with no node.exe beside it, the Node on the PATH is started', () => {
    const ask = machine([SCRIPT], { node: 'D:\\other\\node.exe' });
    assert.deepStrictEqual(npmStart('win32', [`${FOLDER}\\npm.cmd`], ask), {
      file: 'D:\\other\\node.exe',
      lead: [SCRIPT],
    });
  });

  await c.check('an npm.exe is started as it is', () => {
    assert.deepStrictEqual(npmStart('win32', ['C:\\tools\\npm.exe'], nowhere), {
      file: 'C:\\tools\\npm.exe',
      lead: [],
    });
  });

  await c.check('without npm’s script, or without any Node, it says Node.js is to be installed', () => {
    for (const ask of [machine([`${FOLDER}\\node.exe`]), machine([SCRIPT])])
      assert.throws(() => npmStart('win32', [`${FOLDER}\\npm.cmd`], ask), { message: CANT_START });
  });

  await c.check('an npm that can’t be started doesn’t hide a later one that can', () => {
    const ask = machine([SCRIPT, `${FOLDER}\\node.exe`]);
    assert.deepStrictEqual(npmStart('win32', ['C:\\shims\\npm.cmd', `${FOLDER}\\npm.cmd`], ask), {
      file: `${FOLDER}\\node.exe`,
      lead: [SCRIPT],
    });
  });

  await c.check('on Linux and a Mac npm is started as it is, and nothing is looked for', () => {
    const never = {
      exists: () => assert.fail('nothing should be looked for'),
      which: () => assert.fail('nothing should be looked for'),
    };
    for (const platform of ['linux', 'darwin'] as const)
      assert.deepStrictEqual(npmStart(platform, ['/usr/bin/npm'], never), { file: '/usr/bin/npm', lead: [] });
  });

  await c.check(
    'an install through a stand-in npm in a folder with a space hands over every argument whole',
    async () => {
      const tools = path.join(work, 'npm tools'),
        repo = path.join(work, 'the repo'),
        said = path.join(work, 'said.json');
      const script = `require('node:fs').writeFileSync(${JSON.stringify(said)}, JSON.stringify(process.argv.slice(2)));\n`;
      if (process.platform === 'win32') {
        // what Windows has: an npm.cmd that Node can't start, with npm's script under it
        const cli = path.join(tools, 'node_modules', 'npm', 'bin');
        fs.mkdirSync(cli, { recursive: true });
        fs.writeFileSync(path.join(tools, 'npm.cmd'), '');
        fs.writeFileSync(path.join(cli, 'npm-cli.js'), script);
      } else standIn(tools, 'npm', 'node', script);
      fs.mkdirSync(repo);
      execFileSync('git', ['init', '-q', '-b', 'main', repo]);
      process.env.PATH = [tools, path.dirname(process.execPath), process.env.PATH].join(path.delimiter);

      assert.deepStrictEqual(await install(repo, ['left-pad', '@scope/pkg']), ['left-pad', '@scope/pkg']);
      const args: unknown = JSON.parse(fs.readFileSync(said, 'utf8'));
      assert.deepStrictEqual(args, [
        'install',
        '--prefix',
        path.join(repo, PROTOTYPES),
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--save',
        'left-pad',
        '@scope/pkg',
      ]);
    },
  );
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
c.done();
console.log('NPM START OK');
