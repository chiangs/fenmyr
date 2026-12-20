// Processes drawn as swim lanes for the tests of where their wires run (#464): the hand-made ones that went through cards, and
// a few hundred made from a fixed seed, each laid out as Myra's lanes are and read back against its wires.
import type { Box, Edge } from '../../src/shared/chartLayout.ts';
import { layoutLanes } from '../../src/shared/laneLayout.ts';
import type { Card, Wire } from '../../src/shared/model.ts';
import { angledRoute } from '../../src/web/canvas/wireRoute.ts';
import { type Run, runsAround, through } from '../../src/web/myra/laneRoutes.ts';
import { random } from './chartCases.ts';

export type Process = { name: string; lanes: { cards: Box[] }[]; edges: Edge[] };

// 'Start Post Offer | Screen Interview': a lane's cards, a bar between lanes, and 'A>B': a wire from A to B
const hand = (name: string, spec: string, wires: string): Process => ({
  name,
  lanes: spec.split('|').map(l => ({
    cards: l
      .trim()
      .split(' ')
      .map(id => ({ id, w: 220, h: 140 })),
  })),
  edges: wires.split(' ').map(t => {
    const [a = '', b = ''] = t.split('>');
    return { a, b };
  }),
});

export const HAND: Process[] = [
  hand(
    'hiring, where Screen goes to End over three cards',
    'Start Post Offer | Screen Interview | Decide | Contract End',
    'Start>Post Post>Screen Screen>Interview Interview>Decide Decide>Offer Offer>Contract Contract>End Screen>End',
  ),
  hand(
    'orders, where Order goes to Invoice over Pack and Ship',
    'Start Order Receive | Pack Ship | Invoice Paid End',
    'Start>Order Order>Pack Pack>Ship Ship>Receive Order>Invoice Ship>Invoice Invoice>Paid Paid>End Receive>End',
  ),
  hand(
    'expenses, with a step sent back',
    'Start Submit Fix | Approve | Check Pay | Director | End0',
    'Start>Submit Submit>Approve Approve>Check Approve>Director Director>Check Check>Pay Approve>Fix Fix>Approve Pay>End0',
  ),
  hand(
    'a support case that goes back to triage',
    'Start Report Confirm End | Triage Fix | Escalate',
    'Start>Report Report>Triage Triage>Fix Triage>Escalate Escalate>Fix Fix>Confirm Confirm>End Confirm>Triage',
  ),
];

const SEED = 7;

// A process of 3 to 6 people and 6 to 13 steps along a main path, with steps that split off and rejoin, wires sent back, and
// the lanes in the order the work first reaches them, an escalation that only some cases reach last.
function process(next: () => number, i: number): Process {
  const below = (n: number) => Math.floor(next() * n),
    people = 3 + below(4),
    steps = 6 + below(8),
    laneOf: number[] = [0],
    edges: [number, number][] = [];
  let reached = 1;
  for (let k = 1; k < steps; k++) {
    const r = next();
    const same = laneOf[k - 1] ?? 0;
    laneOf.push(r < 0.4 ? same : reached < people && r < 0.75 ? reached++ : below(reached));
    edges.push([k - 1, k]);
  }
  const escalation = reached < people ? people - 1 : -1;
  let count = steps;
  for (let k = 1; k < steps - 2; k++) {
    if (next() < 0.25) {
      const to = escalation >= 0 && next() < 0.5 ? escalation : below(reached),
        back = Math.min(steps - 1, k + 2 + below(2)),
        extra = next() < 0.3 ? 0 : 1;
      if (extra) {
        laneOf.push(to);
        edges.push([k, count], [count, back]);
        count++;
      } else edges.push([k, back]);
    }
    if (next() < 0.12 && k > 1) edges.push([k, Math.max(1, k - 1 - below(3))]);
  }
  const first = new Map<number, number>([[laneOf[0] ?? 0, 0]]);
  const seen = new Set([0]);
  for (const queue = [0]; queue.length; ) {
    const from = queue.shift() ?? 0;
    for (const [a, b] of edges)
      if (a === from && !seen.has(b)) {
        seen.add(b);
        queue.push(b);
        if (!first.has(laneOf[b] ?? 0)) first.set(laneOf[b] ?? 0, first.size);
      }
  }
  const onPath = new Set(laneOf.slice(0, steps));
  const people_ = [...new Set(laneOf)].toSorted(
    (p, q) => Number(!onPath.has(p)) - Number(!onPath.has(q)) || (first.get(p) ?? 99) - (first.get(q) ?? 99),
  );
  const boxes: Box[] = laneOf.map((_, k) => ({ id: `n${k}`, w: 220, h: next() < 0.5 ? 140 : 180 }));
  return {
    name: `generated process ${i}`,
    lanes: people_.map(p => ({ cards: boxes.filter((_, k) => laneOf[k] === p) })),
    edges: edges.map(([a, b]) => ({ a: `n${a}`, b: `n${b}` })),
  };
}

export const generate = (count: number): Process[] => {
  const next = random(SEED);
  return Array.from({ length: count }, (_, i) => process(next, i));
};

const PAD = { side: 36, top: 58 };

// where a process lands, and what goes through a card with the wires between lanes drawn as they are in the plan or given
// square corners where that keeps them clear
export function drawn(p: Process, around: boolean) {
  const laid = layoutLanes(p.lanes, p.edges, PAD),
    cards = p.lanes.flatMap(l => l.cards),
    boxes = new Map(cards.map(c => [c.id, { ...c, ...(laid.spots.get(c.id) ?? { x: 0, y: 0 }) }])),
    laneOf = new Map(p.lanes.flatMap((l, i) => l.cards.map(c => [c.id, i] as const))),
    wires: Wire[] = p.edges.map((e, i) => ({ id: `w${i}`, a: e.a, b: e.b })),
    runs: Map<string, Run> = around ? runsAround(boxes, laneOf, wires, () => 0) : new Map();
  const hits = wires.filter(w => {
    const a = boxes.get(w.a),
      b = boxes.get(w.b),
      run = runs.get(w.id);
    if (!a || !b || laneOf.get(w.a) === laneOf.get(w.b)) return false;
    const line = run
      ? angledRoute(a, b, run.pa, run.pb, run.turn).pts
      : [
          { x: a.x + a.w / 2, y: a.y + a.h / 2 },
          { x: b.x + b.w / 2, y: b.y + b.h / 2 },
        ];
    return cards.some(c => c.id !== w.a && c.id !== w.b && through(line, boxes.get(c.id) ?? a));
  });
  return { wires: wires.filter(w => laneOf.get(w.a) !== laneOf.get(w.b)).length, hits, runs, boxes, wireList: wires };
}

type Rect = { x: number; y: number; w: number; h: number };

// where a person may drag the card a wire goes to, from where it was: left and right, above and below
const DRAGS = [-700, -400, -200, -100, 0, 100, 200, 400, 700].flatMap(dx =>
  [-300, -150, 0, 150, 300].map((dy): [number, number] => [dx, dy]),
);
const inside = (r: Rect): Rect => ({ x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 });
const apart = (p: Rect, q: Rect) => p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;

/** The drags of the card a wire goes to, where it stays as it is or the other card is not under it, after which the wire,
 *  as it is set (its pins and its bar do not change, as the page does not change them), runs through a card it joins: it goes
 *  back through its own cards. `of` is how many drags there were. */
export function doublesBack(a: Rect, b: Rect, set: { pa?: Run['pa']; pb?: Run['pb']; turn?: number }) {
  let of = 0,
    back = 0;
  for (const [dx, dy] of DRAGS) {
    const to = { ...b, x: b.x + dx, y: b.y + dy };
    if (!apart(a, to)) continue;
    of++;
    const { pts } = angledRoute(a, to, set.pa, set.pb, set.turn ?? 0.5);
    if (through(pts, inside(a)) || through(pts, inside(to))) back++;
  }
  return { of, back };
}

// The wires of a board that go through a note they do not join, as they are drawn: between the notes' middles when they are
// curved, which is how far the line the page draws strays from it, and along their route when they have square corners.
export function wiresThrough(b: { cards: readonly Card[]; wires: readonly Wire[] }): string[] {
  const notes = b.cards.filter(c => c.type === 'note');
  return b.wires.flatMap(w => {
    const a = notes.find(c => c.id === w.a),
      z = notes.find(c => c.id === w.b);
    if (!a || !z) return [];
    const line = w.angled
      ? angledRoute(a, z, w.pa, w.pb, w.turn ?? 0.5).pts
      : [
          { x: a.x + a.w / 2, y: a.y + a.h / 2 },
          { x: z.x + z.w / 2, y: z.y + z.h / 2 },
        ];
    return notes.flatMap(c => (c !== a && c !== z && through(line, c) ? [`${w.a} to ${w.b} over ${c.id}`] : []));
  });
}

/** How many of a process's wires that were given square corners go back through their own cards after a drag. */
export function afterDrags(p: Process) {
  const d = drawn(p, true);
  let wires = 0,
    pinned = 0,
    back = 0;
  for (const w of d.wireList) {
    const run = d.runs.get(w.id),
      a = d.boxes.get(w.a),
      b = d.boxes.get(w.b);
    if (!run || !a || !b) continue;
    wires++;
    pinned += run.pa || run.pb ? 1 : 0;
    back += doublesBack(a, b, run).back ? 1 : 0;
  }
  return { wires, pinned, back };
}
