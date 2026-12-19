// The offer to name a sketch (#564, C1). With the Pen put away after a sketch of loose strokes, a faint dashed outline 14 px
// round them appears with a chip, Name this sketch, and a small × for Not now. It is not there while a stroke is being
// drawn, a click on the chip makes a sketch section round exactly those strokes and opens its name, and × or Escape
// takes it down, as does any change to the board or going to another board. A sketch is offered once, even after a
// restart, and never when its strokes sit in a section already. Name sketch on all the strokes of a sketch section opens
// that section's name, not a second section. tests/sketchIdleOffer.ts covers the offer after the Pen rests.
import assert from 'node:assert';
import { sketchesOf } from '../src/shared/sketches.ts';
import { launch } from './support/launch.ts';
import { still } from './support/settled.ts';

type P = [number, number];
const PAD = 14;
const SHOWN = '#sketchNudge .sn-box';
const NAME = '#sketchNudge [data-nudge="name"]';
const NOT_NOW = '#sketchNudge [data-nudge="dismiss"]';

const stroke = (id: string, x: number, y: number) => ({
  id,
  type: 'drawing',
  x,
  y,
  w: 80,
  h: 40,
  ow: 80,
  oh: 40,
  pts: [
    [5, 5, 0],
    [75, 35, 120],
  ],
});
const board = {
  id: 'nu',
  name: 'Nudge',
  cards: [
    { id: 'named', type: 'section', x: 600, y: 150, w: 260, h: 180, r: 0, name: 'Login', look: 'sketch' },
    stroke('in1', 630, 190),
    stroke('in2', 740, 260),
    { id: 'n1', type: 'note', x: 900, y: 200, w: 160, h: 100, body: 'A note' },
  ],
  links: [],
  tray: [],
  view: { x: 80, y: 60, z: 1 },
};
const other = { id: 'other', name: 'Other', cards: [], links: [], tray: [] };

const l = await launch({ boards: [board, other], open: 'nu' });
const { page } = l;
// wide enough that no group tucks into ···, so Name sketch is on the bar to be found
await l.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(2600, 900));
await still(page);
// the app fits a board to the window as it opens, so the view is set to where the strokes below are drawn
const fit = async () => {
  await page.evaluate(() => {
    Object.assign(window.__fenmyr.view, { x: 80, y: 60, z: 1 });
    window.__fenmyr.applyView();
  });
  await still(page);
};
await fit();

async function check(name: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
}

// ---------- driving the Pen the way a person does: P, the mouse down and along and up, then Done ----------
const screen = ([x, y]: P) =>
  page.evaluate(
    at => {
      const r = document.getElementById('stage')?.getBoundingClientRect(),
        v = window.__fenmyr.view;
      if (!r) throw new Error('no stage');
      return { x: r.left + v.x + at.x * v.z, y: r.top + v.y + at.y * v.z };
    },
    { x, y },
  );
// leaves the button down at the end of the path
async function begin(path: P[]) {
  const [first, ...rest] = path;
  if (!first) return;
  const a = await screen(first);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (const p of rest) {
    const b = await screen(p);
    await page.mouse.move(b.x, b.y, { steps: 4 });
  }
}
async function draw(path: P[]) {
  await begin(path);
  await page.mouse.up();
}
const penOn = async () => {
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
  await page.keyboard.press('p');
  await page.waitForFunction(() => document.getElementById('drawbar')?.hidden === false);
};
const penAway = async () => {
  await page.click('#drawbar [data-db="done"]');
  await page.waitForFunction(() => document.getElementById('drawbar')?.hidden === true);
};

const drawingIds = () =>
  page.evaluate(() => window.__fenmyr.board.cards.flatMap(c => (c.type === 'drawing' ? c.id : [])));
const cardCount = () => page.evaluate(() => window.__fenmyr.board.cards.length);
const sectionIds = () =>
  page.evaluate(() => window.__fenmyr.board.cards.flatMap(c => (c.type === 'section' ? c.id : [])));
const newStrokes = async (before: string[]) => (await drawingIds()).filter(id => !before.includes(id));
// the nudge shows the moment the Pen is put away, so what is there right after is what a person sees
const nudgeShown = () => page.evaluate(sel => !!document.querySelector(sel), SHOWN);
const gone = () => page.waitForFunction(sel => !document.querySelector(sel), SHOWN);

// the strokes' box with 14 px round it, where the section a click makes would go, on screen
const around = (ids: string[]) =>
  page.evaluate(
    ({ ids, pad }) => {
      const r = document.getElementById('stage')?.getBoundingClientRect(),
        v = window.__fenmyr.view,
        cs = window.__fenmyr.board.cards.filter(c => ids.includes(c.id));
      if (!r) throw new Error('no stage');
      const x0 = Math.min(...cs.map(c => c.x)),
        y0 = Math.min(...cs.map(c => c.y)),
        x1 = Math.max(...cs.map(c => c.x + c.w)),
        y1 = Math.max(...cs.map(c => c.y + c.h));
      return {
        x: r.left + v.x + (x0 - pad) * v.z,
        y: r.top + v.y + (y0 - pad) * v.z,
        w: (x1 - x0 + pad * 2) * v.z,
        h: (y1 - y0 + pad * 2) * v.z,
      };
    },
    { ids, pad: PAD },
  );
const outline = () =>
  page.evaluate(sel => {
    const r = document.querySelector(sel)?.getBoundingClientRect();
    return r && { x: r.left, y: r.top, w: r.width, h: r.height };
  }, SHOWN);
async function assertAround(ids: string[], why: string) {
  const want = await around(ids),
    have = await outline();
  assert(have, `${why}: the outline is there`);
  for (const k of ['x', 'y', 'w', 'h'] as const)
    assert(Math.abs(have[k] - want[k]) <= 1.5, `${why}: ${k} is ${have[k]}, not ${want[k]}`);
}

// a sketch of three strokes drawn at x 300 to 460, y 200 to 300, a fourth closing it while the button is held
const BOX: P[][] = [
  [
    [300, 200],
    [460, 200],
  ],
  [
    [460, 200],
    [460, 300],
  ],
  [
    [460, 300],
    [300, 300],
  ],
];
const CLOSING: P[] = [
  [300, 300],
  [300, 200],
];
// one stroke each, far from every other sketch
const LONE: { b: P[]; c: P[]; d: P[]; e: P[] } = {
  b: [
    [300, 450],
    [360, 480],
    [420, 450],
  ],
  c: [
    [600, 450],
    [650, 490],
    [700, 450],
  ],
  d: [
    [900, 450],
    [950, 490],
    [1000, 450],
  ],
  e: [
    [1100, 250],
    [1150, 290],
    [1200, 250],
  ],
};
const offered = () => page.evaluate(() => localStorage.getItem('fenmyr:sketchNudged'));

let boxIds: string[] = [];
let bIds: string[] = [];

await check(
  'no offer while a stroke is being drawn, then one round all four strokes once the Pen is put away',
  async () => {
    const before = await drawingIds();
    await penOn();
    for (const s of BOX) await draw(s);
    assert.strictEqual(await nudgeShown(), false, 'three strokes in, the Pen still in hand: nothing yet');
    await begin(CLOSING);
    assert.strictEqual(await nudgeShown(), false, 'with the fourth stroke still being drawn: nothing');
    await page.mouse.up();
    boxIds = await newStrokes(before);
    assert.strictEqual(boxIds.length, 4, 'four strokes drawn');
    await penAway();
    await page.waitForSelector(NAME);
    assert.strictEqual((await page.locator(NAME).textContent())?.trim(), 'Name this sketch');
    assert.strictEqual(
      await page.locator(NOT_NOW).getAttribute('aria-label'),
      'Not now',
      'the × is Not now to a reader',
    );
    assert.strictEqual(await page.locator(NAME).evaluate(el => getComputedStyle(el).fontSize), '12px', 'tag-sized');
    await assertAround(boxIds, 'round all four strokes');
    assert.ok(JSON.parse((await offered()) ?? '[]').includes(boxIds[0]), 'the sketch is kept as offered');
  },
);

await check('a click on the chip makes a sketch section round exactly those strokes, open for its name', async () => {
  const had = await sectionIds();
  await page.click(NAME);
  await gone();
  await page.waitForFunction(
    n => window.__fenmyr.board.cards.filter(c => c.type === 'section').length === n,
    had.length + 1,
  );
  const made = (await sectionIds()).find(id => !had.includes(id)) ?? '';
  const cards = await page.evaluate(() => window.__fenmyr.board.cards);
  const sec = cards.find(c => c.id === made);
  assert(sec && sec.type === 'section', 'a section was made');
  assert.strictEqual(sec.look, 'sketch', 'a light one');
  assert.deepStrictEqual(
    sketchesOf(cards).find(k => k.in?.id === made)?.strokes,
    boxIds,
    'holding exactly the four strokes',
  );
  await page.waitForFunction(
    id => window.__fenmyr.editing === id && !!document.activeElement?.matches('.card.section .sec-name .text'),
    made,
  );
  await page.keyboard.type('Box');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
});

await check(
  'a second sketch far away is offered, × takes it down, and the Pen on and off again offers nothing',
  async () => {
    const before = await drawingIds(),
      cards = await cardCount();
    await penOn();
    await draw(LONE.b);
    bIds = await newStrokes(before);
    await penAway();
    await page.waitForSelector(NAME);
    await assertAround(bIds, 'round the second sketch');
    await page.click(NOT_NOW);
    await gone();
    assert.strictEqual(await cardCount(), cards + 1, 'only its stroke was added: × makes no section or note');
    await penOn();
    await penAway();
    assert.strictEqual(await nudgeShown(), false, 'no new stroke, so no offer');
  },
);

await check('strokes drawn inside a named sketch section are not offered', async () => {
  await penOn();
  await draw([
    [650, 225],
    [700, 232],
  ]);
  await penAway();
  assert.strictEqual(await nudgeShown(), false, 'the section is its container');
});

await check('Name sketch on all the strokes of a sketch section opens its name and adds no section', async () => {
  const had = await sectionIds();
  // the two it began with and the one drawn into it since: some of them would make a sketch inside it (tests/sketchNest.ts)
  const held = sketchesOf(await page.evaluate(() => window.__fenmyr.board.cards)).find(s => s.in?.id === 'named');
  assert.strictEqual(held?.strokes.length, 3, 'three strokes are in the section');
  await page.evaluate(ids => window.__fenmyr.selectOnly(ids), held?.strokes ?? []);
  await page.waitForSelector('#selbar [data-sb="sketch"]');
  await still(page);
  await page.click('#selbar [data-sb="sketch"]');
  await page.waitForFunction(
    () => window.__fenmyr.editing === 'named' && !!document.activeElement?.matches('.card.section .sec-name .text'),
  );
  assert.deepStrictEqual(await sectionIds(), had, 'no section was added');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__fenmyr.editing === null);
});

await check('Escape takes the offer down', async () => {
  await penOn();
  await draw(LONE.c);
  await penAway();
  await page.waitForSelector(NAME);
  await page.keyboard.press('Escape');
  await gone();
});

await check('a change to the board takes the offer down', async () => {
  await penOn();
  await draw(LONE.d);
  await penAway();
  await page.waitForSelector(NAME);
  await page.evaluate(() => window.__fenmyr.selectOnly(['n1']));
  await page.keyboard.press('Delete');
  await gone();
});

await check('going to another board takes the offer down, and it does not come back', async () => {
  await penOn();
  await draw(LONE.e);
  await penAway();
  await page.waitForSelector(NAME);
  await page.evaluate(() => window.__fenmyr.openBoard('other'));
  await gone();
  await page.evaluate(() => window.__fenmyr.openBoard('nu'));
  await page.waitForFunction(() => window.__fenmyr.curBoard()?.id === 'nu');
  assert.strictEqual(await nudgeShown(), false, 'back on the board, nothing');
});

await check('a sketch offered before a restart is not offered again', async () => {
  await page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  await still(page);
  await fit();
  const before = await drawingIds();
  await penOn();
  // beside the second sketch, so it joins it
  await draw([
    [430, 470],
    [470, 480],
  ]);
  const added = await newStrokes(before);
  const joined = sketchesOf(await page.evaluate(() => window.__fenmyr.board.cards)).find(k =>
    added.every(id => k.strokes.includes(id)),
  );
  assert.deepStrictEqual(
    joined?.strokes.filter(id => !added.includes(id)),
    bIds,
    'it joined the second sketch',
  );
  await penAway();
  assert.strictEqual(await nudgeShown(), false, 'already offered, so not again');
});

assert.deepStrictEqual(l.errors, [], 'the page logged no error');
await l.close();
console.log('SKETCH NUDGE OK');
