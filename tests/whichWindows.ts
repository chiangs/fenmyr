// How the host finds, starts and stops programs on Windows, worked out for a made-up machine so it runs anywhere, and that
// Linux and a Mac are answered as before. The last part looks for a real file on whichever system this is.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { candidates, type Machine, programDirs, programEnv, startOptions, taskkill } from '../src/host/programs.ts';

const windows = (env: NodeJS.ProcessEnv): Machine => ({ platform: 'win32', env, home: 'C:\\Users\\Ada' });
const BIN = 'C:\\bin';

// a name is tried only with an ending Windows can start, folder by folder
assert.deepStrictEqual(
  candidates('npm', [BIN, 'D:\\more'], windows({})),
  [
    ...['C:\\bin\\npm.com', 'C:\\bin\\npm.exe', 'C:\\bin\\npm.bat', 'C:\\bin\\npm.cmd'],
    ...['D:\\more\\npm.com', 'D:\\more\\npm.exe', 'D:\\more\\npm.bat', 'D:\\more\\npm.cmd'],
  ],
  'on Windows a program is looked for with each usual ending and never without one',
);
assert.deepStrictEqual(
  candidates('gh', [BIN], windows({ PathExt: '.EXE;.PS1;' })),
  ['C:\\bin\\gh.exe', 'C:\\bin\\gh.ps1'],
  'the endings are the ones PATHEXT gives',
);
assert.deepStrictEqual(
  candidates('Claude.EXE', [BIN], windows({})),
  ['C:\\bin\\Claude.EXE'],
  'a name that has an ending is tried as it is',
);
assert.deepStrictEqual(
  candidates('whisper.cpp', [BIN], windows({ PATHEXT: '.EXE' })),
  ['C:\\bin\\whisper.cpp.exe'],
  'a dot in a name is not an ending',
);

// the folders
const env = {
  Path: 'C:\\Windows\\System32;D:\\tools;',
  LOCALAPPDATA: 'C:\\Users\\Ada\\AppData\\Local',
  ProgramFiles: 'C:\\Program Files',
  LANG: 'en',
};
const dirs = [
  'C:\\Windows\\System32',
  'D:\\tools',
  'C:\\Users\\Ada\\.local\\bin',
  'C:\\Users\\Ada\\AppData\\Local\\Programs\\Fenmyr-node',
  'C:\\Users\\Ada\\AppData\\Local\\Programs\\Git\\cmd',
  'C:\\Program Files\\Git\\cmd',
  'C:\\Program Files\\nodejs',
  'C:\\Program Files\\GitHub CLI',
  'C:\\Users\\Ada\\AppData\\Local\\Microsoft\\WinGet\\Links',
  'C:\\Users\\Ada\\scoop\\shims',
];
assert.deepStrictEqual(programDirs(windows(env)), dirs, "Windows' folders are PATH, then its usual install spots");
assert.deepStrictEqual(
  programDirs(windows({ PATH: 'D:\\tools' })),
  ['D:\\tools', 'C:\\Users\\Ada\\.local\\bin', 'C:\\Users\\Ada\\scoop\\shims'],
  'a folder whose variable is missing is left out, and Scoop’s is in the home folder',
);

// one PATH, whatever Windows called it
const { PATH, ...rest } = programEnv(windows(env));
assert.strictEqual(PATH, dirs.join(';'), 'a program gets every folder on its PATH');
assert.deepStrictEqual(
  rest,
  { LOCALAPPDATA: env.LOCALAPPDATA, ProgramFiles: env.ProgramFiles, LANG: 'en' },
  'a program gets one PATH, not a Path beside it, and the rest as it was',
);

// Linux and a Mac
for (const platform of ['linux', 'darwin'] as const) {
  const here: Machine = { platform, env: { PATH: '/a::/b', Path: '/odd' }, home: '/home/ada' };
  assert.deepStrictEqual(
    candidates('npm', ['/a', '/b'], here),
    ['/a/npm', '/b/npm'],
    `${platform} tries the plain name`,
  );
  const usual = ['/a', '/b', '/home/ada/.local/bin', '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
  assert.deepStrictEqual(programDirs(here), usual, `${platform} looks where it did`);
  assert.deepStrictEqual(programEnv(here), { PATH: usual.join(':'), Path: '/odd' }, `${platform} gets the same PATH`);
  assert.deepStrictEqual(startOptions(platform), { detached: true }, `${platform} starts a program in its own group`);
}

// starting and stopping
assert.deepStrictEqual(startOptions('win32'), { windowsHide: true }, 'Windows starts a program hidden, not detached');
assert.deepStrictEqual(
  taskkill([12, 34], { SYSTEMROOT: 'D:\\Windows' }),
  { file: 'D:\\Windows\\System32\\taskkill.exe', args: ['/PID', '12', '/PID', '34', '/T', '/F'] },
  'Windows ends programs with what they started',
);

// npm's folder as it is, on this system
process.env.XDG_DATA_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-which-'));
const { which } = await import('../src/host/util.ts');
const npm = path.join(process.env.XDG_DATA_HOME, 'npm');
for (const f of [npm, `${npm}.cmd`]) fs.writeFileSync(f, '', { mode: 0o755 });
const startable = process.platform === 'win32' ? `${npm}.cmd` : npm;
assert.strictEqual(which('npm', [path.dirname(npm)]), startable, 'which finds the npm this system can start');
assert.strictEqual(which('nope', [path.dirname(npm)]), null, 'a program that is not there is null');
fs.rmSync(process.env.XDG_DATA_HOME, { recursive: true, force: true });

console.log('whichWindows ok');
