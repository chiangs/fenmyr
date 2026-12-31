// Where Claude Code is looked for on each platform, with no window: the computer is described to the search, so Windows is
// tested anywhere. Only claude.exe is started there and no shell is asked. When npm's claude.cmd is all there is, Myra says
// to install the native one, and otherwise the failure is the caller's own. On Windows itself, Myra's calls are made too.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { type Computer, findClaude, onlyNpmClaude } from '../src/host/claudePath.ts';

const HOME = 'C:\\Users\\Ada',
  LOCAL = `${HOME}\\AppData\\Local`,
  ROAMING = `${HOME}\\AppData\\Roaming`;
// a computer that has these files and no others
const windows = (...files: string[]): Computer => ({
  platform: 'win32',
  home: HOME,
  env: { LOCALAPPDATA: LOCAL, APPDATA: ROAMING, PATH: 'C:\\Tools;;bin;D:\\More tools\\' },
  isExe: f => files.includes(f),
});
let asked = 0;
const shell = async () => {
  asked++;
  return '/from/the/shell/claude';
};

// each place has it alone, and with every place after it, where the first wins
const places = [
  `${HOME}\\.local\\bin\\claude.exe`,
  `${HOME}\\.claude\\local\\claude.exe`,
  `${LOCAL}\\Microsoft\\WinGet\\Links\\claude.exe`,
  'C:\\Tools\\claude.exe',
  'D:\\More tools\\claude.exe',
];
for (const [i, place] of places.entries()) {
  assert.strictEqual(await findClaude(windows(place), shell), place, `${place} is found`);
  assert.strictEqual(await findClaude(windows(...places.slice(i)), shell), place, `${place} comes before the rest`);
}
const cmds = [`${ROAMING}\\npm\\claude.cmd`, 'C:\\Tools\\claude.cmd'];
for (const wrong of ['claude.exe', 'bin\\claude.exe', 'C:\\Tools\\claude', ...cmds])
  assert.strictEqual(await findClaude(windows(wrong), shell), null, `${wrong} is never started`);
assert.strictEqual(asked, 0, 'no shell is asked on Windows');

for (const cmd of cmds) {
  const why = onlyNpmClaude(windows(cmd));
  assert.strictEqual(why?.code, 'no-claude', `${cmd} alone is a missing Claude Code`);
  assert.strictEqual(
    why.message,
    'I found Claude Code installed with npm, which I can’t start on Windows. Install the native one: in PowerShell, run irm https://claude.ai/install.ps1 | iex, then try again.',
  );
}
assert.strictEqual(onlyNpmClaude(windows()), null, 'with nothing there the caller says its own words');

for (const platform of ['linux', 'darwin'] as const) {
  const unix = (...files: string[]): Computer => ({
    platform,
    home: '/home/ada',
    env: { PATH: '/on/path' },
    isExe: f => files.includes(f),
  });
  assert.strictEqual(
    await findClaude(unix('/home/ada/.local/bin/claude', '/usr/bin/claude'), shell),
    '/home/ada/.local/bin/claude',
    `${platform} looks in the home folder first`,
  );
  assert.strictEqual(await findClaude(unix('/opt/homebrew/bin/claude'), shell), '/opt/homebrew/bin/claude');
  assert.strictEqual(await findClaude(unix(), shell), '/from/the/shell/claude', `then ${platform} asks the shell`);
  assert.strictEqual(onlyNpmClaude(unix('/on/path/claude.cmd')), null, `a claude.cmd means nothing on ${platform}`);
}
assert.strictEqual(asked, 2, 'the shell is asked once on each, when no place has it');

// the calls themselves, on a Windows with npm's claude.cmd alone
if (process.platform === 'win32') {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-npm-claude-'));
  fs.writeFileSync(path.join(work, 'claude.cmd'), '@exit /b 0\r\n');
  process.env.PATH = work;
  const { rewrite } = await import('../src/host/claude.ts'),
    { claudeCode } = await import('../src/host/claudeCode.ts');
  const said = { code: 'no-claude', message: /^I found Claude Code installed with npm/ };
  await assert.rejects(rewrite({ text: 'Hi' }), said, 'Myra says what to install');
  const job = { cwd: work, prompt: 'Build it', readable: [], model: undefined, access: 'read' as const };
  await assert.rejects(
    claudeCode(job, () => {}),
    said,
    'and so does a code run',
  );
  fs.rmSync(work, { recursive: true, force: true });
}
console.log('CLAUDE PLACES OK');
