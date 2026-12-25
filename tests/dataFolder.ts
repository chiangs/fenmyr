// Where Fenmyr keeps its files, and the folder Myra's files wait in, on each system and with no window: Windows is given
// as a platform, an environment and a home, so this reads its paths on any computer.
import assert from 'node:assert';
import os from 'node:os';
import path from 'node:path';
import { ASK_ROOT, askFolder } from '../src/host/askFiles.ts';
import P, { dataFolder } from '../src/host/paths.ts';
import { checks } from './support/checks.ts';

const HOME = 'C:\\Users\\Ada';
const c = checks();

await c.check('on Windows the data folder is in LOCALAPPDATA, or where that is in the home folder', () => {
  const local = 'D:\\Profiles\\Ada\\AppData\\Local';
  assert.strictEqual(dataFolder('win32', { LOCALAPPDATA: local }, HOME), `${local}\\Fenmyr`);
  assert.strictEqual(dataFolder('win32', { LOCALAPPDATA: '' }, HOME), 'C:\\Users\\Ada\\AppData\\Local\\Fenmyr');
  assert.strictEqual(dataFolder('win32', {}, HOME), 'C:\\Users\\Ada\\AppData\\Local\\Fenmyr');
});

await c.check('on Linux and a Mac it is where it has always been', () => {
  for (const platform of ['linux', 'darwin'] as const) {
    assert.strictEqual(dataFolder(platform, {}, '/home/ada'), '/home/ada/.local/share/fenmyr', platform);
    assert.strictEqual(dataFolder(platform, { XDG_DATA_HOME: '' }, '/home/ada'), '/home/ada/.local/share/fenmyr');
    assert.strictEqual(dataFolder(platform, { LOCALAPPDATA: '/x' }, '/home/ada'), '/home/ada/.local/share/fenmyr');
  }
});

await c.check('XDG_DATA_HOME comes first on every system', () => {
  assert.strictEqual(dataFolder('linux', { XDG_DATA_HOME: '/data' }, '/home/ada'), '/data/fenmyr');
  assert.strictEqual(dataFolder('darwin', { XDG_DATA_HOME: '/data' }, '/Users/ada'), '/data/fenmyr');
  const both = { XDG_DATA_HOME: 'D:\\data', LOCALAPPDATA: 'C:\\Users\\Ada\\AppData\\Local' };
  assert.strictEqual(dataFolder('win32', both, HOME), 'D:\\data\\fenmyr');
});

await c.check('the app uses the folder of the system it runs on', () => {
  assert.strictEqual(P.support, dataFolder(process.platform, process.env, os.homedir()));
  assert.strictEqual(P.boardsDir, path.join(P.support, 'boards'));
});

await c.check('Myra’s files wait in a folder named by the uid, or by the user name where every uid is -1', () => {
  assert.strictEqual(askFolder({ uid: 1000, username: 'ada' }), 'fenmyr-ask-1000');
  assert.strictEqual(askFolder({ uid: 0, username: 'root' }), 'fenmyr-ask-0');
  assert.strictEqual(askFolder({ uid: -1, username: 'Ada_L-2' }), 'fenmyr-ask-Ada_L-2');
  assert.strictEqual(ASK_ROOT, path.join(os.tmpdir(), askFolder(os.userInfo())));
});

await c.check('a user name with anything else in it is made safe, and no two names share a folder', () => {
  const names = [
    'Ada L',
    'Ada.L',
    'Ada_L',
    'Ada-L',
    'AdaL',
    'Ada.0020L',
    'Zoë',
    'Zoe',
    '王芳',
    '李娜',
    '..\\up',
    '../up',
  ];
  const folders = names.map(username => askFolder({ uid: -1, username }));
  for (const f of folders) assert.match(f, /^fenmyr-ask-[A-Za-z0-9_.-]*[A-Za-z0-9_-]$/);
  for (const f of folders) assert(!f.includes('..'), f);
  assert.strictEqual(new Set(folders).size, names.length, folders.join(' '));
});

c.done();
console.log('DATA FOLDER OK');
