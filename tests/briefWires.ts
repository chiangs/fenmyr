// What a build is sent of the wires drawn to a sketch, with no app: a wire drawn to a pen stroke inside a named sketch
// reaches the builder through that sketch's section, with its kind, dash, arrowheads and words, a wire that joins a
// sketch to itself is left out, and one that says what another already does is sent once. Three named sketches joined by
// wires (one dashed) reach the builder with each step's name, the flow kind, the dashed one as optional, in order.
import assert from 'node:assert';
import type { Card, Wire } from '../src/shared/model.ts';
import { buildBriefs } from '../src/web/proto/brief.ts';
import { checks } from './support/checks.ts';

const stroke = (id: string, x: number, y: number, w = 30, h = 30): Card => ({
  id,
  type: 'drawing',
  x,
  y,
  w,
  h,
  pts: [[0, 0]],
  ow: w,
  oh: h,
});
const section = (id: string, name: string, x: number, y: number, w: number, h: number, look?: 'sketch'): Card => ({
  id,
  type: 'section',
  x,
  y,
  w,
  h,
  name,
  ...(look ? { look } : {}),
});
const wire = (id: string, a: string, b: string, extra: Partial<Wire> = {}): Wire => ({
  id,
  a,
  b,
  arrow: true,
  ...extra,
});

type Entry = {
  name?: string;
  wires?: { to: string; arrow: string; kind?: string; label?: string; optional?: boolean }[];
};
function read(text: string): Entry {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null) return {};
  return {
    ...('name' in parsed && typeof parsed.name === 'string' ? { name: parsed.name } : {}),
    // the builder's own words are what a test reads, so the list is taken as the page wrote it
    ...('wires' in parsed && Array.isArray(parsed.wires) ? { wires: parsed.wires } : {}),
  };
}
const sentWith = (cards: readonly Card[], wires: readonly Wire[], sel: string[] = []) =>
  new Map(buildBriefs({ cards, wires }, new Set(sel), false).briefs.map(b => [b.id, read(b.text)]));
// each entry's wires as `id > to`, with what else the builder reads on them, in the order they are listed
const listed = (m: Map<string, Entry>) =>
  [...m].flatMap(([id, e]) => (e.wires ?? []).map(w => `${id} > ${w.to} ${w.arrow}${w.kind ? ` ${w.kind}` : ''}`));

// three named sketches, a stroke drawn in each, from left to right
const steps: Card[] = [
  section('a', 'Sign in', 0, 0, 300, 300, 'sketch'),
  section('b', 'Pick a plan', 500, 0, 300, 300, 'sketch'),
  section('c', 'Pay', 1000, 0, 300, 300, 'sketch'),
  stroke('a1', 50, 50),
  stroke('b1', 550, 50),
  stroke('c1', 1050, 50),
];

const c = checks();

await c.check('a wire drawn to a stroke inside a named sketch reaches the builder through that sketch', () => {
  const m = sentWith(steps, [wire('u1', 'a1', 'b1'), wire('u2', 'b1', 'c1')]);
  assert.deepStrictEqual(m.get('a')?.wires, [{ to: 'b', arrow: 'end' }]);
  assert.deepStrictEqual(m.get('b')?.wires, [{ to: 'c', arrow: 'end' }]);
  assert.strictEqual(m.get('c')?.wires, undefined);
});

await c.check('it keeps its kind, dash, arrowheads and words', () => {
  const m = sentWith(steps, [
    wire('u1', 'a1', 'b1', { kind: 'flow', label: 'if new', dash: true }),
    wire('u2', 'b1', 'c1', { arrow: 'both', kind: 'hierarchy', angled: true }),
  ]);
  assert.deepStrictEqual(m.get('a')?.wires, [{ to: 'b', arrow: 'end', kind: 'flow', label: 'if new', optional: true }]);
  assert.deepStrictEqual(
    listed(m),
    ['a > b end flow', 'b > c both hierarchy'],
    'a hierarchy wire runs from the part higher up or further left, as for any card',
  );
  const bare = sentWith(steps, [{ id: 'u', a: 'a1', b: 'b1' }]);
  assert.deepStrictEqual(bare.get('a')?.wires, [{ to: 'b', arrow: 'none' }], 'a line with no arrowhead says so');
});

await c.check('a wire from a stroke to the section it sits in joins a sketch to itself and is dropped', () => {
  const two: Card[] = [...steps, stroke('a2', 120, 120)];
  const m = sentWith(two, [wire('u1', 'a1', 'a'), wire('u2', 'a', 'a2'), wire('u3', 'a1', 'a2')]);
  assert.deepStrictEqual(listed(m), []);
  assert.deepStrictEqual(listed(sentWith(two, [wire('u', 'a1', 'a'), wire('v', 'a2', 'b1')])), ['a > b end']);
});

await c.check('a wire drawn to the section and one drawn to a stroke in it say it once, whichever is first', () => {
  const direct = wire('d', 'a', 'b');
  const drawn = wire('s', 'a1', 'b1');
  for (const wires of [
    [direct, drawn],
    [drawn, direct],
  ])
    assert.deepStrictEqual(listed(sentWith(steps, wires)), ['a > b end']);
  const two: Card[] = [...steps, stroke('a2', 120, 120)];
  assert.deepStrictEqual(
    listed(sentWith(two, [wire('s1', 'a1', 'b1'), wire('s2', 'a2', 'b'), wire('s3', 'a2', 'b1')])),
    ['a > b end'],
    'two strokes of one sketch drawn to the same sketch are one wire',
  );
});

await c.check('a wire that says something more than another is not a duplicate of it', () => {
  const m = sentWith(steps, [wire('d', 'a', 'b'), wire('s', 'a1', 'b1', { label: 'if new' })]);
  assert.deepStrictEqual(m.get('a')?.wires, [
    { to: 'b', arrow: 'end' },
    { to: 'b', arrow: 'end', label: 'if new' },
  ]);
  const back = sentWith(steps, [wire('d', 'a', 'b'), wire('s', 'b1', 'a1')]);
  assert.deepStrictEqual(listed(back), ['a > b end', 'b > a end'], 'the other way round is another wire');
});

await c.check('three named sketches joined by wires, one dashed, reach the builder as a flow in order', () => {
  const flow = [wire('w1', 'a1', 'b1', { kind: 'flow' }), wire('w2', 'b1', 'c1', { kind: 'flow', dash: true })];
  const m = sentWith(steps, flow);
  assert.deepStrictEqual(
    [...m].map(([id, e]) => `${id} ${e.name}`),
    ['a Sign in', 'b Pick a plan', 'c Pay'],
    'each step is named, in the order of the board',
  );
  assert.deepStrictEqual(m.get('a')?.wires, [{ to: 'b', arrow: 'end', kind: 'flow' }]);
  assert.deepStrictEqual(m.get('b')?.wires, [{ to: 'c', arrow: 'end', kind: 'flow', optional: true }]);
  // the same flow drawn to the sections themselves, as the issue's proof is
  assert.deepStrictEqual(
    [...sentWith(steps, [wire('w1', 'a', 'b', { kind: 'flow' }), wire('w2', 'b', 'c', { kind: 'flow', dash: true })])],
    [...m],
    'a wire to a stroke and a wire to the section read the same',
  );
  const out = sentWith(steps, [
    ...flow,
    wire('w3', 'a1', 'c1', { label: 'skip' }),
    wire('w4', 'a', 'b1', { kind: 'flow' }),
  ]);
  assert.deepStrictEqual(
    out.get('a')?.wires?.map(w => w.to),
    ['b', 'c'],
    'a card’s branches are read left to right, and a repeat is read once',
  );
});

await c.check(
  'a wire to a stroke whose section is not sent is dropped, and the sketches sent alone keep theirs',
  () => {
    assert.deepStrictEqual(listed(sentWith(steps, [wire('u', 'a1', 'b1')], ['a1'])), [], 'the other end is not sent');
    assert.deepStrictEqual(listed(sentWith(steps, [wire('u', 'a1', 'b1')], ['a', 'b'])), ['a > b end']);
    const loose = [stroke('x1', 0, 0, 200, 200), stroke('y1', 600, 0, 200, 200)];
    assert.deepStrictEqual(
      listed(sentWith(loose, [wire('u', 'x1', 'y1')])),
      ['x1 > y1 end'],
      'loose sketches are as they were',
    );
  },
);

await c.check('a glass section or a screen holding strokes is its sketch, so a wire to one of them goes to it', () => {
  const glass: Card[] = [section('g', 'Scribbles', 0, 0, 300, 300), section('h', 'Notes', 500, 0, 300, 300)];
  const m = sentWith([...glass, stroke('g1', 50, 50), stroke('h1', 550, 50)], [wire('u', 'g1', 'h1')]);
  assert.deepStrictEqual(listed(m), ['g > h end']);
  const screens: Card[] = [{ id: 's', type: 'screen', x: 2000, y: 0, w: 393, h: 500, name: 'Home' }];
  const onScreen = sentWith(
    [...screens, ...glass, stroke('s1', 2050, 50), stroke('h1', 550, 50)],
    [wire('u', 's1', 'h1')],
  );
  assert.deepStrictEqual(listed(onScreen), ['s > h end']);
});

c.done();
