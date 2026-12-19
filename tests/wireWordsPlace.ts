// Tests with no app where the words of angled wires are put when other wires' words are on their line (#464): where the
// words are drawn is where Find brings the board to.
import './support/nodePage.ts';
import assert from 'node:assert';
import type { Card, Wire } from '../src/shared/model.ts';
import { longestLeg } from '../src/web/canvas/wireRoute.ts';
import { wireGeom } from '../src/web/canvas/wires.ts';
import { drawWireWords, wordsAt } from '../src/web/canvas/wireWords.ts';
import { wireLabels } from '../src/web/core/dom.ts';
import { session } from '../src/web/core/state.ts';
import { checks } from './support/checks.ts';
import { startPage } from './support/nodePage.ts';

await startPage();
const c = checks();

const note = (id: string, x: number, y: number): Card => ({ id, type: 'note', x, y, w: 220, h: 140, title: id });
const flow = (id: string, a: string, b: string, label?: string): Wire => ({
  id,
  a,
  b,
  kind: 'flow',
  arrow: true,
  angled: true,
  ...(label ? { label } : {}),
});
const LONG = 'no cover, so ask someone to step in';
const LONGER = 'approved by the manager, then sent on to payroll';
const open = (cards: Card[], wires: Wire[]) => {
  session.board = { id: 'words', name: 'Words', cards, wires, tray: [] };
};
const wireOf = (id: string) => {
  const found = session.board.wires.find(l => l.id === id);
  assert.ok(found, `there is a wire ${id}`);
  return found;
};
// what the page drew for a wire: the middle of its words
const boxOf = (id: string) => {
  const box = [...wireLabels.children].find(e => e instanceof HTMLElement && e.dataset.wire === id);
  assert.ok(box instanceof HTMLElement, `the words of ${id} are drawn`);
  return { x: Number.parseFloat(box.style.left), y: Number.parseFloat(box.style.top) };
};
// a straight angled wire to a card two steps on, and a bent one to a card a little above in between, leaving one card
const along = () =>
  open(
    [note('X', 0, 200), note('Y', 800, 100), note('W', 1600, 200)],
    [flow('w1', 'X', 'W', LONGER), flow('w2', 'X', 'Y', LONG)],
  );

await c.check('Find goes where the words are drawn, not to the longest segment their wire has', () => {
  along();
  drawWireWords();
  const second = wireOf('w2'),
    a = session.board.cards.find(k => k.id === second.a),
    b = session.board.cards.find(k => k.id === second.b);
  assert.ok(a && b);
  const { pts } = wireGeom(second, a, b);
  assert.ok(pts);
  const longest = longestLeg(pts);
  const drawn = boxOf('w2');
  assert.notDeepStrictEqual(drawn, { x: longest.x, y: longest.y }, 'the words of w2 keep off those of w1');
  for (const id of ['w1', 'w2'])
    assert.deepStrictEqual(
      { x: wordsAt(wireOf(id))?.x, y: wordsAt(wireOf(id))?.y },
      boxOf(id),
      `Find takes the board to the words of ${id}, where they are drawn`,
    );
});

c.done();
console.log('WIRE WORDS PLACE OK');
