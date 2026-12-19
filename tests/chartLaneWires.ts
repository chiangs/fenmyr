// A wire from one swim lane to another never goes through a card (#464). Cards are in columns that follow the flow, so a wire
// that skips a lane or a column is drawn over the cards between, and is given square corners and a bar that keeps clear:
// upright between two columns when there is a gap the words fit in, or level between two lanes. The processes are the
// hand-made ones that went through cards and a few thousand from a fixed seed, as the layout draws them, and the same
// through the plan of a reply, where the words on a wire keep off the cards, a wire the person drew stays as it was, and
// drawing the same lanes again changes nothing. In Node: the plan works on a copy of the board's lists.
import './support/nodePage.ts';
import assert from 'node:assert';
import type { Card, Wire } from '../src/shared/model.ts';
import { angledRoute, legsOf } from '../src/web/canvas/wireRoute.ts';
import { runsAround } from '../src/web/myra/laneRoutes.ts';
import { byTitle, type Lists, note, planned } from './support/chartPlan.ts';
import { checks } from './support/checks.ts';
import { EMPTY, step } from './support/laneChart.ts';
import { drawn, generate, HAND, type Process, wiresThrough } from './support/laneProcesses.ts';

const c = checks();

await c.check('the hand-made processes had a wire over cards, and have none', () => {
  for (const p of HAND.slice(0, 2)) {
    assert.ok(drawn(p, false).hits.length > 0, `${p.name}: its wire went through a card`);
    assert.deepStrictEqual(drawn(p, true).hits, [], `${p.name}: and now goes through none`);
  }
  for (const p of HAND) assert.deepStrictEqual(drawn(p, true).hits, [], `${p.name}: nor does any other`);
});

await c.check('of 2000 processes from a fixed seed, the wires through a card fall from many to none', () => {
  let wires = 0,
    before = 0,
    after = 0,
    chartsBefore = 0,
    chartsAfter = 0;
  for (const p of generate(2000)) {
    const was = drawn(p, false),
      now = drawn(p, true);
    wires += was.wires;
    before += was.hits.length;
    after += now.hits.length;
    chartsBefore += was.hits.length ? 1 : 0;
    chartsAfter += now.hits.length ? 1 : 0;
  }
  console.log(
    `2000 processes, ${wires} wires between lanes: through a card ${before} before, ${after} after; ` +
      `processes with one ${chartsBefore} before, ${chartsAfter} after`,
  );
  assert.ok(before > 500, 'the set has many wires that went through a card');
  assert.ok(after * 20 <= before, `and after, ${after} of ${before} do`);
});

// a reply drawing a process as the people in it: 'Start Post | Screen' in lanes named for who they are
const reply = (p: Process, who: string[], labels: Record<string, string> = {}) => ({
  add: p.lanes.flatMap(l => l.cards).map(k => step(k.id, k.id)),
  connect: p.edges.map(e => ({
    a: e.a,
    b: e.b,
    kind: 'flow',
    ...(labels[`${e.a}>${e.b}`] ? { label: labels[`${e.a}>${e.b}`] } : {}),
  })),
  charts: [
    {
      shape: 'lanes',
      name: 'Process',
      lanes: p.lanes.map((l, i) => ({ name: who[i] ?? `Lane ${i}`, cards: l.cards.map(k => k.id) })),
    },
  ],
});
const [hiring, orders] = HAND;
assert.ok(hiring && orders);
const HIRING = ['Recruiter', 'Hiring manager', 'Panel', 'HR'];
const ORDERS = ['Customer', 'Warehouse', 'Accounts'];

await c.check('the hiring and orders processes Myra draws have no wire over a card', () => {
  for (const [p, who] of [
    [hiring, HIRING],
    [orders, ORDERS],
  ] as const) {
    const { b } = planned(EMPTY, reply(p, who));
    assert.deepStrictEqual(wiresThrough(b), [], `${p.name}: no wire goes through a card`);
    assert.ok(
      b.wires.some(w => w.angled),
      `${p.name}: and the wire that did has square corners`,
    );
    assert.ok(
      b.wires.filter(w => w.angled).length <= 2,
      `${p.name}: only the wires that needed them, so the rest are as they were drawn`,
    );
  }
});

// where the page puts the words of a wire with square corners: on the longest segment, centred, in a box as wide as they are
// and 20 tall, cut at the segment's length
const wordsBox = (a: Card, z: Card, w: Wire, words: string) => {
  const [leg] = legsOf(angledRoute(a, z, w.pa, w.pb, w.turn ?? 0.5).pts);
  assert.ok(leg, 'a wire has a segment');
  const wide = Math.min(words.length * 9 + 16, leg.len);
  return { x: leg.x - wide / 2, y: leg.y - 10, w: wide, h: 20 };
};
const overlaps = (p: { x: number; y: number; w: number; h: number }, q: Card) =>
  p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

await c.check('words on a wire that runs round cards sit clear of every card, however long they are', () => {
  for (const words of ['no', 'declined', 'declined after the second round of interviews']) {
    const { b } = planned(EMPTY, reply(hiring, HIRING, { 'Screen>End': words }));
    const wire = b.wires.find(w => w.label === words);
    assert.ok(wire?.angled, `the wire that says ${words} has square corners`);
    assert.deepStrictEqual(wiresThrough(b), [], 'and no wire goes through a card');
    const box = wordsBox(byTitle(b, 'Screen'), byTitle(b, 'End'), wire, words);
    assert.deepStrictEqual(
      b.cards.filter(k => k.type === 'note' && overlaps(box, k)).map(k => k.id),
      [],
      `${words}: its words are over no card`,
    );
  }
});

await c.check('a wire the person drew stays as it was, until its cards move and the chart draws it again', () => {
  const first = planned(EMPTY, reply(hiring, HIRING)).b;
  const id = (t: string) => byTitle(first, t).id;
  const mine: Wire = { id: 'mine', a: id('Start'), b: id('End'), bend: 30 };
  const outside: Wire = { id: 'outside', a: id('Start'), b: 'elsewhere', bend: 30 };
  const own: Lists = {
    cards: [...first.cards, note('elsewhere', 5000, 0)],
    tray: [],
    wires: [...first.wires, mine, outside],
  };
  const lanes = (extra: string[] = []) =>
    HIRING.map((who, i) => ({
      name: who,
      cards: [...(hiring.lanes[i]?.cards ?? []).map(k => id(k.id)), ...(i === 0 ? extra : [])],
    }));
  const same = planned(own, { charts: [{ shape: 'lanes', name: 'Process', lanes: lanes() }] }).b;
  assert.deepStrictEqual(same.cards, own.cards, 'drawing the same lanes again moves nothing');
  assert.deepStrictEqual(
    same.wires,
    own.wires,
    'and changes no wire: hers, theirs over cards, and theirs outside the chart',
  );
  assert.ok(
    wiresThrough(same).some(s => s.startsWith(`${mine.a} to ${mine.b}`)),
    'though theirs goes over cards',
  );
  const more = planned(own, {
    add: [step('extra', 'Extra')],
    connect: [
      { a: id('Post'), b: 'extra', kind: 'flow' },
      { a: 'extra', b: id('Screen'), kind: 'flow' },
    ],
    charts: [{ shape: 'lanes', name: 'Process', lanes: lanes(['extra']) }],
  }).b;
  assert.ok(
    more.cards.some(k => k.x !== own.cards.find(f => f.id === k.id)?.x),
    'a step added moves the cards after it',
  );
  assert.deepStrictEqual(
    wiresThrough(more).filter(s => !s.includes('to elsewhere')),
    [],
    'and every wire among them runs clear, theirs drawn again with the rest',
  );
  assert.strictEqual(
    more.wires.find(w => w.id === 'mine')?.bend,
    undefined,
    'its curve set for the old places is gone',
  );
  assert.deepStrictEqual(
    more.wires.find(w => w.id === 'outside'),
    outside,
    'one that goes outside the chart is as it was',
  );
});

await c.check('a gap between columns that is too narrow for the words on a wire is not where its bar goes', () => {
  const card = (x: number, y: number) => ({ x, y, w: 220, h: 140 });
  const boxes = new Map([
    ['a', card(0, 0)],
    ['x', card(320, 300)],
    ['b', card(640, 600)],
  ]);
  const lanes = new Map([
    ['a', 0],
    ['x', 1],
    ['b', 2],
  ]);
  const wire: Wire = { id: 'w', a: 'a', b: 'b' };
  const plain = runsAround(boxes, lanes, [wire], () => 0).get('w');
  assert.ok(plain?.pa && plain.pb, 'with no words it leaves by the side, and its bar is upright in a gap of 100');
  const worded = runsAround(boxes, lanes, [wire], () => 300).get('w');
  assert.ok(
    worded && !worded.pa && !worded.pb,
    'with words 300 wide the gaps are too narrow, and its bar is level between lanes',
  );
});

await c.check(
  'the words on a wire given square corners get the room an angled wire’s words get between the columns',
  () => {
    // A to B over X, three columns across: its words need 2 * (24 characters * 9 + 40) = 512 between the near edges, where the
    // two gaps and X between them give 100 + 220 + 100 = 420, so each gap opens by 46 to 146
    const words = 'a fairly long label here';
    const at = (label?: string) => {
      const { b } = planned(EMPTY, {
        add: [step('a', 'A'), step('x', 'X'), step('b', 'B')],
        connect: [
          { a: 'a', b: 'x', kind: 'flow' },
          { a: 'x', b: 'b', kind: 'flow' },
          { a: 'a', b: 'b', kind: 'flow', ...(label ? { label } : {}) },
        ],
        charts: [{ shape: 'lanes', lanes: ['a', 'x', 'b'].map(k => ({ name: k.toUpperCase(), cards: [k] })) }],
      });
      return { b, apart: byTitle(b, 'B').x - byTitle(b, 'A').x };
    };
    const plain = at(),
      worded = at(words);
    assert.strictEqual(plain.apart, 220 + 100 + 220 + 100, 'with no words the columns keep their gaps');
    assert.ok(
      worded.b.wires.some(w => w.label === words && w.angled),
      'the wire with words has square corners',
    );
    assert.strictEqual(worded.apart, 220 + 146 + 220 + 146, 'and its words have the room an angled wire’s have');
  },
);

c.done();
console.log('CHART LANE WIRES OK');
