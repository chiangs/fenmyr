// What Myra's chat is sent of pen strokes, with no app: a loose sketch is one entry at its first stroke's place, listing
// its strokes and never an id of its own; a sent section or screen holds its strokes on its own entry; a section that
// was left out to fit gives its strokes as a sketch named for it; strokes that were left out or are hidden are not
// listed, and the box and the cards drawn over come from the ones that are; and the sketches that go as pictures are the
// selected ones and those wired to them, three at most, else the one drawn last.
import assert from 'node:assert';
import type { Card } from '../src/shared/model.ts';
import { boardSketches, chatSketches } from '../src/web/myra/sketchSees.ts';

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
const note = (id: string, x: number, y: number, hidden?: boolean): Card => ({
  id,
  type: 'note',
  x,
  y,
  w: 100,
  h: 100,
  ...(hidden ? { hidden } : {}),
});
const section: Card = { id: 'sec', type: 'section', x: 2000, y: 0, w: 600, h: 300, name: 'Login' };
const screen: Card = { id: 'scr', type: 'screen', x: 4000, y: 0, w: 300, h: 500, name: 'Home' };
const collection: Card = { id: 'col', type: 'collection', x: 0, y: 0, w: 400, h: 400, kids: [] };

const board: Card[] = [
  note('n', 0, 0),
  // as wide as the first stroke's corner and no more
  { ...note('lft', -5, 10), w: 20 },
  collection,
  screen,
  stroke('s1', 10, 10),
  stroke('s2', 30, 10),
  stroke('s3', 50, 10),
  section,
  stroke('in1', 2050, 100),
  stroke('in2', 2400, 100),
  stroke('on1', 4050, 100),
  stroke('far', 9000, 9000),
  stroke('gone', 12, 12, true),
  note('h', 20, 20, true),
  note('edge', 80, 10),
  note('apart', 5000, 5000),
];
const entry = (c: Card) => ({ id: c.id, type: c.type });
const sees = (sent: Card[], selected: string[] = [], all = board) => boardSketches(sent, all, new Set(selected), entry);
const ids = (cards: Card[]) => cards.map(c => c.id);

const whole = sees(board, ['s2']);
assert.deepStrictEqual(
  whole.map(e => e.type),
  ['note', 'note', 'collection', 'screen', 'sketch', 'section', 'sketch', 'note', 'note', 'note'],
  'a sketch takes its first stroke’s place, the strokes of a section and a screen take none, and a hidden stroke goes',
);
assert.deepStrictEqual(
  whole[4],
  {
    type: 'sketch',
    strokes: ['s1', 's2', 's3'],
    x: 10,
    y: 10,
    w: 70,
    h: 30,
    // the note whose edge the sketch ends at is not under it; the hidden one is not seen; a collection is not drawn over
    over: ['n', 'lft'],
    selected: true,
  },
  'a loose sketch has its strokes, its box, what is drawn over it and that it is selected, and no id',
);
assert.deepStrictEqual(
  whole[3],
  { id: 'scr', type: 'screen', strokes: ['on1'] },
  'a screen lists the strokes drawn on it',
);
assert.deepStrictEqual(whole[5], { id: 'sec', type: 'section', strokes: ['in1', 'in2'] }, 'a section, the ones in it');
assert.deepStrictEqual(
  whole[6],
  {
    type: 'sketch',
    strokes: ['far'],
    x: 9000,
    y: 9000,
    w: 30,
    h: 30,
  },
  'one with nothing over it, and not selected, says neither',
);
const listed = whole.flatMap(e => [...('id' in e ? [e.id] : []), ...('strokes' in e ? e.strokes : [])]);
assert.strictEqual(listed.length, new Set(listed).size, 'no id is listed twice');

// the section was left out to fit: its strokes are a sketch of their own, named for it, where the first of them was
const noSection = board.filter(c => c.id !== 'sec');
const [first, ...rest] = sees(noSection, [], board).filter(e => e.type === 'sketch' && 'name' in e);
assert.deepStrictEqual(rest, [], 'one sketch is named');
assert.deepStrictEqual(
  first,
  { type: 'sketch', strokes: ['in1', 'in2'], name: 'Login', x: 2050, y: 100, w: 380, h: 30 },
  'the section’s strokes, with its name for theirs',
);
assert.deepStrictEqual(
  sees(noSection, [], board).map(e => e.type),
  ['note', 'note', 'collection', 'screen', 'sketch', 'sketch', 'sketch', 'note', 'note', 'note'],
  'in the place of its first stroke, and with no second entry for the section',
);

// strokes left out to fit are not listed, and the sketch is what is left of them
const trimmed = sees(
  board.filter(c => c.id !== 's1' && c.id !== 'in2'),
  [],
  board,
);
assert.deepStrictEqual(
  trimmed.flatMap(e => ('strokes' in e ? [e.strokes] : [])),
  [['on1'], ['s2', 's3'], ['in1'], ['far']],
  'a sketch and a section list the strokes that were sent',
);
assert.deepStrictEqual(
  trimmed.find(e => e.type === 'sketch' && 'strokes' in e && e.strokes[0] === 's2'),
  { type: 'sketch', strokes: ['s2', 's3'], x: 30, y: 10, w: 50, h: 30, over: ['n'] },
  'its box shrinks to them, so a note it no longer reaches is not under it',
);
assert.strictEqual(
  sees(board.filter(c => !['s1', 's2', 's3'].includes(c.id))).filter(e => e.type === 'sketch').length,
  1,
  'with all of a sketch’s strokes left out there is no entry for it',
);

// the tray is a list of its own: its strokes are not joined to the board's
const tray = [stroke('t1', 10, 10), note('t2', 0, 0), stroke('t3', 5000, 5000)];
assert.deepStrictEqual(
  sees(tray, [], tray).map(e => ('strokes' in e ? e.strokes : e.type)),
  [['t1'], 'note', ['t3']],
  'two sketches of one stroke each, and the note between',
);

// the pictures
const picked = (selected: string[], wires: { id: string; a: string; b: string }[] = [], cards = board) =>
  chatSketches(cards, new Set(selected), wires).map(s => s.id);
assert.deepStrictEqual(picked([]), ['far'], 'with nothing selected, the sketch drawn last');
assert.deepStrictEqual(picked(['in2']), ['sec'], 'a selected stroke in a section brings the section’s sketch alone');
assert.deepStrictEqual(picked(['screen']), ['far'], 'a selection that is about no sketch brings the last');
assert.deepStrictEqual(picked(['scr']), ['scr'], 'a selected screen brings the strokes on it');
assert.deepStrictEqual(
  picked(['n'], [{ id: 'w', a: 'n', b: 's3' }]),
  ['s1'],
  'a card wired to a stroke brings its sketch',
);
const many: Card[] = Array.from({ length: 5 }, (_, i) => stroke(`m${i}`, i * 500, 0));
assert.deepStrictEqual(
  picked(ids(many), [], many),
  ['m4', 'm3', 'm2'],
  'five selected sketches send three, the ones drawn last',
);
assert.deepStrictEqual(picked([], [], [note('n', 0, 0)]), [], 'a board with no strokes has none');
assert.deepStrictEqual(picked([], [], [stroke('h', 0, 0, true)]), [], 'nor one whose strokes are hidden');
console.log('SKETCH SEES OK');
