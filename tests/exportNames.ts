// The name a save dialog starts on, for a picture, a PDF, a Word file and a zip: one Windows can write, on every system.
// It runs with no window, so `electron` is a stand-in whose save dialog keeps what it was asked and is then closed.
import assert from 'node:assert';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { suggestedName } from '../src/host/suggestedName.ts';
import { appBuildOf } from '../src/shared/buildStamp.ts';
import { makeManifest } from '../src/shared/fenmyrZip.ts';
import { checks } from './support/checks.ts';

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-names-'));
process.on('exit', () => fs.rmSync(work, { recursive: true, force: true }));
// the host keeps its files under XDG_DATA_HOME, read when its modules load
process.env.XDG_DATA_HOME = work;
const STAND_IN = `
  export const app = { getAppPath: () => '/app' };
  export const dialog = {
    showSaveDialog: async (_win, o) => { globalThis.askedFor = o.defaultPath; return { canceled: true, filePath: '' }; },
  };
  export class BrowserWindow {
    webContents = { debugger: { isAttached: () => true, sendCommand: async () => ({ data: 'aGk=' }), detach() {} } };
  }`;
registerHooks({
  resolve: (name, context, next) =>
    name === 'electron'
      ? { url: `data:text/javascript,${encodeURIComponent(STAND_IN)}`, shortCircuit: true }
      : next(name, context),
});
const { BrowserWindow } = await import('electron');
const { docPDF, exportRect, saveFile } = await import('../src/host/output.ts');
const { zipExport } = await import('../src/host/fenmyrZip.ts');

const c = checks();

await c.check('a character Windows refuses, or a control character, becomes a dash', () => {
  assert.strictEqual(suggestedName('a\\b/c:d*e?f"g<h>i|j', 'x'), 'a-b-c-d-e-f-g-h-i-j');
  assert.strictEqual(suggestedName('one\ntwo\tthree\0four\x7f', 'x'), 'one-two-three-four-');
  assert.strictEqual(suggestedName('Zoë’s plan, v2.1 (王芳) & more', 'x'), 'Zoë’s plan, v2.1 (王芳) & more');
});

await c.check('dots and spaces at the end go, and a name with nothing left is the fallback', () => {
  assert.strictEqual(suggestedName('Plans for J. ', 'x'), 'Plans for J');
  assert.strictEqual(suggestedName('Soon. . .', 'x'), 'Soon');
  for (const none of ['', ' ', '...', ' . ', '???', '/', undefined, 7])
    assert.strictEqual(suggestedName(none, 'Document'), 'Document', JSON.stringify(none));
});

await c.check('a name Windows keeps for a device is made another', () => {
  const kept = ['CON', 'prn', 'Aux', 'nul', 'COM1', 'com9', 'LPT1', 'lpt9', 'COM²'];
  for (const name of kept) assert.strictEqual(suggestedName(name, 'x'), `${name}_`);
  assert.strictEqual(suggestedName('con.v2', 'x'), 'con_.v2');
  assert.strictEqual(suggestedName('NUL .old', 'x'), 'NUL_ .old');
  assert.strictEqual(suggestedName('Aux. ', 'x'), 'Aux_', 'also once the dot at its end is cut');
  for (const fine of ['Console', 'COM0', 'COM10', 'My con', 'nullable', 'LPT'])
    assert.strictEqual(suggestedName(fine, 'x'), fine);
});

const win = new BrowserWindow();
const rect = { x: 0, y: 0, w: 10, h: 10, scale: 1 };
// not from support/zipKit.ts, which names Playwright: tools/windows-tests.ts would then take this for a test with a window
const where = { install: 'checkout', platform: 'win32', arch: 'x64', electron: '45.7.0', chrome: '156.0.1' } as const;
const manifest = makeManifest(
  { kind: 'board', id: 'one' },
  { boards: ['one'], media: [], left: { videos: 0, chats: false, vaultText: 0, missingCanvases: 0 } },
  appBuildOf('1.1.0', { commit: 'a'.repeat(40), changes: false, builtAt: '2026-12-25T10:00:00Z' }, where),
);
const zip = async (name: string) => {
  let asked = '';
  await zipExport(
    async file => {
      asked = file;
      return '';
    },
    { name, manifest, boards: [{ id: 'one', name: 'one', cards: [], tray: [] }] },
  );
  return asked;
};
const inDialog = async (run: Promise<string>) => {
  assert.strictEqual(await run, '', 'the dialog was closed');
  return path.relative(os.homedir(), String(Reflect.get(globalThis, 'askedFor')));
};
const ways = [
  { what: 'a picture', end: '.png', none: 'Fenmyr', ask: (name: string) => exportRect(win, { ...rect, name }) },
  { what: 'a PDF', end: '.pdf', none: 'Fenmyr', ask: (name: string) => exportRect(win, { ...rect, name, pdf: true }) },
  { what: 'a Word file', end: '.docx', none: 'Document', ask: (name: string) => saveFile(win, { name, data: 'aGk=' }) },
  { what: 'a doc’s PDF', end: '.pdf', none: 'Document', ask: (name: string) => docPDF(win, { name, html: '' }) },
];
for (const { what, end, none, ask } of ways)
  await c.check(`the dialog for ${what} starts on such a name`, async () => {
    assert.strictEqual(await inDialog(ask('Q3: a\\b?')), `Q3- a-b-${end}`);
    assert.strictEqual(await inDialog(ask('con')), `con_${end}`);
    assert.strictEqual(await inDialog(ask('...')), `${none}${end}`);
  });

await c.check('the dialog for a zip starts on such a name', async () => {
  assert.strictEqual(await zip('Q3: a\\b?'), 'Q3- a-b-.fenmyr.zip');
  assert.strictEqual(await zip('con'), 'con_.fenmyr.zip');
  assert.strictEqual(await zip('...'), 'Fenmyr.fenmyr.zip');
});

c.done();
console.log('EXPORT NAMES OK');
