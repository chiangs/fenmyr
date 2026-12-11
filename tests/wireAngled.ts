// A wire can be set to Angled from the bar: only horizontal and vertical segments, an arrowhead along the last one, its
// words on the longest, and no bend dot. Curved brings the curve back and Flip keeps the bar where it was. The next wire
// you draw starts with the last shape you chose, Reset leaves that shape, and a reload keeps angled and turn.
import assert from 'node:assert';
import { checks } from './support/checks.ts';
import { launch } from './support/launch.ts';
import { quiet, rect, still } from './support/settled.ts';
import { wireKit, wiresIn } from './support/wireKit.ts';
import { readBoards } from './support/zipUi.ts';

const note = (id: string, x: number, y: number) => ({
  id,
  type: 'note',
  x,
  y,
  w: 200,
  h: 100,
  r: 0,
  text: id,
  color: 'butter',
});
// P above two children, one on each side; the other cards are for wires drawn in the test
const board = {
  id: 'angled',
  name: 'Angled',
  color: 'sky',
  cards: [
    note('P', 300, 0),
    note('K1', 0, 300),
    note('K2', 600, 300),
    note('X', 0, 600),
    note('Y', 500, 700),
    note('Z', 1000, 600),
    note('V', 1000, 300),
  ],
  links: [
    { id: 'wa', a: 'P', b: 'K1', bend: 40, arrow: true },
    { id: 'ww', a: 'P', b: 'K2', angled: true, turn: 0.25, arrow: true, label: 'approves' },
    { id: 'wf', a: 'K1', b: 'Y', angled: true, turn: 0.3, arrow: true },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
};
// the shape a person last chose is kept with the settings, and read back when the app starts
const l = await launch({ boards: [board], open: 'angled', settings: { wireStyle: { angled: true, w: 4 } } });
const { page } = l;
const { wireNow, wiresNow, ids, select, onScreen } = wireKit(page);
const c = checks();

// the 5000 px the drawing is shifted by (src/web/canvas/wires.ts)
const SHIFT = 5000;
type Pt = { x: number; y: number };
// a wire as drawn, in the board's own coordinates: the points its line goes through, and the arrowhead's three
const drawn = (id: string) =>
  page.evaluate(
    ({ id, shift }) => {
      const hit = document.querySelector(`.wires path.w-hit[data-wire="${id}"]`),
        head = hit?.previousElementSibling?.classList.contains('w-arrow') ? hit.previousElementSibling : null,
        line = head ? head.previousElementSibling : (hit?.previousElementSibling ?? null),
        pairs = (d: string | null | undefined) => {
          const n = (d ?? '').match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
          return Array.from({ length: Math.floor(n.length / 2) }, (_, i) => ({
            x: (n[i * 2] ?? 0) - shift,
            y: (n[i * 2 + 1] ?? 0) - shift,
          }));
        };
      return {
        d: line?.getAttribute('d') ?? '',
        pts: pairs(line?.getAttribute('d')),
        head: pairs(head?.getAttribute('d')),
      };
    },
    { id, shift: SHIFT },
  );
const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const samePt = (p: Pt, q: Pt) => same(p.x, q.x) && same(p.y, q.y);
const at = <T>(list: T[], i: number): T => {
  const item = list.at(i);
  assert(item !== undefined, `there is an item ${i}`);
  return item;
};
// every segment of a route is horizontal or vertical
const square = (pts: Pt[]) =>
  pts.length > 1 &&
  pts.every((p, i) => {
    const q = pts[i + 1];
    return !q || same(p.x, q.x) || same(p.y, q.y);
  });
const len = (p: Pt, q: Pt) => Math.hypot(q.x - p.x, q.y - p.y);
const bar = (name: string) => page.locator(`#selbar [data-wb="${name}"]`);
const on = async (name: string) => (await bar(name).getAttribute('class'))?.split(' ').includes('on') ?? false;
const press = async (name: string) => {
  await bar(name).click();
  await still(page);
};
const settingsNow = () =>
  page.evaluate(() => {
    const saved: unknown = JSON.parse(localStorage.getItem('fenmyr:settings') ?? '{}');
    return typeof saved === 'object' && saved !== null && 'wireStyle' in saved ? saved.wireStyle : undefined;
  });
const centre = async (selector: string) => {
  const r = await rect(page, selector);
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
// draws a wire from one card's knob to another, and returns the one made
const drawWire = async (from: string, to: string) => {
  const had = await ids();
  const a = await centre(`#cards [data-id="${from}"] .knob`),
    b = await centre(`#cards [data-id="${to}"]`);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  await quiet(page);
  const made = [...(await ids())].filter(id => !had.has(id));
  assert.strictEqual(made.length, 1, `dragging from ${from} onto ${to} draws one wire`);
  const wire = (await wiresNow()).find(w => w.id === made[0]);
  assert(wire, 'the new wire is on the board');
  return wire;
};

await c.check('a shape kept in the settings is read back, so the first wire drawn starts angled', async () => {
  const first = await drawWire('K2', 'V');
  assert.deepStrictEqual([first.angled, first.w], [true, 4], 'with the weight kept beside it');
  assert(square((await drawn(first.id)).pts), 'and drawn square');
});

await c.check('Angled on the bar draws square corners, keeps the bend, and has no bend dot', async () => {
  await select('wa');
  await still(page);
  assert.deepStrictEqual([await on('curve'), await on('straight'), await on('angled')], [true, false, false]);
  assert(!square((await drawn('wa')).pts), 'a curve to begin with');
  await press('angled');
  const wa = await wireNow('wa');
  assert.deepStrictEqual([wa?.angled, wa?.bend], [true, 40], 'angled is set, and the bend it had is kept');
  assert.deepStrictEqual([await on('curve'), await on('straight'), await on('angled')], [false, false, true]);
  const route = await drawn('wa');
  assert.strictEqual(route.pts.length, 4, 'a Z of four points');
  assert(square(route.pts), `every segment is horizontal or vertical: ${route.d}`);
  assert.strictEqual(await page.locator('.wires .w-bend, #wireHandles .w-bend').count(), 0, 'there is no bend dot');
  await press('curve');
  const back = await wireNow('wa');
  assert.deepStrictEqual(
    [back?.angled, back?.bend],
    [undefined, 40],
    'Curved takes angled off and brings the curve back',
  );
  assert.deepStrictEqual([await on('curve'), await on('angled')], [true, false]);
  assert(!square((await drawn('wa')).pts), 'drawn as a curve again');
  await press('straight');
  assert.deepStrictEqual([(await wireNow('wa'))?.angled, (await wireNow('wa'))?.bend], [undefined, 0], 'Straight');
  await press('angled');
  assert.deepStrictEqual([await on('straight'), await on('angled')], [false, true], 'Angled over a straight wire');
  await press('curve');
  const curved = await wireNow('wa');
  assert.deepStrictEqual(
    [curved?.angled, curved?.bend],
    [undefined, undefined],
    'Curved drops a bend of 0, the default curve',
  );
});

await c.check('the arrowhead points along the last segment', async () => {
  const { pts, head } = await drawn('ww');
  const [left, tip, right] = head;
  const from = at(pts, -2),
    end = at(pts, -1);
  assert(left && tip && right, 'a head of three points');
  assert(samePt(tip, end), 'its tip is the end of the line');
  const back = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
  const along = { x: end.x - from.x, y: end.y - from.y },
    out = { x: tip.x - back.x, y: tip.y - back.y };
  assert(same(along.x * out.y - along.y * out.x, 0), 'the head runs along the segment, not across it');
  assert(along.x * out.x + along.y * out.y > 0, 'and points the way the line goes');
});

await c.check('the words sit on the longest segment, as wide as it is long', async () => {
  const { pts } = await drawn('ww');
  const legs = pts.flatMap((p, i) => {
    const q = pts[i + 1];
    return q ? [{ p, q, long: len(p, q) }] : [];
  });
  const longest = legs.reduce((best, s) => (s.long > best.long ? s : best));
  const mid = { x: (longest.p.x + longest.q.x) / 2, y: (longest.p.y + longest.q.y) / 2 };
  assert.deepStrictEqual(mid, { x: 550, y: 153 }, 'the bar at a quarter of the way is the longest of the three');
  const spot = await onScreen(mid.x, mid.y);
  const words = await rect(page, '.wire-label[data-wire="ww"]');
  assert(Math.abs(words.x + words.width / 2 - spot.x) < 2, 'centred across on it');
  assert(Math.abs(words.y + words.height / 2 - spot.y) < 2, 'and down');
  const max = await page.evaluate(() =>
    document.querySelector<HTMLElement>('.wire-label[data-wire="ww"]')?.style.getPropertyValue('--wl-max'),
  );
  assert.strictEqual(max, `${longest.long}px`, 'and no wider than it');
});

await c.check('Flip keeps the bar where it was', async () => {
  await select('wf');
  await still(page);
  const before = await drawn('wf');
  assert.strictEqual(before.pts.length, 4);
  await press('flip');
  const flipped = await wireNow('wf');
  assert.deepStrictEqual(
    [flipped?.a, flipped?.b, flipped?.turn],
    ['Y', 'K1', 0.7],
    'the ends swap and turn is 1 less itself',
  );
  const after = await drawn('wf');
  assert.strictEqual(after.pts.length, 4);
  before.pts.toReversed().forEach((p, i) => {
    assert(samePt(p, at(after.pts, i)), `point ${i} is where it was`);
  });
  await press('flip');
  assert.strictEqual((await wireNow('wf'))?.turn, 0.3, 'and flipping back gives the turn it had');
});

await c.check(
  'the next wire starts angled; Reset keeps that; after Curved it starts curved, after Straight straight',
  async () => {
    await select('wa');
    await still(page);
    await press('angled');
    assert.deepStrictEqual(await settingsNow(), { angled: true }, 'Angled is kept for the next wire');
    const first = await drawWire('X', 'Z');
    assert.strictEqual(first.angled, true, 'the next wire is angled');
    assert(square((await drawn(first.id)).pts), 'and drawn square');
    await select(first.id);
    await still(page);
    await page.click('#selbar [data-pop="wcol"]');
    await page.click('#selbar [data-wb="col:#4f8fc9"]');
    await still(page);
    assert.deepStrictEqual(await settingsNow(), { color: '#4f8fc9', angled: true }, 'with its colour');
    await press('reset');
    assert.deepStrictEqual(await settingsNow(), { angled: true }, 'Reset takes the colour and leaves the shape');
    const reset = await wireNow(first.id);
    assert.deepStrictEqual([reset?.color, reset?.angled], [undefined, true], 'and the wire is still angled');
    await press('curve');
    assert.strictEqual(await settingsNow(), undefined, 'Curved keeps no shape');
    const second = await drawWire('Z', 'V');
    assert.deepStrictEqual([second.angled, second.bend], [undefined, undefined], 'the next wire is curved');
    assert(!square((await drawn(second.id)).pts), 'and drawn curved');
    await select(second.id);
    await still(page);
    await press('straight');
    assert.deepStrictEqual(await settingsNow(), { bend: 0 }, 'Straight is kept too');
    const third = await drawWire('V', 'X');
    assert.deepStrictEqual([third.angled, third.bend], [undefined, 0], 'and the next wire is straight');
  },
);

await c.check('a reload keeps angled and turn', async () => {
  await page.evaluate(() => window.Fenmyr.save(window.__fenmyr.curBoard()).then(() => {}));
  const disk = readBoards(l.data).find(b => b.id === 'angled');
  assert(disk, 'the board is on disk');
  const held = JSON.stringify(wiresIn(disk.wires).find(w => w.id === 'ww'));
  assert(held.includes('"angled":true') && held.includes('"turn":0.25'), `the file holds them: ${held}`);
  await page.reload();
  await page.waitForFunction(() => window.__fenmyr?.curBoard() && document.querySelector('#cards .card'));
  await still(page);
  const ww = await wireNow('ww');
  assert.deepStrictEqual([ww?.angled, ww?.turn], [true, 0.25], 'back on the board');
  assert(square((await drawn('ww')).pts), 'and drawn square');
});

c.done();
assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
await l.close();
console.log('WIRE ANGLED OK');
