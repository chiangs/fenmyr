// What a build is sent of a selection, with no app: a selected section goes with what it holds, down through sections
// inside sections, as Prototype this takes it. A layout (Dashboard) sends its parts, each with the section it sits in and
// its place inside it, from that section's top left, a part sent alone sends its own parts and not its neighbours, a glass
// section sends the sketch it holds, a lane its steps, and the same cards come out whatever order the board lists them
// in, since it is geometry that says what holds what.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { heldIn, withHeld } from '../src/shared/sectionHolds.ts';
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
const note = (id: string, x: number, y: number): Card => ({ id, type: 'note', x, y, w: 100, h: 60, title: id });

// Dashboard holds a Chart widget (which holds a Legend) and a Sidebar, each with strokes drawn in it, and a far note
const dashboard: Card[] = [
  section('dash', 'Dashboard', 0, 0, 1000, 700, 'sketch'),
  section('chart', 'Chart widget', 40, 100, 400, 300, 'sketch'),
  section('legend', 'Legend', 300, 300, 120, 80, 'sketch'),
  section('side', 'Sidebar', 600, 100, 300, 500, 'sketch'),
  stroke('frame1', 20, 20, 960, 20),
  stroke('frame2', 20, 660, 960, 20),
  stroke('c1', 60, 150, 200, 100),
  stroke('c2', 80, 260, 100, 30),
  stroke('l1', 320, 320, 60, 30),
  stroke('s1', 620, 150, 200, 30),
  stroke('s2', 620, 300, 200, 30),
  note('far', 3000, 3000),
];

type Sent = { in?: string; at?: unknown; sketched?: number; strokes?: number };
// what the builder reads of an entry: the section it sits in, where it sits there, and how many strokes it holds
function read(text: string): Sent {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null) return {};
  return {
    ...('in' in parsed && typeof parsed.in === 'string' ? { in: parsed.in } : {}),
    ...('at' in parsed ? { at: parsed.at } : {}),
    ...('sketched' in parsed && typeof parsed.sketched === 'number' ? { sketched: parsed.sketched } : {}),
    ...('strokes' in parsed && typeof parsed.strokes === 'number' ? { strokes: parsed.strokes } : {}),
  };
}
const sent = (cards: readonly Card[], sel: string[]) =>
  new Map(buildBriefs({ cards, wires: [] }, new Set(sel), false).briefs.map(b => [b.id, read(b.text)]));
const ids = (m: Map<string, unknown>) => [...m.keys()].sort();
const sections = (m: Map<string, Sent>) => [...m].map(([id, s]) => `${id}${s.in ? ` in ${s.in}` : ''}`).sort();

// a deterministic shuffle, so a failure can be run again
function shuffled<T>(items: readonly T[], seed: number) {
  const key = (i: number) => ((i + 1) * 2654435761 * (seed + 1)) % 4294967291;
  return items
    .map((item, i) => ({ item, at: key(i) }))
    .sort((a, b) => a.at - b.at)
    .map(e => e.item);
}

const c = checks();

await c.check('selecting the layout sends its parts, each with the section it sits in', () => {
  const m = sent(dashboard, ['dash']);
  assert.deepStrictEqual(sections(m), ['chart in dash', 'dash', 'legend in chart', 'side in dash']);
  assert.strictEqual(m.get('dash')?.sketched, 2, 'its own frame, as when it is sent alone');
  assert.strictEqual(m.get('chart')?.sketched, 2);
  assert.strictEqual(m.get('legend')?.sketched, 1);
  assert.strictEqual(m.get('side')?.sketched, 2);
  assert.ok(!m.has('far'), 'a card outside it is not taken');
});

await c.check('a layout with two named parts reaches a build as one entry with both parts and their places', () => {
  const m = sent(dashboard, ['dash']);
  assert.deepStrictEqual(
    [...m.keys()].filter(id => m.get(id)?.in === undefined),
    ['dash'],
    'one entry stands alone',
  );
  assert.strictEqual(m.get('dash')?.at, undefined, 'and the outermost has no place');
  assert.deepStrictEqual(m.get('chart')?.at, { x: 40, y: 100, w: 400, h: 300 });
  assert.deepStrictEqual(m.get('side')?.at, { x: 600, y: 100, w: 300, h: 500 });
  assert.deepStrictEqual(m.get('legend')?.at, { x: 260, y: 200, w: 120, h: 80 }, 'a part in a part is from its parent');
  assert.strictEqual(m.get('far')?.at, undefined);
});

await c.check(
  'a place is from the parent’s top left, wherever the layout is, and is rounded as a screen’s pieces are',
  () => {
    const moved = dashboard.map(x => (x.type === 'note' ? x : { ...x, x: x.x + 1234.4, y: x.y - 567.6 }));
    const part = moved.map(x => (x.id === 'chart' ? { ...x, x: x.x + 0.4, h: x.h + 0.6 } : x));
    const m = sent(part, ['dash']);
    assert.deepStrictEqual(m.get('chart')?.at, { x: 40, y: 100, w: 400, h: 301 });
    assert.deepStrictEqual(m.get('side')?.at, { x: 600, y: 100, w: 300, h: 500 });
    assert.deepStrictEqual(m.get('legend')?.at, { x: 260, y: 200, w: 120, h: 80 }, 'a part of the part that moved');
  },
);

await c.check('a part sent alone, or whatever order the cards come in, has the same place', () => {
  assert.strictEqual(sent(dashboard, ['chart']).get('chart')?.at, undefined, 'alone, it sits in nothing sent');
  assert.deepStrictEqual(sent(dashboard, ['chart']).get('legend')?.at, { x: 260, y: 200, w: 120, h: 80 });
  for (const seed of [1, 2, 3])
    assert.deepStrictEqual(sent(shuffled(dashboard, seed), ['dash']).get('legend')?.at, {
      x: 260,
      y: 200,
      w: 120,
      h: 80,
    });
});

await c.check('a part sent alone takes its own parts and not its neighbours', () => {
  assert.deepStrictEqual(sections(sent(dashboard, ['chart'])), ['chart', 'legend in chart']);
  assert.deepStrictEqual(sections(sent(dashboard, ['legend'])), ['legend']);
  assert.deepStrictEqual(sections(sent(dashboard, ['side'])), ['side']);
});

await c.check('what is selected beside a layout is sent once, whatever else holds it', () => {
  assert.deepStrictEqual(ids(sent(dashboard, ['dash', 'chart', 'far'])), ['chart', 'dash', 'far', 'legend', 'side']);
  assert.deepStrictEqual(ids(sent(dashboard, ['chart', 'far'])), ['chart', 'far', 'legend']);
});

await c.check('nothing selected still sends every card, and selecting a stroke only sends its sketch', () => {
  assert.deepStrictEqual(ids(sent(dashboard, [])), ['chart', 'dash', 'far', 'legend', 'side']);
  assert.deepStrictEqual(ids(sent(dashboard, ['s1'])), ['side']);
});

await c.check('the same cards go whatever order the board lists them in', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const cards = shuffled(dashboard, seed);
    assert.deepStrictEqual(sections(sent(cards, ['dash'])), [
      'chart in dash',
      'dash',
      'legend in chart',
      'side in dash',
    ]);
    assert.deepStrictEqual(sections(sent(cards, ['chart'])), ['chart', 'legend in chart']);
  }
});

await c.check('a glass section sends the sketch it holds, whether it has a name or is a loose scribble', () => {
  const named = [
    section('glass', 'Sign in flow', 0, 0, 600, 400),
    section('login', 'Login', 40, 60, 300, 300, 'sketch'),
  ];
  const strokes = [stroke('a', 60, 100), stroke('b', 100, 100)];
  const m = sent([...named, ...strokes], ['glass']);
  assert.deepStrictEqual(sections(m), ['glass', 'login in glass']);
  assert.strictEqual(m.get('login')?.sketched, 2, 'the sketch is sent with its strokes');
  const loose = sent([section('glass', 'Scribbles', 0, 0, 600, 400), ...strokes], ['glass']);
  assert.deepStrictEqual(sections(loose), ['glass']);
  assert.strictEqual(loose.get('glass')?.sketched, 2, 'a glass section holding strokes is their sketch');
  const apart = sent([...strokes, note('far', 3000, 3000)], ['a']);
  assert.deepStrictEqual([...apart], [['a', { strokes: 2 }]], 'selecting a stroke sends its sketch whole');
});

// two lanes, a phase inside the first, a kanban with a card in it inside the second, and a step outside both
const process: Card[] = [
  section('lane-sam', 'Sam', 0, 0, 800, 200),
  section('lane-priya', 'Priya', 0, 220, 800, 200),
  section('phase-1', 'Phase 1', 20, 20, 300, 160),
  note('submit', 40, 40),
  note('check', 400, 40),
  note('approve', 40, 260),
  { id: 'kanban', type: 'collection', x: 400, y: 260, w: 300, h: 140, name: 'Board', kids: ['card'] },
  note('card', 420, 300),
  note('paid', 900, 100),
];

await c.check('a selected lane sends its steps and the phase inside it, and not another lane’s', () => {
  const m = sent(process, ['lane-sam']);
  assert.deepStrictEqual(sections(m), ['check in lane-sam', 'lane-sam', 'phase-1 in lane-sam', 'submit in phase-1']);
});

await c.check(
  'a place is sent for a part of a layout only: not a lane, its phase, a note or an outermost section',
  () => {
    const m = sent(process, ['lane-sam']);
    assert.deepStrictEqual(
      [...m].map(([id, s]) => [id, s.at]),
      [...m].map(([id]) => [id, undefined]),
      'a process is sent as it was',
    );
    const glass = sent(
      [
        section('glass', 'Sign in flow', 0, 0, 600, 400),
        section('login', 'Login', 40, 60, 300, 300, 'sketch'),
        stroke('a', 60, 100),
      ],
      ['glass'],
    );
    assert.strictEqual(glass.get('glass')?.at, undefined);
    assert.deepStrictEqual(
      glass.get('login')?.at,
      { x: 40, y: 60, w: 300, h: 300 },
      'a sketch in a glass section is a part',
    );
  },
);

await c.check('a place is not sent when a screen sits between the part and the section its entry names', () => {
  const screen: Card = { id: 'scr', type: 'screen', x: 100, y: 100, w: 393, h: 500, name: 'Home' };
  const m = sent(
    [
      section('dash', 'Dashboard', 0, 0, 1000, 700, 'sketch'),
      screen,
      section('inner', 'Header', 150, 150, 200, 100, 'sketch'),
      stroke('h1', 160, 160),
    ],
    ['dash'],
  );
  assert.strictEqual(m.get('inner')?.in, 'dash', 'the entry names the section, as it always did');
  assert.strictEqual(m.get('inner')?.at, undefined, 'and a place from the screen would not be inside that section');
});

await c.check('a card a collection holds goes with its collection, so a lane does not take it alone', () => {
  const taken = withHeld(process, ['lane-priya']);
  assert.deepStrictEqual([...taken].sort(), ['approve', 'kanban', 'lane-priya']);
  const lane = process.find(x => x.id === 'lane-priya');
  assert.ok(lane);
  assert.deepStrictEqual(
    heldIn(lane, process).map(x => x.id),
    ['approve', 'kanban'],
  );
  assert.deepStrictEqual([...withHeld(process, ['lane-priya', 'card'])].sort(), [
    'approve',
    'card',
    'kanban',
    'lane-priya',
  ]);
});

await c.check(
  'a hidden card is not held, an id that is not on the board is kept, and a section is held by a bigger one only',
  () => {
    const hidden: Card[] = [section('s', 'S', 0, 0, 400, 400), { ...note('gone', 40, 40), hidden: true }];
    assert.deepStrictEqual([...withHeld(hidden, ['s'])], ['s']);
    assert.deepStrictEqual([...withHeld(hidden, ['nowhere'])], ['nowhere']);
    const same: Card[] = [section('a', 'A', 0, 0, 400, 400), section('b', 'B', 100, 100, 400, 400)];
    assert.deepStrictEqual([...withHeld(same, ['a'])], ['a'], 'a section as big as another is not held by it');
  },
);

c.done();
