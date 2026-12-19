// Tests with no app where the words of angled wires are put when other wires' words are on their line (#464): where the
// words are drawn is where Find brings the board to, words still being typed, with none yet, take no place from the wires
// after them, and the places of a thousand wires' words are worked out in the time a move of a drag can spare.
import './support/nodePage.ts';
import assert from 'node:assert';
import { Event as PageEvent } from 'linkedom';
import type { Card, Wire } from '../src/shared/model.ts';
import { longestLeg } from '../src/web/canvas/wireRoute.ts';
import { wireGeom } from '../src/web/canvas/wires.ts';
import { drawWireWords, editWireWords, placeWords, wordsAt } from '../src/web/canvas/wireWords.ts';
import { wireLabels } from '../src/web/core/dom.ts';
import { session } from '../src/web/core/state.ts';
import { checks } from './support/checks.ts';
import { startPage } from './support/nodePage.ts';

await startPage();
// linkedom's inputs cannot select their text, which typing a wire's words asks of one
Reflect.set(HTMLInputElement.prototype, 'select', () => undefined);
const c = checks();

const note = (id: string, x: number, y: number, w = 220, h = 140): Card => ({
  id,
  type: 'note',
  x,
  y,
  w,
  h,
  title: id,
});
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

await c.check('words still being typed, with none yet, take no place from the wires after them', () => {
  const place = (id: string) => ({ x: wordsAt(wireOf(id))?.x, y: wordsAt(wireOf(id))?.y });
  along();
  session.board.wires[0] = flow('w1', 'X', 'W');
  drawWireWords();
  const alone = place('w2');
  editWireWords('w1');
  drawWireWords();
  assert.deepStrictEqual(place('w2'), alone, 'the words after them stay where they were');
  assert.deepStrictEqual(boxOf('w2'), alone, 'and are drawn there');
  const input = wireLabels.querySelector('input');
  assert.ok(input, 'the words are being typed');
  // linkedom's events are not the DOM's type, though its elements take them
  Reflect.apply(input.dispatchEvent, input, [Object.assign(new PageEvent('keydown'), { key: 'Escape' })]);
  drawWireWords();
  assert.deepStrictEqual(place('w2'), alone, 'and when the edit ends');
});

// the least of a few runs, so a busy machine does not fail what is fast when it is left alone
function fastest(run: () => void, tries = 5) {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < tries; i++) {
    const t = performance.now();
    run();
    best = Math.min(best, performance.now() - t);
  }
  return best;
}

// A wire along a long row and another from a card above it to one below, whose last segment lies along the row's line a long
// way from where the row's words sit. Dragging the second wire's card a pixel used to swap its words from one segment to
// another and back, as the segments came to share a little of the row's line or did not.
await c.check('words stay where they are when a card moves a pixel and no words would sit on them', () => {
  const cards = (dx: number) => [
    note('A', 0, 0, 200, 100),
    note('B', 1161, 270, 200, 100),
    note('C', 298, -31, 200, 100),
    note('D', 408 + dx, 299, 200, 100),
  ];
  const spot = (dx: number, first: string | undefined) => {
    open(cards(dx), [flow('w1', 'A', 'B', first), flow('w2', 'C', 'D', 'no')]);
    placeWords();
    return wordsAt(wireOf('w2'));
  };
  for (let dx = -3; dx <= 3; dx++) {
    const crowded = spot(dx, 'yes'),
      alone = spot(dx, undefined);
    assert.ok(crowded && alone);
    assert.ok(
      Math.hypot(crowded.x - 680.5, crowded.y - 185) > 150,
      `dx ${dx}: the words of w2 are far from those of w1`,
    );
    assert.deepStrictEqual([crowded.x, crowded.y], [alone.x, alone.y], `dx ${dx}: w1 does not move them`);
  }
});

// Cards in a grid, each wired to the one beside it and the one below, every wire angled and with words: every wire's first
// segment lies along the line of others, and the words of each must keep off those before it. The places are worked out on
// each move of a drag, so what they cost grows with the number of wires, not its square.
const msFor = (wires: number) => {
  const side = Math.ceil(Math.sqrt(wires / 2)),
    cards: Card[] = [],
    list: Wire[] = [];
  for (let i = 0; i <= side + 1; i++)
    for (let j = 0; j <= side + 1; j++) cards.push(note(`c${i}-${j}`, i * 300, j * 200));
  for (let i = 0; i < side; i++)
    for (let j = 0; j < side; j++) {
      list.push(flow(`r${i}-${j}`, `c${i}-${j}`, `c${i + 1}-${j + (j % 2)}`, `then wait for ${i}`));
      list.push(flow(`d${i}-${j}`, `c${i}-${j}`, `c${i + (i % 2)}-${j + 1}`, `or ask ${j}`));
    }
  open(cards, list.slice(0, wires));
  return fastest(placeWords);
};
// about 1 ms here for a thousand: the limit is well over that, and under the 100 ms that looking at every wire before it
// took, with a closure and two lists made for each look
const LIMIT_MS = 10;

await c.check('the places of the words of a thousand labelled angled wires take a few milliseconds', () => {
  const ms = msFor(1000);
  assert.ok(ms < LIMIT_MS, `placing the words of ${session.board.wires.length} wires took ${ms.toFixed(1)} ms`);
});

c.done();
console.log('WIRE WORDS PLACE OK');
