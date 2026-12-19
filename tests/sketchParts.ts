// The parts of a drawn layout, with no app: which section or screen each part sits in (the smallest bigger visible one that
// holds its middle, found by geometry and never by the cards' order), where it sits from that parent's top left, and which
// strokes belong under a container and the parts inside it, which are the ones sketchesOf already gives each part.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { partsOf, sketchesOf, strokesUnder } from '../src/shared/sketches.ts';
import { checks } from './support/checks.ts';

const stroke = (id: string, x: number, y: number, w = 30, h = 30, hidden?: boolean): Card => ({
  id,
  type: 'drawing',
  x,
  y,
  w,
  h,
  pts: [[0, 0]],
  ow: w,
  oh: h,
  ...(hidden ? { hidden } : {}),
});
const section = (id: string, name: string, x: number, y: number, w: number, h: number): Card => ({
  id,
  type: 'section',
  x,
  y,
  w,
  h,
  name,
  look: 'sketch',
});
// a glass section: the frosted one a person draws round whatever they like
const glass = (id: string, name: string, x: number, y: number, w: number, h: number): Card => ({
  id,
  type: 'section',
  x,
  y,
  w,
  h,
  name,
});
const screen = (id: string, name: string, x: number, y: number, w = 393, h = 852): Card => ({
  id,
  type: 'screen',
  x,
  y,
  w,
  h,
  name,
});
const note = (id: string, x: number, y: number): Card => ({ id, type: 'note', x, y, w: 220, h: 140 });

// Dashboard holds a Chart widget (which holds a Legend) and a Sidebar, and a frame of its own
const dashboard = [
  section('dash', 'Dashboard', 0, 0, 1000, 700),
  section('chart', 'Chart widget', 40, 100, 400, 300),
  section('legend', 'Legend', 300, 300, 120, 80),
  section('side', 'Sidebar', 600, 100, 300, 500),
  stroke('frame1', 20, 20, 960, 20),
  stroke('frame2', 20, 660, 960, 20),
  stroke('c1', 60, 150, 200, 100),
  stroke('c2', 80, 260, 100, 30),
  stroke('l1', 320, 320, 60, 30),
  stroke('s1', 620, 150, 200, 30),
  stroke('s2', 620, 300, 200, 30),
];

const rows = (cards: readonly Card[]) =>
  [...partsOf(cards).values()].map(p => [p.id, p.parent?.id ?? null, p.at] as const);
const sorted = (ids: string[]) => [...ids].sort();

// a deterministic shuffle, so a failure can be run again: each card sorted by a number made from its place and the seed
function shuffled<T>(items: readonly T[], seed: number) {
  const key = (i: number) => ((i + 1) * 2654435761 * (seed + 1)) % 4294967291;
  return items
    .map((item, i) => ({ item, at: key(i) }))
    .sort((a, b) => a.at - b.at)
    .map(e => e.item);
}

const c = checks();

await c.check('a layout with parts inside parts has each one’s parent and place', () => {
  const parts = partsOf(dashboard);
  assert.deepStrictEqual(
    [...parts.keys()],
    ['dash', 'chart', 'side', 'legend'],
    'in reading order: top to bottom, then left to right',
  );
  assert.deepStrictEqual(parts.get('dash'), { id: 'dash', kind: 'section', name: 'Dashboard', parent: null, at: null });
  assert.deepStrictEqual(parts.get('chart'), {
    id: 'chart',
    kind: 'section',
    name: 'Chart widget',
    parent: { kind: 'section', id: 'dash', name: 'Dashboard' },
    at: { x: 40, y: 100, w: 400, h: 300 },
  });
  assert.deepStrictEqual(parts.get('legend'), {
    id: 'legend',
    kind: 'section',
    name: 'Legend',
    parent: { kind: 'section', id: 'chart', name: 'Chart widget' },
    at: { x: 260, y: 200, w: 120, h: 80 },
  });
  assert.deepStrictEqual(parts.get('side'), {
    id: 'side',
    kind: 'section',
    name: 'Sidebar',
    parent: { kind: 'section', id: 'dash', name: 'Dashboard' },
    at: { x: 600, y: 100, w: 300, h: 500 },
  });
});

await c.check('the strokes under a container are its own, then each part’s, depth first', () => {
  assert.deepStrictEqual(strokesUnder('dash', dashboard), ['frame1', 'frame2', 'c1', 'c2', 'l1', 's1', 's2']);
  assert.deepStrictEqual(strokesUnder('chart', dashboard), ['c1', 'c2', 'l1']);
  assert.deepStrictEqual(strokesUnder('legend', dashboard), ['l1']);
  assert.deepStrictEqual(strokesUnder('side', dashboard), ['s1', 's2']);
});

await c.check('strokesUnder and sketchesOf agree on where every stroke belongs', () => {
  const roots = [...partsOf(dashboard).values()].filter(p => !p.parent).map(p => p.id);
  const all = roots.flatMap(id => strokesUnder(id, dashboard));
  const held = sketchesOf(dashboard).flatMap(s => (s.in ? s.strokes : []));
  assert.deepStrictEqual(sorted(all), sorted(held));
  assert.strictEqual(new Set(all).size, all.length, 'no stroke is under two containers');
  for (const s of sketchesOf(dashboard)) {
    const id = s.in?.id ?? '';
    assert.ok(
      s.strokes.every(k => strokesUnder(id, dashboard).includes(k)),
      `${id} has its own strokes`,
    );
  }
});

await c.check('a glass section around a sketch is its parent, and so is a screen', () => {
  const cards = [
    glass('glass', 'Overview', 0, 0, 1200, 800),
    section('settings', 'Settings', 100, 100, 400, 300),
    stroke('g1', 120, 120),
    stroke('g2', 200, 200),
    screen('phone', 'Phone', 600, 50),
    section('header', 'Header', 620, 70, 353, 100),
    stroke('h1', 640, 90),
  ];
  const parts = partsOf(cards);
  assert.deepStrictEqual(
    [...parts.keys()],
    ['glass', 'phone', 'header', 'settings'],
    'a container with no stroke of its own is a part when it holds a sketch',
  );
  assert.deepStrictEqual(parts.get('glass')?.parent, null);
  assert.deepStrictEqual(parts.get('settings')?.parent, { kind: 'section', id: 'glass', name: 'Overview' });
  assert.deepStrictEqual(parts.get('settings')?.at, { x: 100, y: 100, w: 400, h: 300 });
  assert.deepStrictEqual(parts.get('phone')?.parent, { kind: 'section', id: 'glass', name: 'Overview' });
  assert.deepStrictEqual(parts.get('header')?.parent, { kind: 'screen', id: 'phone', name: 'Phone' });
  assert.deepStrictEqual(parts.get('header')?.at, { x: 20, y: 20, w: 353, h: 100 });
  assert.deepStrictEqual(strokesUnder('glass', cards), ['h1', 'g1', 'g2']);
  assert.deepStrictEqual(strokesUnder('phone', cards), ['h1']);
});

await c.check('a hidden container is skipped, and what it held goes to the next one out', () => {
  const cards = dashboard.map(k => (k.id === 'chart' ? { ...k, hidden: true } : k));
  const parts = partsOf(cards);
  assert.deepStrictEqual([...parts.keys()], ['dash', 'side', 'legend']);
  assert.deepStrictEqual(parts.get('legend')?.parent, { kind: 'section', id: 'dash', name: 'Dashboard' });
  assert.deepStrictEqual(parts.get('legend')?.at, { x: 300, y: 300, w: 120, h: 80 });
  assert.deepStrictEqual(strokesUnder('chart', cards), [], 'it holds nothing');
  assert.deepStrictEqual(strokesUnder('dash', cards), ['frame1', 'frame2', 'c1', 'c2', 's1', 's2', 'l1']);
});

await c.check('a hidden stroke is under nothing', () => {
  const cards = dashboard.map(k => (k.id === 'l1' ? { ...k, hidden: true } : k));
  assert.deepStrictEqual(strokesUnder('dash', cards), ['frame1', 'frame2', 'c1', 'c2', 's1', 's2']);
  assert.deepStrictEqual(
    [...partsOf(cards).keys()],
    ['dash', 'chart', 'side', 'legend'],
    'a legend with nothing drawn in it is still a part, since it sits in the chart',
  );
  assert.deepStrictEqual(strokesUnder('legend', cards), []);
});

await c.check('two containers of the same size never hold each other', () => {
  const sections = [
    section('a', 'A', 0, 0, 300, 300),
    section('b', 'B', 20, 20, 300, 300),
    stroke('a1', 5, 5, 10, 10),
    stroke('b1', 305, 305, 10, 10),
  ];
  const screens = [
    screen('s', 'S', 0, 0, 200, 400),
    screen('t', 'T', 20, 20, 200, 400),
    stroke('s1', 5, 5, 10, 10),
    stroke('t1', 205, 405, 10, 10),
  ];
  for (const cards of [sections, screens, [...sections].reverse(), [...screens].reverse()]) {
    const parts = partsOf(cards);
    assert.strictEqual(parts.size, 2, 'both are parts');
    assert.deepStrictEqual(
      [...parts.values()].map(p => [p.parent, p.at]),
      [
        [null, null],
        [null, null],
      ],
    );
  }
  assert.deepStrictEqual(strokesUnder('a', sections), ['a1']);
  assert.deepStrictEqual(strokesUnder('t', screens), ['t1']);
});

await c.check('a part under two parents of one size takes the lower id, whatever the cards’ order', () => {
  const cards = [
    section('p2', 'P2', 10, 10, 400, 400),
    section('p1', 'P1', 0, 0, 400, 400),
    section('part', 'Part', 150, 150, 50, 50),
    stroke('x', 160, 160, 10, 10),
  ];
  for (const order of [cards, [...cards].reverse(), shuffled(cards, 3), shuffled(cards, 5)]) {
    const parts = partsOf(order);
    assert.strictEqual(parts.get('part')?.parent?.id, 'p1');
    assert.deepStrictEqual(parts.get('part')?.at, { x: 150, y: 150, w: 50, h: 50 });
    assert.strictEqual(parts.get('p1')?.parent, null);
    assert.ok(!parts.has('p2'), 'the other holds nothing of the layout, so it is no part');
  }
});

await c.check('only what holds a sketch, or sits in a layout that does, is a part', () => {
  const cards = [
    ...dashboard,
    section('empty', 'Empty part', 700, 610, 100, 60),
    section('lane', 'Lane', 3000, 0, 600, 200),
    note('step', 3100, 20),
    section('bare', 'Bare', 3000, 400, 300, 300),
    stroke('far', 5000, 5000),
  ];
  const parts = partsOf(cards);
  assert.deepStrictEqual(parts.get('empty')?.parent, { kind: 'section', id: 'dash', name: 'Dashboard' });
  assert.deepStrictEqual(
    parts.get('empty')?.at,
    { x: 700, y: 610, w: 100, h: 60 },
    'an empty part inside a layout is one',
  );
  assert.ok(!parts.has('lane') && !parts.has('bare'), 'a container with no stroke in it or round it is not');
  assert.deepStrictEqual(strokesUnder('empty', cards), []);
  assert.deepStrictEqual(strokesUnder('lane', cards), []);
  assert.deepStrictEqual(strokesUnder('nothing', cards), []);
  assert.strictEqual(partsOf([note('n', 0, 0)]).size, 0);
  assert.strictEqual(partsOf([]).size, 0);
});

await c.check('the result does not change when the cards are in another order', () => {
  const containers = dashboard.filter(k => k.type === 'section'),
    strokes = dashboard.filter(k => k.type === 'drawing');
  const want = rows(dashboard);
  const ids = ['dash', 'chart', 'legend', 'side'];
  // the containers moved about, with the strokes keeping their order: even the order of the strokes is the same
  for (const order of [
    [...strokes, ...[...containers].reverse()],
    [...containers.slice(2), ...strokes, ...containers.slice(0, 2)],
  ]) {
    assert.deepStrictEqual(rows(order), want);
    for (const id of ids) assert.deepStrictEqual(strokesUnder(id, order), strokesUnder(id, dashboard), id);
  }
  // everything shuffled: the same parts, and the same strokes under each
  for (const seed of [1, 2, 3, 5]) {
    const order = shuffled(dashboard, seed);
    assert.deepStrictEqual(rows(order), want, `seed ${seed}`);
    for (const id of ids)
      assert.deepStrictEqual(sorted(strokesUnder(id, order)), sorted(strokesUnder(id, dashboard)), id);
  }
});

c.done();
