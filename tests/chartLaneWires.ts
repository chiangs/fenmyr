// A wire from one swim lane to another never goes through a card (#464). Cards are in columns that follow the flow, so a wire
// that skips a lane or a column is drawn over the cards between, and is given square corners and a bar that keeps clear:
// level between two lanes, which holds when the person drags a card, or when that meets a card or has no room for the words,
// upright between two columns. The processes are the hand-made ones that went through cards and a few thousand from a fixed
// seed, as the layout draws them, and the same through the plan of a reply, where the words on a wire keep off the cards, a
// wire the person drew stays as it was, and drawing the same lanes again changes nothing. In Node: the plan works on a copy
// of the board's lists.
import './support/nodePage.ts';
import assert from 'node:assert';
import type { Card, Wire } from '../src/shared/model.ts';
import { angledRoute, legsOf } from '../src/web/canvas/wireRoute.ts';
import { runsAround } from '../src/web/myra/laneRoutes.ts';
import { byTitle, type Lists, note, planned } from './support/chartPlan.ts';
import { checks } from './support/checks.ts';
import { EMPTY, step } from './support/laneChart.ts';
import { afterDrags, doublesBack, drawn, generate, HAND, type Process, wiresThrough } from './support/laneProcesses.ts';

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

await c.check(
  'of 2000 processes, most wires given square corners keep clear of their own cards when one is dragged',
  () => {
    let wires = 0,
      pinned = 0,
      back = 0;
    for (const p of generate(2000)) {
      const now = afterDrags(p);
      wires += now.wires;
      pinned += now.pinned;
      back += now.back;
    }
    console.log(
      `${wires} wires given square corners, ${pinned} of them pinned to the sides of their cards; ` +
        `${back} go back through their own cards after some drag of the card they go to`,
    );
    assert.ok(back * 5 <= wires * 2, `at most 2 in 5 go back through their own cards, not ${back} of ${wires}`);
  },
);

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

await c.check(
  'the wire given square corners in the hiring and orders processes holds when the person drags a card',
  () => {
    for (const [p, who] of [
      [hiring, HIRING],
      [orders, ORDERS],
    ] as const) {
      const { b } = planned(EMPTY, reply(p, who));
      const [w, ...more] = b.wires.filter(k => k.angled);
      assert.ok(w && !more.length, `${p.name}: one wire was given square corners`);
      assert.ok(!w.pa && !w.pb, `${p.name}: and it has no pins`);
      const [from, to] = [w.a, w.b].map(id => b.cards.find(k => k.id === id));
      assert.ok(from && to, `${p.name}: its cards are on the board`);
      const back = doublesBack(from, to, w);
      assert.ok(
        back.of > 20 && back.back === 0,
        `${p.name}: it goes back through its own cards after ${back.back} of ${back.of} drags`,
      );
    }
  },
);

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

const card = (x: number, y: number) => ({ x, y, w: 220, h: 140 });
const lanesOf = (ids: string[]) => new Map(ids.map((id, i) => [id, i]));
const through3 = (at: [string, number, number][], words: number) =>
  runsAround(
    new Map(at.map(([id, x, y]) => [id, card(x, y)])),
    lanesOf(at.map(([id]) => id)),
    [{ id: 'w', a: 'a', b: 'b' }],
    () => words,
  ).get('w');

await c.check(
  'a wire keeps to a level bar between lanes, which holds when a card is dragged, while one is clear',
  () => {
    // A to B over X, X a column across and a lane down: a bar between the lanes keeps clear of it
    const at: [string, number, number][] = [
      ['a', 0, 0],
      ['x', 320, 300],
      ['b', 640, 600],
    ];
    const run = through3(at, 0);
    assert.ok(run && !run.pa && !run.pb, 'it has no pins, so it leaves the sides of its cards that face each other');
    const wire = { pa: run?.pa, pb: run?.pb, turn: run?.turn };
    const back = doublesBack(card(0, 0), card(640, 600), wire);
    assert.ok(back.of > 20, 'it has many drags to the card it goes to');
    assert.strictEqual(back.back, 0, 'and goes back through its own cards after none');
  },
);

await c.check(
  'a wire is pinned to the sides of its cards only when no level bar is clear, in a gap that has room',
  () => {
    // A to B over Z, with X under A and Y over B: a bar between the lanes meets X or Y, but a bar in a gap between the columns,
    // out of A's side and into B's, is clear
    const at: [string, number, number][] = [
      ['a', 0, 0],
      ['x', 0, 300],
      ['z', 320, 300],
      ['y', 640, 300],
      ['b', 640, 600],
    ];
    const run = (words: number) =>
      runsAround(
        new Map(at.map(([id, x, y]) => [id, card(x, y)])),
        new Map(at.map(([id, , y]) => [id, y / 300])),
        [{ id: 'w', a: 'a', b: 'b' }],
        () => words,
      ).get('w');
    assert.ok(
      run(0)?.pa && run(0)?.pb,
      'it leaves A by the side and enters B by the side, its bar upright in a gap of 100',
    );
    assert.strictEqual(
      run(300),
      undefined,
      'with words 300 wide that gap is too narrow, and it is left as it is drawn',
    );
  },
);

await c.check('words on a wire go on a level bar only when it is the segment that carries them', () => {
  // A to B over X, five lanes down and two columns across: a level bar is clear, but its longest segment is upright, where
  // words would sit over the cards beside it, while the gaps between the columns, 100 wide, hold words 60 wide
  const at: [string, number, number][] = [
    ['a', 0, 0],
    ['x', 320, 600],
    ['b', 640, 1200],
  ];
  const plain = through3(at, 0);
  assert.ok(plain && !plain.pa && !plain.pb, 'with no words it is level between the lanes');
  const worded = through3(at, 60);
  assert.ok(
    worded?.pa && worded.pb,
    'with words 60 wide it goes out of the side, its bar upright in a gap that holds them',
  );
  const wide = through3(at, 300);
  assert.ok(
    wide && !wide.pa && !wide.pb,
    'with words 300 wide no gap holds them, and it is level whatever the words are',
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
