// Where the Swim lanes starter's wires run: no card sits on another, no words sit on a card, no wire's line passes through
// a card that is not one of its ends, the wire that skips the payment note is the board's one curve and goes over the
// note, and no two arrowheads crowd one card's edge. In Node, from the geometry the page draws a wire with.
import './support/nodePage.ts';
import assert from 'node:assert';
import { isIgnored } from '../src/shared/ignoreTag.ts';
import type { Card, CardOf, Wire } from '../src/shared/model.ts';
import { wireGeom } from '../src/web/canvas/wires.ts';
import { placeWords, wordsAt } from '../src/web/canvas/wireWords.ts';
import { session } from '../src/web/core/state.ts';
import { TEMPLATES } from '../src/web/model/boards.ts';
import { checks } from './support/checks.ts';

const c = checks();
const starter = TEMPLATES['Swim lanes'];
assert.ok(starter, 'Swim lanes is a starter');
const { cards, wires = [] } = starter();
const isSection = (k: Card): k is CardOf<'section'> => k.type === 'section';
const lanes = cards.filter(isSection);
const held = cards.filter(k => !isSection(k));
const steps = held.filter(k => k.type === 'note' && !isIgnored(k));
const title = (k: Card) => ('title' in k && typeof k.title === 'string' ? k.title : '');
const step = (name: string) => {
  const found = steps.find(k => title(k) === name);
  assert.ok(found, `there is a step called ${name}`);
  return found;
};
const wireBetween = (from: string, to: string) => {
  const a = step(from).id,
    b = step(to).id,
    found = wires.find(l => l.a === a && l.b === b);
  assert.ok(found, `there is a wire from ${from} to ${to}`);
  return found;
};
session.board = { id: 'lanes', name: 'Swim lanes', cards, wires, tray: [] };
// the words sit where the page draws them, which keeps those of one wire off another's
placeWords();
const ends = (l: Wire) => {
  const a = cards.find(k => k.id === l.a),
    b = cards.find(k => k.id === l.b);
  assert.ok(a && b, 'a wire joins two cards');
  return { a, b, ...wireGeom(l, a, b) };
};
// the points a wire's line passes through, as the drawing draws it: a quadratic curve from one end to the other
const along = (l: Wire) => {
  const { p0, c1, p2 } = ends(l);
  return Array.from({ length: 161 }, (_, i) => i / 160).map(t => ({
    x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c1.x + t ** 2 * p2.x,
    y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c1.y + t ** 2 * p2.y,
  }));
};
const inside = (k: Card, p: { x: number; y: number }, pad = 0) =>
  p.x > k.x - pad && p.x < k.x + k.w + pad && p.y > k.y - pad && p.y < k.y + k.h + pad;

await c.check(
  'no card overlaps another, the title and the side notes sit clear of the lanes, and no words sit on a card',
  () => {
    held.forEach((a, i) => {
      for (const b of held.slice(i + 1))
        assert.ok(
          a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h,
          `${title(a) || a.type} and ${title(b) || b.type} overlap`,
        );
    });
    for (const k of held.filter(k => k.type === 'bigTitle' || isIgnored(k)))
      for (const s of lanes)
        assert.ok(k.y + k.h <= s.y || k.y >= s.y + s.h, `${title(k) || k.type} sits clear of ${s.name}`);
    for (const l of wires) {
      const at = l.label ? wordsAt(l) : null;
      if (at) {
        // the words are a pill about 100 px wide and 24 tall round their middle
        const words = { x: at.x - 50, y: at.y - 12, w: 100, h: 24 };
        for (const k of held)
          assert.ok(
            words.x >= k.x + k.w || k.x >= words.x + words.w || words.y >= k.y + k.h || k.y >= words.y + words.h,
            `the words ${l.label} sit on ${title(k) || k.type}`,
          );
      }
    }
  },
);

// A wire's line is 2 px wide and its ends stand 6 px off a card, so a line 6 px clear of every card it does not join is
// plainly past it.
await c.check('no wire’s line passes through a card that is not one of its ends', () => {
  for (const l of wires) {
    const { a, b } = ends(l),
      line = along(l);
    for (const k of held.filter(x => x.id !== l.a && x.id !== l.b))
      assert.ok(!line.some(p => inside(k, p, 6)), `${title(a)} to ${title(b)} runs through ${title(k) || k.type}`);
  }
});

await c.check('the wire that skips the payment note is the board’s one curve, over the note and inside Finance', () => {
  const skip = wireBetween('Pay the claim', 'End'),
    note = step('Send a payment note');
  for (const l of wires.filter(l => l !== skip)) assert.strictEqual(l.bend, 0, 'every other wire is straight');
  assert.ok(!skip.angled && (skip.bend ?? 0) !== 0, 'the skip wire is a curve');
  const line = along(skip),
    middle = line.filter(p => p.x > note.x && p.x < note.x + note.w);
  assert.ok(middle.length > 0, 'the wire runs the length of the payment note');
  assert.ok(
    middle.every(p => p.y < note.y),
    'and all of it is above the note, not below it or across it',
  );
  assert.ok(
    line.every(p => lanes.some(s => s.name === 'Finance' && inside(s, p))),
    'in the Finance lane the whole way',
  );
});

// an arrowhead is 14 px across, so two on one card's edge need more than that and some air
await c.check('no card has two arrowheads closer than 40 px', () => {
  for (const k of held) {
    const tips = wires.filter(l => l.b === k.id).map(l => ends(l).p2);
    tips.forEach((p, i) => {
      for (const q of tips.slice(i + 1))
        assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 40, `${title(k)} has two arrowheads closer than 40 px`);
    });
  }
});

c.done();
console.log('LANE STARTER WIRES OK');
