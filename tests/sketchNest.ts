// A sketch inside a sketch (#566, 1e). Naming some of the strokes inside a named sketch's section makes a sketch section
// round just those strokes, inside the outer one and in front of it so its name tab can be clicked, and opens it for its
// name; the outer keeps its name and its strokes that are not in the part. Naming all the strokes the outer holds itself,
// or all of a part's, still opens that section's name, and one Undo takes the part back.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { sketchesOf } from '../src/shared/sketches.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, rect, still } from './support/settled.ts';

const PAD = 14;
// clear of the tree panel at the left, which the board is drawn under
const OX = 300;
const OY = 100;
const shots = process.env.SKETCH_SHOTS;
const stroke = (id: string, x: number, y: number, h = 40): Card => ({
  id,
  type: 'drawing',
  x: x + OX,
  y: y + OY,
  w: 60,
  h,
  ow: 60,
  oh: h,
  pts: [
    [5, 5, 0],
    [55, h - 5, 120],
  ],
});
// a dashboard: a chart at its left corner and a sidebar, and a page apart from it with a part in its middle, which
// leaves each section's name tab on its own, where the dashboard's chart puts its tab right over the dashboard's
const CHART = ['ch1', 'ch2'];
const SIDE = ['sd1', 'sd2'];
const DASH = [...CHART, ...SIDE];
const PART = ['pt1', 'pt2'];
const PAGE = ['lf', ...PART, 'rt'];
// three in a row: the two at its ends reach all four edges of the sketch, and a part that big could not be told from it
const ROW = ['rw1', 'rw2', 'rw3'];
// a layout whose header is at its top left corner and whose other two strokes are its own
const HEADER = ['ly1', 'ly2'];
const LAYOUT = [...HEADER, 'ly3', 'ly4'];
// three in a row of which the middle one is taller than the ends, so a box round the ends holds it too
const TALL = ['tl1', 'tl2', 'tl3'];
const cards: Card[] = [
  stroke('ch1', 100, 100),
  stroke('ch2', 180, 130),
  stroke('sd1', 400, 100),
  stroke('sd2', 480, 130),
  stroke('lf', 100, 400),
  stroke('pt1', 300, 430),
  stroke('pt2', 380, 460),
  stroke('rt', 600, 400),
  stroke('rw1', 100, 250),
  stroke('rw2', 200, 250),
  stroke('rw3', 300, 250),
  stroke('ly1', 100, 550),
  stroke('ly2', 180, 580),
  stroke('ly3', 400, 550),
  stroke('ly4', 480, 580),
  stroke('tl1', 700, 100),
  stroke('tl2', 800, 100, 90),
  stroke('tl3', 900, 100),
];

const l = await launch({
  boards: [{ id: 'nest', name: 'Nest', cards, links: [], tray: [], view: { x: 80, y: 60, z: 1 } }],
  open: 'nest',
});
const { page } = l;
await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(1400, 800));
await still(page);
await page.evaluate(() => {
  Object.assign(window.__fenmyr.view, { x: 80, y: 60, z: 1 });
  window.__fenmyr.applyView();
});
await still(page);

const c = checks();
const boardCards = () => page.evaluate(() => window.__fenmyr.board.cards);
const sections = async () => (await boardCards()).flatMap(k => (k.type === 'section' ? [k] : []));
const sectionNamed = async (name: string) => {
  const s = (await sections()).find(k => k.name === name);
  assert(s, `a section named ${name}`);
  return s;
};
const pick = async (ids: string[]) => {
  await page.evaluate(ids => window.__fenmyr.selectOnly(ids), ids);
  await page.waitForFunction(() => document.getElementById('selbar')?.classList.contains('on'));
  await still(page);
};
const nameOpen = (id: string) =>
  page.waitForFunction(
    id => window.__fenmyr.editing === id && !!document.activeElement?.matches('.card.section .sec-name .text'),
    id,
  );
const nameIt = async (ids: string[], name: string) => {
  const before = (await sections()).length;
  await pick(ids);
  await page.keyboard.press('Control+Alt+g');
  await page.waitForFunction(
    n => !!window.__fenmyr.editing && window.__fenmyr.board.cards.filter(k => k.type === 'section').length === n,
    before + 1,
  );
  const open = await page.evaluate(() => window.__fenmyr.editing);
  assert(open, 'a name is open');
  await nameOpen(open);
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
  await quiet(page, { motion: false });
};
const boxAround = (ids: string[]) => {
  const mine = cards.filter(k => ids.includes(k.id)),
    [x0, y0] = [Math.min(...mine.map(k => k.x)), Math.min(...mine.map(k => k.y))],
    [x1, y1] = [Math.max(...mine.map(k => k.x + k.w)), Math.max(...mine.map(k => k.y + k.h))];
  return [x0 - PAD, y0 - PAD, x1 - x0 + PAD * 2, y1 - y0 + PAD * 2];
};
const boxOf = (s: { x: number; y: number; w: number; h: number }) => [s.x, s.y, s.w, s.h];
// the card a click at this fraction of the element would land in, with nothing selected, so no bar is over the board
const hitAt = async (selector: string, dx = 0.5, dy = 0.5) => {
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await still(page);
  return page.evaluate(
    at => {
      const r = document.querySelector(at.selector)?.getBoundingClientRect();
      if (!r) return null;
      const hit = document.elementFromPoint(r.left + r.width * at.dx, r.top + r.height * at.dy);
      return hit?.closest<HTMLElement>('.card')?.dataset.id ?? null;
    },
    { selector, dx, dy },
  );
};
// the board in Default light or Default dark through Settings' own choice, so every token follows
const shoot = async (mode: 'light' | 'dark', name = 'nest') => {
  if (!shots) return;
  await page.evaluate(m => document.querySelector<HTMLElement>(`[data-seg="theme"] [data-v="${m}"]`)?.click(), mode);
  await quiet(page, { motion: false });
  await page.evaluate(() => window.__fenmyr.selectOnly([]));
  await still(page);
  await page.screenshot({ path: `${shots}/${name}-${mode}.png`, clip: { x: 360, y: 120, width: 760, height: 600 } });
};

await c.check('naming all four strokes of a dashboard makes one sketch section, named Dashboard', async () => {
  await nameIt(DASH, 'Dashboard');
  const dash = await sectionNamed('Dashboard');
  assert.strictEqual(dash.look, 'sketch', 'a sketch section');
  assert.deepStrictEqual(boxOf(dash), boxAround(DASH), '14 px round the four strokes');
  assert.strictEqual((await sections()).length, 1, 'and the only one');
});

await c.check('naming two of its strokes makes a sketch inside it, and the dashboard keeps its name', async () => {
  const dash = await sectionNamed('Dashboard');
  await nameIt(CHART, 'Chart');
  const secs = await sections(),
    chart = await sectionNamed('Chart'),
    after = await sectionNamed('Dashboard');
  assert.strictEqual(secs.length, 2, 'a second section, not a rename of the first');
  assert.strictEqual(chart.look, 'sketch', 'a sketch section');
  assert.notStrictEqual(chart.id, dash.id, 'a section of its own');
  assert.deepStrictEqual(boxOf(chart), boxAround(CHART), '14 px round just the two strokes');
  assert.deepStrictEqual(
    [after.id, after.name, boxOf(after)],
    [dash.id, 'Dashboard', boxOf(dash)],
    'the outer is as it was',
  );
  const found = sketchesOf(await boardCards());
  assert.deepStrictEqual(
    found.find(s => s.in?.id === chart.id)?.strokes,
    CHART,
    'the part holds exactly the two strokes',
  );
  assert.deepStrictEqual(found.find(s => s.in?.id === dash.id)?.strokes, SIDE, 'the dashboard keeps the other two');
});

await c.check('the part is just after its sketch in the cards and on the page, so it is in front', async () => {
  const [dash, chart] = [await sectionNamed('Dashboard'), await sectionNamed('Chart')];
  const ids = (await boardCards()).map(k => k.id);
  assert.strictEqual(ids.indexOf(chart.id), ids.indexOf(dash.id) + 1, 'the part follows the dashboard in cards');
  const inFront = await page.evaluate(
    ([a, b]) => {
      const [outer, inner] = [a, b].map(id => document.querySelector(`#cards [data-id="${id}"]`));
      return !!outer && !!inner && !!(outer.compareDocumentPosition(inner) & Node.DOCUMENT_POSITION_FOLLOWING);
    },
    [dash.id, chart.id],
  );
  assert(inFront, 'and its element follows the dashboard’s');
});

await c.check(
  'a click on the part’s name tab and on its empty room lands in the part, and elsewhere in the dashboard',
  async () => {
    const [dash, chart] = [await sectionNamed('Dashboard'), await sectionNamed('Chart')];
    // the chart sits at the dashboard's corner, so its tab would be right over the dashboard's if it were not moved over
    assert.strictEqual(await hitAt(`#cards [data-id="${chart.id}"] .sec-name`), chart.id, 'the part’s name tab');
    assert.strictEqual(
      await hitAt(`#cards [data-id="${chart.id}"]`, 0.5, 0.95),
      chart.id,
      'the room under its strokes',
    );
    assert.strictEqual(
      await hitAt(`#cards [data-id="${dash.id}"]`, 0.5, 0.9),
      dash.id,
      'the dashboard between the two',
    );
  },
);

await c.check('two strokes that reach every edge of their sketch open its name, not a part as big as it', async () => {
  await nameIt(ROW, 'Row');
  const row = await sectionNamed('Row');
  const before = (await sections()).length;
  await pick(['rw1', 'rw3']);
  await page.keyboard.press('Control+Alt+g');
  await nameOpen(row.id);
  assert.strictEqual((await sections()).length, before, 'no section was made');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
});

await c.check(
  'a part away from the corner has its own tab, and the whole is told apart in light and dark',
  async () => {
    await nameIt(PAGE, 'Page');
    await nameIt(PART, 'Part');
    const [page1, part] = [await sectionNamed('Page'), await sectionNamed('Part')];
    assert.deepStrictEqual(boxOf(part), boxAround(PART), '14 px round the two strokes in the middle');
    assert.strictEqual(await hitAt(`#cards [data-id="${part.id}"] .sec-name`), part.id, 'its tab is clickable');
    assert.strictEqual(await hitAt(`#cards [data-id="${page1.id}"] .sec-name`), page1.id, 'and so is the page’s');
    const pageTab = await rect(page, `#cards [data-id="${page1.id}"] .sec-name`),
      partTab = await rect(page, `#cards [data-id="${part.id}"] .sec-name`);
    assert(pageTab.x + pageTab.width < partTab.x, 'the two tabs do not touch');
    for (const mode of ['light', 'dark'] as const) await shoot(mode);
  },
);

await c.check('naming the strokes the dashboard holds itself, or all of the part’s, opens that name', async () => {
  const [dash, chart] = [await sectionNamed('Dashboard'), await sectionNamed('Chart')];
  const before = (await sections()).length;
  await pick(SIDE);
  await page.keyboard.press('Control+Alt+g');
  await nameOpen(dash.id);
  assert.strictEqual((await sections()).length, before, 'no section was made for the dashboard’s own strokes');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
  await pick(CHART);
  await page.keyboard.press('Control+Alt+g');
  await nameOpen(chart.id);
  assert.strictEqual((await sections()).length, before, 'nor for the part’s');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
  assert.deepStrictEqual(
    (await sections()).map(s => s.name).sort(),
    ['Chart', 'Dashboard', 'Page', 'Part', 'Row'],
    'and every name is as it was',
  );
});

await c.check('one Undo takes the part back and leaves the sketch it was in', async () => {
  const [page1, part] = [await sectionNamed('Page'), await sectionNamed('Part')];
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await page.keyboard.press('Control+z');
  await quiet(page, { motion: false });
  const left = await sections();
  assert(!left.some(s => s.id === part.id), 'the part is gone');
  assert(
    left.some(s => s.id === page1.id && s.name === 'Page'),
    'the page is still named',
  );
});

// the room from the end of the sketch's name tab to the start of the part's, in pixels on the screen
const tabGap = async (outer: string, inner: string) => {
  const [a, b] = [
    await rect(page, `#cards [data-id="${outer}"] .sec-name`),
    await rect(page, `#cards [data-id="${inner}"] .sec-name`),
  ];
  return b.x - (a.x + a.width);
};
const view = (z: number) =>
  page.evaluate(z => {
    Object.assign(window.__fenmyr.view, { x: 80, y: 60, z });
    window.__fenmyr.applyView();
  }, z);

await c.check(
  'a part started at its sketch’s corner has its tab clear of the sketch’s, whatever the name or zoom, and back in its place when moved off',
  async () => {
    const [dash, chart] = [await sectionNamed('Dashboard'), await sectionNamed('Chart')];
    // the strokes of the chart are the sketch's own corner, so both tabs start 10 px in from the same left edge
    assert.strictEqual(chart.x, dash.x, 'the part starts at the sketch’s left edge');
    assert((await tabGap(dash.id, chart.id)) >= 3, 'the part’s tab is right of the sketch’s once both are named');
    assert.strictEqual(await hitAt(`#cards [data-id="${dash.id}"] .sec-name`), dash.id, 'the sketch’s tab is its own');
    assert.strictEqual(await hitAt(`#cards [data-id="${chart.id}"] .sec-name`), chart.id, 'and the part’s is its own');
    for (const mode of ['light', 'dark'] as const) await shoot(mode, 'corner');
    const along = async () =>
      (await rect(page, `#cards [data-id="${chart.id}"] .sec-name`)).x -
      (await rect(page, `#cards [data-id="${chart.id}"]`)).x;
    const before = await along();
    await pick(SIDE);
    await page.keyboard.press('Control+Alt+g');
    await nameOpen(dash.id);
    await page.keyboard.type('Dashboard of the week');
    assert((await tabGap(dash.id, chart.id)) >= 3, 'still clear while the longer name is typed');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__fenmyr.editing === null);
    await quiet(page, { motion: false });
    assert((await tabGap(dash.id, chart.id)) >= 3, 'and clear once it is set');
    const after = await along();
    assert(after > before + 20, `the part’s tab moved further along for the longer name (${before} to ${after})`);
    await view(0.5);
    await still(page);
    assert((await tabGap(dash.id, chart.id)) >= 3, 'clear when the board is zoomed out and the tabs are bigger');
    await view(1);
    await still(page);
    // the tab is the handle for moving a section: take the part down 40 px, off the sketch's tab and still inside the sketch
    const tab = await rect(page, `#cards [data-id="${chart.id}"] .sec-name`),
      [cx, cy] = [tab.x + tab.width / 2, tab.y + tab.height / 2];
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy + 20, { steps: 4 });
    await page.mouse.move(cx, cy + 40, { steps: 4 });
    await page.mouse.up();
    await quiet(page, { motion: false });
    const moved = await sectionNamed('Chart');
    assert(moved.y - chart.y >= 30, `the part was moved down (${chart.y} to ${moved.y})`);
    const card = await rect(page, `#cards [data-id="${chart.id}"]`),
      now = await rect(page, `#cards [data-id="${chart.id}"] .sec-name`);
    assert(Math.abs(now.x - card.x - 10) <= 1, `its tab is in its usual place, 10 px in (${now.x - card.x})`);
  },
);

// the sections there are, for a check that naming made none
const count = async () => (await sections()).length;
// the same keys as nameIt, for a selection that opens a name that is there and makes no section
const opensName = async (ids: string[], section: string) => {
  const before = await count();
  await pick(ids);
  await page.keyboard.press('Control+Alt+g');
  try {
    await page.waitForFunction(() => !!window.__fenmyr.editing);
    assert.strictEqual(await page.evaluate(() => window.__fenmyr.editing), section, 'that section’s name is open');
    assert.strictEqual(await count(), before, 'and no section was made');
  } finally {
    // whatever was found, the name is closed so the check after this one starts clean
    if (await page.evaluate(() => !!window.__fenmyr.editing)) {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.__fenmyr.editing === null);
    }
  }
};

await c.check('strokes from a sketch and from its part that reach all four edges open the sketch’s name', async () => {
  await nameIt(LAYOUT, 'Layout');
  await nameIt(HEADER, 'Header');
  const layout = await sectionNamed('Layout');
  // the header's first stroke and the layout's last one are two levels apart and between them reach every edge
  await opensName(['ly1', 'ly4'], layout.id);
  const after = await sectionNamed('Layout');
  assert.deepStrictEqual(boxOf(after), boxOf(layout), 'and the layout is as it was');
});

await c.check('strokes from both that hold every stroke the sketch has itself open its name', async () => {
  await nameIt(PART, 'Part');
  const home = await sectionNamed('Page');
  // the page's own strokes are at its two ends and one of the part's is in the middle, so the box round the three is
  // smaller than the page's, as the part's other stroke reaches its bottom edge
  await opensName(['lf', 'rt', 'pt1'], home.id);
});

await c.check(
  'a box round strokes at the two ends holds the one between them, so it opens the sketch’s name',
  async () => {
    await nameIt(TALL, 'Tall');
    // smaller than the sketch, as the middle stroke is taller, but it holds that stroke by its middle
    await opensName(['tl1', 'tl3'], (await sectionNamed('Tall')).id);
  },
);

await c.check('strokes from both that leave out one of the sketch’s own make a sketch of their own', async () => {
  const before = await count();
  await nameIt(['lf', 'pt1'], 'Left');
  assert.strictEqual(await count(), before + 1, 'a section was made');
  assert.deepStrictEqual(boxOf(await sectionNamed('Left')), boxAround(['lf', 'pt1']), 'round just the two strokes');
});

assert.deepStrictEqual(l.errors, [], 'the page logged no error');
await l.close();
c.done();
console.log('SKETCH NEST OK');
