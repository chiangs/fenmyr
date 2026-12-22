// A normal board's right side folds where it stands (⌥R): Unsorted and Zoom stay on the right as buttons in a rail of their
// own under the toolbar, and the left column is not touched. A widget and the zoom menu open left of that rail and inside
// the window, one popup across both rails; the rails follow an arrangement of the person's own and what they turn off; a
// widget dragged onto the folded side becomes its last button; a prototype board in between changes nothing; and in a
// 600 px window, with Myra's chat open too, the rail and its popup stay on screen. tests/railLayout.ts has the other looks.
import assert from 'node:assert';
import type { Page } from 'playwright';
import { checks } from './support/checks.ts';
import { type Board, type Launched, launch } from './support/launch.ts';
import { freshRepo, openPrototype } from './support/prototype.ts';
import { still } from './support/settled.ts';

const note = { type: 'note', x: 0, y: 0, w: 220, h: 120, r: 0, color: 'butter' };
const tray = Array.from({ length: 12 }, (_, i) => ({ ...note, id: `t${i}`, title: `Idea ${i}` }));
const board: Board = {
  id: 'b',
  name: 'B',
  cards: [{ ...note, id: 'n', title: 'A note' }],
  wires: [],
  tray,
  view: { x: 300, y: 200, z: 1 },
};
type Layout = { left: string[]; right: string[] };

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
const press = async (page: Page, keys: string) => {
  await page.keyboard.press(keys);
  await still(page);
};
const click = async (page: Page, sel: string) => {
  await page.click(sel);
  await still(page);
};

// what shows on each side, top to bottom: the widgets of an open column, and the buttons of a rail
const sides = (page: Page) =>
  page.evaluate(() => {
    const seen = (sel: string, name: (el: HTMLElement) => string | undefined) =>
      [...document.querySelectorAll<HTMLElement>(sel)].filter(el => el.checkVisibility()).map(name);
    const widgets = (id: string) => seen(`#${id} > :is(.box, .tray)`, el => el.dataset.box ?? el.id);
    const buttons = (id: string) => seen(`#${id} [data-rail]`, el => el.dataset.rail);
    return { left: widgets('side'), leftRail: buttons('rail'), right: widgets('sideR'), rightRail: buttons('railR') };
  });
const OPEN = {
  left: ['boards', 'layers', 'colors'],
  leftRail: [],
  right: ['tray', 'zoom'],
  rightRail: [],
};
const savedLayout = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}').layout ?? null);

const size = async (l: Launched, w: number, h: number) => {
  await l.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0]?.setSize(w, h), [w, h] as const);
  await l.page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [w, h] as const);
  await still(l.page);
};

const c = checks();
// a check on a page of its own, with the errors the page raised
const on = (name: string, settings: Record<string, unknown>, run: (l: Launched) => Promise<void>) =>
  c.check(name, async () => {
    const l = await launch({ boards: [board], open: 'b', settings: { keys: false, theme: 'light', ...settings } });
    try {
      await still(l.page);
      await run(l);
      assert.deepStrictEqual(l.errors, [], 'no page errors');
    } finally {
      await l.close();
    }
  });

await on('⌥R keeps Unsorted and Zoom on the right, as buttons in a rail under the toolbar', {}, async ({ page }) => {
  assert.deepStrictEqual(await sides(page), OPEN, 'both sides start open');
  const at = () => Promise.all(['boards', 'layers', 'colors'].map(k => shown(page, `#side > .box[data-box="${k}"]`)));
  const left = await at(),
    unsorted = await shown(page, '#tray'),
    wide = await shown(page, '#tools');
  const gap = unsorted.t - wide.b;
  await press(page, 'Alt+r');
  assert.deepStrictEqual(await sides(page), { ...OPEN, right: [], rightRail: ['tray', 'zoom'] });
  assert.deepStrictEqual(await at(), left, 'the left column is where it was');
  const tools = await shown(page, '#tools'),
    rail = await shown(page, '#railR');
  near(rail.r, tools.r, 'its right edge is level with the toolbar’s');
  near(rail.w, tools.w, 'it is as wide');
  near(rail.t - tools.b, gap, 'and as far under it as the column was');
  assert.strictEqual(await page.textContent('#railCount'), '12', 'Unsorted’s button counts its ideas');
  // the look's surface: the fill and light that .vitre paints, the radius and the shade
  const surface = (sel: string) =>
    page.$eval(sel, el => {
      const s = getComputedStyle(el),
        v = getComputedStyle(el, '::after');
      return [s.borderRadius, s.boxShadow, s.backgroundColor, v.backgroundColor, v.boxShadow];
    });
  assert.deepStrictEqual(await surface('#railR'), await surface('#tools'), 'and has its surface');
  await press(page, 'Alt+r');
  assert.deepStrictEqual(await sides(page), OPEN, 'the second press brings the same widgets back in the same order');
  assert.deepStrictEqual(await shown(page, '#tray'), unsorted, 'where they were');
});

await on('a popup opens left of the right rail, one at a time across both rails', {}, async ({ page }) => {
  await press(page, 'Alt+b');
  const expanded = () =>
    page.$$eval('.rail [data-rail][aria-expanded="true"]', bs => bs.map(b => b.getAttribute('data-rail')));
  await click(page, '#railR [data-rail="tray"]');
  const rail = await shown(page, '#railR'),
    pop = await shown(page, '#tray');
  near(rail.l - pop.r, 12, 'Unsorted opens 12 px left of the rail');
  near(pop.t, rail.t, 'level with its top');
  assert.ok(pop.b <= 900, `and inside the window (${pop.b})`);
  assert.deepStrictEqual(await expanded(), ['tray']);

  await click(page, '#rail [data-rail="layers"]');
  assert.ok(!(await box(page, '#tray')), 'opening Layers on the left closes Unsorted on the right');
  assert.ok(await box(page, '#side > .box[data-box="layers"]'), 'and Layers shows');
  assert.deepStrictEqual(await expanded(), ['layers']);
  await click(page, '#railR [data-rail="tray"]');
  assert.deepStrictEqual(await expanded(), ['tray'], 'and the other way round');

  await press(page, 'Escape');
  assert.deepStrictEqual(await expanded(), [], 'Escape closes it');
  assert.strictEqual(
    await page.evaluate(() => document.activeElement?.getAttribute('data-rail')),
    'tray',
    'and gives the focus back to its button',
  );

  // with the left open, a press in its column is outside the right rail's popup
  await press(page, 'Alt+l');
  await click(page, '#railR [data-rail="tray"]');
  await click(page, '#side > .box[data-box="layers"] > header .label');
  assert.deepStrictEqual(await expanded(), [], 'a press in the open left column closes it');

  await click(page, '#railR [data-rail="tray"]');
  await press(page, 'Alt+r');
  assert.strictEqual(await page.$$eval('.rail-pop', ps => ps.length), 0, 'opening the side again closes it too');
  assert.deepStrictEqual(await sides(page), OPEN);
});

await on('the zoom menu and the tooltips stay in the window beside the right rail', {}, async ({ page }) => {
  await press(page, 'Alt+r');
  await page.hover('#railZoom');
  await page.waitForSelector('#tipLayer.on');
  await still(page);
  const tip = await shown(page, '#tipLayer'),
    button = await shown(page, '#railZoom');
  near(tip.r, button.r, 'the tooltip ends level with its button');
  await click(page, '#railZoom');
  const menu = await shown(page, '#rowMenu.zoom-menu'),
    rail = await shown(page, '#railR');
  near(rail.l - menu.r, 12, 'the menu opens 12 px left of the rail');
  near(menu.t, button.t, 'level with its button');
  assert.ok(menu.l >= 0 && menu.b <= 900, 'inside the window');
});

const OWN: Layout = { left: ['colors'], right: ['zoom', 'layers', 'tray'] };
await on('each rail has the buttons of its own side, in the person’s order', { layout: OWN }, async ({ page }) => {
  await press(page, 'Alt+b');
  assert.deepStrictEqual(await sides(page), {
    left: [],
    leftRail: ['boards', 'colors'],
    right: [],
    rightRail: ['zoom', 'layers', 'tray'],
  });
  await click(page, '#railR [data-rail="layers"]');
  const pop = await shown(page, '#sideR > .box[data-box="layers"]'),
    rail = await shown(page, '#railR');
  near(rail.l - pop.r, 12, 'Layers opens left of the right rail');
});

const ALL_LEFT: Layout = { left: ['layers', 'colors', 'tray', 'zoom'], right: [] };
await on('with no widget on the right there is no empty rail', { layout: ALL_LEFT, railR: true }, async ({ page }) => {
  assert.ok(!(await box(page, '#railR')), 'none are kept there');
  assert.ok((await shown(page, '#tools')).w < 100, 'and the toolbar is one column all the same');
});
await on('nor with the right’s widgets turned off', { railR: true }, async ({ page }) => {
  await page.click('#gearBtn');
  await click(page, '#setTabs [data-tab="layout"]');
  await click(page, '[data-set="wZoom"]');
  assert.deepStrictEqual((await sides(page)).rightRail, ['tray'], 'Zoom’s button goes with its widget');
  await click(page, '[data-set="wTray"]');
  assert.ok(!(await box(page, '#railR')), 'and the rail with its last button');
  await click(page, '[data-set="wTray"]');
  assert.deepStrictEqual((await sides(page)).rightRail, ['tray'], 'and comes back with it');
});

// lifts a widget by its title and lets it go on the box a folded side offers
const dropOn = async (page: Page, widget: string, column: string) => {
  const h = await shown(page, `.side > .box[data-box="${widget}"] > header .label`);
  await page.mouse.move(h.l + 5, h.t + 5);
  await page.mouse.down();
  await page.mouse.move(h.l + 40, h.t + 40, { steps: 6 });
  assert.strictEqual(await page.$$eval(`#${column} .wg-slot`, s => s.length), 1, 'a folded side offers one box');
  const slot = await shown(page, `#${column} .wg-slot`);
  assert.ok(slot.w >= 40, `wide enough to aim at (${slot.w})`);
  await page.mouse.move((slot.l + slot.r) / 2, (slot.t + slot.b) / 2, { steps: 6 });
  await page.mouse.up();
  await still(page);
  return slot;
};
await on('Layers dragged from the open left onto the folded right is its last button', {}, async ({ page }) => {
  await press(page, 'Alt+r');
  const rail = await shown(page, '#railR');
  const slot = await dropOn(page, 'layers', 'sideR');
  assert.ok(slot.t >= rail.b, 'the box is under the rail');
  assert.deepStrictEqual(await sides(page), {
    left: ['boards', 'colors'],
    leftRail: [],
    right: [],
    rightRail: ['tray', 'zoom', 'layers'],
  });
  assert.deepStrictEqual(await savedLayout(page), { left: ['colors'], right: ['tray', 'zoom', 'layers'] });
  await click(page, '#railR [data-rail="layers"]');
  await shown(page, '#sideR > .box[data-box="layers"]');
});
await on('and onto a folded side that has no widget yet', { layout: ALL_LEFT, railR: true }, async ({ page }) => {
  await dropOn(page, 'layers', 'sideR');
  assert.deepStrictEqual((await sides(page)).rightRail, ['layers']);
});
await on('the other way too: Zoom from the open right onto the folded left', {}, async ({ page }) => {
  await press(page, 'Alt+l');
  await dropOn(page, 'zoom', 'side');
  const now = await sides(page);
  assert.deepStrictEqual([now.leftRail, now.right], [['boards', 'layers', 'colors', 'zoom'], ['tray']]);
});

await on('a prototype board in between has one rail, and the right one is back after it', {}, async ({ page }) => {
  await press(page, 'Alt+r');
  const before = await sides(page);
  await openPrototype(page, freshRepo('fenmyr-rail-right-').repo);
  await still(page);
  assert.deepStrictEqual(await sides(page), {
    left: [],
    leftRail: ['boards', 'layers', 'colors', 'tray', 'zoom'],
    right: [],
    rightRail: [],
  });
  assert.ok(!(await box(page, '#railR')), 'nothing is drawn on its right');
  await click(page, '#railZoom');
  const menu = await shown(page, '#rowMenu.zoom-menu'),
    rail = await shown(page, '#rail');
  near(menu.l - rail.r, 12, 'its zoom menu opens right of its rail');
  await press(page, 'Escape');
  await page.evaluate(() => window.__fenmyr.openBoard('b'));
  await page.waitForFunction(() => !document.body.classList.contains('proto'));
  await still(page);
  assert.deepStrictEqual(await sides(page), before, 'the normal board is as it was left');
});

// narrow enough that the popup reaches over Myra's joined chat, then that the chat reaches under the rail itself
for (const width of [1100, 740])
  await on(`at ${width} × 600 the rail and its popup stay on screen, with the open chat too`, {}, async l => {
    const { page } = l;
    await press(page, 'Alt+r');
    await size(l, width, 600);
    await click(page, '#railR [data-rail="tray"]');
    const rail = await shown(page, '#railR'),
      alone = await shown(page, '#tray');
    assert.ok(rail.b <= 600, `the rail ends in the window (${rail.b})`);
    assert.ok(alone.b <= 600, `and so does Unsorted (${alone.b})`);
    assert.ok(
      await page.$eval('#trayList', el => el.scrollHeight > el.clientHeight),
      'which scrolls the ideas it has no room for',
    );
    await press(page, 'Escape');
    await click(page, '#mPill');
    await click(page, '#railR [data-rail="tray"]');
    assert.deepStrictEqual(await shown(page, '#tray'), alone, 'with the chat open it is as tall');
    const top = await page.evaluate(() => {
      const c = document.getElementById('mChat')?.getBoundingClientRect(),
        u = document.getElementById('tray')?.getBoundingClientRect();
      if (!c || !u || c.right <= u.left) return 'they do not meet';
      const x = (u.left + Math.min(u.right, c.right)) / 2,
        el = document.elementFromPoint(x, (u.top + u.bottom) / 2);
      return el?.closest('#tray') ? 'Unsorted' : 'the chat';
    });
    assert.strictEqual(top, 'Unsorted', 'and it is drawn over the chat');
  });

c.done();
console.log('railRight ok');
