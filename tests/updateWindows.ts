// How Update now starts the installer on Windows, and the command it names there, with no window: Windows PowerShell by
// its full path, each option an argument of its own, in the clone and not detached. Linux and a Mac keep install.sh.
import assert from 'node:assert';
import { windowsInstaller } from '../src/host/updateWindows.ts';
import { appBuildOf, detailsText, readStamp, updateCommand } from '../src/shared/buildStamp.ts';

const clone = 'D:\\Ada Smith\\my clone [1]';
const script = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `${clone}\\install.ps1`];

assert.deepStrictEqual(
  windowsInstaller(clone, null, { SystemRoot: 'E:\\Win' }),
  {
    program: 'E:\\Win\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    args: [...script, '-Update'],
    // PowerShell that is detached does nothing, and one started in the app's folder keeps it from being replaced
    options: { cwd: clone, windowsHide: true },
  },
  'Every change gets the newest commit',
);
assert.deepStrictEqual(
  windowsInstaller(clone, 'v1.2.0-beta.1', { SystemRoot: 'E:\\Win' }).args,
  [...script, '-To', 'v1.2.0-beta.1'],
  'Stable and Beta move to a release, whose name is an argument of its own',
);
assert.strictEqual(
  windowsInstaller(clone, null, {}).program,
  'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  'with no SystemRoot it is where Windows usually is',
);

assert.strictEqual(updateCommand(true), '.\\install.cmd -Update', 'the command a person types on Windows');
assert.strictEqual(updateCommand(false), './install.sh --update', 'and on Linux and a Mac');
const installed = (platform: string) =>
  detailsText(
    appBuildOf('1.1.0', readStamp(null), { install: 'clone', platform, arch: 'x64', electron: null, chrome: null }),
  ).split('\n')[1];
assert.strictEqual(installed('win32'), 'Installed from a clone (install.cmd)', 'Copy details names install.cmd');
for (const platform of ['linux', 'darwin'])
  assert.strictEqual(installed(platform), 'Installed from a clone (install.sh)', `and install.sh on ${platform}`);
console.log('UPDATE WINDOWS OK');
