// The groups of the segmented control that live in dialogs, the colour picker and a doc's menus: in each, the pill is the
// chosen button's box before and after a click, and the choice reaches its owner. The vault, new-prototype and template
// dialogs, the picker's format opened from a prototype's colour control, a doc's line spacing and its paper.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { chosenIn, pillsIn } from './support/segPills.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fenmyr-segdialogs-')));
const repo = path.join(work, 'acme');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);

// a doc to open the menus of, and a note, which a template can keep
const docs = board('db', {
  v: BOARD_FORMAT,
  name: 'Docs',
  cards: [
    card('d1', 'doc', { x: 120, y: 120, w: 240, h: 52, title: 'Plan', body: 'Words' }),
    card('n1', 'note', { x: 120, y: 300, w: 240, h: 120, text: 'A note' }),
  ],
  wires: [],
  tray: [],
  // clear of the side panel, so the doc can be double-clicked
  view: { x: 600, y: 0, z: 1 },
});
const l = await launch({ settings: { motion: true }, boards: [docs], claude: true });
const { page } = l;

try {
  // a prototype in a prototyping folder, with a colour among its controls
  const dir = await page.evaluate(async repo => {
    await window.Fenmyr.saveFolders({
      projects: [{ id: 'p1', name: 'Acme', open: true, repo: { path: repo } }],
      folders: [{ id: 'pf', name: 'Prototypes', project: 'p1', kind: 'prototyping', open: true }],
      order: {},
    });
    const proto = await window.Fenmyr.protoCreate({ root: repo, name: 'Counter', stack: 'react' });
    await window.Fenmyr.save({
      id: 'rb',
      name: 'Counter',
      folder: 'pf',
      kind: 'prototype',
      proto,
      cards: [],
      wires: [],
      tray: [],
    });
    return proto.dir;
  }, repo);
  fs.writeFileSync(
    path.join(repo, dir, 'src/tweaks.json'),
    JSON.stringify({ accent: { kind: 'colour', label: 'Accent', value: '#6d6af0' } }),
  );
  await page.evaluate(async () => {
    await window.__fenmyr.refreshBoards();
    await window.__fenmyr.openBoard('rb');
  });
  await still(page);

  // the colour picker's format, opened from the prototype's colour control
  await page.click('.pv-knobs .kb-colour[data-colour="accent"]');
  await page.waitForSelector('#cpFmt button.on');
  await pillsIn(page, '#cpFmt', 'the picker opens in a format');
  assert.strictEqual(await chosenIn(page, '#cpFmt'), 'hsl', 'the colour picker opens in HSL');
  await page.click('#cpFmt [data-v="rgb"]');
  assert.strictEqual(await chosenIn(page, '#cpFmt'), 'rgb', 'RGB is chosen after a click');
  await pillsIn(page, '#cpFmt', 'the picker after a click on RGB');
  await page.click('#cpDone');

  // the vault dialog, for a board in a project, which can follow it or decide for itself
  await page.evaluate(() => {
    void window.__fenmyr.editVaultAccess('board', { id: 'rb' });
  });
  await page.waitForSelector('#vaFollow button.on');
  await pillsIn(page, '.vdlg', 'the vault dialog');
  assert.strictEqual(await chosenIn(page, '#vaFollow'), '1', 'a board follows its project until it is told not to');
  await page.click('#vaFollow [data-v="0"]');
  assert.strictEqual(await chosenIn(page, '#vaFollow'), '0', 'and then decides for itself');
  await pillsIn(page, '.vdlg', 'the vault dialog after the click');
  await page.click('#vaNo');

  // the new-prototype dialog, in a prototyping folder
  await page.evaluate(() => {
    void window.__fenmyr.addBoardHere('Checkout');
  });
  await page.waitForSelector('#npStack button.on');
  await pillsIn(page, '.tdlg', 'the new prototype dialog');
  assert.strictEqual(await chosenIn(page, '#npStack'), 'react', 'a prototype starts as React');
  await page.click('#npStack [data-v="html"]');
  assert.strictEqual(await chosenIn(page, '#npStack'), 'html', 'and Plain HTML is one click away');
  await pillsIn(page, '.tdlg', 'the new prototype dialog after the click');
  await page.click('#npNo');

  // the template dialog, on a board with something to keep, and a doc's menus
  await page.evaluate(async () => {
    await window.__fenmyr.openBoard('db');
    void window.__fenmyr.saveWithDialog(null);
  });
  await page.waitForSelector('#tdMode button.on');
  await pillsIn(page, '.tdlg', 'the template dialog');
  assert.strictEqual(await chosenIn(page, '#tdMode'), 'new', 'a whole board is saved to open as a new board');
  await page.click('#tdMode [data-v="add"]');
  assert.strictEqual(await chosenIn(page, '#tdMode'), 'add', 'and can be saved to add to a board');
  await pillsIn(page, '.tdlg', 'the template dialog after the click');
  await page.click('#tdNo');

  await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1440, 900));
  await still(page);
  await page.locator('.card.doc').first().dblclick();
  await page.waitForSelector('.dv-prose');
  await page.click('#dvTools [data-pop="more"]');
  await page.waitForSelector('#dvPop .seg[data-dp="lh"]');
  await pillsIn(page, '#dvPop', 'the doc’s ··· menu');
  assert.strictEqual(
    await chosenIn(page, '#dvPop .seg[data-dp="lh"]'),
    undefined,
    'no line spacing is chosen until one is',
  );
  await page.click('#dvPop .seg[data-dp="lh"] [data-v="2"]');
  await page.click('#dvTools [data-pop="more"]');
  await page.waitForSelector('#dvPop .seg[data-dp="lh"]');
  assert.strictEqual(
    await chosenIn(page, '#dvPop .seg[data-dp="lh"]'),
    '2',
    'Double stays chosen when the menu is opened again',
  );
  await pillsIn(page, '#dvPop', 'the doc’s ··· menu with Double chosen');
  await page.click('#dvExport');
  await page.waitForSelector('#dvPop .seg[data-dp="paper"]');
  assert.strictEqual(await chosenIn(page, '#dvPop'), 'letter', 'paper starts as Letter');
  await page.click('#dvPop [data-v="a4"]');
  assert.strictEqual(await chosenIn(page, '#dvPop'), 'a4', 'and A4 is chosen after a click, with the menu still open');
  await pillsIn(page, '#dvPop', 'the doc’s Download menu after a click');
  assert.strictEqual(
    await page.evaluate(() => localStorage.getItem('fenmyr:paper')),
    'a4',
    'which is the paper downloads use',
  );
  assert.strictEqual(l.errors.length, 0, `no page errors: ${l.errors.join('; ')}`);
} finally {
  await l.close();
  fs.rmSync(work, { recursive: true, force: true });
}
