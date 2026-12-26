// The outline of a selection bar of several rows (src/web/selbar/outline.ts), worked out from the rows' widths alone: a straight
// left edge, a right edge that steps to the end of each row with the wider row keeping its 6 px of panel, rows that end within
// 28 px of the next lined up, and curves that give way where a step is too short for them. A plain Node test: no window.
import assert from 'node:assert';
import { corners, EDGE, GAP, heightOf, INNER, lineUp, NEAR, outline, ROW } from '../src/web/selbar/outline.ts';
import { shades } from '../src/web/selbar/shadow.ts';
import { checks } from './support/checks.ts';

const c = checks();
const R = 25;
// the numbers of a path, in pairs
const points = (d: string) => {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number.parseFloat);
  return Array.from({ length: n.length / 2 }, (_, i): [number, number] => [n[2 * i] ?? 0, n[2 * i + 1] ?? 0]);
};

await c.check('a bar of one to four rows is as tall as its rows and the 6 px round and between them', () => {
  assert.deepStrictEqual([1, 2, 3, 4].map(heightOf), [50, 94, 138, 182]);
  assert.strictEqual(ROW + 2 * EDGE, heightOf(1), 'one row is the 38 px of controls and 6 px above and below');
  assert.strictEqual(heightOf(3) - heightOf(2), ROW + GAP, 'and each row after adds its own and a gap');
});

await c.check('the left edge is straight, at 0, whatever the rows', () => {
  for (const widths of [[300], [300, 200], [200, 300], [300, 100, 250], [100, 300, 100, 300]]) {
    const cs = corners(widths, heightOf(widths.length), R);
    assert.deepStrictEqual(
      cs.filter(k => k.x === 0).map(k => k.y),
      [0, heightOf(widths.length)],
      `the left edge is the first corner and the last, and nothing between: ${widths}`,
    );
    const d = outline(widths, heightOf(widths.length), R, false);
    assert.ok(
      points(d).every(([x]) => x >= 0),
      `nothing is left of it: ${widths}`,
    );
    assert.ok(d.startsWith(`M0,${R}A`), `the path starts at the top left corner's curve: ${d.slice(0, 20)}`);
  }
});

await c.check('at a step the wider row keeps its 6 px, so the edge lies on the narrower row’s side of the gap', () => {
  const down = corners([300, 200], 94, R);
  assert.deepStrictEqual(
    down.map(k => [k.x, k.y]),
    [
      [0, 0],
      [300, 0],
      [300, 50],
      [200, 50],
      [200, 94],
      [0, 94],
    ],
    'a wider upper row goes on 6 px past its controls, to 50',
  );
  const up = corners([200, 300], 94, R);
  assert.deepStrictEqual(
    up.map(k => [k.x, k.y]),
    [
      [0, 0],
      [200, 0],
      [200, 44],
      [300, 44],
      [300, 94],
      [0, 94],
    ],
    'a wider lower row starts 6 px above its controls, which is where the upper one ends, 44',
  );
  // the second step of three rows is a row lower
  const three = corners([300, 100, 300], 138, R);
  assert.deepStrictEqual(
    three.map(k => k.y),
    [0, 0, 50, 50, 88, 88, 138, 138],
    'the steps are at 50 under the first row and 88, the end of the second, over the third, which is the wider',
  );
});

await c.check('an outer corner has the radius of a one-row bar and an inner one at most 16', () => {
  assert.ok(INNER < R, 'the inner radius is the smaller');
  assert.deepStrictEqual(
    corners([300], 50, R).map(k => k.r),
    [R, R, R, R],
    'one row has four outer corners',
  );
  const two = corners([300, 100], 94, R);
  // clockwise: top left, top right, the step's two, bottom right, bottom left; the one turned in is the step's second
  assert.deepStrictEqual(
    two.map(k => k.r),
    [R, R, R, INNER, R, R],
    'two rows have five outer corners and one inner',
  );
  assert.deepStrictEqual(
    corners([300, 100], 94, 12).map(k => k.r),
    [12, 12, 12, 12, 12, 12],
    'a look with a smaller radius has its own, the inner one no more than it',
  );
  const three = corners([100, 300, 100], 138, R);
  assert.strictEqual(three.filter(k => k.r === INNER).length, 2, 'three rows that go out and in turn in twice');
});

await c.check('a curve gives way where an edge is too short for the two at its ends', () => {
  for (const widths of [
    [300, 272],
    [300, 330],
    [300, 100, 130, 40],
    [100, 128, 100, 128],
    [200, 230, 260, 290],
  ]) {
    const cs = corners(widths, heightOf(widths.length), R),
      lined = lineUp(widths);
    cs.forEach((k, i) => {
      const next = cs[(i + 1) % cs.length] ?? k,
        edge = Math.hypot(next.x - k.x, next.y - k.y);
      assert.ok(
        k.r + next.r <= edge + 1e-9,
        `${lined}: the curves at both ends of the ${edge} px edge from ${k.x},${k.y} fit: ${k.r} + ${next.r}`,
      );
    });
  }
  // a step of exactly 28 px has two corners that want 25 + 16, which are cut back in the ratio they were asked for
  const step = corners([300, 272], 94, R);
  const [a, b] = [step[2], step[3]];
  assert.ok(a && b && Math.abs(a.r + b.r - 28) < 1e-9, `the step's corners share its 28 px: ${a?.r} + ${b?.r}`);
  assert.ok(a && b && Math.abs(a.r / b.r - R / INNER) < 1e-9, 'in the ratio of 25 to 16');
});

await c.check('rows that end less than 28 px apart line up at the wider, again and again', () => {
  assert.strictEqual(NEAR, 28);
  assert.deepStrictEqual(lineUp([300, 290]), [300, 300], 'a step of 10 is no step');
  assert.deepStrictEqual(lineUp([290, 300]), [300, 300], 'either way up');
  assert.deepStrictEqual(lineUp([300, 273]), [300, 300], '27 px is near');
  assert.deepStrictEqual(lineUp([300, 272]), [300, 272], '28 px is a step');
  // a chain of three: each is near the next, though the first and the last are not
  assert.deepStrictEqual(
    lineUp([200, 215, 240]),
    [240, 240, 240],
    'rows that each end near the next end where the widest does',
  );
  assert.deepStrictEqual(lineUp([300, 280, 260]), [300, 300, 300], 'and the same going the other way');
  assert.deepStrictEqual(lineUp([260, 280, 300]), [300, 300, 300], 'and a mirror of it is the mirror');
  assert.deepStrictEqual(lineUp([300, 280, 100]), [300, 300, 100], 'a row that is far from the next keeps its own');
  assert.deepStrictEqual(lineUp([200, 230, 260]), [200, 230, 260], 'steps of 30 are steps');
  assert.deepStrictEqual(lineUp([300]), [300], 'one row is one');
  // lined up rows have no step between them, so the outline of the lined up rows is the one drawn
  assert.deepStrictEqual(
    corners([300, 290], 94, R).map(k => [k.x, k.y]),
    corners([300, 300], 94, R).map(k => [k.x, k.y]),
  );
  assert.strictEqual(corners([300, 300], 94, R).length, 4, 'two rows of one width are a rounded box');
});

await c.check('the path is round arcs or a squircle’s curve, to the same points', () => {
  const widths = [300, 200, 250],
    h = heightOf(3);
  const round = outline(widths, h, R, false),
    square = outline(widths, h, R, true);
  assert.ok(
    /^M[\d.,-]+(?:A[\d.,\s-]+|L[\d.,-]+)+Z$/.test(round),
    `round: M, then arcs and lines, then Z: ${round.slice(0, 60)}`,
  );
  assert.ok(round.includes('A') && !square.includes('A'), 'a squircle has no arc, its curve is short lines');
  assert.ok(square.endsWith('Z') && !square.includes('NaN') && !round.includes('NaN'), 'and neither has a NaN');
  assert.strictEqual(
    (round.match(/A/g) ?? []).length,
    corners(widths, h, R).length,
    'a round path has an arc at each corner',
  );
  // the top right corner of a bar of one row, whose curve starts at 275: the circle's midpoint is 25 / sqrt 2 along and in from the
  // centre, a squircle's 25 * sqrt(cos 45 deg), which is closer to the corner
  const fuller = R * Math.sqrt(Math.SQRT1_2),
    near = (ps: [number, number][], x: number, y: number) =>
      ps.some(([px, py]) => Math.abs(px - x) < 0.05 && Math.abs(py - y) < 0.05);
  assert.ok(
    near(points(outline([300], 50, R, true)), 275 + fuller, R - fuller),
    "a squircle's corner is fuller than a circle's, through 296.02, 3.98",
  );
  assert.ok(!near(points(outline([300], 50, R, false)), 275 + fuller, R - fuller), 'which the round one is not');
});

await c.check('a computed box-shadow is read as its layers, the top one first', () => {
  const [rim, edge, drop] = shades(
    'oklab(1 0.0065 0.0207 / 0.6) 1px 1px 1px 0px inset, rgba(0, 0, 0, 0.5) 0px 1px 0px 2px inset, color(srgb 0.48 0.37 0.29 / 0.16) 0px 10px 30px 0px',
  );
  assert.deepStrictEqual(rim, { colour: 'oklab(1 0.0065 0.0207 / 0.6)', x: 1, y: 1, blur: 1, spread: 0, inset: true });
  assert.deepStrictEqual(edge, { colour: 'rgba(0, 0, 0, 0.5)', x: 0, y: 1, blur: 0, spread: 2, inset: true });
  assert.deepStrictEqual(drop, {
    colour: 'color(srgb 0.48 0.37 0.29 / 0.16)',
    x: 0,
    y: 10,
    blur: 30,
    spread: 0,
    inset: false,
  });
  assert.deepStrictEqual(shades('none'), []);
  assert.deepStrictEqual(shades(''), []);
});

c.done();
console.log('BAR OUTLINE OK');
