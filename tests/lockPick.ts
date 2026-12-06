// A locked card can be picked but never moved. A click selects it (its group, Shift adds it) with no resize corner, turn dot
// or wire knob, and a drag from it draws a selection box that picks up what it covers but not the locked card, as a
// drag on the empty board does; a finger on it pans the board. A double-click doesn't type in it. It shows a lock mark
// while hovered or selected and keeps the plain arrow. The Layers button locks a group in one undo step and keeps its
// cards selected, and a locked card's row picks it. A selection that holds a locked card and a free one moves only the free one.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { launch } from './support/launch.ts';
import { rect, still } from './support/settled.ts';
import { board, card } from './support/zipKit.ts';

const note = (id: string, x: number, y: number, more: Record<string, unknown> = {}) =>
  card(id, 'note', { x, y, w: 240, h: 140, r: 0, color: 'white', title: id, ...more });
// slow along a straight line through the middle of its card
const line = Array.from({ length: 60 }, (_, i) => [10 + i * 5, 30, i * 80]);
const onPage = board('b1', {
  v: BOARD_FORMAT,
  name: 'Lock',
  cards: [
    note('L', 0, 0, { locked: true, r: 7 }),
    note('U', 420, 20),
    note('F', 0, 760),
    note('G1', 0, 300, { locked: true, group: 'gg' }),
    note('G2', 260, 300, { locked: true, group: 'gg' }),
    note('H1', 0, 560, { group: 'hh', r: 5 }),
    note('H2', 260, 560, { group: 'hh' }),
    note('X', 520, 560, { hidden: true }),
    card('D', 'drawing', { x: 540, y: 330, w: 320, h: 60, ow: 320, oh: 60, pts: line, locked: true }),
  ],
});
const l = await launch({ boards: [onPage], open: 'b1' });
const { page } = l;

const at = (id: string) => `#cards .card[data-id="${id}"]`;
const mid = async (id: string) => {
  const r = await rect(page, at(id));
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
const spot = (id: string) =>
  page.evaluate(i => {
    const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === i);
    return c ? { x: c.x, y: c.y, locked: c.locked, title: c.type === 'note' ? c.title : undefined } : null;
  }, id);
const sel = async () => (await page.evaluate(() => window.__fenmyr.sel)).sort();
const hands = (id: string) =>
  page.evaluate(i => {
    const knob = document.querySelector(`#cards .card[data-id="${i}"] .knob`);
    return {
      corner: document.getElementById('rh')?.classList.contains('on'),
      turn: document.getElementById('mrot')?.classList.contains('on'),
      knob: knob ? getComputedStyle(knob).display !== 'none' : null,
    };
  }, id);
const tiltOff = () => page.locator('#selbar .sb-tilt').isDisabled();
const menu = async (at: { x: number; y: number }) => {
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await still(page);
  const items = await page.evaluate(() =>
    [...document.querySelectorAll('#rowMenu button')].map(b => b.textContent ?? ''),
  );
  await page.keyboard.press('Escape');
  await still(page);
  return items;
};
const mark = (id: string) =>
  page.evaluate(i => {
    const m = document.querySelector(`#cards .card[data-id="${i}"] > .lock-mark`);
    return m ? getComputedStyle(m).opacity : null;
  }, id);
const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  const box = await page.evaluate(() => document.getElementById('marquee')?.style.display);
  await page.mouse.up();
  await still(page);
  return box;
};

try {
  await still(page);
  const L = await mid('L'),
    U = await mid('U'),
    gap = { x: (L.x + U.x) / 2, y: L.y - 40 };
  const L0 = await spot('L');

  // a click picks it, and it has none of the hands that move or turn it
  await page.mouse.click(L.x, L.y);
  await still(page);
  assert.deepStrictEqual(await sel(), ['L'], 'a click on a locked card selects it');
  assert.deepStrictEqual(
    await hands('L'),
    { corner: false, turn: false, knob: false },
    'with no resize corner, turn dot or wire knob',
  );
  assert.strictEqual(await tiltOff(), true, 'and its tilt button in the bar is off');
  await page.mouse.click(U.x, U.y);
  await still(page);
  assert.deepStrictEqual(await hands('U'), { corner: true, turn: true, knob: true }, 'a free card keeps all three');
  assert.strictEqual(await tiltOff(), false, 'and its tilt button is on');

  // a double-click types in a free note and not in a locked one. Typing starts a moment after the click, so the cards
  // that ever take typing are recorded, and the free one's turn is waited for after the locked one's.
  await page.evaluate(() => {
    const typed = new Set<string>();
    Reflect.set(window, 'typedIn', typed);
    new MutationObserver(changes => {
      for (const { target } of changes)
        if (target instanceof HTMLElement && target.classList.contains('editing')) typed.add(target.dataset.id ?? '');
    }).observe(document.getElementById('cards') ?? document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  });
  await page.mouse.dblclick(L.x, L.y);
  await still(page);
  const F = await mid('F'); // not clicked before, so the double-click is the first tap on it
  await page.mouse.dblclick(F.x, F.y);
  await page.waitForFunction(() => window.__fenmyr.editing === 'F');
  assert.deepStrictEqual(
    await page.evaluate(() => [...(Reflect.get(window, 'typedIn') ?? [])]),
    ['F'],
    'a double-click edits a free note and never a locked one',
  );
  await page.keyboard.press('Escape');
  await page.mouse.click(gap.x, gap.y);
  await still(page);

  // a drag from it draws a box that picks up the free card under it and not itself, and it stays put
  assert.deepStrictEqual(await sel(), [], 'nothing is selected before the drag');
  assert.strictEqual(await drag(L, U), 'block', 'a drag from a locked card draws the selection box');
  assert.deepStrictEqual(await sel(), ['U'], 'the box picks the free card it covers, not the locked one it began on');
  assert.deepStrictEqual(await spot('L'), L0, 'and the locked card has not moved');

  // a group is picked whole, Shift adds a card and takes it off again
  const G1 = await mid('G1');
  await page.mouse.click(G1.x, G1.y);
  await still(page);
  assert.deepStrictEqual(await sel(), ['G1', 'G2'], 'a locked piece of a group selects the group');
  assert.deepStrictEqual(
    await hands('G1'),
    { corner: false, turn: false, knob: false },
    'and a locked group has no corner to resize it by',
  );
  await page.keyboard.down('Shift');
  await page.mouse.click(L.x, L.y);
  await page.keyboard.up('Shift');
  await still(page);
  assert.deepStrictEqual(await sel(), ['G1', 'G2', 'L'], 'Shift adds a locked card to the selection');
  await page.keyboard.down('Shift');
  await page.mouse.click(L.x, L.y);
  await page.keyboard.up('Shift');
  await still(page);
  assert.deepStrictEqual(await sel(), ['G1', 'G2'], 'and takes it off again');

  // a locked pen stroke is picked by a click on its ink
  const ink = await mid('D');
  await page.mouse.click(ink.x, ink.y);
  await still(page);
  assert.deepStrictEqual(await sel(), ['D'], 'a click on a locked pen stroke selects it');

  // the mark shows on a hovered or selected locked card and never on a free one
  await page.mouse.move(gap.x, gap.y);
  await still(page);
  assert.strictEqual(await mark('L'), '0', 'the mark is hidden while the card is neither hovered nor selected');
  await page.mouse.move(L.x, L.y);
  await still(page);
  assert.strictEqual(await mark('L'), '1', 'it shows while the card is hovered');
  await page.mouse.move(U.x, U.y);
  await still(page);
  assert.strictEqual(await mark('U'), null, 'a free card has no mark, hovered or not');
  await page.mouse.click(L.x, L.y);
  await page.mouse.move(gap.x, gap.y);
  await still(page);
  assert.strictEqual(await mark('L'), '1', 'it shows while the card is selected');
  assert.strictEqual(await mark('U'), null, 'and a selected free card has none');
  const exported = await page.evaluate(() => {
    document.body.classList.add('exporting');
    const m = document.querySelector('#cards .card[data-id="L"] > .lock-mark');
    const shown = m ? getComputedStyle(m).display : null;
    document.body.classList.remove('exporting');
    return shown;
  });
  assert.strictEqual(exported, 'none', 'and it stays out of an export');

  // over a locked card Myra's cursor stays the arrow, and over a free one it is the hand. Her name tag wobbles on every
  // frame, which a delayed motion run never calls still, so the cursor is switched on for these moves alone.
  await page.evaluate(() => document.body.classList.add('fancy-cursor'));
  const grabby = async (at: { x: number; y: number }) => {
    await page.mouse.move(at.x, at.y);
    return page.evaluate(() => document.querySelector('body > .mcur')?.classList.contains('grabby'));
  };
  assert.deepStrictEqual(
    [await grabby(L), await grabby(U)],
    [false, true],
    'over a locked card the cursor is the arrow, not the hand, and over a free one it is the hand',
  );
  await page.evaluate(() => document.body.classList.remove('fancy-cursor'));

  // a locked card can still be right-clicked, and the menu offers nothing that turns it
  const free = await mid('H1');
  const menus = [await menu(L), await menu(free)];
  assert.ok(menus[0]?.includes('Duplicate'), 'a right-click on a locked card opens the card menu');
  assert.ok(!menus[0]?.some(i => /^Reset tilt/.test(i)), 'which has no Reset tilt for it');
  assert.ok(
    menus[1]?.some(i => /^Reset tilt/.test(i)),
    'while a free tilted card has one',
  );

  // a selection with a locked card and a free one moves only the free one, whether it is grabbed by the card or by its outline
  const moveFree = async (from: { x: number; y: number }, what: string) => {
    await page.evaluate(() => window.__fenmyr.selectOnly(['L', 'U']));
    await still(page);
    const u0 = await spot('U');
    await drag(from, { x: from.x + 90, y: from.y + 60 });
    const u1 = await spot('U');
    assert.ok(u0 && u1 && u1.x > u0.x + 40 && u1.y > u0.y + 30, `${what} moves the free card`);
    assert.deepStrictEqual(await spot('L'), L0, `${what} leaves the locked card where it was`);
  };
  await moveFree(await mid('U'), 'grabbing the free card');
  const ur = await rect(page, at('U'));
  await moveFree({ x: ur.x + ur.width + 8, y: ur.y + 12 }, 'grabbing the outline beside it'); // clear of the wire knob, which sits at its middle

  // the Layers button locks a group in one undo step and keeps it selected, and a locked card's row picks it
  const H1 = await mid('H1'),
    row = page.locator('#layers .ly[data-key="g:hh"]');
  await page.mouse.click(H1.x, H1.y);
  await still(page);
  await page.evaluate(() => {
    const c = window.__fenmyr.curBoard()?.cards.find(k => k.id === 'U');
    if (c?.type === 'note') c.title = 'edited';
  });
  await row.hover();
  await row.locator('.ly-lock').click();
  await still(page);
  assert.deepStrictEqual(
    [(await spot('H1'))?.locked, (await spot('H2'))?.locked, await sel()],
    [true, true, ['H1', 'H2']],
    'the button locks every card of the group and keeps them selected',
  );
  assert.strictEqual(await row.evaluate(r => r.classList.contains('lk')), true, 'and its row shows the lock');
  await page.keyboard.press('Control+z');
  await still(page);
  assert.deepStrictEqual(
    [(await spot('H1'))?.locked, (await spot('H2'))?.locked, (await spot('U'))?.title],
    [undefined, undefined, 'edited'],
    'one Ctrl+Z unlocks both and leaves the change made before',
  );
  await page.locator('#layers .ly[data-key="L"] .ly-n').click();
  await still(page);
  assert.deepStrictEqual(await sel(), ['L'], 'a locked card’s row in Layers selects it');
  await page.locator('#layers .ly[data-key="X"] .ly-n').click();
  await still(page);
  assert.deepStrictEqual(await sel(), ['L'], 'a hidden card’s row still does not');

  // a finger on it pans the board, and a tap picks it
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
  await page.mouse.click(gap.x, gap.y);
  await still(page);
  await touch('touchStart', L);
  await touch('touchEnd');
  await still(page);
  assert.deepStrictEqual(await sel(), ['L'], 'a tap on a locked card selects it');
  const v0 = await page.evaluate(() => ({ ...window.__fenmyr.view }));
  await touch('touchStart', L);
  for (let i = 1; i <= 6; i++) await touch('touchMove', { x: L.x + i * 10, y: L.y });
  await touch('touchEnd');
  await still(page);
  const v1 = await page.evaluate(() => ({ ...window.__fenmyr.view }));
  // Chromium takes over a touch drag after a few steps and cancels the pointer, on the empty board as on a card
  assert.ok(v1.x - v0.x >= 10 && v1.y === v0.y, 'a finger dragged from a locked card pans the board');
  assert.deepStrictEqual(await spot('L'), L0, 'and the card stays put');
  assert.deepStrictEqual(await sel(), [], 'like a finger on the empty board, it leaves nothing selected');

  assert.deepStrictEqual(l.errors, [], 'no page errors');
  console.log('lockPick: ok');
} finally {
  await l.close();
}
