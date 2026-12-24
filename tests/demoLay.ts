// The helpers the demo's board modules share (tools/demo/lay.ts), with no app: ids that are the same on every run, rows and
// columns, a section with its question and its Try it, swim lanes laid out by the chart layout with their wires, and the
// board as a file stores it.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { sitsIn } from '../src/shared/processSeed.ts';
import { startHere } from '../tools/demo/boards/startHere.ts';
import { board, column, lanes, question, row, sectionAround, stored, tryIt } from '../tools/demo/lay.ts';
import { checks } from './support/checks.ts';

const c = checks();

await c.check('a board is made with ids that are the same on every run, and stacks in the order made', () => {
  const ids = () => {
    const l = board('x');
    return [l.card('note', {}), l.card('bigTitle', { text: 'T' }), l.card('text', { text: 'Words' })].map(x => x.id);
  };
  assert.deepStrictEqual(ids(), ['x-1', 'x-2', 'x-3']);
  assert.deepStrictEqual(ids(), ids(), 'the same again');
  const l = board('y');
  assert.deepStrictEqual(
    [l.card('note', {}).color, l.card('note', { color: 'sky', tags: ['a'] }).color, l.card('text', {}).color],
    ['white', 'sky', undefined],
    'white unless said, and a text card takes the app’s ink',
  );
  assert.deepStrictEqual(
    [l.card('collection', {}).type === 'collection' && l.card('collection', {}), l.card('colour', {})].map(x =>
      x && 'kids' in x ? x.kids : x && 'hex' in x ? x.hex : x,
    ),
    [[], '#ffffff'],
    'a collection starts with no cards and a colour card with white',
  );
  assert.throws(() => l.card('note', { x: Number.NaN }), /missing a field/, 'a card that is not whole is refused');
  assert.strictEqual(JSON.stringify(startHere()), JSON.stringify(startHere()), 'a module draws the same board twice');
});

await c.check('row and column place cards left to right and top to bottom, top-aligned and left-aligned', () => {
  const l = board('p'),
    a = l.card('note', { w: 100, h: 40 }),
    b = l.card('note', { w: 50, h: 60 }),
    d = l.card('note', { w: 70, h: 20 });
  assert.deepStrictEqual(row([a, b, d], 10, 5, 8), [a, b, d]);
  assert.deepStrictEqual(
    [a, b, d].map(x => [x.x, x.y]),
    [
      [10, 5],
      [118, 5],
      [176, 5],
    ],
  );
  column([a, b, d], 3, 7);
  assert.deepStrictEqual(
    [a, b, d].map(x => [x.x, x.y]),
    [
      [3, 7],
      [3, 71],
      [3, 155],
    ],
    'the default gap is 24',
  );
});

await c.check(
  'a section holds its cards behind them, with the room for its name, and takes a question and a Try it',
  () => {
    const l = board('s'),
      head = l.card('bigTitle', { text: 'Not in it' }),
      cards = row([l.card('note', { w: 200, h: 100 }), l.card('note', { w: 200, h: 140 })], 100, 300);
    const section = sectionAround(l, 'Capture', cards);
    assert.strictEqual(section.type === 'section' && section.name, 'Capture');
    for (const x of cards) assert.ok(sitsIn(section, x), `${x.id} is inside the section`);
    assert.ok(!sitsIn(section, head));
    assert.ok(section.y <= 300 - 58 && section.x <= 100 - 36, 'with 36 round it and 58 above for its name');
    assert.ok(l.cards.indexOf(section) < l.cards.indexOf(cards[0] ?? section), 'it stacks behind its cards');
    assert.strictEqual(l.cards.indexOf(head), 0, 'and in front of the cards made before them');
    const a = question(l, section, 'Which first?'),
      other = sectionAround(l, 'Two', [l.card('note', { x: 900, y: 900, w: 700, h: 300 })]),
      b = question(l, other, 'And then?');
    for (const [q, s] of [
      [a, section],
      [b, other],
    ] as const) {
      assert.ok(sitsIn(s, q), 'the question is in its section');
      assert.strictEqual(q.x + q.w, s.x + s.w - 36, 'at its right edge');
      assert.strictEqual(q.y, s.y + 58, 'under its name');
      assert.deepStrictEqual([q.color, q.type === 'note' && q.tags], ['white', ['ignore']]);
    }
    assert.deepStrictEqual([a.w, a.h], [b.w, b.h], 'the same size in every section');
    const small = sectionAround(l, 'Small', [l.card('note', { x: 2000, y: 2000, w: 100, h: 50 })]),
      c = question(l, small, 'Fits?');
    assert.ok(
      sitsIn(small, c) && c.y + c.h <= small.y + small.h,
      'a section too small for the question grows to hold it',
    );
    const bottom = Math.max(...l.cards.filter(x => sitsIn(section, x)).map(x => x.y + x.h)),
      tip = tryIt(l, section, 'Press K.');
    assert.ok(tip.y >= bottom, 'the Try it note is under the last card');
    assert.ok(sitsIn(section, tip) && tip.y + tip.h <= section.y + section.h, 'and the section grew to hold it');
    assert.deepStrictEqual(
      [tip.type === 'note' && tip.title, tip.color, tip.type === 'note' && tip.tags],
      ['Try it', 'butter', ['ignore']],
    );
    assert.throws(() => sectionAround(l, 'Empty', []), /holds no cards/);
  },
);

await c.check('lanes lays a section for each person, the steps in the lane of who does them, and the wires', () => {
  const people = [
    { name: 'Walker', steps: ['Ask', 'Pay'] },
    { name: 'Guide', steps: ['Answer'] },
    { name: 'Nobody', steps: [] },
  ];
  const wires: [string, string, string?][] = [
    ['Ask', 'Answer', 'in the evening'],
    ['Answer', 'Pay'],
  ];
  const make = () => {
    const l = board('l');
    return { l, made: lanes(l, people, wires) };
  };
  const { l, made } = make();
  const sections = made.filter(x => x.type === 'section'),
    steps = made.filter(x => x.type === 'note');
  assert.deepStrictEqual(
    sections.map(s => s.type === 'section' && s.name),
    ['Walker', 'Guide'],
    'a lane for each person with steps',
  );
  assert.deepStrictEqual([sections[0]?.x, sections[0]?.y], [0, 0], 'the first lane’s top left is the board’s 0, 0');
  const lane = (name: string) => sections.find(s => s.type === 'section' && s.name === name);
  const step = (name: string) => steps.find(s => s.type === 'note' && s.title === name);
  for (const [who, name] of [
    ['Walker', 'Ask'],
    ['Walker', 'Pay'],
    ['Guide', 'Answer'],
  ] as const) {
    const s = lane(who),
      x = step(name);
    assert.ok(s && x && sitsIn(s, x), `${name} is in ${who}'s lane`);
  }
  const [ask, answer, pay] = [step('Ask'), step('Answer'), step('Pay')];
  assert.ok(
    ask && answer && pay && ask.x < answer.x && answer.x < pay.x,
    'in columns that follow the flow across the lanes',
  );
  assert.deepStrictEqual(
    l.wires.map(w => [w.a, w.b, w.kind, w.arrow, w.label]),
    [
      [ask.id, answer.id, 'flow', true, 'in the evening'],
      [answer.id, pay.id, 'flow', true, undefined],
    ],
    'Flow wires, with their words',
  );
  assert.ok(l.cards.indexOf(sections[0] ?? ask) < l.cards.indexOf(ask), 'the lanes stack behind their steps');
  assert.deepStrictEqual(
    sections.map(s => s.type === 'section' && s.color),
    ['sky', 'butter'],
    'each lane its own colour, top to bottom',
  );
  const plain = lanes(board('w'), people, [
    ['Ask', 'Answer'],
    ['Answer', 'Pay'],
  ]);
  const at = (name: string) => plain.find(x => x.type === 'note' && x.title === name)?.x ?? 0;
  assert.ok(answer && ask && answer.x - ask.x > at('Answer') - at('Ask'), 'a wire with words has the room for them');
  assert.strictEqual(JSON.stringify(make().l.cards), JSON.stringify(l.cards), 'the same lanes every time');
  assert.throws(() => lanes(board('m'), [{ name: 'A', steps: ['x'] }], [['x', 'nowhere']]), /no step/);
  assert.throws(
    () =>
      lanes(
        board('n'),
        [
          { name: 'A', steps: ['x'] },
          { name: 'B', steps: ['x'] },
        ],
        [],
      ),
    /two lanes/,
  );
});

await c.check('stored is a board file’s board: its own id, the format, no view, chats or order keys', () => {
  const l = board('t');
  l.card('note', { body: 'x' });
  const made = stored(l, 'a-board', 'A board', 'mint');
  assert.deepStrictEqual(Object.keys(made), ['id', 'v', 'name', 'color', 'cards', 'wires', 'tray']);
  assert.deepStrictEqual(
    [made.id, made.v, made.name, made.color, made.tray],
    ['a-board', BOARD_FORMAT, 'A board', 'mint', []],
  );
});

c.done();
