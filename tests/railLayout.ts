// A normal board's sides fold into rails (⌥L, ⌥R, ⌥B; tests/railKeys.ts has the keys, tests/railRight.ts the right side's
// widgets). The left rail sits
// where the column started, its buttons open the widgets beside it and the title clears it; the toolbar is one column at its
// usual place and level with the rail; and a new card and the selection bar keep clear of the rails. That is so in the raised
// look and in Clear, Lantern and Glass, where each rail is the toolbar's twin in fill, blur, radius and shadow and a widget
// open from it has a shade of its own; a prototype board has both rails in Clear too, and a phone has none.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';

const note = { id: 'n', type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter', title: 'A note' };
const board: Board = { id: 'b', name: 'B', cards: [note], wires: [], tray: [], view: { x: 300, y: 200, z: 1 } };

const open = (look: Record<string, unknown> = { theme: 'light' }) =>
  launch({ boards: [board], open: 'b', settings: { keys: false, ...look } });
const press = async (page: Page, keys: string) => {
  await page.keyboard.press(keys);
  await still(page);
};

// where something that shows is, or null
type Box = { l: number; t: number; r: number; b: number; w: number };
const box = (page: Page, sel: string): Promise<Box | null> =>
  page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el?.checkVisibility()) return null;
    const r = el.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width };
  }, sel);
const shown = async (page: Page, sel: string) => {
  const b = await box(page, sel);
  assert.ok(b, `${sel} shows`);
  return b;
};
const near = (a: number, b: number, why: string) => assert.ok(Math.abs(a - b) < 0.5, `${why} (${a} against ${b})`);

const c = checks();

await c.check(
  'on a normal board the left rail sits where the column started and its buttons open the widgets beside it',
  async () => {
    const l = await open();
    try {
      const { page } = l;
      const column = await shown(page, '#side > .box[data-box="boards"]'),
        tools = await shown(page, '#tools');
      assert.ok(!(await box(page, '#rail')), 'the rail is hidden while the column shows');
      await press(page, 'Alt+l');
      const rail = await shown(page, '#rail');
      near(rail.l, column.l, 'the rail starts where the column did, from the left');
      near(rail.t, column.t, 'and from the top');
      assert.ok(rail.w < column.w / 2, `it is narrow (${rail.w})`);
      for (const k of ['boards', 'layers', 'colors'])
        assert.ok(!(await box(page, `#side > .box[data-box="${k}"]`)), `the ${k} widget is folded away`);
      // Unsorted and Zoom stay in the right column while the toolbar is a column, so the rail has no button for them
      assert.deepStrictEqual(
        await page.$$eval('#rail [data-rail]', bs => bs.filter(b => b.checkVisibility()).map(b => b.dataset.rail)),
        ['boards', 'layers', 'colors'],
        'its buttons are for the widgets in this column',
      );
      assert.ok(await box(page, '#tray'), 'Unsorted still shows in the right column');
      const after = await shown(page, '#tools');
      near(after.l, tools.l, 'the toolbar is where it was');
      near(after.t, rail.t, 'level with the rail');
      const title = await shown(page, '.top');
      assert.ok(title.l >= rail.r + 12, `the title (${title.l}) clears the rail (${rail.r})`);

      await page.click('#rail [data-rail="layers"]');
      await still(page);
      const layers = await shown(page, '#side > .box[data-box="layers"]');
      assert.ok(layers.l >= rail.r + 8, `Layers opens beside the rail (${layers.l} against ${rail.r})`);
      near(layers.t, rail.t, 'level with its top');
      assert.strictEqual(
        await page.$eval('#rail [data-rail="layers"]', b => b.getAttribute('aria-expanded')),
        'true',
        'its button says so',
      );
      await page.click('#rail [data-rail="layers"]');
      await still(page);
      assert.ok(!(await box(page, '#side > .box[data-box="layers"]')), 'the same button closes it');

      // folding the rail away takes what it opened with it
      await page.click('#rail [data-rail="colors"]');
      await still(page);
      assert.ok(await box(page, '#side > .box[data-box="colors"]'), 'Board colours opens');
      await press(page, 'Alt+l');
      assert.strictEqual(await page.$$eval('.rail-pop', ps => ps.length), 0, 'nothing is left open');
      const back = await shown(page, '#side > .box[data-box="boards"]');
      near(back.l, column.l, 'the column comes back where it was');
      near(back.t, column.t, 'and from the top');
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  },
);

await c.check(
  'with the toolbar a rail it is one column at its usual place, and with both the rails are level',
  async () => {
    const l = await open();
    try {
      const { page } = l;
      const before = await shown(page, '#tools');
      await press(page, 'Alt+r');
      const lefts = () =>
        page.$$eval('#tools > button', bs => [
          ...new Set(bs.filter(b => b.checkVisibility()).map(b => Math.round(b.getBoundingClientRect().left))),
        ]);
      const tools = await shown(page, '#tools');
      assert.strictEqual((await lefts()).length, 1, `its tools are in one column (${await lefts()})`);
      assert.ok(tools.w < before.w / 2, `it is narrow (${tools.w} against ${before.w})`);
      near(tools.r, before.r, 'its right edge is where it was');
      near(tools.t, before.t, 'and its top');
      assert.ok(!(await box(page, '#rail')), 'the left column stays a column');
      assert.ok(await box(page, '#side > .box[data-box="layers"]'), 'with its widgets');
      await press(page, 'Alt+l');
      const rail = await shown(page, '#rail');
      near(rail.w, tools.w, 'the rail is as wide as the toolbar');
      near(rail.t, tools.t, 'and level with it');
      await press(page, 'Alt+r');
      const wide = await shown(page, '#tools');
      near(wide.w, before.w, 'the toolbar is as wide as it was when it is a column again');
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  },
);

await c.check(
  'with both rails a new card lands right of the left one and the selection bar keeps clear of both',
  async () => {
    const l = await open();
    try {
      const { page } = l;
      await press(page, 'Alt+b');
      const rail = await shown(page, '#rail'),
        tools = await shown(page, '#tools');
      const id = await page.evaluate(() => window.__fenmyr.newNote());
      await page.keyboard.press('Escape');
      await still(page);
      const card = await shown(page, `#cards [data-id="${id}"]`);
      assert.ok(card.l > rail.r, `the new card starts at ${card.l}, right of the rail at ${rail.r}`);
      // the note at the board's top left, its bar just under it and as low as the rail runs: the bar is wider than the note
      await page.evaluate(() => {
        Object.assign(window.__fenmyr.view, { x: 110, y: 30, z: 1 });
        window.__fenmyr.applyView(0);
        window.__fenmyr.selectOnly(['n']);
      });
      await page.waitForFunction(() => document.getElementById('selbar')?.checkVisibility());
      await still(page);
      const bar = await shown(page, '#selbar');
      assert.ok(bar.t < rail.b, `the bar (${bar.t}) is as low as the rail runs (${rail.b})`);
      assert.ok(bar.l >= rail.r, `the selection bar starts at ${bar.l}, right of the left rail at ${rail.r}`);
      assert.ok(bar.r <= tools.l, `and ends at ${bar.r}, left of the toolbar's rail at ${tools.l}`);
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  },
);

// the looks that are not raised; the raised one is above, and tests/railRight.ts holds the right rail in it
const LOOKS = [
  ['Clear', { theme: 'light', lightTheme: 'clear' }],
  ['Lantern', { theme: 'dark', darkTheme: 'lantern' }],
  ['Glass', { theme: 'light', glassPanels: true }],
  ['Glass in dark', { theme: 'dark', glassPanels: true }],
] as const;

// what draws a surface: its radius and shadow, and the two layers that .vitre paints its fill and blur on
const surface = (page: Page, sel: string) =>
  page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`nothing matches ${sel}`);
    const own = getComputedStyle(el);
    const layer = (which: '::before' | '::after') => {
      const s = getComputedStyle(el, which);
      return [s.backdropFilter, s.backgroundImage, s.backgroundColor, s.borderTopLeftRadius].join(' | ');
    };
    return {
      radius: own.borderTopLeftRadius,
      shadow: own.boxShadow,
      before: layer('::before'),
      after: layer('::after'),
    };
  }, sel);

for (const [look, settings] of LOOKS) {
  await c.check(
    `${look}: both rails sit where the columns started, level, and Layers opens beside the left one`,
    async () => {
      const l = await open(settings);
      try {
        const { page } = l;
        const column = await shown(page, '#side > .box[data-box="boards"]'),
          tools = await shown(page, '#tools');
        const resting = await page.$eval('#side > .box[data-box="layers"]', el => getComputedStyle(el).boxShadow);
        await press(page, 'Alt+b');
        const rail = await shown(page, '#rail'),
          bar = await shown(page, '#tools');
        near(rail.l, column.l, 'the rail starts where the column did, from the left');
        near(rail.t, column.t, 'and from the top');
        assert.ok(rail.w < column.w / 2, `it is narrow (${rail.w})`);
        near(bar.r, tools.r, 'the toolbar keeps its right edge');
        near(bar.t, tools.t, 'and its top');
        near(bar.w, rail.w, 'and is as wide as the rail');
        const lefts = await page.$$eval('#tools > button', bs => [
          ...new Set(bs.filter(b => b.checkVisibility()).map(b => Math.round(b.getBoundingClientRect().left))),
        ]);
        assert.strictEqual(lefts.length, 1, `its tools are in one column (${lefts})`);
        const title = await shown(page, '.top');
        assert.ok(title.l >= rail.r + 12, `the title (${title.l}) clears the rail (${rail.r})`);

        await page.click('#rail [data-rail="layers"]');
        await still(page);
        const layers = await shown(page, '#side > .box[data-box="layers"]');
        assert.ok(layers.l >= rail.r + 8, `Layers opens beside the rail (${layers.l} against ${rail.r})`);
        near(layers.t, rail.t, 'level with its top');
        // a popup floats over the board, so it casts the shade a popup does, and its panel is drawn
        const pop = await page.$eval('.rail-pop', el => ({
          shadow: getComputedStyle(el).boxShadow,
          fill: getComputedStyle(el, '::after').backgroundColor,
        }));
        assert.notStrictEqual(pop.shadow, 'none', 'the popup has a shadow');
        assert.notStrictEqual(pop.shadow, resting, 'the shade of a popup, not of a widget at rest');
        assert.notStrictEqual(pop.fill, 'rgba(0, 0, 0, 0)', 'and a panel of its own');
        assert.deepStrictEqual(l.errors, [], 'no page errors');
      } finally {
        await l.close();
      }
    },
  );

  await c.check(`${look}: both rails have the toolbar's fill, blur, radius and shadow`, async () => {
    const l = await open(settings);
    try {
      const { page } = l;
      await press(page, 'Alt+b');
      const tools = await surface(page, '#tools');
      assert.deepStrictEqual(await surface(page, '#rail'), tools, 'the left rail');
      assert.ok(await box(page, '#railR'), 'the right rail shows');
      assert.deepStrictEqual(await surface(page, '#railR'), tools, 'the right rail');
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  });
}

await c.check('Clear: a prototype board has both rails and the columns are folded away', async () => {
  const l = await open({ theme: 'light', lightTheme: 'clear' });
  try {
    const { page } = l;
    await openPrototype(page, freshRepo('fenmyr-rail-looks-').repo);
    await still(page);
    const rail = await shown(page, '#rail'),
      tools = await shown(page, '#tools');
    assert.ok(!(await box(page, '#side > .box[data-box="boards"]')), 'the board list is folded into the rail');
    near(tools.t, rail.t, 'the toolbar is level with the rail');
    near(tools.w, rail.w, 'and as wide');
    await page.click('#rail [data-rail="boards"]');
    await still(page);
    const boards = await shown(page, '#side > .box[data-box="boards"]');
    assert.ok(boards.l >= rail.r + 8, `the board list opens beside the rail (${boards.l} against ${rail.r})`);
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

await c.check('a phone has no rail in any look, whatever is folded', async () => {
  const l = await open({ theme: 'light', lightTheme: 'clear', railL: true, railR: true });
  try {
    const { page } = l;
    await l.app.evaluate(({ BrowserWindow }) => {
      const [win] = BrowserWindow.getAllWindows();
      if (!win) throw new Error('no window');
      win.setSize(600, 900);
    });
    await page.waitForFunction(() => document.body.classList.contains('phone'));
    await still(page);
    assert.ok(!(await box(page, '#rail')) && !(await box(page, '#railR')), 'no rail');
    assert.ok(!(await box(page, '#side')) && !(await box(page, '#sideR')), 'and no column');
    assert.deepStrictEqual(l.errors, [], 'no page errors');
  } finally {
    await l.close();
  }
});

c.done();
console.log('railLayout ok');
