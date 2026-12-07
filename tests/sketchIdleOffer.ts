// The offer to name a sketch also comes when the Pen rests 4 s after a stroke, with the Pen still out (#615). The page's
// clock is Playwright's, so the test moves time on instead of waiting. Nothing is offered before the 4 s are up, nor
// while a stroke is being drawn however long the button is held, and a stroke added to a sketch already offered
// brings no second offer. With the Pen out, its buttons take a click (#750): × takes it down and leaves the Pen out,
// and Name this sketch puts the Pen away and opens the name. tests/sketchNudge.ts covers the offer when the Pen is put
// away.
import assert from 'node:assert';
import { sketchesOf } from '../src/shared/sketches.ts';
import { skip } from './support/clock.ts';
import { launch } from './support/launch.ts';

type P = [number, number];
const SHOWN = '#sketchNudge .sn-box';
const NAME = '#sketchNudge [data-nudge="name"]';
const NOT_NOW = '#sketchNudge [data-nudge="dismiss"]';
// the wait in src/web/tools/sketchNudge.ts, split round its end with room for the real time a step takes
const BEFORE = 2000;
const AFTER = 2500;

// launch waits for a card, so a note sits well clear of every stroke drawn below
const note = { id: 'n1', type: 'note', x: 700, y: 120, w: 160, h: 100, body: 'A note' };
const board = { id: 'idle', name: 'Idle', cards: [note], links: [], tray: [], view: { x: 0, y: 0, z: 1 } };
const l = await launch({ boards: [board], open: 'idle', clock: true });
const { page } = l;
await page.evaluate(() => {
  Object.assign(window.__fenmyr.view, { x: 0, y: 0, z: 1 });
  window.__fenmyr.applyView();
});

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
const drawingIds = () =>
  page.evaluate(() => window.__fenmyr.board.cards.flatMap(c => (c.type === 'drawing' ? c.id : [])));
const newStroke = async (before: string[]) => {
  const added = (await drawingIds()).filter(id => !before.includes(id));
  assert.strictEqual(added.length, 1, 'one stroke was drawn');
  return added[0] ?? '';
};
// the strokes of the sketch that holds this stroke
const sketchOf = async (id: string) => {
  const cards = await page.evaluate(() => window.__fenmyr.board.cards);
  return sketchesOf(cards).find(s => s.strokes.includes(id));
};
// the offer is drawn the moment its timer fires, so what is there right after a step of the clock is what a person sees
const shown = () => page.evaluate(sel => !!document.querySelector(sel), SHOWN);

try {
  await page.keyboard.press('p');
  await page.waitForFunction(() => document.getElementById('drawbar')?.hidden === false);

  // a stroke, then the Pen rests with nothing else done
  let before = await drawingIds();
  await draw([
    [320, 150],
    [400, 190],
    [480, 150],
  ]);
  const first = await newStroke(before);
  assert.ok(!(await shown()), 'no offer the moment the stroke ends');
  await skip(page, BEFORE);
  assert.ok(!(await shown()), `no offer ${BEFORE} ms after the stroke`);
  await skip(page, AFTER);
  assert.ok(await shown(), `the offer, ${BEFORE + AFTER} ms after the stroke, with the Pen still out`);
  assert.ok(
    (await page.evaluate(() => localStorage.getItem('fenmyr:sketchNudged')))?.includes(first),
    'the sketch is remembered as offered',
  );
  // × takes a click with the Pen out: the offer goes, the Pen stays out, and the click draws nothing
  before = await drawingIds();
  await page.click(NOT_NOW);
  assert.ok(!(await shown()), '× takes the offer down');
  assert.deepStrictEqual(await drawingIds(), before, 'the click on × drew no stroke');
  assert.ok(await page.evaluate(() => document.getElementById('drawbar')?.hidden === false), '× leaves the Pen out');

  // a stroke that joins the sketch already offered: the rest after it brings no second offer
  await draw([
    [480, 150],
    [540, 210],
  ]);
  const joined = await newStroke(before);
  assert.deepStrictEqual(
    (await sketchOf(joined))?.strokes.toSorted(),
    [first, joined].toSorted(),
    'the second stroke is part of the first sketch',
  );
  await skip(page, BEFORE + AFTER + 1000);
  assert.ok(!(await shown()), 'no second offer for a sketch already offered');

  // a stroke far from the first sketch arms the offer, then the button goes down for another, far from both, before the
  // 4 s are up and stays down
  before = await drawingIds();
  await draw([
    [320, 550],
    [420, 590],
  ]);
  await newStroke(before);
  before = await drawingIds();
  await begin([
    [800, 550],
    [860, 590],
    [920, 550],
  ]);
  await skip(page, BEFORE + AFTER + 2000);
  assert.ok(!(await shown()), 'no offer while a stroke is being drawn, however long the button is held');
  await page.mouse.up();
  const held = await newStroke(before);
  await skip(page, BEFORE);
  assert.ok(!(await shown()), `no offer ${BEFORE} ms after the held stroke ends`);
  await skip(page, AFTER);
  assert.ok(await shown(), 'the offer once the Pen has rested after the held stroke');
  assert.ok(
    (await page.evaluate(() => localStorage.getItem('fenmyr:sketchNudged')))?.includes(held),
    'the offer is for the sketch of the held stroke, the last one drawn',
  );

  // Name this sketch takes a click with the Pen out: the Pen is put away, and a sketch section round the held stroke
  // opens its name
  before = await drawingIds();
  await page.click(NAME);
  await page.waitForFunction(() => document.getElementById('drawbar')?.hidden === true);
  assert.deepStrictEqual(await drawingIds(), before, 'the click on Name this sketch drew no stroke');
  const named = await page.waitForFunction(() => {
    const id = window.__fenmyr.editing;
    const card = window.__fenmyr.board.cards.find(c => c.id === id);
    return card?.type === 'section' && document.activeElement?.matches('.card.section .sec-name .text') ? id : null;
  });
  const section = await named.jsonValue();
  assert.strictEqual((await sketchOf(held))?.in?.id, section, 'the held stroke is in the section whose name is open');
  console.log('SKETCH IDLE OFFER OK');
} finally {
  await l.close();
}
