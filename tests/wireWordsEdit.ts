// Typing the words of a wire. A double-click on a wire, its line, its words or a handle of it types them where they are
// drawn, and makes no note, though a double-click on bare board still makes one. Enter or a click away keeps what was
// typed, trimmed; Escape puts back what was there; words emptied are taken off, the key with them. One edit is one undo
// step, and the keys typed in the box are not the board's. The bar's Words button starts the same edit, and shows
// whether the wire has words.
import assert from 'node:assert';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';
import { check, wireKit } from './support/wireKit.ts';

const note = (id: string, x: number, y: number) => ({
  id,
  type: 'note',
  x,
  y,
  w: 200,
  h: 100,
  r: 0,
  text: id,
  color: 'butter',
});
const board = {
  id: 'edit',
  name: 'Edit',
  color: 'sky',
  cards: [note('A', 0, 0), note('B', 480, 0), note('C', 0, 260), note('D', 480, 260)],
  links: [
    { id: 'plain', a: 'A', b: 'B', bend: 0 },
    { id: 'said', a: 'C', b: 'D', bend: 0, arrow: 'both', color: '#dc4b3e', label: 'approves' },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
};
const l = await launch({ boards: [board], open: 'edit' });
const { page } = l;
const { wireNow, wiresNow, select, drawn, onScreen } = wireKit(page);

const cardCount = () => page.evaluate(() => window.__fenmyr.curBoard().cards.length);
const words = async (id: string) => (await wireNow(id))?.label;
const field = '#wireLabels .wire-label.editing input';
const boxes = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('.wire-label')].flatMap(e => e.getAttribute('data-wire') ?? []).sort(),
  );
// the middle of a wire's line on the screen, and a point of its line a little way along from the middle, where the words
// are not
const middleOf = async (id: string) => {
  const { start, end } = await drawn(id),
    world = (v: readonly (number | undefined)[]) => ({ x: (v[0] ?? 0) - 5000, y: (v[1] ?? 0) - 5000 }),
    a = world(start),
    b = world(end);
  return {
    mid: await onScreen((a.x + b.x) / 2, (a.y + b.y) / 2),
    along: await onScreen(a.x + (b.x - a.x) * 0.15, a.y + (b.y - a.y) * 0.15),
  };
};
const dblclickAt = (at: { x: number; y: number }) => page.mouse.dblclick(at.x, at.y);
// on the words, a little in from their edge: a selected wire's bend handle sits over their middle
const dblclickWords = (id: string) =>
  page.locator(`.wire-label[data-wire="${id}"]`).dblclick({ position: { x: 8, y: 8 } });
const undo = async () => {
  await page.keyboard.press('Control+z');
  await still(page);
};
const redo = async () => {
  await page.keyboard.press('Control+Shift+z');
  await still(page);
};
const typed = async (text: string) => {
  await page.locator(field).waitFor();
  await page.keyboard.press('Control+a');
  if (text) await page.keyboard.type(text);
  else await page.keyboard.press('Backspace');
};

await check(
  'a double-click on a wire’s line types its words at its middle, keeps them on Enter, and makes no note',
  async () => {
    const before = await cardCount(),
      at = await middleOf('plain');
    assert.deepStrictEqual(await boxes(), ['said'], 'a wire without words has no box');
    await dblclickAt(at.along);
    await still(page);
    assert.strictEqual(await page.locator(field).count(), 1, 'the words are typed in a box');
    assert.strictEqual(
      await page.locator('#wireHandles circle').count(),
      0,
      'with no handle over the words being typed',
    );
    assert(await page.locator(field).evaluate(e => e === document.activeElement), 'which has the keyboard');
    const r = await rect(page, '#wireLabels .wire-label.editing');
    assert(
      Math.abs(r.x + r.width / 2 - at.mid.x) < 1 && Math.abs(r.y + r.height / 2 - at.mid.y) < 1,
      'at the wire’s middle',
    );
    assert.strictEqual(await cardCount(), before, 'no note was made');
    await page.keyboard.type('  reports to  ');
    assert(await page.locator('#clrBtn').isHidden(), 'the × other fields have is not over these words');
    assert.strictEqual(
      await page.locator(field).evaluate(e => getComputedStyle(e).paddingRight),
      '0px',
      'and no room is kept for it',
    );
    await page.keyboard.press('Enter');
    await still(page);
    assert.strictEqual(await words('plain'), 'reports to', 'Enter keeps them, trimmed');
    assert.strictEqual(await page.locator(field).count(), 0, 'the box is closed');
    assert.strictEqual(
      await page.locator('#wireHandles circle').count(),
      3,
      'and the selected wire has its handles again',
    );
    assert.deepStrictEqual(await boxes(), ['plain', 'said'], 'and the words are drawn');
    assert.strictEqual(await page.locator('.wire-label[data-wire="plain"]').textContent(), 'reports to', 'as typed');
    assert.strictEqual(await cardCount(), before, 'still no note');
  },
);

await check('a double-click on the words, and on a handle of a selected wire, types them too', async () => {
  const before = await cardCount();
  await page.mouse.move(5, 5);
  await dblclickWords('said');
  await still(page);
  assert.strictEqual(await page.locator(field).inputValue(), 'approves', 'the words are there to change');
  await page.keyboard.press('Escape');
  await still(page);
  await select('said');
  await still(page);
  const handle = await rect(page, '#wireHandles circle.w-bend');
  await dblclickAt({ x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 });
  await still(page);
  assert.strictEqual(await page.locator(field).inputValue(), 'approves', 'a handle’s double-click does too');
  await page.keyboard.press('Escape');
  await still(page);
  assert.strictEqual(await cardCount(), before, 'and neither made a note');
});

await check('Escape puts back what was there, a click away keeps what was typed, and each is one edit', async () => {
  await dblclickWords('said');
  await typed('rejects everything');
  await page.keyboard.press('Escape');
  await still(page);
  assert.strictEqual(await words('said'), 'approves', 'Escape puts back the words');
  assert.strictEqual(await page.locator('.wire-label[data-wire="said"]').textContent(), 'approves', 'and draws them');
  assert.strictEqual(await page.locator(field).count(), 0, 'the box is closed');
  assert.strictEqual((await wireNow('said'))?.arrow, 'both', 'the wire is as it was');

  await dblclickWords('said');
  await typed('signs off');
  await page.mouse.click(1000, 700);
  await still(page);
  assert.strictEqual(await words('said'), 'signs off', 'a click on the board keeps them');
  assert.strictEqual(await page.locator(field).count(), 0, 'and closes the box');
});

await check('words emptied are taken off, and the key goes with them', async () => {
  await dblclickWords('said');
  await typed('');
  await page.keyboard.press('Enter');
  await still(page);
  assert.strictEqual(await words('said'), undefined, 'the words are gone');
  const wire = await wireNow('said');
  assert(wire && !('label' in wire), 'and no empty key is left');
  assert.deepStrictEqual(await boxes(), ['plain'], 'and no box is drawn for them');
  assert.strictEqual(wire.arrow, 'both', 'the wire keeps its arrows');
  // blanks are as good as nothing
  await dblclickWords('plain');
  await typed('   ');
  await page.keyboard.press('Enter');
  await still(page);
  assert.strictEqual(await words('plain'), undefined, 'spaces alone are not words');
  await dblclickAt((await middleOf('said')).along);
  await typed('approves');
  await page.keyboard.press('Enter');
  await still(page);
  await dblclickAt((await middleOf('plain')).along);
  await typed('reports to');
  await page.keyboard.press('Enter');
  await still(page);
  assert.deepStrictEqual([await words('said'), await words('plain')], ['approves', 'reports to'], 'both are back');
});

await check('one edit is one undo step, and redo makes it again', async () => {
  await dblclickWords('said');
  await typed('one two three');
  await page.keyboard.press('Enter');
  await still(page);
  assert.strictEqual(await words('said'), 'one two three', 'the words are changed');
  await undo();
  assert.strictEqual(await words('said'), 'approves', 'one undo puts back all of what was typed');
  assert.strictEqual((await wireNow('said'))?.arrow, 'both', 'and the wire is as it was');
  await redo();
  assert.strictEqual(await words('said'), 'one two three', 'and redo types it again');
  await undo();
  // emptied, then undone
  await dblclickWords('said');
  await typed('');
  await page.keyboard.press('Enter');
  await still(page);
  assert.strictEqual(await words('said'), undefined, 'the words are taken off');
  await undo();
  assert.strictEqual(await words('said'), 'approves', 'and one undo brings them back');
  // a wire's words first typed: one undo takes them off
  await dblclickAt((await middleOf('plain')).along);
  await typed('new words');
  await page.keyboard.press('Enter');
  await still(page);
  await undo();
  assert.strictEqual(await words('plain'), 'reports to', 'one undo puts back what the wire had');
});

await check('words typed right after another change are a step of their own', async () => {
  // both inside the 350 ms a change waits before it is kept, so the words' step must lock the other change in first
  await select('plain');
  await still(page);
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('#selbar [data-wb="dash"]')?.click();
    document.querySelector<HTMLElement>('#selbar [data-wb="label"]')?.click();
  });
  await typed('right after');
  await page.keyboard.press('Enter');
  await still(page);
  const both = await wireNow('plain');
  assert.deepStrictEqual([both?.label, both?.dash], ['right after', true], 'both changes were made');
  await undo();
  const one = await wireNow('plain');
  assert.deepStrictEqual(
    [one?.label, one?.dash],
    ['reports to', true],
    'one undo takes back the words, not the dashes',
  );
  await undo();
  assert.strictEqual((await wireNow('plain'))?.dash, undefined, 'and the next takes back the dashes');
});

await check(
  'the keys typed in the box are not the board’s, and a double-click on bare board still makes a note',
  async () => {
    const before = await cardCount(),
      wires = (await wiresNow()).length;
    await dblclickWords('said');
    await typed('n t Delete');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
    await page.keyboard.press('Delete');
    assert.strictEqual(await page.locator(field).inputValue(), 'n t Del', 'the keys went to the words');
    await page.keyboard.press('Escape');
    await still(page);
    assert.strictEqual((await wiresNow()).length, wires, 'no wire was deleted');
    assert.strictEqual(await cardCount(), before, 'and nothing was made');
    await page.mouse.dblclick(1000, 700);
    await still(page);
    assert.strictEqual(await cardCount(), before + 1, 'a double-click on bare board makes a note, as it did');
    await page.keyboard.press('Escape');
    await still(page);
  },
);

await check('the bar’s Label button types the label too, and is on when the wire has some', async () => {
  const words$ = '#selbar [data-wb="label"]';
  await select('plain');
  await still(page);
  assert(await page.locator(words$).evaluate(e => e.classList.contains('on')), 'on, for a wire with words');
  assert.strictEqual(await page.locator(words$).innerText(), 'Label', 'named for what it is');
  await page.click(words$);
  await still(page);
  assert.strictEqual(await page.locator(field).inputValue(), 'reports to', 'it opens the words to change');
  assert(await page.locator(field).evaluate(e => e === document.activeElement), 'with the keyboard in them');
  await typed('manages');
  await page.keyboard.press('Enter');
  await still(page);
  assert.strictEqual(await words('plain'), 'manages', 'Enter keeps them');
  // a wire with none: the button is off, and writing words turns it on
  await select('said');
  await page.click('#selbar [data-wb="label"]');
  await typed('');
  await page.keyboard.press('Enter');
  await still(page);
  await select('said');
  await still(page);
  assert(!(await page.locator(words$).evaluate(e => e.classList.contains('on'))), 'off, for a wire with none');
  await page.click(words$);
  await typed('hands over');
  await page.keyboard.press('Enter');
  await still(page);
  assert.strictEqual(await words('said'), 'hands over', 'the button writes words on a wire that had none');
  assert(await page.locator(words$).evaluate(e => e.classList.contains('on')), 'and is on');
});

assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
await l.close();
console.log('WIRE WORDS EDIT OK');
