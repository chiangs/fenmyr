// Words on a wire. A wire can carry a label, drawn at the middle of its line, which is the curve's point halfway along, so it
// follows the bend. It sits over the lines, in the board's own colour and ink, in the font of a note's name, which is one
// declaration they share. A label longer than its wire is cut short, and shows whole while the pointer is on it or the
// wire, and while the wire is selected. The wire's handles stay above it. A stored label is read as a trimmed string and
// nothing else, and a board from before has none.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { readWires } from '../src/shared/readWires.ts';
import { launch, ROOT } from './support/launch.ts';
import { rect, still } from './support/settled.ts';
import { check, wireKit } from './support/wireKit.ts';

await check('a stored label is read as a trimmed string, and anything else is left off', () => {
  const read = readWires(
    ['approves', '  padded  ', '', '   ', 5, null, undefined, ['x'], true].map((label, i) => ({
      id: `r${i}`,
      a: 'a',
      b: 'b',
      label,
      bend: 3,
    })),
  );
  assert.deepStrictEqual(
    read.map(l => [l.id, l.label]),
    [
      ['r0', 'approves'],
      ['r1', 'padded'],
      ['r2', undefined],
      ['r3', undefined],
      ['r4', undefined],
      ['r5', undefined],
      ['r6', undefined],
      ['r7', undefined],
      ['r8', undefined],
    ],
    'a string stays, trimmed, and an empty one, a blank one and any other value are dropped',
  );
  assert(
    read.every(l => l.bend === 3 && (l.label === undefined ? !('label' in l) : true)),
    'the rest of the wire is kept, and no empty key is left behind',
  );
});

const note = (id: string, x: number, y: number, more: Record<string, unknown> = {}) => ({
  id,
  type: 'note',
  x,
  y,
  w: 200,
  h: 100,
  r: 0,
  text: id,
  color: 'butter',
  ...more,
});
const LONG = 'a label that is a good deal longer than the wire it is written on';
const board = {
  id: 'words',
  name: 'Words',
  color: 'sky',
  // the board's own background, which the words sit on
  bg: '#d8e8ff',
  cards: [
    note('A', 0, 0),
    note('B', 480, 0),
    note('C', 0, 260),
    note('D', 480, 260),
    note('N', 800, 0, { name: 'A name line', tagText: 'a card label' }),
  ],
  links: [
    // level and straight: its middle is the middle of the line
    { id: 'wl', a: 'A', b: 'B', bend: 0, label: 'approves' },
    // bent: its middle is off the chord
    { id: 'wb', a: 'C', b: 'D', bend: 70, color: '#dc4b3e', w: 4, label: 'over £1,000' },
    // upright and short, with words that are far longer than it
    { id: 'wc', a: 'A', b: 'C', bend: 0, label: LONG },
    // both ways, with words
    { id: 'wd', a: 'B', b: 'D', bend: 0, arrow: 'both', label: 'talks to' },
    { id: 'wn', a: 'N', b: 'B' },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
};
// what a board from before wires had words holds, and what a file edited by hand might
const old = {
  id: 'old',
  name: 'Old',
  cards: [note('p', 0, 0), note('q', 400, 0)],
  links: [
    { id: 'o1', a: 'p', b: 'q', arrow: true },
    { id: 'o2', a: 'q', b: 'p', label: 5 },
    { id: 'o3', a: 'p', b: 'q', label: '   ' },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
};
// two wires whose words sit on the same spot
const over = {
  id: 'over',
  name: 'Over',
  cards: [note('A', 0, 0), note('B', 480, 0)],
  links: [
    { id: 'o1', a: 'A', b: 'B', bend: 0, label: 'first words' },
    { id: 'o2', a: 'B', b: 'A', bend: 0, label: 'second words' },
  ],
  tray: [],
  view: { x: 300, y: 250, z: 1 },
};
const l = await launch({ boards: [board, old, over], open: 'words' });
const { page } = l;
const { wireNow, wiresNow, select, open, drawn, heads, onScreen } = wireKit(page);
const deselect = () => page.evaluate(() => window.__fenmyr.selectWire(null));

// where the box of a wire's words is on the screen, whether they are cut short, and what they say
const box = (id: string) =>
  page.evaluate(id => {
    const e = document.querySelector<HTMLElement>(`.wire-label[data-wire="${id}"]`);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return {
      text: e.textContent ?? '',
      cx: r.x + r.width / 2,
      cy: r.y + r.height / 2,
      width: r.width,
      cut: e.scrollWidth > e.clientWidth,
      overflow: getComputedStyle(e).textOverflow,
    };
  }, id);
// A wire as the board has it (its lines are drawn 5000 further in): where the curve is halfway along, which is ¼ start + ½
// control + ¼ end, where its chord is halfway, how long it is, and a point a fraction of the way along it.
const wireAt = async (id: string, fraction = 0.12) => {
  const { start, ctrl, end } = await drawn(id),
    world = (v: readonly (number | undefined)[]) => ({ x: (v[0] ?? 0) - 5000, y: (v[1] ?? 0) - 5000 }),
    s0 = world(start),
    c1 = world(ctrl),
    s2 = world(end);
  return {
    middle: await onScreen(0.25 * s0.x + 0.5 * c1.x + 0.25 * s2.x, 0.25 * s0.y + 0.5 * c1.y + 0.25 * s2.y),
    chord: await onScreen((s0.x + s2.x) / 2, (s0.y + s2.y) / 2),
    along: await onScreen(s0.x + (s2.x - s0.x) * fraction, s0.y + (s2.y - s0.y) * fraction),
    length: Math.hypot(s2.x - s0.x, s2.y - s0.y),
  };
};
const near = (a: number, b: number, why: string) => assert(Math.abs(a - b) < 1, `${why}: ${a} and ${b}`);

await check(
  'a wire’s words are drawn at its middle, a level one and a bent one, and only for wires that have words',
  async () => {
    await still(page);
    assert.deepStrictEqual(
      await page.evaluate(() => [...document.querySelectorAll('.wire-label')].map(e => e.getAttribute('data-wire'))),
      ['wl', 'wb', 'wc', 'wd'],
      'a box for each wire with words, and none for the one without',
    );
    for (const id of ['wl', 'wb', 'wd']) {
      const at = await wireAt(id),
        w = await box(id);
      assert(w, `${id} has its words`);
      near(w.cx, at.middle.x, `${id} is centred on the middle of its line across`);
      near(w.cy, at.middle.y, `${id} is centred on the middle of its line down`);
    }
    // the bent one is off its chord, which is what following the bend means
    const bent = await box('wb'),
      at = await wireAt('wb');
    assert(bent, 'the bent wire has its words');
    assert(Math.abs(bent.cy - at.chord.y) > 20 * at.middle.z, 'the bent wire’s words sit well off its chord');
    assert.strictEqual(bent.text, 'over £1,000', 'and say what they were given');
  },
);

await check(
  'the words are on the board’s background and in its ink, not the wire’s colour, in a card label’s font',
  async () => {
    const paint = await page.evaluate(() => {
      const e = document.querySelector('.wire-label[data-wire="wb"]'),
        name = document.querySelector('.card[data-id="N"] .card-label'),
        probe = Object.assign(document.createElement('span'), { style: 'color: var(--ink)' });
      document.body.append(probe);
      if (!e || !name) return null;
      const s = getComputedStyle(e),
        out = {
          backing: s.backgroundColor,
          board: getComputedStyle(document.body).backgroundColor,
          ink: s.color,
          boardInk: getComputedStyle(probe).color,
          font: s.font,
          nameFont: getComputedStyle(name).font,
          size: s.fontSize,
        };
      probe.remove();
      return out;
    });
    assert(paint, 'the box and the card label are there');
    assert.strictEqual(
      paint.backing,
      paint.board,
      'the backing is the board’s background colour, so no line runs through',
    );
    assert.strictEqual(paint.backing, 'rgb(216, 232, 255)', 'which is the one this board was given');
    assert.strictEqual(paint.ink, paint.boardInk, 'the words are in the board’s ink');
    assert.notStrictEqual(paint.ink, 'rgb(220, 75, 62)', 'and not in the wire’s own colour');
    assert.strictEqual(paint.font, paint.nameFont, `the font is the one a card’s label has (${paint.nameFont})`);
    assert.strictEqual(paint.size, '15px', 'at 15px');
  },
);

await check('the font is one declaration a card’s label and a wire’s share, not a copy', async () => {
  const shared = await page.evaluate(() => {
    const found: string[] = [];
    for (const sheet of document.styleSheets)
      for (const r of sheet.cssRules)
        if (
          r instanceof CSSStyleRule &&
          r.selectorText.includes('.wire-label') &&
          r.selectorText.includes('.card .card-label')
        )
          found.push(r.style.font);
    return found;
  });
  assert.strictEqual(shared.length, 1, 'one rule names both');
  assert.match(shared[0] ?? '', /700/, 'and it sets the font');
  const css = fs.readFileSync(path.join(ROOT, 'web/style.css'), 'utf8');
  assert.strictEqual(
    css.split('700 15px/1.2 var(--hand)').length - 1,
    1,
    'the declaration is written once in the stylesheet',
  );
});

await check(
  'words longer than their wire end in …, and show whole on the words, on the wire, and when it is selected',
  async () => {
    const cut = await box('wc'),
      at = await wireAt('wc');
    assert(cut, 'the words are drawn');
    const reach = at.length * at.middle.z;
    assert.strictEqual(cut.overflow, 'ellipsis', 'the box cuts with an ellipsis');
    assert(cut.cut, 'the words are cut short');
    assert(cut.width <= reach + 1, `and the box is no longer than the wire: ${cut.width} of ${reach}`);
    assert.strictEqual((await box('wl'))?.cut, false, 'words that fit are not cut');

    await page.mouse.move(5, 5);
    await page.hover('.wire-label[data-wire="wc"]');
    await still(page);
    const hovered = await box('wc');
    assert.strictEqual(hovered?.cut, false, 'the pointer on the words shows them whole');
    assert(hovered && hovered.width > reach, 'which is wider than the wire');

    await page.mouse.move(5, 5);
    await still(page);
    assert.strictEqual((await box('wc'))?.cut, true, 'and off them they are cut again');

    // on the line, a little way from the words
    await page.mouse.move(at.along.x, at.along.y);
    await still(page);
    assert.strictEqual((await box('wc'))?.cut, false, 'the pointer on the wire shows them whole too');
    await page.mouse.move(5, 5);
    await still(page);
    assert.strictEqual((await box('wc'))?.cut, true, 'and off it they are cut again');

    await select('wc');
    await still(page);
    assert.strictEqual((await box('wc'))?.cut, false, 'a selected wire shows them whole');
    await deselect();
  },
);

await check('a wire of both with words keeps both heads, and a selected one keeps its glow over both', async () => {
  assert.deepStrictEqual(await heads('wd'), ['start', 'end'], 'two heads');
  assert.strictEqual((await box('wd'))?.text, 'talks to', 'and its words');
  assert.deepStrictEqual(
    [(await wireNow('wd'))?.arrow, (await wireNow('wd'))?.label],
    ['both', 'talks to'],
    'stored together',
  );
  await select('wd');
  await still(page);
  assert.strictEqual(
    await page.evaluate(() => document.querySelectorAll('.wires path.w-halo').length),
    2,
    'the glow is the line’s and the heads’',
  );
  await deselect();
});

await check('the words are over the lines, and block what is under them no more than their own box', async () => {
  await still(page);
  const w = await box('wl'),
    r = await rect(page, '.wire-label[data-wire="wl"]');
  assert(w, 'the words are drawn');
  const hit = (x: number, y: number) =>
    page.evaluate(
      ({ x, y }) => {
        const e = document.elementFromPoint(x, y);
        return e ? { tag: e.localName, wire: e.getAttribute('data-wire'), cls: e.getAttribute('class') } : null;
      },
      { x, y },
    );
  assert.deepStrictEqual(
    (await hit(w.cx, w.cy))?.wire,
    'wl',
    'on the words, they are what the pointer finds, though the line runs under them',
  );
  assert.deepStrictEqual(
    await hit(r.x - 25, w.cy),
    { tag: 'path', wire: 'wl', cls: 'w-hit' },
    'a little way along the line from them, the line is what it finds',
  );
  assert.strictEqual((await hit(w.cx, r.y - 30))?.wire ?? null, null, 'above them, nothing of the wire is');
});

await check('a selected wire’s handles are above its words, so the bend handle can still be dragged', async () => {
  await select('wb');
  await still(page);
  const handle = await rect(page, '#wireHandles circle.w-bend'),
    x = handle.x + handle.width / 2,
    y = handle.y + handle.height / 2;
  assert.strictEqual(
    await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('class') ?? '', { x, y }),
    'w-bend',
    'the handle, at the middle of the words, is what the pointer finds',
  );
  const before = (await wireNow('wb'))?.bend;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 40, { steps: 6 });
  await page.mouse.up();
  await still(page);
  assert.notStrictEqual((await wireNow('wb'))?.bend, before, 'dragging it bends the wire');
  const at = await wireAt('wb'),
    w = await box('wb');
  assert(w, 'the words are still there');
  near(w.cx, at.middle.x, 'and follow the new bend across');
  near(w.cy, at.middle.y, 'and down');
  await deselect();
});

await check(
  'a board from before opens with no words drawn, and a stored value that is not words draws none',
  async () => {
    await open('old');
    assert.strictEqual(
      await page.evaluate(() => document.querySelectorAll('.wire-label').length),
      0,
      'no words are drawn: not for a wire without any, a number or a blank',
    );
    assert.deepStrictEqual(
      (await wiresNow()).map(x => x.id),
      ['o1', 'o2', 'o3'],
      'every wire is still there, as it was stored',
    );
  },
);

await check(
  'words that overlap: the last drawn is on top, and the selected wire’s words come to the front',
  async () => {
    await open('over');
    const w = await box('o1');
    assert(w, 'both are drawn');
    const topAt = (x: number, y: number) =>
      page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('data-wire') ?? null, { x, y });
    // left of the middle, where the selected wire’s bend handle is not
    const at = { x: w.cx - 25, y: w.cy };
    assert.strictEqual(await topAt(at.x, at.y), 'o2', 'the one drawn last is on top');
    await select('o1');
    await still(page);
    assert.strictEqual(await topAt(at.x, at.y), 'o1', 'a selected wire’s words come to the front, whole');
    await deselect();
    await still(page);
    assert.strictEqual(await topAt(at.x, at.y), 'o2', 'and go back when it is let go');
  },
);

assert.deepStrictEqual(l.errors, [], 'the page raised no errors');
await l.close();
console.log('WIRE WORDS OK');
