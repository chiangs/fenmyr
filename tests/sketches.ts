// Pen strokes gather into sketches: a stroke inside a section or a screen goes with that container, the smallest one when
// they nest, and loose strokes join while their boxes are near, by more for a wider pen. Hidden strokes are left out. Then
// the order they are offered in: selected, wired to a selected card, named, then the rest, newest drawn first. Which are
// unnamed: loose, or in a sketch's own section with no name. No app runs here.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { aboutSelection, isUnnamed, rankSketches, type Sketch, sketchesOf } from '../src/shared/sketches.ts';

type Pen = { pen?: string; size?: number | string; hidden?: boolean };

const stroke = (id: string, x: number, y: number, w = 30, h = 30, more: Pen = {}): Card => ({
  id,
  type: 'drawing',
  x,
  y,
  w,
  h,
  pts: [[0, 0]],
  ow: w,
  oh: h,
  ...more,
});
const section = (id: string, x: number, y: number, w: number, h: number, name?: string): Card => ({
  id,
  type: 'section',
  x,
  y,
  w,
  h,
  name,
});
const screen = (id: string, x: number, y: number, name?: string): Card => ({
  id,
  type: 'screen',
  x,
  y,
  w: 393,
  h: 852,
  name,
});
const note = (id: string): Card => ({ id, type: 'note', x: 5000, y: 5000, w: 220, h: 140 });
const only = (sketches: Sketch[]): Sketch => {
  assert.strictEqual(sketches.length, 1, 'one sketch');
  const [first] = sketches;
  assert.ok(first);
  return first;
};
const ids = (sketches: Sketch[]) => sketches.map(s => s.id);

// a scribble: 30 strokes 20 apart, which a pen's reach covers, with a note first so the indexes are not the strokes' own
const scribble = Array.from({ length: 30 }, (_, i) => stroke(`s${i}`, i * 50, (i % 3) * 10));
const scribbled = only(sketchesOf([note('n'), ...scribble]));
assert.strictEqual(scribbled.strokes.length, 30, 'a scribble is one sketch');
assert.deepStrictEqual(
  scribbled.strokes,
  scribble.map(c => c.id),
  'its strokes are in board order',
);
assert.strictEqual(scribbled.id, 's0', 'a loose sketch is named by its first stroke');
assert.strictEqual(scribbled.in, null, 'nothing holds it');
assert.deepStrictEqual(scribbled.box, { x: 0, y: 0, w: 29 * 50 + 30, h: 20 + 30 }, 'its box is the strokes joined');
assert.strictEqual(scribbled.last, 30, 'last is the index of its newest stroke among all the cards');

// a stroke drawn after two groups it sits between joins them into one
assert.strictEqual(
  only(sketchesOf([stroke('a', 0, 0), stroke('c', 100, 0), stroke('b', 50, 0)])).strokes.length,
  3,
  'a later stroke bridges two groups',
);

assert.deepStrictEqual(
  ids(sketchesOf([stroke('a', 0, 0), stroke('b', 230, 0)])),
  ['a', 'b'],
  'strokes 200 apart are two',
);
assert.deepStrictEqual(sketchesOf([]), [], 'no strokes, no sketches');
assert.deepStrictEqual(sketchesOf([note('n'), section('k', 0, 0, 100, 100)]), [], 'a section is not a stroke');

// the reach is 24 for a fine pen and 3 times the width for the default one (27), and counts on both axes
const fine = { pen: 'pen', size: 's' };
const wide = { pen: 'hi', size: 'l' };
const finePair = (gapBetween: number) =>
  sketchesOf([stroke('a', 0, 0, 30, 30, fine), stroke('b', 30 + gapBetween, 0, 30, 30, fine)]);
assert.strictEqual(finePair(24).length, 1, 'a gap of 24 joins a fine pen');
assert.strictEqual(finePair(25).length, 2, 'a gap of 25 does not');
assert.strictEqual(sketchesOf([stroke('a', 0, 0), stroke('b', 57, 0)]).length, 1, 'a gap of 27 joins the default pen');
assert.strictEqual(sketchesOf([stroke('a', 0, 0), stroke('b', 58, 0)]).length, 2, 'a gap of 28 does not');
assert.strictEqual(
  sketchesOf([stroke('a', 0, 0), stroke('b', 50, 50)]).length,
  1,
  'a gap on each axis joins when both are near',
);
assert.strictEqual(
  sketchesOf([stroke('a', 0, 0), stroke('b', 50, 130)]).length,
  2,
  'a near gap on one axis is not enough',
);

// a wide pen reaches further: 40 apart, a fine pen leaves them and a highlighter or a number size joins them
assert.strictEqual(
  sketchesOf([stroke('a', 0, 0, 30, 30, fine), stroke('b', 70, 0, 30, 30, fine)]).length,
  2,
  'fine pens stay apart',
);
assert.strictEqual(
  sketchesOf([stroke('a', 0, 0, 30, 30, wide), stroke('b', 70, 0, 30, 30, wide)]).length,
  1,
  'wide pens join',
);
assert.strictEqual(
  sketchesOf([stroke('a', 0, 0, 30, 30, fine), stroke('b', 70, 0, 30, 30, { size: 20 })]).length,
  1,
  'the wider of the two sets the reach',
);

// a section round two strokes far apart holds both, and its name and id come along
const framed = sketchesOf([
  section('k', 0, 0, 2000, 500, 'Logo ideas'),
  stroke('a', 100, 100, 40, 40),
  stroke('b', 1500, 200, 40, 40),
  stroke('out', 3000, 3000),
]);
assert.deepStrictEqual(ids(framed), ['k', 'out'], 'the container names its sketch, and a stroke outside stays loose');
assert.deepStrictEqual(framed[0]?.in, { kind: 'section', id: 'k', name: 'Logo ideas' });
assert.deepStrictEqual(framed[0]?.strokes, ['a', 'b']);
assert.deepStrictEqual(
  framed[0]?.box,
  { x: 100, y: 100, w: 1440, h: 140 },
  'the box is the strokes’, not the section’s',
);
assert.strictEqual(framed[1]?.in, null);
assert.strictEqual(framed[0]?.last, 2, 'last counts the strokes’ places among all the cards');

// a section with no name is named by the empty string
assert.strictEqual(only(sketchesOf([section('k', 0, 0, 500, 500), stroke('a', 100, 100)])).in?.name, '');

// the middle of the stroke has to be strictly inside, and its box need not be
assert.strictEqual(
  only(sketchesOf([section('k', 0, 0, 500, 500), stroke('a', 470, 100, 40, 40)])).in?.id,
  'k',
  'half out is in',
);
assert.strictEqual(
  only(sketchesOf([section('k', 0, 0, 500, 500), stroke('a', -15, 100, 30, 30)])).in,
  null,
  'a middle on the edge is out',
);

// a section inside a bigger one: the smaller wins, so a stroke in both goes to the inner one and another to the outer
const nested = sketchesOf([
  section('outer', 0, 0, 2000, 2000, 'Outer'),
  section('inner', 100, 100, 500, 500, 'Inner'),
  stroke('a', 200, 200),
  stroke('b', 1500, 1500),
]);
assert.deepStrictEqual(ids(nested), ['inner', 'outer']);
assert.strictEqual(nested[0]?.in?.name, 'Inner');
assert.strictEqual(nested[1]?.in?.name, 'Outer');
const reversed = sketchesOf([
  section('inner', 100, 100, 500, 500, 'Inner'),
  section('outer', 0, 0, 2000, 2000, 'Outer'),
  stroke('a', 200, 200),
]);
assert.strictEqual(only(reversed).id, 'inner', 'the order the sections were made in does not matter');

// two containers the same size: the later one wins
assert.strictEqual(
  only(sketchesOf([section('first', 0, 0, 500, 500), section('second', 0, 0, 500, 500), stroke('a', 100, 100)])).id,
  'second',
);

// a section round a screen, with a stroke on the screen: the screen is smaller, so it wins, and a stroke beside it is the section's
const onScreen = sketchesOf([
  section('k', 0, 0, 1000, 1000, 'Flow'),
  screen('home', 100, 100, 'Home'),
  stroke('on', 200, 200),
  stroke('beside', 700, 700),
]);
assert.deepStrictEqual(ids(onScreen), ['home', 'k']);
assert.deepStrictEqual(onScreen[0]?.in, { kind: 'screen', id: 'home', name: 'Home' });
assert.deepStrictEqual(onScreen[1]?.in, { kind: 'section', id: 'k', name: 'Flow' });

// two loose groups and a container, ordered by each one's first stroke
const mixed = sketchesOf([
  stroke('x', 0, 0),
  section('k', 3000, 0, 500, 500),
  stroke('in', 3100, 100),
  stroke('y', 1000, 0),
  stroke('x2', 40, 0),
]);
assert.deepStrictEqual(ids(mixed), ['x', 'k', 'y']);
assert.deepStrictEqual(mixed[0]?.strokes, ['x', 'x2']);

// a hidden stroke is not drawn, so it neither makes a sketch nor bridges two
assert.deepStrictEqual(sketchesOf([stroke('h', 0, 0, 30, 30, { hidden: true })]), [], 'a hidden stroke is no sketch');
const bridged = sketchesOf([stroke('a', 0, 0), stroke('h', 50, 0, 30, 30, { hidden: true }), stroke('b', 100, 0)]);
assert.deepStrictEqual(ids(bridged), ['a', 'b'], 'a hidden stroke does not join the two beside it');
assert.deepStrictEqual(
  only(
    sketchesOf([section('k', 0, 0, 500, 500), stroke('a', 100, 100), stroke('h', 150, 100, 30, 30, { hidden: true })]),
  ).strokes,
  ['a'],
  'nor does it ride along in a container',
);

// a hidden section is not on the canvas, so it holds nothing: the stroke inside it is loose
const hiddenSection: Card = { ...section('k', 0, 0, 500, 500, 'Login'), hidden: true };
assert.strictEqual(
  only(sketchesOf([hiddenSection, stroke('a', 100, 100)])).in,
  null,
  'a hidden section holds no sketch',
);

// ranking: selected, then wired to a selected card, then in a container, then the rest, newest first within each
const board = [
  stroke('picked', 0, 0),
  stroke('wired', 1000, 0),
  section('k', 2000, 0, 500, 500, 'Named'),
  stroke('named', 2100, 100),
  stroke('old', 3000, 0),
  stroke('recent', 4000, 0),
  note('target'),
];
const sketches = sketchesOf(board);
assert.deepStrictEqual(ids(sketches), ['picked', 'wired', 'k', 'old', 'recent'], 'drawn order to start from');
const wire = { a: 'target', b: 'wired' };
const order = (selected: string[], wires = [wire]) => ids(rankSketches(sketches, new Set(selected), wires));

assert.deepStrictEqual(
  order(['picked', 'target']),
  ['picked', 'wired', 'k', 'recent', 'old'],
  'selected, wired, named, then newest first',
);
assert.deepStrictEqual(
  ids(rankSketches(sketches, new Set(), [])),
  ['k', 'recent', 'old', 'wired', 'picked'],
  'nothing selected: named first, then newest',
);
assert.deepStrictEqual(
  order(['old']),
  ['old', 'k', 'recent', 'wired', 'picked'],
  'a selected stroke puts its sketch first',
);
assert.deepStrictEqual(
  order(['target'], [{ a: 'old', b: 'target' }, wire]),
  ['old', 'wired', 'k', 'recent', 'picked'],
  'wired sketches are newest first',
);
assert.deepStrictEqual(ids(sketches), ['picked', 'wired', 'k', 'old', 'recent'], 'ranking leaves its input alone');

// a container's own id counts as the sketch's: selected, or at the end of a wire
const two = sketchesOf([
  section('s1', 0, 0, 500, 500, 'One'),
  stroke('a', 100, 100),
  section('s2', 1000, 0, 500, 500, 'Two'),
  stroke('b', 1100, 100),
]);
const rank = (selected: string[], wires: { a: string; b: string }[] = []) =>
  ids(rankSketches(two, new Set(selected), wires));
assert.deepStrictEqual(rank([]), ['s2', 's1'], 'the newer named sketch first');
assert.deepStrictEqual(rank(['s1']), ['s1', 's2'], 'a selected section brings its sketch up');
assert.deepStrictEqual(rank(['a']), ['s1', 's2'], 'a selected stroke in it does too');
assert.deepStrictEqual(
  rank(['n'], [{ a: 's1', b: 'n' }]),
  ['s1', 's2'],
  'a wire from a selected card to the section does too',
);
assert.deepStrictEqual(rank(['n'], [{ a: 'n', b: 'a' }]), ['s1', 's2'], 'and so does one to a stroke in it');

// what a selection is about is the first two tiers of the ranking: selected, then wired, and no other
const about = (selected: string[], wires = [wire]) => ids(aboutSelection(sketches, new Set(selected), wires));
assert.deepStrictEqual(
  about(['picked', 'target']),
  ['picked', 'wired'],
  'the selected and the wired, in ranking order',
);
assert.deepStrictEqual(about([]), [], 'with nothing selected, none');
assert.deepStrictEqual(about(['old']), ['old'], 'a selected stroke brings its sketch alone');

// a sketch is unnamed when loose, or in a sketch's own section with no name yet; a glass section or a screen names it
const withLook = (id: string, name: string | undefined, look?: 'sketch'): Card => ({
  id,
  type: 'section',
  x: 0,
  y: 0,
  w: 500,
  h: 500,
  r: 0,
  ...(name === undefined ? {} : { name }),
  ...(look ? { look } : {}),
});
const unnamed = (cards: Card[]) => sketchesOf(cards).map(s => isUnnamed(s, cards));
assert.deepStrictEqual(unnamed([stroke('a', 0, 0)]), [true], 'a loose sketch');
assert.deepStrictEqual(
  unnamed([withLook('k', '', 'sketch'), stroke('a', 100, 100)]),
  [true],
  'a sketch section with an empty name',
);
assert.deepStrictEqual(
  unnamed([withLook('k', undefined, 'sketch'), stroke('a', 100, 100)]),
  [true],
  'and one with no name at all',
);
assert.deepStrictEqual(
  unnamed([withLook('k', 'Login', 'sketch'), stroke('a', 100, 100)]),
  [false],
  'a sketch section with a name',
);
assert.deepStrictEqual(
  unnamed([withLook('k', '', undefined), stroke('a', 100, 100)]),
  [false],
  'a glass section is not a sketch’s',
);
assert.deepStrictEqual(unnamed([screen('s', 0, 0), stroke('a', 100, 100)]), [false], 'a screen names its strokes');
assert.deepStrictEqual(
  unnamed([withLook('k', 'Login', 'sketch'), stroke('a', 100, 100), stroke('b', 3000, 3000)]),
  [false, true],
  'each sketch is told on its own',
);
