// Where the context bar goes when a wire's bar can't sit beside the wire: above or below the whole wire, not the dot in
// its middle, so it never covers an end handle or an arrowhead. Worked out without the app.
import assert from 'node:assert';
import { type Anchor, type Box, GAP, place, type Size } from '../src/web/selbar/place.ts';
import { checks } from './support/checks.ts';

// the free view of a 1440 x 900 window, narrowed to 500 px so that an upright wire's bar fits on neither side
const FRAME: Box = { l: 450, t: 59, r: 950, b: 820 };
const BAR: Size = { w: 300, h: 50 };
const box = (l: number, t: number, r: number, b: number): Box => ({ l, t, r, b });
// an upright wire from (700, 200) to (700, 500) bowing 20 px to the right, its dot at the middle of the bow
const DOT = box(710, 350, 710, 350);
const WIRE = box(694, 194, 726, 506);
const at = (anchor: Anchor, frame = FRAME) => place(anchor, frame, BAR);

const c = checks();

await c.check('a bar that prefers a side and has no room there lands above the whole wire', () => {
  const p = at({ box: DOT, prefer: 'left', whole: WIRE });
  assert.strictEqual(p.side, 'above');
  assert.ok(p.y + BAR.h <= WIRE.t - GAP, `its bottom edge ${p.y + BAR.h} is above the wire's top ${WIRE.t} by the gap`);
  assert.strictEqual(p.stuck, null);
});

await c.check('with no whole box the same bar lands on the dot, as before', () => {
  const p = at({ box: DOT, prefer: 'left' });
  assert.deepStrictEqual(p, { x: 560, y: 288, side: 'above', stuck: null });
});

await c.check('with no room above the wire it goes below the whole wire', () => {
  const high = box(694, 80, 726, 506),
    p = at({ box: DOT, prefer: 'left', whole: high });
  assert.strictEqual(p.side, 'below');
  assert.ok(p.y >= high.b + GAP, `its top edge ${p.y} is below the wire's bottom ${high.b} by the gap`);
});

await c.check(
  'with room on neither side of a wire taller than the view it is held at the top, clear of the dot',
  () => {
    const p = at({ box: DOT, prefer: 'left', whole: box(694, 20, 726, 900) });
    assert.deepStrictEqual([p.side, p.stuck, p.y], ['above', 'top', FRAME.t]);
  },
);

await c.check('a wire that starts in the view but whose dot is below it is judged by its top', () => {
  const p = at({ box: box(710, 850, 710, 850), prefer: 'left', whole: box(694, 800, 726, 1100) });
  assert.deepStrictEqual([p.side, p.stuck, p.y], ['above', null, 800 - GAP - BAR.h]);
});

await c.check('a wire wholly below the view holds the bar at the bottom of the view', () => {
  const p = at({ box: box(710, 1000, 710, 1000), prefer: 'left', whole: box(694, 900, 726, 1100) });
  assert.deepStrictEqual([p.side, p.stuck, p.y], ['above', 'bottom', FRAME.b - BAR.h]);
});

await c.check('a bar that has room beside the wire stays beside it, whole or not', () => {
  const wide = box(258, 59, 1162, 820);
  assert.deepStrictEqual(at({ box: DOT, prefer: 'left', whole: WIRE }, wide), at({ box: DOT, prefer: 'left' }, wide));
  assert.strictEqual(at({ box: DOT, prefer: 'left', whole: WIRE }, wide).side, 'left');
});

await c.check('a bar that prefers above is placed the same with or without a whole box', () => {
  const level = box(500, 400, 900, 420);
  for (const frame of [FRAME, box(258, 59, 1162, 820), box(258, 300, 1162, 820)])
    assert.deepStrictEqual(
      at({ box: box(700, 410, 700, 410), prefer: 'above', whole: level }, frame),
      at({ box: box(700, 410, 700, 410), prefer: 'above' }, frame),
    );
});

c.done();
console.log('BAR PLACE WHOLE OK');
