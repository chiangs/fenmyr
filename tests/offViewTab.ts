// Tab and Shift+Tab reach a link or a button on a card that is not drawn (data-offview, which the stylesheet makes
// visibility: hidden, and which the browser's Tab skips), by drawing that card first, and go through the cards in the
// order they do with every card drawn.
import assert from 'node:assert';
import { calm } from './support/calm.ts';
import { cardsAtOnce } from './support/cardsAtOnce.ts';
import { checks } from './support/checks.ts';
import { type Board, launch, settle } from './support/launch.ts';

// Cards in the order they are in the page. a is near the view; b and d have nothing to stop on; c, e and f are far, and d
// is far from the others too, so a walk through the rest never comes near it. Near the top left at zoom 1 in a 1440 by
// 900 window, everything more than a window away is not drawn.
const note = (id: string, x: number, y: number, text: string) => ({
  id,
  type: 'note',
  x,
  y,
  w: 300,
  h: 150,
  r: 0,
  color: 'white',
  name: '',
  text,
  rich: true,
});
const tabs: Board = {
  id: 'tabs',
  name: 'Tab order',
  cards: [
    note('a', 120, 60, 'Near [a link](https://example.org/a)'),
    note('b', 3300, 60, 'Nothing to stop on here'),
    note('c', 3700, 60, 'Two [links](https://example.org/c1) in [one](https://example.org/c2) note'),
    note('d', 120, 3000, 'Nothing to stop on here either'),
    note('e', 6200, 60, 'Far [away](https://example.org/e)'),
    {
      id: 'f',
      type: 'todo',
      x: 6600,
      y: 60,
      w: 220,
      h: 140,
      r: 0,
      color: 'white',
      text: 'List',
      items: [
        { t: 'one', done: false },
        { t: 'two', done: false },
      ],
    },
  ],
  links: [],
  tray: [],
  view: { x: 40, y: 40, z: 1 },
};

const l = await launch({ boards: [tabs], open: 'tabs' });
const { page } = l;
await cardsAtOnce(page);

const view = (x: number, y: number) =>
  page.evaluate(
    ({ x, y }) => {
      Object.assign(window.__fenmyr.view, { x, y, z: 1 });
      window.__fenmyr.applyView();
    },
    { x, y },
  );
// at rest: the view's last step is 300 ms old and its recount has run
const rest = () => settle(page);
const offOf = (id: string) =>
  page.evaluate(id => document.querySelector(`#cards [data-id="${id}"]`)?.hasAttribute('data-offview'), id);

// every check starts from the same place: hiding on, the view at the start and the focus nowhere
const start = async (hiding = true) => {
  await page.evaluate(hiding => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.__fenmyr.setOffView(hiding);
  }, hiding);
  await view(40, 40);
  await rest();
};
const c = checks({ before: start });

// where the focus is: a part of a card by the card's id and the part's place in it, or any other element by what it is
const focusAt = () =>
  page.evaluate(() => {
    const el = document.activeElement;
    const card = el?.closest('#cards .card');
    if (card instanceof HTMLElement && el) return `${card.dataset.id}:${[...card.querySelectorAll('*')].indexOf(el)}`;
    return `${el?.tagName}#${el?.id}`;
  });
const focusCard = () => page.evaluate(() => document.activeElement?.closest<HTMLElement>('#cards .card')?.dataset.id);
const word = () => page.evaluate(() => document.activeElement?.textContent);
const onScreen = (selector: string) =>
  page.evaluate(selector => {
    const r = document.querySelector(selector)?.getBoundingClientRect();
    return !!r && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
  }, selector);
const press = async (key: string) => {
  await page.keyboard.press(key);
  await calm(page);
  await rest();
};
const link = (id: string) => `#cards [data-id="${id}"] a`;

await c.check('Tab and Shift+Tab reach a link on a card that is not drawn, draw it, and go back', async () => {
  assert.strictEqual(await offOf('c'), true, 'a card with two links starts hidden');
  assert.strictEqual(await offOf('d'), true, 'so does one with nothing to stop on');
  await page.locator(link('a')).focus();
  await press('Tab');
  assert.deepStrictEqual(
    [await focusCard(), await word()],
    ['c', 'links'],
    'Tab went past the plain card to the next link',
  );
  assert.strictEqual(await offOf('c'), false, 'that card is drawn');
  assert.ok(await onScreen(link('c')), 'and the board moved to its link');
  await press('Tab');
  assert.deepStrictEqual([await focusCard(), await word()], ['c', 'one'], "Tab went on to the card's second link");
  await press('Tab');
  assert.strictEqual(await focusCard(), 'e', 'then past the plain card to the next link, on a card that was not drawn');
  assert.strictEqual(await offOf('e'), false, 'that card is drawn');
  assert.strictEqual(await offOf('d'), true, 'the card with nothing to stop on, passed on the way, is still not drawn');
  assert.ok(await onScreen(link('e')), 'and the board moved to its link');
  await press('Shift+Tab');
  await press('Shift+Tab');
  await press('Shift+Tab');
  assert.deepStrictEqual([await focusCard(), await word()], ['a', 'a link'], 'Shift+Tab went back to the first card');
  assert.strictEqual(await offOf('a'), false, 'which is drawn again');
  assert.ok(await onScreen(link('a')), 'and in view');
  assert.strictEqual(await offOf('d'), true, 'the card with nothing to stop on was never drawn');
});

await c.check('the keys go through the cards in the same order with hiding on as with every card drawn', async () => {
  const walk = async (key: string, n: number) => {
    const seen: string[] = [];
    for (let i = 0; i < n; i++) {
      await press(key);
      seen.push(await focusAt());
    }
    return seen;
  };
  const round = async (hiding: boolean) => {
    await start(hiding);
    assert.strictEqual(await offOf('e'), hiding, `a far card is ${hiding ? 'not drawn' : 'drawn'} at the start`);
    await page.locator(link('a')).focus();
    return [...(await walk('Tab', 8)), ...(await walk('Shift+Tab', 8))];
  };
  const drawn = await round(false);
  const hiding = await round(true);
  for (const id of ['a', 'c', 'e', 'f'])
    assert.ok(
      drawn.some(w => w.startsWith(`${id}:`)),
      `the walk stops in card ${id}: ${drawn.join(' ')}`,
    );
  assert.deepStrictEqual(hiding, drawn, 'the same stops in the same order');
  assert.strictEqual(await offOf('d'), true, 'and the card that is never reached is still not drawn');
});

await c.check('Tab from before the cards and Shift+Tab from after them reach a card that is not drawn', async () => {
  // the last part the keys stop on before the cards in the page, and the first after them
  const outside = (side: 'before' | 'after') =>
    page.evaluate(side => {
      const cards = document.getElementById('cards');
      if (!cards) return false;
      const flag = side === 'before' ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
      const stops = [
        ...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
      ].filter(
        el =>
          el.tabIndex >= 0 &&
          !el.matches(':disabled') &&
          el.checkVisibility({ visibilityProperty: true }) &&
          !el.contains(cards) &&
          !cards.contains(el) &&
          cards.compareDocumentPosition(el) & flag,
      );
      const edge = side === 'before' ? stops.at(-1) : stops[0];
      edge?.focus();
      return !!edge && document.activeElement === edge;
    }, side);
  await view(-6500, 40);
  await rest();
  assert.strictEqual(await offOf('a'), true, 'the first card is not drawn with the view at the far end');
  assert.ok(await outside('before'), 'the focus is on a part before the cards');
  await press('Tab');
  assert.strictEqual(await focusCard(), 'a', 'Tab went into the first card');
  assert.strictEqual(await offOf('a'), false, 'which is drawn');
  await start();
  assert.strictEqual(await offOf('f'), true, 'the last card is not drawn with the view at the start');
  assert.ok(await outside('after'), 'the focus is on a part after the cards');
  await press('Shift+Tab');
  assert.strictEqual(await focusCard(), 'f', 'Shift+Tab went into the last card');
  assert.strictEqual(await offOf('f'), false, 'which is drawn');
});

c.done();
await l.close();
console.log('OFF VIEW TAB OK');
