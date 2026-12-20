// A Canvas card that was deleted can be put back without Undo: the canvas's row menu offers it while its parent has no
// card for it (on the board or in Unsorted), and dropping the canvas on its own parent does the same. The card is new,
// and on the open board it is one Undo step.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const note = (id: string) => card(id, 'note', { x: 0, y: 0, w: 220, h: 140, r: 0, name: '', body: 'a note' });
const canvasTo = (id: string, to: string) => card(id, 'canvas', { x: 300, y: 0, w: 260, h: 180, r: 0, board: to });
const nested = (id: string, parent: string, name: string) => board(id, { v: BOARD_FORMAT, name, parent });
const parentOf = (id: string, name: string, more: Record<string, unknown> = {}) =>
  board(id, { v: BOARD_FORMAT, name, cards: [note(`${id}-note`)], ...more });

const l = await launch({
  boards: [
    // the whole way through the page: a canvas card with no board yet, opened, left and deleted
    parentOf('plans', 'Plans', {
      cards: [note('plans-note'), card('cv', 'canvas', { x: 300, y: 0, w: 260, h: 180, r: 0, title: 'Roadmap' })],
    }),
    // a card for it on the board, a card for it in Unsorted, and no parent at all
    parentOf('tidy', 'Tidy', { cards: [note('tidy-note'), canvasTo('tidy-cv', 'tk')] }),
    nested('tk', 'tidy', 'Has a card'),
    parentOf('trayed', 'Trayed', { tray: [canvasTo('trayed-cv', 'yk')] }),
    nested('yk', 'trayed', 'In Unsorted'),
    board('solo', { v: BOARD_FORMAT, name: 'On its own', cards: [note('solo-note')] }),
    // canvases whose cards are gone: one for the menu on a closed parent, one for Undo, one for each drop
    parentOf('shut', 'Shut'),
    nested('sk', 'shut', 'Shut kid'),
    parentOf('undo', 'Undo'),
    nested('uk', 'undo', 'Undo kid'),
    parentOf('dropA', 'Drop A'),
    nested('da', 'dropA', 'Drop A kid'),
    parentOf('dropB', 'Drop B', { cards: [note('dropB-note'), canvasTo('dropB-cv', 'db')] }),
    nested('db', 'dropB', 'Drop B kid'),
    parentOf('dropC', 'Drop C'),
    nested('dc', 'dropC', 'Drop C kid'),
    parentOf('race', 'Race'),
    nested('rk', 'race', 'Race kid'),
    // a board with a canvas card to duplicate once the card is back
    parentOf('copy', 'Copy'),
    nested('ck', 'copy', 'Copy kid'),
  ],
  open: 'plans',
});
const { page } = l;

const fileOf = (id: string) => JSON.parse(fs.readFileSync(path.join(l.data, 'fenmyr', 'boards', `${id}.json`), 'utf8'));
type Stored = { id: string; name: string; cards: { id: string; type: string; board?: string; title?: string }[] };
const canvasesIn = (b: Stored) => b.cards.filter(c => c.type === 'canvas');
const onDisk = (id: string): Stored => fileOf(id);
const openNow = (): Promise<Stored> => page.evaluate(() => JSON.parse(JSON.stringify(window.__fenmyr.curBoard())));
const open = async (id: string) => {
  await page.evaluate(id => window.__fenmyr.openBoard(id), id);
  await page.waitForFunction(id => window.__fenmyr.curBoard()?.id === id, id);
  await quiet(page, { motion: false });
};
const rowOf = (name: string) => page.locator('#boards .board-row').filter({ hasText: new RegExp(`^${name}$`) });
const menuOn = async (name: string) => {
  await rowOf(name).first().click({ button: 'right' });
  await page.locator('#rowMenu [data-m="dup"]').waitFor();
  await quiet(page, { motion: false });
};
const itemText = async () => page.locator('#rowMenu [data-m="back"]').allTextContents();
const dropOn = (onto: { selector: string } | { row: string }, id: string) =>
  page.evaluate(
    ([onto, id]) => {
      const data = new DataTransfer();
      data.setData('fenmyr/board', id);
      const to =
        'row' in onto
          ? [...document.querySelectorAll('#boards .board-row')].find(r => r.textContent?.trim() === onto.row)
          : document.querySelector(onto.selector);
      if (!to) throw new Error(`nothing to drop on in ${JSON.stringify(onto)}`);
      const r = to.getBoundingClientRect();
      const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true };
      for (const type of ['dragover', 'drop']) to.dispatchEvent(new DragEvent(type, { ...at, dataTransfer: data }));
    },
    [onto, id] as const,
  );
// from the keyboard: a press on the board takes a step of its own first (canvas/press.ts), which would hide whether the
// card's change had been a step already
const typeInto = async (selector: string, words: string) => {
  await page.evaluate(sel => document.querySelector<HTMLElement>(sel)?.focus({ focusVisible: true }), selector);
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.type(words);
  await page.keyboard.press('Escape');
  await quiet(page, { motion: false });
};
const press = async (page: Page, keys: string) => {
  await page.keyboard.press(keys);
  await quiet(page, { motion: false });
};

const c = checks();
try {
  await quiet(page, { motion: false });
  let kid = '';
  let kept: string[] = [];

  await c.check('a deleted Canvas card comes back from its board’s row menu, and opens the same board', async () => {
    await page.locator('#cards [data-id="cv"] .cv-prev').dblclick();
    await page.waitForFunction(() => window.__fenmyr.curBoard()?.parent === 'plans');
    kid = (await openNow()).id;
    await quiet(page, { motion: false });
    // something in the board it opened, to find again
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData('text/plain', 'Zq kept');
      document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await quiet(page, { motion: false });
    kept = (await openNow()).cards.map(k => k.id);
    assert.equal(kept.length, 1, 'the board it opened holds the pasted note');

    await open('plans');
    await page.locator('#cards [data-id="cv"] .cv-prev').click();
    await press(page, 'Delete');
    assert.equal(canvasesIn(await openNow()).length, 0, 'the card is deleted');
    assert.deepEqual(
      onDisk(kid).cards.map(k => k.id),
      kept,
      'its board is left as it was',
    );

    await menuOn('Roadmap');
    assert.deepEqual(await itemText(), ['Put its card back in “Plans”']);
    await page.locator('#rowMenu [data-m="back"]').click();
    await quiet(page, { motion: false });
    const cards = canvasesIn(await openNow());
    assert.equal(cards.length, 1, 'one Canvas card on the parent');
    assert.equal(cards[0]?.board, kid, 'it points at the board that was nested');
    assert.equal(cards[0]?.title, 'Roadmap', 'it is called what the board is');
    assert.equal(await page.locator('#cards .card.canvas').count(), 1, 'and it is drawn at once');
    assert.equal(canvasesIn(onDisk('plans')).length, 1, 'and written');

    await page.locator('#cards .card.canvas .cv-prev').dblclick();
    await page.waitForFunction(id => window.__fenmyr.curBoard()?.id === id, kid);
    await quiet(page, { motion: false });
    assert.deepEqual(
      (await openNow()).cards.map(k => k.id),
      kept,
      'opening it opens the same board, with its card',
    );
    await open('plans');
  });

  await c.check('one Undo takes the card that came back away again', async () => {
    await open('undo');
    await menuOn('Undo kid');
    await page.locator('#rowMenu [data-m="back"]').click();
    await quiet(page, { motion: false });
    assert.equal(canvasesIn(await openNow()).length, 1, 'the card is back');
    await press(page, 'Control+z');
    assert.equal(canvasesIn(await openNow()).length, 0, 'one Undo takes it away');
    assert.equal(canvasesIn(onDisk('undo')).length, 0, 'and that is written');
  });

  await c.check('the card is a step of its own, not part of the next change', async () => {
    await open('undo');
    await menuOn('Undo kid');
    await page.locator('#rowMenu [data-m="back"]').click();
    await quiet(page, { motion: false });
    await typeInto('#cards [data-id="undo-note"]', ' more');
    assert.match(
      await page.locator('#cards [data-id="undo-note"] .note-body').innerText(),
      /more/,
      'the note was typed in',
    );
    await press(page, 'Control+z');
    assert.equal(canvasesIn(await openNow()).length, 1, 'the first Undo takes back only the typing');
    await press(page, 'Control+z');
    assert.equal(canvasesIn(await openNow()).length, 0, 'the second takes the card');
  });

  await c.check('the item shows on a canvas whose parent is closed, and puts the card there', async () => {
    await open('plans');
    await menuOn('Shut kid');
    await page.locator('#rowMenu [data-m="back"]').click();
    await quiet(page, { motion: false });
    const back = canvasesIn(onDisk('shut'));
    assert.deepEqual(
      back.map(k => [k.board, k.title]),
      [['sk', 'Shut kid']],
    );
  });

  await c.check('no item while the parent has a card for it', async () => {
    await open('plans');
    await menuOn('Has a card');
    assert.deepEqual(await itemText(), []);
    assert.equal(await page.locator('#rowMenu [data-m="out"]').count(), 1, 'the menu is there to be looked at');
  });

  await c.check('a Canvas card in Unsorted counts as a card', async () => {
    await open('plans');
    await menuOn('In Unsorted');
    assert.deepEqual(await itemText(), []);
    assert.equal(await page.locator('#rowMenu [data-m="out"]').count(), 1);
  });

  await c.check('no item on a board with no parent', async () => {
    await open('plans');
    await menuOn('On its own');
    assert.deepEqual(await itemText(), []);
    assert.equal(await page.locator('#rowMenu [data-m="out"]').count(), 0);
  });

  await c.check('dropping the canvas on its open parent puts the card back, once', async () => {
    await open('dropA');
    await dropOn({ selector: '#stage' }, 'da');
    await quiet(page, { motion: false });
    assert.deepEqual(
      canvasesIn(await openNow()).map(k => [k.board, k.title]),
      [['da', 'Drop A kid']],
    );
    await dropOn({ selector: '#stage' }, 'da');
    await quiet(page, { motion: false });
    assert.equal(canvasesIn(await openNow()).length, 1, 'a second drop adds no second card');
  });

  await c.check('dropping the canvas on a parent that has a card for it does nothing', async () => {
    await open('dropB');
    await dropOn({ selector: '#stage' }, 'db');
    await quiet(page, { motion: false });
    assert.equal(canvasesIn(await openNow()).length, 1);
    assert.equal(canvasesIn(onDisk('dropB')).length, 1);
  });

  await c.check('two drops at once put one card back', async () => {
    const put = await page.evaluate(() =>
      Promise.all([window.__fenmyr.nestBoard('rk', 'race'), window.__fenmyr.nestBoard('rk', 'race')]),
    );
    await quiet(page, { motion: false });
    assert.deepEqual(put.sort(), [false, true], 'one of them put it back');
    assert.equal(canvasesIn(onDisk('race')).length, 1, 'and the board has one card for it');
  });

  await c.check('dropping the canvas on its parent’s row puts the card back', async () => {
    await open('plans');
    await dropOn({ row: 'Drop C' }, 'dc');
    await quiet(page, { motion: false });
    assert.deepEqual(
      canvasesIn(onDisk('dropC')).map(k => [k.board, k.title]),
      [['dc', 'Drop C kid']],
    );
  });

  await c.check('a copy of the parent holds the canvas again once its card is back', async () => {
    const named = (name: string) =>
      fs
        .readdirSync(path.join(l.data, 'fenmyr', 'boards'))
        .map(f => onDisk(path.basename(f, '.json')))
        .filter(b => b.name === name);
    await open('plans');
    await menuOn('Copy kid');
    await page.locator('#rowMenu [data-m="back"]').click();
    await quiet(page, { motion: false });
    await menuOn('Copy');
    await page.locator('#rowMenu [data-m="dup"]').click();
    await quiet(page, { motion: false });
    assert.equal(named('Copy kid').length, 2, 'its canvas is copied with it');
    const [copy] = named('Copy copy');
    assert.ok(copy, 'the copy is made');
    const [made] = canvasesIn(copy);
    assert.ok(made?.board && made.board !== 'ck', 'and its card opens the copied canvas');
  });

  assert.deepEqual(l.errors, [], 'the page raised no error');
  c.done();
  console.log('CANVAS BACK OK');
} finally {
  await l.close();
}
