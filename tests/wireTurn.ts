// The dot in the middle of a selected angled wire's bar moves its turn: a press on it puts the bar on the pointer along the
// wire's axis, up and down or sideways, and writes it when the pointer is let go. The wires that share its end on a card
// follow to one bar, a wire of other cards stays, a drag the system cancels puts every turn back (the ones that were
// unset too), and a reload keeps what was dragged. An L has no bar to turn, so it has no dot.
import assert from 'node:assert';
import { at, centreOf, drawnAngled, note, square } from './support/angledKit.ts';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, still } from './support/settled.ts';
import { wireKit, wiresIn } from './support/wireKit.ts';
import { readBoards } from './support/zipUi.ts';

// one parent over three children, one of whose wires has a turn of its own; a wire between two other cards that shares no
// end with them, and one with a turn; a bar that runs sideways; and an L, with a pin on one card's right edge and one on
// another's top
const board = {
  id: 'turn',
  name: 'Turn',
  color: 'sky',
  cards: [
    note('P', 300, 0),
    note('K1', 0, 300),
    note('K2', 300, 300),
    note('K3', 600, 300),
    note('S', 1000, 0),
    note('T', 1000, 300),
    note('Q', 1000, 600),
    note('R', 1300, 900),
    note('U', 1300, 0),
    note('W', 1700, 40),
    note('M', 0, 600),
    note('N', 500, 900),
  ],
  links: [
    { id: 'o1', a: 'P', b: 'K1', angled: true, arrow: true },
    { id: 'o2', a: 'P', b: 'K2', angled: true, arrow: true },
    { id: 'o3', a: 'P', b: 'K3', angled: true, arrow: true, turn: 0.4 },
    { id: 'os', a: 'S', b: 'T', angled: true, arrow: true },
    { id: 'ow', a: 'Q', b: 'R', angled: true, turn: 0.3, arrow: true },
    { id: 'oh', a: 'U', b: 'W', angled: true },
    { id: 'wl', a: 'M', b: 'N', angled: true, pa: { u: 1, v: 0.5 }, pb: { u: 0.5, v: 0 } },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
};
const l = await launch({ boards: [board], open: 'turn' });
const { page } = l;
const { wireNow, wiresNow, select, onScreen } = wireKit(page);
// a check that fails with the pointer down must not leave it down for the next
const c = checks({ after: () => page.mouse.up() });

const drawn = (id: string) => drawnAngled(page, id);
const centre = (selector: string) => centreOf(page, selector);
// the dot of the selected wire
const dots = page.locator('#wireHandles .w-bend');
// a wire's bar as drawn: the board's y of a Z that runs top to bottom, its x for one that runs sideways
const barAt = async (id: string, key: 'x' | 'y' = 'y') => at((await drawn(id)).pts, 1)[key];
// the bars of the three children, as drawn, as they begin, and whether bars are where they should be
const bars = () => Promise.all(['o1', 'o2', 'o3'].map(id => barAt(id)));
const START = [200, 200, 106 + 0.4 * 188];
const near = (xs: number[], to: number | number[], by = 2) =>
  xs.every((x, i) => Math.abs(x - (typeof to === 'number' ? to : (to[i] ?? Number.NaN))) < by);
const turnsOf = async (names: string[]) => (await wiresNow()).filter(w => names.includes(w.id));

// what a drag of a dot left, to be found again after a reload
let draggedDown: number | undefined;
let draggedAcross: number | undefined;

await c.check('the dot sits in the middle of a Z’s bar, and dragging it puts the bar on the pointer', async () => {
  await select('ow');
  await still(page);
  const { pts } = await drawn('ow');
  const mid = { x: (at(pts, 1).x + at(pts, 2).x) / 2, y: at(pts, 1).y };
  const spot = await onScreen(mid.x, mid.y);
  assert.strictEqual(await dots.count(), 1, 'one dot');
  const dot = await centre('#wireHandles .w-bend');
  assert(Math.abs(dot.x - spot.x) < 1 && Math.abs(dot.y - spot.y) < 1, 'in the middle of the bar');
  const to = await onScreen(mid.x, 800);
  await page.mouse.move(dot.x, dot.y);
  await page.mouse.down();
  await page.mouse.move(dot.x + 20, to.y, { steps: 8 });
  assert(Math.abs((await barAt('ow')) - 800) < 2, 'the bar is on the pointer while it is held');
  await page.mouse.up();
  await quiet(page);
  draggedDown = (await wireNow('ow'))?.turn;
  assert(draggedDown !== undefined && Math.abs(706 + draggedDown * 188 - 800) < 2, `the turn is where the bar is`);
  assert(Math.abs((await barAt('ow')) - 800) < 2, 'and the bar stays after the pointer is let go');
  const disk = readBoards(l.data).find(b => b.id === 'turn');
  const held = wiresIn(disk?.wires).find(w => w.id === 'ow');
  assert.strictEqual(held?.turn, draggedDown, 'and it is written when the pointer is let go');
});

await c.check(
  'a drag the system cancels puts every turn back, the ones that were unset and the one that was set',
  async () => {
    await select('o1');
    await still(page);
    assert(near(await bars(), START, 0.01), `the bars to begin with: ${await bars()}`);
    // the pointer the real mouse presses with, read from the press itself
    await page.evaluate(() => {
      addEventListener('pointerdown', e => Reflect.set(window, 'testPointer', e.pointerId), true);
    });
    const dot = await centre('#wireHandles .w-bend');
    const to = await onScreen(250, 150);
    await page.mouse.move(dot.x, dot.y);
    await page.mouse.down();
    await page.mouse.move(dot.x, to.y, { steps: 8 });
    assert(near(await bars(), 150), 'all three bars are on the pointer while it is held');
    // the system taking the pointer back, at what is under it, as Chromium sends it
    await page.evaluate(
      ({ x, y }) => {
        const pointerId = Number(Reflect.get(window, 'testPointer'));
        const under = document.elementFromPoint(x, y) ?? document.body;
        under.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true, clientX: x, clientY: y }));
      },
      { x: dot.x, y: to.y },
    );
    await still(page);
    assert(near(await bars(), START, 0.01), `the bars are where they were: ${await bars()}`);
    assert.deepStrictEqual(
      (await turnsOf(['o1', 'o2', 'o3'])).map(w => ['turn' in w, w.turn]),
      [
        [false, undefined],
        [false, undefined],
        [true, 0.4],
      ],
      'an unset turn is unset again, and a set one is what it was',
    );
    await page.mouse.move(dot.x + 60, to.y + 40, { steps: 4 });
    assert(near(await bars(), START, 0.01), 'a later move of the same pointer changes nothing');
    await page.mouse.up();
    await quiet(page);
    assert(near(await bars(), START, 0.01), 'nor does letting it go');
  },
);

await c.check('the wires that share an end follow the dragged bar to one line, and others stay', async () => {
  await select('o1');
  await still(page);
  assert.strictEqual(await dots.count(), 1, 'one dot, for the selected wire');
  const before = { os: await barAt('os'), ow: await barAt('ow'), oh: await barAt('oh', 'x') };
  const dot = await centre('#wireHandles .w-bend');
  const to = await onScreen(250, 150);
  await page.mouse.move(dot.x, dot.y);
  await page.mouse.down();
  await page.mouse.move(dot.x, to.y, { steps: 8 });
  assert(near(await bars(), 150), `one bar for all three children: ${await bars()}`);
  await page.mouse.up();
  await quiet(page);
  assert(near(await bars(), 150), 'and it stays when the pointer is let go');
  const turns = (await turnsOf(['o1', 'o2', 'o3'])).map(w => w.turn ?? Number.NaN);
  assert(
    turns.every(t => Math.abs(t - (150 - 106) / 188) < 0.01),
    `each keeps the turn that puts it there: ${turns}`,
  );
  assert.deepStrictEqual(
    [await barAt('os'), await barAt('ow'), await barAt('oh', 'x')],
    [before.os, before.ow, before.oh],
    'the wires of other cards stay',
  );
  assert.strictEqual((await wireNow('os'))?.turn, undefined, 'and keep the turn they had');
  const past = await onScreen(250, 60);
  await page.mouse.move(dot.x, to.y);
  await page.mouse.down();
  await page.mouse.move(dot.x, past.y, { steps: 8 });
  assert.deepStrictEqual(await bars(), [106, 106, 106], 'dragged up into the parent, the bars stop at its edge');
  await page.mouse.up();
  await quiet(page);
  assert.deepStrictEqual(
    (await turnsOf(['o1', 'o2', 'o3'])).map(w => w.turn),
    [0, 0, 0],
    'with a turn of 0',
  );
});

await c.check('a bar that runs sideways follows the pointer’s x', async () => {
  await select('oh');
  await still(page);
  const { pts } = await drawn('oh');
  assert.deepStrictEqual(
    [at(pts, 0), at(pts, 3)],
    [
      { x: 1506, y: 50 },
      { x: 1694, y: 90 },
    ],
    'out of the right, into the left',
  );
  assert.strictEqual(await barAt('oh', 'x'), 1600, 'a bar halfway between');
  const dot = await centre('#wireHandles .w-bend');
  const spot = await onScreen(1600, 70);
  assert(Math.abs(dot.x - spot.x) < 1 && Math.abs(dot.y - spot.y) < 1, 'with its dot in the middle');
  const to = await onScreen(1550, 70);
  await page.mouse.move(dot.x, dot.y);
  await page.mouse.down();
  await page.mouse.move(to.x, dot.y + 10, { steps: 8 });
  assert(Math.abs((await barAt('oh', 'x')) - 1550) < 2, 'the bar is on the pointer along x');
  await page.mouse.up();
  await quiet(page);
  draggedAcross = (await wireNow('oh'))?.turn;
  assert(
    draggedAcross !== undefined && Math.abs(1506 + draggedAcross * 188 - 1550) < 2,
    'the turn is where the bar is',
  );
});

await c.check('an L has no dot, and a Z has one', async () => {
  await select('wl');
  await still(page);
  const route = await drawn('wl');
  assert.strictEqual(route.pts.length, 3, 'pinned on two different sides, it is an L');
  assert(square(route.pts), 'with square corners');
  assert.strictEqual(await dots.count(), 0, 'it has no dot');
  assert.strictEqual(await page.locator('#wireHandles .w-end').count(), 2, 'only the two ends');
  await select('o1');
  await still(page);
  assert.strictEqual(await dots.count(), 1, 'a Z has one');
});

await c.check('a reload keeps the turns that were dragged', async () => {
  await page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  await page.waitForFunction(() => window.__fenmyr.fittedBoard() === 'turn');
  await still(page);
  assert.strictEqual((await wireNow('ow'))?.turn, draggedDown, 'down');
  assert.strictEqual((await wireNow('oh'))?.turn, draggedAcross, 'and across');
  assert.deepStrictEqual(
    (await turnsOf(['o1', 'o2', 'o3'])).map(w => w.turn),
    [0, 0, 0],
    'and the three children with a turn of 0',
  );
  assert(square((await drawn('ow')).pts), 'and drawn square');
});

c.done();
assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
await l.close();
console.log('WIRE TURN OK');
