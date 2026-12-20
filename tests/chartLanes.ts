// Tests with no app that layoutLanes puts the cards of a swim-lane chart where they should (#464): the lanes are stacked in
// the order given, one width, clear of each other; every card sits inside its lane with the room a section keeps; forward
// wires go right, and a handoff lands in the next column of the other lane; a card two lanes list stays in the first and a
// lane with no cards is left out; a wire that skips a card in its own lane runs clear of it; and a few hundred charts from
// a fixed seed, cut into lanes, keep all of that.
import assert from 'node:assert';
import type { Box, Edge } from '../src/shared/chartLayout.ts';
import { type LaidLanes, layoutLanes } from '../src/shared/laneLayout.ts';
import { boxes, byId, CHARTS, edges, FORWARD, GENERATED, known } from './support/chartCases.ts';
import { checks } from './support/checks.ts';

const c = checks();

const PAD = { side: 36, top: 58 };
const GAP_LANE = 30;

// 'Start Submit | Approve | Pay End': a lane's cards, a bar between lanes
const lanesOf = (spec: string) => spec.split('|').map(l => ({ cards: boxes(l) }));
const lay = (spec: string, wires: string | Edge[]) =>
  layoutLanes(lanesOf(spec), typeof wires === 'string' ? edges(wires) : wires, PAD);
const spotOf = (laid: LaidLanes, id: string) => {
  const s = laid.spots.get(id);
  assert.ok(s, `no spot for ${id}`);
  return s;
};
const boxOf = (spec: string, id: string) => {
  const b = lanesOf(spec)
    .flatMap(l => l.cards)
    .find(x => x.id === id);
  assert.ok(b, `no card ${id}`);
  return b;
};
// the lane a card is in, by the box that holds the middle of it
const laneOf = (laid: LaidLanes, b: Box) => {
  const s = spotOf(laid, b.id),
    mid = { x: s.x + b.w / 2, y: s.y + b.h / 2 };
  const held = laid.lanes.filter(l => mid.x > l.x && mid.x < l.x + l.w && mid.y > l.y && mid.y < l.y + l.h);
  assert.strictEqual(held.length, 1, `${b.id} sits in one lane`);
  return held[0];
};

function lanesKeepApart(laid: LaidLanes, where: string) {
  for (const [i, l] of laid.lanes.entries()) {
    assert.strictEqual(l.w, laid.lanes[0]?.w, `${where}: lane ${i} is as wide as the first`);
    assert.strictEqual(l.x, laid.lanes[0]?.x, `${where}: and as far left`);
    const next = laid.lanes[i + 1];
    if (next)
      assert.strictEqual(next.y, l.y + l.h + GAP_LANE, `${where}: lane ${i + 1} is ${GAP_LANE} px under lane ${i}`);
  }
}

// every card is inside its lane's box with the room a section keeps: its sides and bottom, and the name's tab above
function cardsInLanes(laid: LaidLanes, lists: Box[][], where: string) {
  for (const [i, l] of laid.lanes.entries()) {
    for (const b of lists[l.lane] ?? []) {
      const s = laid.spots.get(b.id);
      if (!s) continue;
      assert.ok(
        s.x >= l.x + PAD.side && s.x + b.w <= l.x + l.w - PAD.side,
        `${where}: ${b.id} sits inside lane ${i} across`,
      );
      assert.ok(
        s.y >= l.y + PAD.top && s.y + b.h <= l.y + l.h - PAD.side,
        `${where}: ${b.id} sits inside lane ${i} down`,
      );
    }
  }
}

function noOverlaps(laid: LaidLanes, list: Box[], where: string) {
  for (const [i, a] of list.entries()) {
    for (const b of list.slice(i + 1)) {
      const p = spotOf(laid, a.id),
        q = spotOf(laid, b.id);
      const apart = p.x + a.w <= q.x || q.x + b.w <= p.x || p.y + a.h <= q.y || q.y + b.h <= p.y;
      assert.ok(apart, `${where}: ${a.id} and ${b.id} do not overlap`);
    }
  }
}

const LEAVE = 'Start Ask | Approve | Record | Director';
const LEAVE_WIRES = 'Start>Ask Ask>Approve Approve>Director Director>Record Approve>Record';

await c.check(
  'lanes are stacked in the order given, one width, clear of each other, each as tall as its tallest column',
  () => {
    const laid = lay(
      'Start:190x140 Submit:190x166 | Approve:190x120 | Check:190x140 Pay:190x140 Send:190x165 End:190x140',
      'Start>Submit Submit>Approve Approve>Check Approve>Pay Check>Pay Pay>Send Pay>End Send>End',
    );
    assert.deepStrictEqual(
      laid.lanes.map(l => l.lane),
      [0, 1, 2],
      'the three lanes in the order given',
    );
    lanesKeepApart(laid, 'expense claim');
    const [first, second, third] = laid.lanes;
    assert.strictEqual(
      first?.h,
      PAD.top + 166 + PAD.side,
      'the first lane is as tall as its tallest card, with its room',
    );
    assert.strictEqual(second?.h, PAD.top + 120 + PAD.side, 'the second holds one card, 120 tall');
    assert.ok(
      (third?.h ?? 0) > PAD.top + 166 + PAD.side,
      'a lane with two cards in a column is taller than one with their height',
    );
    assert.strictEqual(first?.y, -PAD.top, 'the first lane starts a tab above its cards, whose top is 0');
  },
);

await c.check('every card sits inside its lane, with the room a section keeps, and no card overlaps another', () => {
  const lists = lanesOf(LEAVE).map(l => l.cards);
  const laid = lay(LEAVE, LEAVE_WIRES);
  cardsInLanes(laid, lists, 'leave request');
  noOverlaps(laid, lists.flat(), 'leave request');
  for (const [i, l] of lists.entries())
    for (const b of l) assert.strictEqual(laneOf(laid, b)?.lane, i, `${b.id} is in lane ${i}, the one that lists it`);
  const xs = [...laid.spots.values()].map(s => s.x),
    ys = [...laid.spots.values()].map(s => s.y);
  assert.deepStrictEqual([Math.min(...xs), Math.min(...ys)], [0, 0], 'the smallest x and y of the cards are 0');
  for (const s of laid.spots.values()) assert.ok(Number.isInteger(s.x) && Number.isInteger(s.y), 'whole pixels');
});

await c.check('forward wires go right, and a handoff lands in the next column of the other lane', () => {
  const laid = lay(LEAVE, LEAVE_WIRES);
  const right = (a: string, b: string) => {
    const p = spotOf(laid, a),
      q = spotOf(laid, b);
    assert.ok(q.x >= p.x + boxOf(LEAVE, a).w, `${a} comes before ${b}, whole`);
    return q.x - (p.x + boxOf(LEAVE, a).w);
  };
  for (const w of known({ name: '', boxes: lanesOf(LEAVE).flatMap(l => l.cards), edges: edges(LEAVE_WIRES) }))
    right(w.a, w.b);
  // Ask hands over to Approve in another lane, in the very next column, the gap a flow keeps with no words
  assert.notStrictEqual(
    laneOf(laid, boxOf(LEAVE, 'Ask'))?.lane,
    laneOf(laid, boxOf(LEAVE, 'Approve'))?.lane,
    'a handoff',
  );
  assert.strictEqual(right('Ask', 'Approve'), 100, 'Approve is in the next column after Ask');
  assert.strictEqual(spotOf(laid, 'Approve').x, spotOf(laid, 'Ask').x + 240 + 100, 'one column over');
  // Record is wired from Approve and from Director, whose own column is a column further on, so it is two columns on
  assert.strictEqual(
    spotOf(laid, 'Record').x,
    spotOf(laid, 'Director').x + 240 + 100,
    'Record follows Director by a column',
  );
  assert.ok(
    spotOf(laid, 'Director').x > spotOf(laid, 'Approve').x,
    'Director comes after Approve, in a lane of its own',
  );
});

await c.check('a card has the same column whichever lane it is in', () => {
  const together = lay('A B C D', 'A>B B>C C>D');
  const apart = lay('A | B | C | D', 'A>B B>C C>D');
  const shuffled = lay('D A | C | B', 'A>B B>C C>D');
  for (const id of 'ABCD') {
    assert.strictEqual(spotOf(apart, id).x, spotOf(together, id).x, `${id} stands in one column in one lane or four`);
    assert.strictEqual(spotOf(shuffled, id).x, spotOf(together, id).x, `and in any lane at all`);
  }
  assert.strictEqual(apart.lanes.length, 4);
  assert.ok(spotOf(apart, 'B').y > spotOf(apart, 'A').y, 'each lane under the one before');
});

await c.check('the cards of a lane are ordered by where the wires into them start, as the lanes stand', () => {
  // P (top lane) is joined from S1 and Q (lower lane) from S0, so ordered as one column by what they are joined from, Q goes
  // above P and the top lane's R2, joined from Q, above R1, joined from P: the wires would cross on the page. Each lane's
  // cards are ordered among themselves, with the lanes kept in the order they stand, so R1 is above R2.
  const laid = lay('S0 P R1 R2 | S1 Q', 'S0>Q S1>P P>R1 Q>R2');
  assert.ok(
    spotOf(laid, 'R1').y < spotOf(laid, 'R2').y,
    'the card joined from the top lane’s step is above the one joined from the lower lane’s',
  );
});

await c.check('a card two lanes list stays in the first, and a lane with no cards is left out', () => {
  const twice = lay('A B | B C', 'A>B B>C');
  assert.deepStrictEqual(
    twice.lanes.map(l => l.lane),
    [0, 1],
  );
  assert.strictEqual(laneOf(twice, boxOf('A B | B C', 'B'))?.lane, 0, 'B stays in the first lane');
  assert.strictEqual(laneOf(twice, boxOf('A B | B C', 'C'))?.lane, 1);
  const only = lay('A B | B', 'A>B');
  assert.deepStrictEqual(
    only.lanes.map(l => l.lane),
    [0],
    'a lane whose cards all went to the first is no lane',
  );
  const empty = lay('A | | B', 'A>B');
  assert.deepStrictEqual(
    empty.lanes.map(l => l.lane),
    [0, 2],
    'an empty lane is left out, the others keep the number they had',
  );
  lanesKeepApart(empty, 'with a lane left out');
  assert.deepStrictEqual(layoutLanes([], [], PAD), { spots: new Map(), lanes: [] }, 'no lanes, nothing');
  assert.deepStrictEqual(layoutLanes([{ cards: [] }, { cards: [] }], [], PAD).lanes, [], 'only empty lanes, nothing');
});

await c.check('wires to cards that are not there, or from a card to itself, are left out', () => {
  const laid = lay('A B | C', 'A>B A>A B>Ghost Ghost>C B>C');
  assert.deepStrictEqual([...laid.spots.keys()].sort(), ['A', 'B', 'C']);
  assert.ok(spotOf(laid, 'C').x > spotOf(laid, 'B').x);
});

await c.check('the words on a wire get the room they need between columns, across lanes too', () => {
  const plain = lay('A | B', 'A>B');
  const worded = lay('A | B', [{ a: 'A', b: 'B', room: 300 }]);
  assert.strictEqual(spotOf(plain, 'B').x - 240, 100, 'a wire with no words keeps the usual gap');
  assert.strictEqual(spotOf(worded, 'B').x - 240, 300, 'one that needs 300 gets it');
  assert.ok((worded.lanes[0]?.w ?? 0) > (plain.lanes[0]?.w ?? 0), 'and the lanes are wider for it');
});

await c.check('a wire that skips a card in its own lane runs clear of it', () => {
  const spec = 'Pay Send End';
  const laid = lay(spec, 'Pay>Send Send>End Pay>End');
  const [pay, send, end] = ['Pay', 'Send', 'End'].map(id => ({ b: boxOf(spec, id), s: spotOf(laid, id) }));
  assert.ok(pay && send && end);
  assert.strictEqual(pay.s.y, end.s.y, 'Pay and End are in line, so the wire between them is level');
  const level = pay.s.y + pay.b.h / 2,
    clear = Math.min(Math.abs(send.s.y - level), Math.abs(send.s.y + send.b.h - level));
  assert.ok(level < send.s.y || level > send.s.y + send.b.h, 'the line from Pay to End does not run through Send');
  assert.ok(clear >= 24, `and it is ${clear} px from Send, which is room for an arrowhead`);
});

await c.check(
  'a wire that skips a column between lanes leaves the cards of the lanes it crosses on their lines',
  () => {
    // Approve hands to Record, two lanes down, skipping the column the Director's card is in, in the lane between
    const spec = 'Start Ask | Approve | Director | Record';
    const laid = lay(spec, 'Start>Ask Ask>Approve Approve>Director Director>Record Approve>Record');
    cardsInLanes(
      laid,
      lanesOf(spec).map(l => l.cards),
      'with a wire across lanes',
    );
    assert.deepStrictEqual(
      laid.lanes.map(l => l.h),
      [234, 234, 234, 234],
      'every lane is as tall as its one card, 140, and its room: none grew to make room for the wire',
    );
    assert.strictEqual(laneOf(laid, boxOf(spec, 'Director'))?.lane, 2, 'the Director is in its own lane');
  },
);

await c.check(
  'the same input gives the same layout, and a wire to a lane above or below shifts nothing out of its lane',
  () => {
    const first = lay(LEAVE, LEAVE_WIRES);
    assert.deepStrictEqual(lay(LEAVE, LEAVE_WIRES), first);
    const back = lay('A B | C', 'A>B B>C C>A');
    assert.deepStrictEqual(
      back.lanes.map(l => l.lane),
      [0, 1],
      'a loop back does not throw or drop a lane',
    );
    assert.ok(
      spotOf(back, 'B').x > spotOf(back, 'A').x && spotOf(back, 'C').x > spotOf(back, 'B').x,
      'the loop wire is left out of the count',
    );
  },
);

await c.check('charts from a fixed seed, cut into lanes, keep every lane apart and every card inside its own', () => {
  const lanesFor = (chart: { boxes: Box[] }, count: number) =>
    Array.from({ length: count }, (_, k) => chart.boxes.filter((_b, i) => i % count === k));
  let tried = 0;
  for (const chart of [...CHARTS, ...GENERATED]) {
    for (const count of [1, 2, 3]) {
      const lists = lanesFor(chart, count),
        where = `${chart.name} in ${count} lane${count === 1 ? '' : 's'}`;
      const laid = layoutLanes(
        lists.map(cards => ({ cards })),
        chart.edges,
        PAD,
      );
      const seen = new Set<string>();
      const kept = lists.map(l =>
        [...byId(l).values()].filter(b => {
          const first = !seen.has(b.id);
          seen.add(b.id);
          return first;
        }),
      );
      lanesKeepApart(laid, where);
      cardsInLanes(laid, kept, where);
      noOverlaps(laid, kept.flat(), where);
      assert.deepStrictEqual(
        layoutLanes(
          lists.map(cards => ({ cards })),
          chart.edges,
          PAD,
        ),
        laid,
        `${where}: the same twice`,
      );
      tried++;
    }
  }
  assert.ok(tried > 900, `${tried} charts tried`);
  for (const chart of FORWARD) {
    const lists = lanesFor(chart, 3),
      laid = layoutLanes(
        lists.map(cards => ({ cards })),
        chart.edges,
        PAD,
      ),
      wide = new Map(chart.boxes.map(b => [b.id, b]));
    for (const w of known(chart)) {
      const a = wide.get(w.a),
        b = wide.get(w.b),
        p = laid.spots.get(w.a),
        q = laid.spots.get(w.b);
      if (a && b && p && q) assert.ok(q.x >= p.x + a.w, `${chart.name}: ${w.a} to ${w.b} goes right`);
    }
  }
});

c.done();
console.log('CHART LANES OK');
