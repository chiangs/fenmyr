// Lock and Unlock in the card menu and on Ctrl+Shift+L (⇧⌘L on a Mac). The menu says Lock unless every card under it is
// locked, and a right-click on a locked card reaches Unlock. A card in a group takes its group with it, even when only
// one piece is selected. The shortcut acts on the selected cards and on the board alone: not while typing in a note, not
// with a doc open (its Mod-Shift-L aligns text left), not in Settings or a dialog. One Ctrl+Z undoes either.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { at, LOCK, lockKit, note, VIEW } from './support/lockKit.ts';
import { still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const onPage = board('b1', {
  v: BOARD_FORMAT,
  name: 'Lock menu',
  view: VIEW,
  cards: [
    note('A', 0, 0),
    note('B', 1, 0),
    note('L', 2, 0, { locked: true }),
    note('M1', 3, 0),
    note('M2', 4, 0, { locked: true }),
    note('G1', 0, 1, { group: 'gg' }),
    note('G2', 1, 1, { group: 'gg' }),
    note('P1', 2, 1, { group: 'pp' }),
    note('P2', 3, 1, { group: 'pp' }),
    note('Q1', 0, 2, { group: 'qq' }),
    note('Q2', 1, 2, { group: 'qq' }),
    note('N', 2, 2),
    card('D', 'doc', { ...at(3, 2), w: 200, h: 52, r: 0, title: 'D', body: 'Notes' }),
    note('C', 4, 2),
  ],
});
const l = await launch({ boards: [onPage], open: 'b1' });
const { page } = l;
const { mid, spot, lockedIds, sel, select, openMenu, choose, press } = lockKit(page, l.data);
const dragBy = async (id: string, dx: number, dy: number) => {
  const p = await mid(id);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + dx, p.y + dy, { steps: 8 });
  await page.mouse.up();
  await still(page);
};

try {
  await still(page);
  const platform = await page.evaluate(() => Fenmyr.platform);
  const keys = platform === 'mac' ? '⇧⌘L' : 'Ctrl+Shift+L';
  const lockItem = (word: string) => `${word}  ${keys}`;

  // ---------- the menu ----------
  // Lock: it is locked and a drag doesn't move it. Right-click again: Unlock, and it moves again.
  let labels = await openMenu('A');
  assert.ok(labels.includes(lockItem('Lock')), `a free card's menu says "${lockItem('Lock')}" (${labels.join(' | ')})`);
  assert.ok(
    labels.indexOf(lockItem('Lock')) === labels.findIndex(t => t.startsWith('Send to back')) + 1,
    'in the arrange group, straight after Send to back',
  );
  await choose(/^Lock {2}/);
  assert.strictEqual((await spot('A'))?.locked, true, 'choosing Lock locks the card');
  const A0 = await spot('A');
  await dragBy('A', 90, 60);
  assert.deepStrictEqual(await spot('A'), A0, 'and a drag leaves it where it was');
  await select();
  labels = await openMenu('A');
  assert.ok(labels.includes(lockItem('Unlock')) && !labels.includes(lockItem('Lock')), 'its menu now says Unlock');
  await choose(/^Unlock {2}/);
  assert.strictEqual((await spot('A'))?.locked, undefined, 'choosing Unlock frees it');
  await select();
  await dragBy('A', 90, 60);
  const A1 = await spot('A');
  assert.ok(A0 && A1 && A1.x > A0.x + 40 && A1.y > A0.y + 30, 'and it moves again');

  // a right-click on a card that was locked from the start reaches Unlock
  await select();
  labels = await openMenu('L');
  assert.ok(
    labels.includes(lockItem('Unlock')),
    `a right-click on a locked card reaches Unlock (${labels.join(' | ')})`,
  );
  await choose(/^Unlock {2}/);
  assert.deepStrictEqual(
    [(await spot('L'))?.locked, await sel()],
    [undefined, ['L']],
    'which unlocks it and leaves it selected',
  );

  // Lock unless every card is locked: a free card and a locked one together say Lock, and locking takes both
  await select('M1', 'M2');
  labels = await openMenu('M1');
  assert.ok(
    labels.includes(lockItem('Lock')) && !labels.includes(lockItem('Unlock')),
    'a free card with a locked one says Lock, as the Layers button would act',
  );
  await choose(/^Lock {2}/);
  assert.deepStrictEqual(
    (await lockedIds()).filter(i => i.startsWith('M')),
    ['M1', 'M2'],
    'and it locks both',
  );
  labels = await openMenu('M1');
  assert.ok(labels.includes(lockItem('Unlock')), 'with both locked it says Unlock');
  await choose(/^Unlock {2}/);
  assert.deepStrictEqual(
    (await lockedIds()).filter(i => i.startsWith('M')),
    [],
    'and unlocks both',
  );

  // a group: locking one card from the menu locks the group, and so does a menu over one piece that alone is selected
  await select();
  await openMenu('G1');
  assert.deepStrictEqual(await sel(), ['G1', 'G2'], 'a right-click on a piece selects its group');
  await choose(/^Lock {2}/);
  assert.deepStrictEqual(
    (await lockedIds()).filter(i => i.startsWith('G')),
    ['G1', 'G2'],
    'Lock locks the whole group',
  );
  labels = await openMenu('G1');
  assert.ok(labels.includes(lockItem('Unlock')), 'and the group offers Unlock');
  await choose(/^Unlock {2}/);
  await select('P1');
  await openMenu('P1');
  assert.deepStrictEqual(await sel(), ['P1'], 'one piece can be the whole selection');
  await choose(/^Lock {2}/);
  assert.deepStrictEqual(
    (await lockedIds()).filter(i => i.startsWith('P')),
    ['P1', 'P2'],
    'and Lock on it still locks its group',
  );
  labels = await openMenu('P1');
  assert.ok(labels.includes(lockItem('Unlock')), 'which then offers Unlock for that piece too');
  await choose(/^Unlock {2}/);
  assert.deepStrictEqual(
    (await lockedIds()).filter(i => i.startsWith('P')),
    [],
    'and Unlock frees the group',
  );

  // ---------- the shortcut ----------
  await select('B');
  await press(LOCK);
  assert.deepStrictEqual(
    [(await spot('B'))?.locked, await sel()],
    [true, ['B']],
    'Ctrl+Shift+L locks the selected card and keeps it selected',
  );
  await press(LOCK);
  assert.strictEqual((await spot('B'))?.locked, undefined, 'and pressed again it unlocks it');
  await select('B', 'M2');
  await press(LOCK);
  assert.deepStrictEqual(
    (await lockedIds()).filter(i => i === 'B' || i === 'M2'),
    ['B', 'M2'],
    'two cards, one locked, are both locked, the same rule as the menu',
  );
  await press(LOCK);
  assert.deepStrictEqual(
    (await lockedIds()).filter(i => i === 'B' || i === 'M2'),
    [],
    'and then both unlocked',
  );
  await select('Q1');
  await press(LOCK);
  assert.deepStrictEqual(
    (await lockedIds()).filter(i => i.startsWith('Q')),
    ['Q1', 'Q2'],
    'a piece takes its group',
  );
  await press(LOCK);
  assert.deepStrictEqual(
    (await lockedIds()).filter(i => i.startsWith('Q')),
    [],
    'both ways',
  );
  await select();
  const before = await lockedIds();
  await press(LOCK);
  assert.deepStrictEqual(await lockedIds(), before, 'with nothing selected it does nothing');

  // plain L stays the Link tool, and Shift alone with the key does not lock
  await select('B');
  await press('l');
  assert.strictEqual(
    await page.evaluate(() => document.getElementById('ghost')?.className),
    'ghost on link',
    'plain L puts the Link tool in hand',
  );
  await press('Escape');
  assert.strictEqual((await spot('B'))?.locked, undefined, 'and locks nothing');

  // ---------- only on the board ----------
  // while typing in a note
  await select();
  const N = await mid('N');
  await page.mouse.dblclick(N.x, N.y);
  await page.waitForFunction(() => window.__fenmyr.editing === 'N');
  await press(LOCK);
  assert.deepStrictEqual(
    [(await spot('N'))?.locked, await page.evaluate(() => window.__fenmyr.editing)],
    [undefined, 'N'],
    'while typing in a note it does nothing',
  );
  await press('Escape');
  await select('N');
  await press(LOCK);
  assert.strictEqual((await spot('N'))?.locked, true, 'and once typing is over it locks the note');
  await press(LOCK);

  // with Settings open, and over a dialog
  await select('B');
  await page.click('#gearBtn');
  await page.click('#setTabs [data-tab="board"]');
  await page.waitForFunction(() => document.getElementById('setKeys')?.checkVisibility());
  await still(page);
  const listed = await page.evaluate(
    () =>
      [...document.querySelectorAll('#setKeys .sk-row')]
        .find(r => r.firstElementChild?.textContent === 'Lock or unlock the selected cards')
        ?.querySelector('kbd.keycap')?.textContent ?? null,
  );
  assert.strictEqual(listed, keys, `Settings lists the shortcut as ${keys} on ${platform}, as the menu shows it`);
  await select('B'); // opening Settings may have let go of the card
  await press(LOCK);
  assert.strictEqual((await spot('B'))?.locked, undefined, 'with Settings open it does nothing');
  await press('Escape');
  await page.waitForFunction(() => !document.getElementById('settings')?.classList.contains('on'));
  await select('B');
  await page.evaluate(() => {
    // the stand-in for any dialog: showDialog (ui/popover.ts) wraps each one in this
    const wrap = document.createElement('div');
    wrap.className = 'tdlg-wrap';
    wrap.id = 'standIn';
    document.body.append(wrap);
  });
  await press(LOCK);
  assert.strictEqual((await spot('B'))?.locked, undefined, 'with a dialog open it does nothing');
  await page.evaluate(() => document.getElementById('standIn')?.remove());

  // with a doc open: the doc's own Ctrl+Shift+L aligns text left, and the cards stay as they are, whether or not the
  // page of the doc has the keyboard
  await select();
  const D = await mid('D');
  await page.mouse.dblclick(D.x, D.y);
  await page.waitForSelector('.dv-prose');
  await still(page);
  const align = (to?: 'center') =>
    page.evaluate(t => {
      const ed = window.__fenmyr.docEditor();
      if (t) ed.chain().focus().setTextAlign(t).run();
      return ed.isActive({ textAlign: 'left' }) ? 'left' : ed.isActive({ textAlign: 'center' }) ? 'center' : 'other';
    }, to);
  assert.strictEqual(await align('center'), 'center', 'the doc starts centred');
  await select('B');
  await page.evaluate(() => window.__fenmyr.docEditor().commands.focus());
  await press(LOCK);
  assert.deepStrictEqual(
    [await align(), (await spot('B'))?.locked],
    ['left', undefined],
    'in the doc it aligns the text left and leaves the selected card alone',
  );
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await press(LOCK);
  assert.strictEqual(
    (await spot('B'))?.locked,
    undefined,
    'and with the doc open but not typing in it, it still does nothing',
  );
  await press('Escape');
  await page.waitForFunction(() => !document.getElementById('docview')?.classList.contains('on'));
  await select('B');
  await press(LOCK);
  assert.strictEqual((await spot('B'))?.locked, true, 'back on the board it locks again');
  await press(LOCK);

  // ---------- undo ----------
  // a change made just before, that no save has taken a step for yet, stays when the lock is undone
  const retitle = (id: string) =>
    page.evaluate(i => {
      const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === i);
      if (c?.type === 'note') c.title = 'edited';
    }, id);
  const title = (id: string) =>
    page.evaluate(i => {
      const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === i);
      return c?.type === 'note' ? c.title : null;
    }, id);
  await select();
  await openMenu('C');
  await retitle('C');
  await choose(/^Lock {2}/);
  assert.strictEqual((await spot('C'))?.locked, true, 'a lock from the menu');
  await press('Control+z');
  assert.deepStrictEqual(
    [(await spot('C'))?.locked, await title('C')],
    [undefined, 'edited'],
    'one Ctrl+Z undoes it and leaves the change made before',
  );
  await select('B');
  await retitle('B');
  await press(LOCK);
  assert.strictEqual((await spot('B'))?.locked, true, 'a lock from the shortcut');
  await press('Control+z');
  assert.deepStrictEqual(
    [(await spot('B'))?.locked, await title('B')],
    [undefined, 'edited'],
    'one Ctrl+Z undoes it and leaves the change made before',
  );

  assert.deepStrictEqual(l.errors, [], 'no page errors');
  console.log('lockMenu: ok');
} finally {
  await l.close();
}
