// Tests with no app that in a flow no wire that skips a column or closes a loop passes through a card on its way: each is a
// straight line between the middles of its two cards, and the cards between are cleared out of its way by a waypoint.
import assert from 'node:assert';
import type { Box } from '../src/shared/chartLayout.ts';
import { byId, CHARTS, type Chart, known, layout, size, spot } from './support/chartCases.ts';
import { checks } from './support/checks.ts';

type Spot = { x: number; y: number };

// whether the straight line between the middles of two cards passes through the inside of a third card
function crosses(a: Box, p: Spot, b: Box, q: Spot, third: Box, r: Spot) {
  const x0 = p.x + a.w / 2,
    y0 = p.y + a.h / 2;
  const dx = q.x + b.w / 2 - x0,
    dy = q.y + b.h / 2 - y0;
  // the part of the line inside the card, by clipping it against each side in turn
  let from = 0,
    to = 1;
  const sides: [number, number][] = [
    [-dx, x0 - r.x],
    [dx, r.x + third.w - x0],
    [-dy, y0 - r.y],
    [dy, r.y + third.h - y0],
  ];
  for (const [step, room] of sides) {
    if (step === 0) {
      if (room <= 0) return false;
    } else if (step < 0) from = Math.max(from, room / step);
    else to = Math.min(to, room / step);
  }
  return to - from > 0.001;
}

// the wires that skip a column or close a loop and pass through a third card, as 'A>B through C'
function through(chart: Chart) {
  const spots = layout(chart, 'flow');
  const column = (id: string) => spot(spots, id).x + size(chart, id).w / 2;
  const cards = [...byId(chart.boxes).values()];
  const found: string[] = [];
  for (const e of known(chart)) {
    const skips = cards.some(
      m =>
        Math.min(column(e.a), column(e.b)) + 1 < column(m.id) && column(m.id) < Math.max(column(e.a), column(e.b)) - 1,
    );
    if (!skips) continue;
    for (const m of cards) {
      if (m.id === e.a || m.id === e.b) continue;
      if (crosses(size(chart, e.a), spot(spots, e.a), size(chart, e.b), spot(spots, e.b), m, spot(spots, m.id))) {
        found.push(`${e.a}>${e.b} through ${m.id}`);
      }
    }
  }
  return found;
}

const c = checks();

await c.check('a wire that skips a column or closes a loop passes through no card in between', () => {
  const bad = CHARTS.flatMap(chart => through(chart).map(wire => `${chart.name}: ${wire}`));
  assert.ok(!bad.length, bad.join('; '));
});

c.done();
