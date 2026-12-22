// Where the strip of dots Simulate draws puts everything, with no app: no dot over another, none past either side, a dot on the
// side of the target's line that its time is, the same height for strips set side by side, the line for half over the stack it
// stands in, the target's words over the dots, inside the strip and clear of the line for half's, and the numbers at the ends
// of the scale kept clear of the words under that line.
import assert from 'node:assert';
import { type Dots, layoutOf, scaleOf, tallest } from '../src/kit/process/views/simDots.ts';
import { defaultEnd, figuresOf } from '../src/kit/process/views/simFigures.ts';
import { checks } from './support/checks.ts';
import { pilotsDone } from './support/simPilots.ts';

const c = checks();
const need = <T>(x: T | undefined): T => x ?? assert.fail('nothing worked out');
const WEEK = 168;

// a strip of `values` in hours, with the time half are done within and no words
const strip = (values: number[], middle: number): Dots => ({ values, middle, words: '', caption: '' });
const overlapping = (dots: { x: number; y: number }[], r: number) =>
  dots.flatMap((a, i) => dots.slice(i + 1).filter(b => Math.hypot(a.x - b.x, a.y - b.y) < 2 * r));

await c.check('no dot lies over another or past either side, at a column’s width and a phone’s', () => {
  const done = pilotsDone();
  const dots = need(need(figuresOf(done, defaultEnd(done))).cards[0]?.dots);
  for (const width of [146, 196, 330])
    for (const target of [undefined, 6 * WEEK]) {
      const scale = scaleOf([dots.values], target);
      const at = layoutOf(dots, scale, width, tallest([dots.values], scale, width));
      const how = `${width} px, ${target === undefined ? 'no target' : 'a target'}`;
      assert.equal(at.dots.length, 20);
      assert.deepEqual(overlapping(at.dots, at.r), [], how);
      assert.ok(
        at.dots.every(
          d => d.x - at.r >= 0 && d.x + at.r <= width && d.y - at.r >= at.over && d.y + at.r <= at.baseline,
        ),
        `${how}: inside`,
      );
      assert.ok(at.r >= 3.5, `${how}: the dots are a size to see`);
    }
});

await c.check(
  'a stack of dots never stands over the target’s line: a dot is on the side of it that its time is',
  () => {
    const [top, target] = [192, 96];
    // 95 and 101 hours, a hair either side of the line, which one grid of bins would put in the one stack
    const dots = strip([20, 60, 95, 101, 150, 190], 100);
    for (const width of [144, 196, 330, 1000]) {
      const scale = scaleOf([dots.values], target);
      assert.equal(scale.top, top);
      const at = layoutOf(dots, scale, width, tallest([dots.values], scale, width));
      const line = at.target?.x ?? NaN;
      dots.values.forEach((v, i) => {
        const x = at.dots[i]?.x ?? NaN;
        assert.ok(
          v <= target ? x + at.r <= line + 0.5 : x - at.r >= line - 0.5,
          `${width} px: ${v} h, dot at ${x}, line at ${line}`,
        );
      });
    }
    // a side with dots in it and less than a bin of room has none to keep them off the line, so the strip is cut as if it had no
    // target, and the dots are still apart and inside it
    const cramped = strip([40, 100, 190], 100);
    const scale = scaleOf([cramped.values], 189);
    assert.equal(scale.aim, 189);
    const at = layoutOf(cramped, scale, 196, tallest([cramped.values], scale, 196));
    assert.deepEqual(overlapping(at.dots, at.r), []);
    assert.ok(at.dots.every(d => d.x - at.r >= 0 && d.x + at.r <= 196));
  },
);

await c.check(
  'strips side by side are as tall as each other, a tall stack draws its dots smaller, and the line for half shows over it',
  () => {
    const scale = scaleOf([[1, 20 * WEEK]]);
    const quick = strip(
      Array.from({ length: 20 }, () => WEEK),
      WEEK,
    );
    const spread = strip(
      Array.from({ length: 20 }, (_, i) => i * WEEK),
      10 * WEEK,
    );
    const both = [quick.values, spread.values];
    const stack = tallest(both, scale, 200);
    assert.equal(stack, 20, 'twenty dots in one bin');
    const [a, b] = [layoutOf(quick, scale, 200, stack), layoutOf(spread, scale, 200, stack)];
    assert.equal(a.height, b.height);
    assert.deepEqual(overlapping(a.dots, a.r), [], 'a tower of 20 is drawn smaller, never on itself');
    assert.ok(a.r < 4 && a.dots.every(d => d.y - a.r >= a.over));
    // the line for half rises over the tower it stands in, and stays inside the strip
    assert.ok(
      a.middle.top >= a.over && a.dots.every(d => a.middle.top < d.y - a.r),
      'the line for half shows over its stack',
    );
  },
);

await c.check('the numbers at the ends of the scale stay clear of the words under the line for half', () => {
  const scale = scaleOf([[0, 15 * WEEK]]);
  const ends = (middle: number, width: number) => {
    const at = layoutOf(strip([middle], middle), scale, width, 1);
    const [l, r] = [at.middle.label.x, at.middle.label.x + 'half'.length * 6.5];
    assert.ok(
      l <= at.middle.x && at.middle.x <= r,
      `${middle / WEEK} weeks at ${width} px: the line is within its words`,
    );
    assert.ok(l >= 0 && r <= width, `${middle / WEEK} weeks at ${width} px: the words are inside`);
    return at.ends.map(e => e.text);
  };
  assert.deepEqual(ends(8.6 * WEEK, 155), ['0', '15 weeks'], 'the words move along their line to keep both');
  assert.deepEqual(ends(8.6 * WEEK, 330), ['0', '15 weeks']);
  assert.deepEqual(ends(0.5 * WEEK, 196), ['15 weeks'], 'a line for half near 0 takes the place of the 0');
  assert.deepEqual(ends(14.8 * WEEK, 196), [], 'and near the end, of both');
});

await c.check(
  'the target’s words stand over the dots, inside the strip and over its line, and clear of the words under the axis',
  () => {
    const width = 155;
    const bare = layoutOf(strip([8 * WEEK], 8 * WEEK), scaleOf([[0, 15 * WEEK]]), width, 1);
    assert.equal(bare.target, undefined, 'a scale with no target draws none');
    // the middle of the strip, near its start and near its end, where the words keep inside it
    for (const target of [6 * WEEK, 0.2 * WEEK, 14.9 * WEEK]) {
      const at = layoutOf(strip([8 * WEEK], 8 * WEEK), scaleOf([[0, 15 * WEEK]], target), width, 1);
      const [text, x, line] = [at.target?.label.text, at.target?.label.x ?? NaN, at.target?.x ?? NaN];
      const [l, r] = [x - ('target'.length * 6.5) / 2, x + ('target'.length * 6.5) / 2];
      const how = `${target / WEEK} weeks`;
      assert.equal(text, 'target');
      assert.ok(l >= 0 && r <= width, `${how}: the words are inside`);
      assert.ok(l <= line && line <= r, `${how}: the line is within its words`);
      // the words have a row of their own over the dots, and the words under the axis are in another, so the two never meet
      assert.ok(at.over >= bare.over + 14 && at.height >= bare.height + 14, `${how}: a row over the dots`);
      assert.ok(at.middle.top >= at.over, `${how}: the line for half stays under it`);
    }
  },
);

c.done();
