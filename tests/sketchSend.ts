// What a build is sent of pen strokes, with no app: a sketch goes whole where its first stroke ranks, one entry for the
// scribble however many of its strokes were asked about, none for a stroke hidden; a screen that is sent says how many
// strokes are drawn on it and its strokes are not sent twice; a screen that is not sent leaves its strokes' sketch, named
// after the screen and placed inside it; a wire to a loose stroke goes to its sketch, and one to a stroke in a section is
// left out, since the sketch has the section's id; and which sketches a build holds, for asking for their names.
import assert from 'node:assert';
import type { Card, Wire } from '../src/shared/model.ts';
import { brief, screensOf, wiresOf } from '../src/web/proto/brief.ts';
import { idOf, sendList, sketchesSent } from '../src/web/proto/sketchSend.ts';

const stroke = (id: string, x: number, y: number, hidden?: boolean): Card => ({
  id,
  type: 'drawing',
  x,
  y,
  w: 30,
  h: 30,
  ow: 30,
  oh: 30,
  pts: [[0, 0]],
  ...(hidden ? { hidden } : {}),
});
const note = (id: string): Card => ({ id, type: 'note', x: 5000, y: 5000, w: 220, h: 140, body: id });
const screen: Card = { id: 'scr', type: 'screen', x: 1000, y: 1000, w: 300, h: 500, name: 'Home' };
const section: Card = { id: 'sec', type: 'section', x: 2000, y: 1000, w: 600, h: 300, name: 'Login' };
const wire = (id: string, a: string, b: string): Wire => ({ id, a, b });

// a scribble of three strokes 20 apart, two on the screen, a stroke on the section and a far one that is hidden
const board: Card[] = [
  note('n'),
  stroke('s1', 0, 0),
  stroke('s2', 20, 0),
  stroke('s3', 40, 0),
  screen,
  stroke('on1', 1050, 1100),
  stroke('on2', 1050, 1200),
  section,
  stroke('in1', 2050, 1100),
  stroke('gone', 100, 100, true),
];
const byId = (...ids: string[]) => ids.flatMap(id => board.filter(c => c.id === id));
const summary = (cards: Card[]) =>
  sendList(cards, board).map(i => [
    i.type,
    idOf(i),
    i.type === 'sketch' || i.type === 'sketched' ? i.strokes.length : 0,
  ]);

assert.deepStrictEqual(
  summary(byId('n', 's2', 's1', 'scr', 'on2', 'sec', 'in1', 'gone')),
  [
    ['note', 'n', 0],
    ['sketch', 's1', 3],
    ['sketched', 'scr', 2],
    ['sketched', 'sec', 1],
  ],
  'a sketch goes once, whole, at its first stroke’s place; a sent section or screen is its sketch’s one entry, so no id is listed twice; a hidden stroke goes nowhere',
);
assert.deepStrictEqual(
  summary(byId('s3')),
  [['sketch', 's1', 3]],
  'a scribble is sent whole when only one of its strokes was asked about',
);
assert.deepStrictEqual(
  summary(byId('on2')),
  [['sketch', 'scr', 2]],
  'the strokes on a screen that is not sent are a sketch, by the screen’s id',
);
assert.deepStrictEqual(
  summary(byId('n', 'scr')),
  [
    ['note', 'n', 0],
    ['sketched', 'scr', 2],
  ],
  'a screen says it is sketched on',
);
const bare: Card = { ...screen, id: 'bare' };
assert.deepStrictEqual(sendList([bare], [bare]), [bare], 'a screen with nothing drawn on it is sent as it is');
assert.deepStrictEqual(sendList([stroke('lone', 0, 0)], []), [], 'and a stroke that is in no sketch is not sent');

const screens = screensOf(board),
  none = new Map();
const sent = (...ids: string[]) => sendList(byId(...ids), board);
const entry = (...ids: string[]) => brief(sent(...ids).find(i => i.type !== 'note') ?? note('x'), screens, none);
assert.deepStrictEqual(entry('s1'), { id: 's1', type: 'sketch', strokes: 3 }, 'a sketch with no name has none');
assert.deepStrictEqual(
  entry('in1'),
  { id: 'sec', type: 'sketch', name: 'Login', strokes: 1 },
  'one in a section is named after it',
);
assert.deepStrictEqual(
  entry('on1'),
  { id: 'scr', type: 'sketch', name: 'Home', strokes: 2, at: { x: 50, y: 100, w: 30, h: 130 } },
  'one on a screen that is not sent is placed inside it',
);
assert.deepStrictEqual(
  entry('scr'),
  { id: 'scr', type: 'screen', name: 'Home', size: { w: 300, h: 500 }, sketched: 2 },
  'the screen says how many strokes it carries',
);

// a wire to a stroke goes to its sketch, the other way too; two strokes of one sketch wired together say nothing; a wire
// to a stroke in the section goes to the section, which is its sketch's id (tests/briefWires.ts has the rest)
const items = sent('n', 's2', 'sec', 'in1'),
  wires = wiresOf(items, [
    wire('w1', 'n', 's3'),
    wire('w2', 's1', 'n'),
    wire('w3', 's1', 's2'),
    wire('w4', 'n', 'in1'),
    wire('w5', 'sec', 'n'),
  ]);
assert.deepStrictEqual(
  wires.get('n'),
  [
    { to: 's1', arrow: 'none' },
    { to: 'sec', arrow: 'none' },
  ],
  'a note’s wire to a stroke goes to its sketch, and to a stroke in a section to the section',
);
assert.deepStrictEqual(wires.get('s1'), [{ to: 'n', arrow: 'none' }], 'a sketch’s own wire is listed under its id');
assert.deepStrictEqual(wires.get('sec'), [{ to: 'n', arrow: 'none' }], 'and the section’s own wire is its own');
const asked = (id: string) => brief(items.find(i => idOf(i) === id) ?? note('x'), screens, wires);
assert.deepStrictEqual(
  asked('s1'),
  { id: 's1', type: 'sketch', strokes: 3, wires: [{ to: 'n', arrow: 'none' }] },
  'the wire is in the sketch’s entry',
);
assert.deepStrictEqual(
  asked('sec'),
  { id: 'sec', type: 'section', name: 'Login', sketched: 1, wires: [{ to: 'n', arrow: 'none' }] },
  'and a sent section is one entry that keeps its own wires and says how many strokes it holds',
);

// the sketches a build holds, for naming: the scribble, the screen's and the section's, and none for a card or a stroke
// that was left out
const heldIds = (...ids: string[]) => sketchesSent(sendList(byId(...ids), board), board).map(k => k.id);
assert.deepStrictEqual(
  heldIds('n', 's2', 'scr', 'on2', 'sec', 'in1', 'gone'),
  ['s1', 'scr', 'sec'],
  'a loose sketch, and each sent screen and section that holds strokes, are sketches sent, once each',
);
assert.deepStrictEqual(heldIds('n'), [], 'a card alone sends no sketch');
assert.deepStrictEqual(heldIds('in1'), ['sec'], 'a stroke in a section that is not sent is still its section’s sketch');
console.log('SKETCH SEND OK');
