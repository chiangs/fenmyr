// Opens Fenmyr on Windows the way a person would have it and says what works, for .github/workflows/windows.yml.
//   node tools/windows-check.ts clone               this checkout, on the Electron in node_modules
//   node tools/windows-check.ts <path to an exe>    a packaged app
// What must work (the page loads, a board is made, saved and read back from the disk, the page is told which system it is
// on, and the computer's fonts are listed) fails the run. What else the host finds on the computer is printed, for a
// person to read.
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright';
import { ownFolders, ROOT, TEST_RUN } from '../tests/support/launch.ts';
import { noOllama } from '../tests/support/noOllama.ts';
import { NO_REAL_CLAUDE } from '../tests/support/noRealClaude.ts';

const what = process.argv[2];
if (!what) throw new Error('Name what to open: clone, or the path of a packaged app.');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-win-')),
  tmp = path.join(data, 'tmp');
fs.mkdirSync(tmp);
const definedEnv = Object.fromEntries(
  Object.entries(process.env).flatMap(([k, v]) => (v === undefined ? [] : [[k, v]])),
);
noOllama(data);
const app = await _electron.launch({
  ...(what === 'clone' ? { args: [ROOT, TEST_RUN] } : { executablePath: path.resolve(what), args: [TEST_RUN] }),
  env: { ...definedEnv, ...ownFolders(data, tmp), ...NO_REAL_CLAUDE },
});
const page = await app.firstWindow();
const errors: string[] = [];
page.on('pageerror', e => errors.push(e.message));
await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));

const loaded = await page.evaluate(async () => {
  const note = { id: 'c1', type: 'note' as const, x: 0, y: 0, w: 220, h: 140, body: 'hi' };
  await Fenmyr.save({ id: 'win1', name: 'Windows', color: 'mint', cards: [note] });
  // twice, so the second save replaces a file that is there
  await Fenmyr.save({ id: 'win1', name: 'Windows again', color: 'mint', cards: [note] });
  return (await Fenmyr.load('win1'))?.name;
});
assert.strictEqual(loaded, 'Windows again', 'a board saved twice reads back');
const file = path.join(data, 'fenmyr', 'boards', 'win1.json');
assert.match(fs.readFileSync(file, 'utf8'), /Windows again/, `and is in ${file}`);

const found = await page.evaluate(async () => {
  const says = async (ask: () => Promise<unknown>) => {
    try {
      return await ask();
    } catch (e) {
      return `failed: ${e instanceof Error ? e.message : String(e)}`;
    }
  };
  return {
    platform: Fenmyr.platform,
    page: document.documentElement.className,
    build: await says(() => Fenmyr.appBuild()),
    fonts: await says(async () => (await Fenmyr.fonts()).length),
    connections: await says(() => Fenmyr.connections()),
    packageManager: await says(() => Fenmyr.packageManager()),
    git: await says(() => Fenmyr.gitSetup()),
    speech: await says(() => Fenmyr.speechStatus()),
  };
});
console.log(JSON.stringify(found, null, 2));
// the host's log has how long each ask took; the page's first is the one that asks the system
const logs = path.join(data, 'fenmyr', 'logs');
for (const name of fs.readdirSync(logs))
  for (const line of fs.readFileSync(path.join(logs, name), 'utf8').split('\n'))
    if (line.includes('"fonts"')) console.log(line);
await app.close();
fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
assert.deepStrictEqual(errors, [], 'the page raised no error');
const system = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux';
assert.strictEqual(found.platform, system, 'the page is told which system it is on');
assert.ok(found.page.split(' ').includes(system), `and has it as a class, for its CSS: "${found.page}"`);
if (system === 'windows')
  assert.ok(!found.page.split(' ').includes('no-win-buttons'), 'a new install has buttons to close the window with');
// the app lists its own two whatever the system answers
assert.ok(Number(found.fonts) > 2, `the computer's fonts are listed, not only Fenmyr's own two: ${found.fonts}`);
console.log(`${what}: opened, saved and read back a board, and closed`);
