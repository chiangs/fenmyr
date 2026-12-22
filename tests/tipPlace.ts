// The placement of a shared tooltip, worked out from numbers with no page: centred or aligned to its control, clamped to the
// window's margin, flipped to the other side only when the preferred one leaves the window, and kept clear of a zone that
// is larger than the control vertically. Plain Node, as tests/boardFormat.ts is.
import assert from 'node:assert';
import { parseTipAt, placeTip } from '../src/web/ui/tipPlace.ts';
import { checks } from './support/checks.ts';

const view = { w: 800, h: 600 };
const tip = { w: 100, h: 30 };
// 40 wide, centred on x 320, sitting at y 200 to 224.
const control = { left: 300, top: 200, right: 340, bottom: 224 };

const c = checks();

await c.check('a tooltip below its control is centred on it', () => {
  assert.deepStrictEqual(placeTip(control, control, tip, 'below', view), { x: 270, y: 232, side: 'below' });
});

await c.check('below-start lines its left edge up with the control', () => {
  assert.deepStrictEqual(placeTip(control, control, tip, 'below-start', view), { x: 300, y: 232, side: 'below' });
});

await c.check('below-end lines its right edge up with the control', () => {
  assert.deepStrictEqual(placeTip(control, control, tip, 'below-end', view), { x: 240, y: 232, side: 'below' });
});

await c.check('an above tooltip is centred on the control and sits a gap over it', () => {
  assert.deepStrictEqual(placeTip(control, control, tip, 'above', view), { x: 270, y: 162, side: 'above' });
});

await c.check('a tooltip is clamped to the margin at the left edge of the window', () => {
  const left = { left: 0, top: 100, right: 20, bottom: 124 };
  assert.deepStrictEqual(placeTip(left, left, tip, 'below', view), { x: 8, y: 132, side: 'below' });
});

await c.check('a tooltip is clamped to the margin at the right edge of the window', () => {
  const right = { left: 780, top: 100, right: 800, bottom: 124 };
  assert.deepStrictEqual(placeTip(right, right, tip, 'below', view), { x: 692, y: 132, side: 'below' });
});

await c.check('a tip wider than the window sits at the left margin', () => {
  const narrow = { w: 120, h: 600 };
  const middle = { left: 40, top: 100, right: 60, bottom: 124 };
  assert.deepStrictEqual(placeTip(middle, middle, { w: 200, h: 30 }, 'below', narrow), {
    x: 8,
    y: 132,
    side: 'below',
  });
});

await c.check('a below tooltip flips above when below would leave the window', () => {
  const short = { w: 800, h: 250 };
  const high = { left: 300, top: 200, right: 340, bottom: 224 };
  assert.deepStrictEqual(placeTip(high, high, tip, 'below', short), { x: 270, y: 162, side: 'above' });
});

await c.check('an above tooltip flips below when above would leave the window', () => {
  const top = { left: 300, top: 4, right: 340, bottom: 28 };
  assert.deepStrictEqual(placeTip(top, top, tip, 'above', view), { x: 270, y: 36, side: 'below' });
});

await c.check('a tooltip keeps its preferred side when neither side fits', () => {
  const cramped = { w: 800, h: 60 };
  const mid = { left: 300, top: 20, right: 340, bottom: 44 };
  assert.deepStrictEqual(placeTip(mid, mid, tip, 'below', cramped), { x: 270, y: 52, side: 'below' });
  assert.deepStrictEqual(placeTip(mid, mid, tip, 'above', cramped), { x: 270, y: -18, side: 'above' });
});

await c.check('a zone larger than the control moves the tooltip past the zone on both sides', () => {
  const zone = { left: 0, top: 150, right: 800, bottom: 260 };
  assert.deepStrictEqual(placeTip(control, zone, tip, 'below', view), { x: 270, y: 268, side: 'below' });
  assert.deepStrictEqual(placeTip(control, zone, tip, 'above', view), { x: 270, y: 112, side: 'above' });
});

await c.check('parseTipAt returns a known placement and falls back to below for anything else', () => {
  assert.strictEqual(parseTipAt('above-end'), 'above-end');
  assert.strictEqual(parseTipAt('sideways'), 'below');
  assert.strictEqual(parseTipAt(undefined), 'below');
});

c.done();
