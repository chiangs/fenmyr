// The segmented control's groups on the selection bar and in its popovers: a wire's Curved, Straight and Angled, and the
// spacing popover's Line height and Letters presets. Each is the shared control, its pill on the chosen option. A new shape
// keeps the bar, so the pill slides to it in the same group, and the arrow keys choose as on every group. A preset is chosen
// while the card is at it, and none is when the slider takes the card anywhere else.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { chosenIn, pillsIn } from './support/segPills.ts';
import { quiet, still } from './support/settled.ts';

const cards = [
  { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  { id: 'm', type: 'note', x: 420, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'Other' },
];
const board = {
  id: 'b',
  name: 'B',
  cards,
  links: [],
  wires: [{ id: 'w1', a: 'n', b: 'm', bend: 0 }],
  tray: [],
  view: { x: 300, y: 300, z: 1 },
};
const l = await launch({ boards: [board], open: 'b', settings: { keys: false, motion: true } });
const { page } = l;
const c = checks();

const SHAPE = '#selbar [data-wshape]';
const wireNow = () => page.evaluate(() => window.__fenmyr.curBoard().wires.find(w => w.id === 'w1'));

try {
  await c.check(
    "a wire's shape is the segmented control, and a new shape slides its pill in the same group",
    async () => {
      await page.evaluate(() => window.__fenmyr.selectWire('w1'));
      await quiet(page);
      assert.strictEqual(await page.getAttribute(SHAPE, 'role'), 'radiogroup', 'the shapes are one radio group');
      assert.strictEqual(await chosenIn(page, SHAPE), 'straight');
      await pillsIn(page, SHAPE, 'a straight wire');
      await page.evaluate(sel => {
        const g = document.querySelector(sel);
        if (g) g.setAttribute('data-kept', '');
      }, SHAPE);
      await page.click(`${SHAPE} [data-v="angled"]`);
      await quiet(page);
      assert.strictEqual((await wireNow())?.angled, true, 'Angled made the wire angled');
      assert.strictEqual(await chosenIn(page, SHAPE), 'angled');
      assert.ok(await page.$(`${SHAPE}[data-kept]`), 'the bar was not drawn again, so the pill could slide');
      await pillsIn(page, SHAPE, 'after Angled');
      assert.strictEqual(
        await page.getAttribute(`${SHAPE} [data-v="angled"]`, 'aria-checked'),
        'true',
        'a screen reader hears the choice',
      );
    },
  );

  await c.check('the arrow keys choose a shape, as on every segmented control', async () => {
    await page.focus(`${SHAPE} [data-v="angled"]`);
    await page.keyboard.press('ArrowLeft');
    await quiet(page);
    const w = await wireNow();
    assert.deepStrictEqual([w?.angled, w?.bend], [undefined, 0], 'Left from Angled chose Straight');
    assert.strictEqual(await chosenIn(page, SHAPE), 'straight');
    await pillsIn(page, SHAPE, 'after the arrow key');
    await page.keyboard.press('ArrowLeft');
    await quiet(page);
    assert.strictEqual(await chosenIn(page, SHAPE), 'curve', 'and Left again chose Curved');
    assert.strictEqual((await wireNow())?.bend, undefined, 'which took the straight bend off');
  });

  await c.check(
    'the spacing presets are segmented controls, Normal chosen on a card with no spacing of its own',
    async () => {
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.__fenmyr.selectOnly(['n']));
      await quiet(page);
      await page.click('#selbar [data-pop="spacing"]');
      await still(page);
      for (const k of ['lh', 'ls']) {
        const sel = `#selbar [data-spq="${k}"]`;
        assert.strictEqual(await page.getAttribute(sel, 'role'), 'radiogroup', `${k}: one radio group`);
        assert.strictEqual(await chosenIn(page, sel), 'normal', `${k}: Normal is chosen`);
      }
      await pillsIn(page, '#selbar .sb-spacing', 'the spacing popover');
    },
  );

  await c.check('a preset sets the card and is chosen; the slider anywhere else leaves none chosen', async () => {
    await page.click('#selbar [data-spq="lh"] [data-v="1.8"]');
    await still(page);
    const lh = () => page.evaluate(() => window.__fenmyr.curBoard().cards.find(x => x.id === 'n')?.lh);
    assert.strictEqual(await lh(), 1.8, 'Airy set the line height');
    assert.strictEqual(await chosenIn(page, '#selbar [data-spq="lh"]'), '1.8');
    await pillsIn(page, '#selbar [data-spq="lh"]', 'after Airy');
    await page.fill('#selbar [data-spn="lh"]', '2.2');
    await still(page);
    assert.strictEqual(await lh(), 2.2, 'the field set the line height');
    assert.strictEqual(await chosenIn(page, '#selbar [data-spq="lh"]'), undefined, 'no preset is chosen at 2.2');
    await pillsIn(page, '#selbar [data-spq="lh"]', 'at 2.2');
    await page.click('#selbar [data-spq="lh"] [data-v="normal"]');
    await still(page);
    assert.strictEqual(await lh(), undefined, 'Normal takes the card back to its own');
    assert.strictEqual(await chosenIn(page, '#selbar [data-spq="lh"]'), 'normal');
  });
} finally {
  await l.close();
}
c.done();
