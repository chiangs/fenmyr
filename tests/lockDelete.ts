// A locked card can't be deleted. Delete and Backspace, Cut, the card menu, the bar's Delete and Remove section take only
// the cards that are free, and when every card asked for is locked they leave it on the board and in the saved file and
// say why, once. The menu's Delete is disabled then. Cut still copies every card it was asked to. Unlocked, it goes.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { at, LOCK, lockKit, note, VIEW } from './support/lockKit.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const NOT_DELETED = "Locked cards can't be deleted. Unlock them first.";
const NOT_CUT = "Locked cards can't be cut, only copied. Unlock them first.";
const onPage = board('b1', {
  v: BOARD_FORMAT,
  name: 'Lock delete',
  view: VIEW,
  cards: [
    note('T1', 0, 0, { locked: true }),
    note('U1', 1, 0),
    note('T2', 2, 0, { locked: true }),
    card('S', 'section', { ...at(3, 0), w: 200, h: 110, r: 0, color: 'white', locked: true }),
    note('U2', 4, 0),
    note('U3', 0, 1),
  ],
});
const l = await launch({ boards: [onPage], open: 'b1' });
const { page } = l;
const { spot, ids, sel, select, saved, openMenu, choose, press, listen, said } = lockKit(page, l.data);
const menuItem = (label: RegExp) => page.locator('#rowMenu button').filter({ hasText: label });
// the cards still on the board, and still in the file
const left = async () => ({ board: await ids(), file: await saved() });

try {
  await still(page);
  await listen();

  // a free card and a locked one: only the free one goes, the locked one stays selected, and nothing is said
  await select('T1', 'U1');
  const lines = (await said()).length;
  await press('Delete');
  const mixed = await left();
  assert.deepStrictEqual(
    [mixed.board.includes('U1'), mixed.board.includes('T1'), mixed.file.includes('U1'), mixed.file.includes('T1')],
    [false, true, false, true],
    'Delete takes the free card and leaves the locked one',
  );
  assert.deepStrictEqual(await sel(), ['T1'], 'which stays selected');
  assert.strictEqual((await said()).length, lines, 'and nothing is said, as something was deleted');

  // only a locked one: nothing goes, each way, and each says why once
  const refused = async (what: string, run: () => Promise<void>, line = NOT_DELETED) => {
    await select('T1');
    const n = (await said()).length;
    await run();
    const now = await left();
    assert.ok(
      now.board.includes('T1') && now.file.includes('T1'),
      `${what} leaves a locked card on the board and in the saved file`,
    );
    assert.deepStrictEqual((await said()).slice(n), [line], `${what} says why once`);
  };
  await refused('Delete', () => press('Delete'));
  await refused('Backspace', () => press('Backspace'));
  await refused('the bar’s Delete', async () => {
    await page.locator('#selbar [data-sb="del"]').click();
    await still(page);
  });
  await refused('Ctrl+X', () => press('Control+x'), NOT_CUT);

  // the menu's Delete is disabled when every card under it is locked, and on while one is free
  await select('T1');
  await openMenu('T1');
  const n = (await said()).length;
  assert.strictEqual(await menuItem(/^Delete$/).isDisabled(), true, 'the menu’s Delete is disabled over locked cards');
  await menuItem(/^Delete$/).click({ force: true });
  await still(page);
  assert.ok((await left()).board.includes('T1'), 'and pressing it takes nothing');
  assert.strictEqual((await said()).length, n, 'and says nothing');
  await page.keyboard.press('Escape');
  await still(page);
  await select('T2', 'U3');
  await openMenu('T2');
  assert.strictEqual(await menuItem(/^Delete$/).isDisabled(), false, 'it is on while one of the cards is free');
  await choose(/^Delete$/);
  const afterMenu = await left();
  assert.deepStrictEqual(
    [afterMenu.board.includes('U3'), afterMenu.board.includes('T2')],
    [false, true],
    'and it takes only the free one',
  );

  // Cut copies every selected card and removes only the free ones, so paste brings both back
  await select('T1', 'U2');
  const before = (await ids()).length;
  await press('Control+x');
  const cut = await ids();
  assert.deepStrictEqual(
    [cut.includes('U2'), cut.includes('T1')],
    [false, true],
    'Ctrl+X takes the free card and leaves the locked one',
  );
  await press('Control+v');
  await page.waitForFunction(count => (window.__fenmyr.curBoard()?.cards.length ?? 0) === count, before + 1);
  assert.strictEqual((await ids()).length, before + 1, 'and it copied both, as paste adds two');

  // a locked section is kept the same way, from the bar and from the menu
  await select('S');
  const m = (await said()).length;
  await page.locator('#selbar [data-sb="unsection"]').click();
  await still(page);
  assert.ok((await ids()).includes('S'), 'Remove section leaves a locked section');
  assert.deepStrictEqual((await said()).slice(m), [NOT_DELETED], 'and says why once');
  await openMenu('S');
  assert.strictEqual(await menuItem(/^Remove section$/).isDisabled(), true, 'its menu has Remove section disabled');
  await page.keyboard.press('Escape');
  await still(page);

  // unlocked, it goes
  await select('T1');
  await press(LOCK);
  assert.strictEqual((await spot('T1'))?.locked, undefined, 'T1 is unlocked');
  await press('Delete');
  const last = await left();
  assert.deepStrictEqual(
    [last.board.includes('T1'), last.file.includes('T1')],
    [false, false],
    'and once it is unlocked Delete takes it',
  );

  assert.deepStrictEqual(l.errors, [], 'no page errors');
  console.log('lockDelete: ok');
} finally {
  await l.close();
}
