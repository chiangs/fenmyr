// The arrow keys move the selected cards (#429): one grid step, ten with Shift, saved to the board's file; a locked card
// stays, a card in a collection moves only with it, a run of presses undoes as one step, the keys stay a focused
// control's and a note's being typed in, and with snap on the group lands on the grid.
import fs from 'node:fs';
import path from 'node:path';
import { checks } from './support/checks.ts';
import { eventually } from './support/eventually.ts';
import { launch } from './support/launch.ts';
import { quiet } from './support/settled.ts';

const note = (id: string, x: number, y: number, more = {}) => ({
  id,
  type: 'note',
  x,
  y,
  w: 220,
  h: 120,
  r: 0,
  color: 'white',
  name: '',
  body: id,
  ...more,
});
const board = (cards: object[]) => ({ id: 'm', name: 'Move', cards, links: [], tray: [] });
const CARDS = [
  note('a', 100, 100),
  note('b', 400, 100),
  note('lk', 700, 100, { locked: true }),
  { id: 'kb', type: 'collection', x: 100, y: 400, w: 300, h: 400, r: 0, color: 'sky', name: 'Box', kids: ['k1'] },
  note('k1', 114, 466),
];

const l = await launch({ boards: [board(CARDS)], open: 'm' });
const { page } = l;
const c = checks({ progress: true });

const at = (id: string) =>
  page.evaluate(id => {
    const card = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
    return card ? [card.x, card.y] : null;
  }, id);
// these cards selected, and the focus on the board, as after a click on bare board
const pick = async (...ids: string[]) => {
  await page.evaluate(ids => {
    window.__fenmyr.selectOnly(ids);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, ids);
  await quiet(page);
};

try {
  await page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 0, y: 0, z: 1 });
    window.__fenmyr.applyView();
  });
  await quiet(page);

  await c.check('an arrow moves the selected cards one grid step, Shift+arrow ten, and the file has it', async () => {
    await pick('a', 'b');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    await eventually(
      async () => [await at('a'), await at('b')],
      [
        [128, 380],
        [428, 380],
      ],
      { label: 'the cards' },
    );
    await eventually(
      () => page.evaluate(() => document.querySelector<HTMLElement>('#cards > [data-id="a"]')?.style.left),
      '128px',
      { label: 'where a is drawn' },
    );
    const file = path.join(l.data, 'fenmyr', 'boards', 'm.json');
    await eventually(
      () => {
        const saved = JSON.parse(fs.readFileSync(file, 'utf8')).cards.find((c: { id: string }) => c.id === 'a');
        return [saved?.x, saved?.y];
      },
      [128, 380],
      { label: "a in the board's file" },
    );
  });

  await c.check('a locked card in the selection stays where it is', async () => {
    const before = await at('lk');
    await pick('a', 'lk');
    await page.keyboard.press('ArrowLeft');
    await eventually(async () => [await at('a'), await at('lk')], [[100, 380], before], { label: 'the cards' });
  });

  await c.check('a card in a collection moves only with its collection', async () => {
    await pick('k1');
    await page.keyboard.press('ArrowRight');
    await quiet(page);
    await eventually(at.bind(null, 'k1'), [114, 466], { label: 'the card alone' });
    await pick('kb');
    await page.keyboard.press('ArrowRight');
    await eventually(
      async () => [await at('kb'), await at('k1')],
      [
        [128, 400],
        [142, 466],
      ],
      {
        label: 'the collection and its card',
      },
    );
  });

  await c.check('a run of presses undoes as one step', async () => {
    await pick('b');
    const before = await at('b');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
    await eventually(at.bind(null, 'b'), [428, 296], { label: 'after three presses' });
    await quiet(page);
    await page.keyboard.press('Control+z');
    await eventually(at.bind(null, 'b'), before, { label: 'after one Undo' });
  });

  await c.check('the arrows stay a focused button’s, and a note’s being typed in', async () => {
    await pick('a');
    const before = await at('a');
    await page.locator('#gearBtn').focus();
    await page.keyboard.press('ArrowRight');
    await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('#cards > [data-id="a"]');
      el?.focus({ focusVisible: true });
    });
    await page.keyboard.press('Enter');
    await eventually(() => page.evaluate(() => window.__fenmyr.editing), 'a', { label: 'typing in a' });
    await page.keyboard.press('ArrowLeft');
    await quiet(page);
    await eventually(at.bind(null, 'a'), before, { label: 'a after the arrows' });
  });
  c.done();
} finally {
  await l.close();
}

// with snap on, the group lands on the grid and keeps its shape
const snapped = await launch({
  boards: [board([note('s', 305, 100), note('t', 605, 150)])],
  open: 'm',
  settings: { snap: true },
});
try {
  const p = snapped.page;
  await quiet(p);
  await p.evaluate(() => {
    window.__fenmyr.selectOnly(['s', 't']);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await p.keyboard.press('ArrowRight');
  await eventually(
    () =>
      p.evaluate(() =>
        ['s', 't'].map(id => {
          const card = window.__fenmyr.curBoard()?.cards.find(c => c.id === id);
          return [card?.x, card?.y];
        }),
      ),
    [
      [336, 112],
      [636, 162],
    ],
    { label: 'with snap on, the cards after an arrow' },
  );
  console.log('ok    with snap on, an arrow lands the group on the grid and keeps its shape');
} finally {
  await snapped.close();
}
