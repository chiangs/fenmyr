// The segmented control's groups on the selection bar and in its popovers: a wire's Curved, Straight and Angled, the
// spacing popover's Line height and Letters presets, and alignment on a note's bar, in a wireframe text's Type dropdown and
// in a doc's toolbar. Each is the shared control, its pill on the chosen option. A new shape or alignment keeps the bar, so
// the pill slides to it in the same group, and the arrow keys choose as on every group. A preset is chosen while the card
// is at it, and none is when the slider takes the card anywhere else. Alignment's options are icons, each named for a
// screen reader.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { chosenIn, pillsIn } from './support/segPills.ts';
import { quiet, still } from './support/settled.ts';

const cards = [
  { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'A note' },
  { id: 'm', type: 'note', x: 420, y: 0, w: 220, h: 120, r: 0, color: 'butter', text: 'Other' },
  { id: 'tx', type: 'text', x: 0, y: 260, w: 220, h: 24, r: 0, text: 'Words', align: 'right' },
  { id: 'doc', type: 'doc', x: 420, y: 260, w: 240, h: 52, r: 0, title: 'Plan', body: '<p>Words</p>' },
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
  // each option of an alignment group: what a screen reader says, and whether it shows an icon and no words
  const optionsOf = (sel: string) =>
    page.$$eval(`${sel} button`, bs =>
      bs.map(
        b => `${b.getAttribute('aria-label')}: ${b.querySelector('svg') && !b.textContent?.trim() ? 'icon' : 'words'}`,
      ),
    );
  const cardNow = (id: string) => page.evaluate(id => window.__fenmyr.curBoard().cards.find(x => x.id === id), id);

  await c.check(
    "a note's alignment is the segmented control, of icons, and a new one slides its pill in the bar it keeps",
    async () => {
      const AL = '#selbar [data-al]';
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.__fenmyr.selectOnly(['n']));
      await quiet(page);
      assert.strictEqual(await page.getAttribute(AL, 'role'), 'radiogroup', 'the alignments are one radio group');
      assert.deepStrictEqual(await optionsOf(AL), ['Align left: icon', 'Centre: icon', 'Align right: icon']);
      assert.strictEqual(await chosenIn(page, AL), 'left', 'a note with no alignment of its own is on the left');
      await pillsIn(page, AL, "a note's alignment");
      await page.evaluate(sel => document.querySelector(sel)?.setAttribute('data-kept', ''), AL);
      await page.click(`${AL} [data-v="center"]`);
      await quiet(page);
      assert.strictEqual((await cardNow('n'))?.align, 'center', 'Centre centred the note');
      assert.strictEqual(await chosenIn(page, AL), 'center');
      assert.ok(await page.$(`${AL}[data-kept]`), 'the bar was not drawn again, so the pill could slide');
      await pillsIn(page, AL, 'after Centre');
      // an edit from elsewhere, such as Myra's, keeps the bar too, and the group follows the card
      await page.evaluate(() => {
        const n = window.__fenmyr.curBoard().cards.find(x => x.id === 'n');
        if (n) n.align = 'right';
        window.__fenmyr.placeSelbar();
      });
      await quiet(page);
      assert.strictEqual(await chosenIn(page, AL), 'right', 'the group followed an alignment set elsewhere');
      assert.ok(await page.$(`${AL}[data-kept]`), 'in the bar it kept');
    },
  );

  await c.check("a wireframe text's alignment in its Type dropdown is the segmented control", async () => {
    const AL = '#selbar [data-ty-align]';
    await page.mouse.move(5, 5);
    await page.evaluate(() => window.__fenmyr.selectOnly(['tx']));
    await quiet(page);
    await page.click('#selbar [data-pop="type"]');
    await still(page);
    assert.strictEqual(await page.getAttribute(AL, 'role'), 'radiogroup');
    assert.deepStrictEqual(await optionsOf(AL), ['Align left: icon', 'Centre: icon', 'Align right: icon']);
    assert.strictEqual(await chosenIn(page, AL), 'right');
    await pillsIn(page, AL, "a text's alignment");
    await page.click(`${AL} [data-v="left"]`);
    await still(page);
    assert.strictEqual((await cardNow('tx'))?.align, undefined, 'Left took the text back to its own alignment');
    assert.strictEqual(await chosenIn(page, AL), 'left');
    await pillsIn(page, AL, 'after Left');
  });

  await c.check("a doc's alignment is the segmented control, of icons", async () => {
    const AL = '#dvPop [data-dp="align"]';
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__fenmyr.selectOnly([]));
    await page.locator('#cards [data-id="doc"]').dblclick({ position: { x: 12, y: 15 } });
    await page.waitForSelector('#docview.on .dv-prose p');
    await page.click('#docview .dv-prose p');
    await page.click('#dvTools [data-pop="align"]');
    await page.waitForFunction(() => document.querySelector('#dvPop')?.checkVisibility() === true);
    assert.strictEqual(await page.getAttribute(AL, 'role'), 'radiogroup');
    assert.deepStrictEqual(await optionsOf(AL), ['Left: icon', 'Centre: icon', 'Right: icon', 'Justify: icon']);
    assert.strictEqual(await chosenIn(page, AL), 'left');
    await pillsIn(page, AL, "a doc's alignment");
    await page.click(`${AL} [data-v="justify"]`);
    await page.waitForFunction(() => document.querySelector('#dvPop')?.checkVisibility() === false);
    assert.strictEqual(
      await page.evaluate(
        () => getComputedStyle(document.querySelector('#docview .dv-prose p') ?? document.body).textAlign,
      ),
      'justify',
      'Justify justified the paragraph',
    );
    await page.click('#dvTools [data-pop="align"]');
    await page.waitForFunction(() => document.querySelector('#dvPop')?.checkVisibility() === true);
    assert.strictEqual(await chosenIn(page, AL), 'justify', 'and it is chosen when the menu opens again');
  });
} finally {
  await l.close();
}
c.done();
