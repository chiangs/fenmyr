// Tests with no app that a board's ids are unique and its cards and wires find each other after repair, and that repair
// keeps order and every field it does not check.
import assert from 'node:assert';
import { BOARD_FORMAT } from '../src/shared/boardFormat.ts';
import { check, repair, type Violation } from '../src/shared/boardInvariants.ts';
import { mintId } from '../src/shared/mintId.ts';
import { type Card, parseBoard, type Wire } from '../src/shared/model.ts';

const SHAPE = /^[0-9a-z]{1,8}$/;
const frame = { x: 0, y: 0, w: 10, h: 10 };
const note = (id: string): Card => ({ id, type: 'note', ...frame });
const collection = (id: string, kids: string[], colOf?: Record<string, number>): Card => ({
  id,
  type: 'collection',
  kids,
  ...(colOf ? { colOf } : {}),
  ...frame,
});
const wire = (id: string, a: string, b: string): Wire => ({ id, a, b });
const counter = () => {
  let n = 0;
  return () => `n${n++}`;
};
type Lists = { cards: Card[]; tray: Card[]; wires: Wire[]; trayWires?: Wire[] };
const board = (b: Partial<Lists>): Lists => ({ cards: [], tray: [], wires: [], ...b });
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const kinds = (v: Violation[]) => v.map(x => x.kind);

const fixed: [string, () => void][] = [
  [
    'a later card with a taken id gets a new one, in the board and in Unsorted',
    () => {
      const b = board({ cards: [note('a'), note('a')], tray: [note('a'), note('b')] });
      assert.deepStrictEqual(repair(b, counter()), [
        { kind: 'duplicateCard', id: 'a' },
        { kind: 'duplicateCard', id: 'a' },
      ]);
      assert.deepStrictEqual(
        [...b.cards, ...b.tray].map(c => c.id),
        ['a', 'n0', 'n1', 'b'],
      );
    },
  ],
  [
    'a new id is never one already taken',
    () => {
      const b = board({
        cards: [note('a'), note('a'), note('n0')],
        wires: [wire('n1', 'a', 'n0'), wire('n1', 'a', 'n0')],
      });
      repair(b, counter());
      assert.deepStrictEqual(
        b.cards.map(c => c.id),
        ['a', 'n2', 'n0'],
      );
      assert.deepStrictEqual(
        b.wires.map(w => w.id),
        ['n1', 'n3'],
      );
    },
  ],
  [
    'a later wire with a taken id gets a new one, across the board and Unsorted',
    () => {
      const b = board({
        cards: [note('a'), note('b')],
        wires: [wire('w', 'a', 'b')],
        trayWires: [wire('w', 'b', 'a')],
      });
      assert.deepStrictEqual(repair(b, counter()), [{ kind: 'duplicateWire', id: 'w' }]);
      assert.deepStrictEqual(
        b.wires.map(w => w.id),
        ['w'],
      );
      assert.deepStrictEqual(
        b.trayWires?.map(w => w.id),
        ['n0'],
      );
    },
  ],
  [
    'a wire with an end that is no card is dropped and the rest keep their order',
    () => {
      const b = board({
        cards: [note('a'), note('b')],
        wires: [wire('w1', 'a', 'b'), wire('w2', 'a', 'gone'), wire('w3', 'gone', 'also'), wire('w4', 'b', 'a')],
      });
      assert.deepStrictEqual(repair(b, counter()), [
        { kind: 'wireEnd', wire: 'w2', card: 'gone' },
        { kind: 'wireEnd', wire: 'w3', card: 'gone' },
        { kind: 'wireEnd', wire: 'w3', card: 'also' },
      ]);
      assert.deepStrictEqual(
        b.wires.map(w => w.id),
        ['w1', 'w4'],
      );
    },
  ],
  [
    'a wire may end on a card in Unsorted',
    () => {
      const b = board({
        cards: [note('a')],
        tray: [note('t')],
        wires: [wire('w', 'a', 't')],
        trayWires: [wire('v', 't', 't')],
      });
      assert.deepStrictEqual(check(b), []);
    },
  ],
  [
    'a duplicate wire whose twin loses an end is not renamed',
    () => {
      const b = board({ cards: [note('a')], wires: [wire('w', 'a', 'gone'), wire('w', 'a', 'a')] });
      assert.deepStrictEqual(kinds(repair(b, counter())), ['wireEnd']);
      assert.deepStrictEqual(
        b.wires.map(w => w.id),
        ['w'],
      );
    },
  ],
  [
    'a collection loses a missing kid and keeps the others in order',
    () => {
      const b = board({ cards: [collection('c', ['k2', 'gone', 'k1']), note('k1'), note('k2')] });
      assert.deepStrictEqual(repair(b, counter()), [{ kind: 'kid', collection: 'c', card: 'gone' }]);
      assert.deepStrictEqual(b.cards[0]?.type === 'collection' && b.cards[0].kids, ['k2', 'k1']);
    },
  ],
  [
    'a column for a card that is gone is forgotten, and a kanban keeps the others',
    () => {
      const b = board({ cards: [collection('c', ['k'], { k: 1, gone: 0, k2: 2 }), note('k'), note('k2')] });
      assert.deepStrictEqual(repair(b, counter()), [{ kind: 'colOf', collection: 'c', card: 'gone' }]);
      assert.deepStrictEqual(b.cards[0]?.type === 'collection' && b.cards[0].colOf, { k: 1, k2: 2 });
    },
  ],
  [
    'a card on a screen that is gone comes off it',
    () => {
      const on: Card = { ...note('a'), onFrame: 'gone' };
      const b = board({ cards: [on, { ...note('b'), onFrame: 'a' }] });
      assert.deepStrictEqual(repair(b, counter()), [{ kind: 'onFrame', card: 'a', frame: 'gone' }]);
      assert.deepStrictEqual(
        b.cards.map(c => c.onFrame),
        [undefined, 'a'],
      );
      assert.ok(!('onFrame' in on));
    },
  ],
  [
    'check reports what repair fixes and changes nothing',
    () => {
      const b = board({ cards: [note('a'), note('a'), { ...note('b'), onFrame: 'x' }], wires: [wire('w', 'a', 'x')] });
      const before = clone(b);
      const found = check(b);
      assert.deepStrictEqual(b, before);
      assert.deepStrictEqual(repair(b, counter()), found);
    },
  ],
  [
    'a board with nothing wrong is left as it was',
    () => {
      const b = board({
        cards: [note('a'), collection('c', ['a'], { a: 0 })],
        wires: [wire('w', 'a', 'c')],
        trayWires: [],
      });
      const before = clone(b);
      assert.deepStrictEqual(repair(b, counter()), []);
      assert.deepStrictEqual(b, before);
    },
  ],
  [
    'a board file read from disk loses its dangling wire and keeps what else it has',
    () => {
      const read = parseBoard({
        id: 'b',
        name: 'n',
        zz: { n: 1 },
        cards: [note('a'), note('a')],
        wires: [{ id: 'w1', a: 'a', b: 'gone' }, { id: 'w2', a: 'a', b: 'a', zz: { n: 2 } }, 'junk'],
        trayWires: [{ id: 'w3', a: 'gone', b: 'a' }],
      });
      assert.ok(read);
      assert.deepStrictEqual(read.wires, [{ id: 'w2', a: 'a', b: 'a', zz: { n: 2 } }]);
      assert.deepStrictEqual(read.trayWires, []);
      assert.strictEqual(new Set(read.cards?.map(c => c.id)).size, 2);
      assert.deepStrictEqual(Reflect.get(read, 'zz'), { n: 1 });
    },
  ],
  [
    'a board written by a newer build keeps its wires as they were',
    () => {
      const dangling = { id: 'w', a: 'gone', b: { card: 'x' } };
      const read = parseBoard({ id: 'b', name: 'n', v: BOARD_FORMAT + 1, cards: [], wires: [dangling] });
      assert.deepStrictEqual(read?.wires, [dangling]);
    },
  ],
  [
    'a board file with no wires list still has none after reading',
    () => {
      const read = parseBoard({ id: 'b', name: 'n', cards: [], wires: 'junk' });
      assert.ok(read && !('wires' in read) && !('trayWires' in read));
    },
  ],
  [
    'mintId makes the shape the renderer makes, and not twice the same',
    () => {
      const ids = Array.from({ length: 200 }, mintId);
      assert.ok(ids.every(id => SHAPE.test(id)));
      assert.strictEqual(new Set(ids).size, ids.length);
    },
  ],
];
for (const [name, run] of fixed) {
  run();
  console.log(`ok - ${name}`);
}

// A small seeded generator, so a failing board can be made again.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const withZ = <T extends object>(x: T, n: number): T => ({ ...x, zz: { n } });

function randomBoard(seed: number) {
  const rand = seeded(seed),
    int = (n: number) => Math.floor(rand() * n),
    pick = (xs: string[]) => xs[int(xs.length)] ?? '';
  let tag = 0;
  const cardIds: string[] = [],
    // a small pool of ids makes repeats likely
    cardId = () => (cardIds.length && rand() < 0.3 ? pick(cardIds) : `c${cardIds.push(`c${cardIds.length}`)}`),
    ref = (): string => (rand() < 0.3 ? `ghost${int(4)}` : `c${int(cardIds.length + 1)}`);
  const make = (): Card => {
    const id = cardId(),
      r = rand();
    const card: Card =
      r < 0.25
        ? collection(
            id,
            Array.from({ length: int(5) }, ref),
            rand() < 0.5 ? Object.fromEntries(Array.from({ length: int(4) }, () => [ref(), int(3)])) : undefined,
          )
        : note(id);
    return withZ(rand() < 0.3 ? { ...card, onFrame: ref() } : card, tag++);
  };
  const wireIds: string[] = [],
    makeWire = (): Wire => {
      const id = wireIds.length && rand() < 0.3 ? pick(wireIds) : `w${wireIds.push(`w${wireIds.length}`)}`;
      return withZ(wire(id, ref(), ref()), tag++);
    };
  const list = <T>(make: () => T, max: number) => Array.from({ length: int(max) }, make);
  const cards = list(make, 10),
    tray = list(make, 4);
  return withZ(
    {
      cards,
      tray,
      wires: list(makeWire, 10),
      ...(rand() < 0.5 ? { trayWires: list(makeWire, 4) } : {}),
    },
    tag++,
  );
}

const zz = (x: unknown) => Reflect.get(Object(x), 'zz');
// the tags, in order, of what a list holds
const tags = (xs: readonly object[] | undefined) => (xs ?? []).map(x => zz(x).n);

let fixes = 0;
for (let seed = 1; seed <= 500; seed++) {
  const b = randomBoard(seed),
    before = clone(b),
    taken = new Set<string>(),
    made = seeded(seed + 9999);
  for (const c of [...before.cards, ...before.tray]) taken.add(c.id);
  for (const w of [...before.wires, ...(before.trayWires ?? [])]) taken.add(w.id);
  const known = new Set([...before.cards, ...before.tray].map(c => c.id));
  const newId = () => made().toString(36).slice(2, 10);
  const why = `board ${seed}`;

  const expected = check(clone(before));
  const done = repair(b, newId);
  fixes += done.length;
  assert.deepStrictEqual(done, expected, `${why}: repair reports what check found`);
  assert.deepStrictEqual(check(b), [], `${why}: nothing left to find`);
  const once = clone(b);
  assert.deepStrictEqual(repair(b, newId), [], `${why}: a second repair finds nothing`);
  assert.deepStrictEqual(b, once, `${why}: a second repair changes nothing`);

  // order, and the fields repair does not check
  assert.deepStrictEqual(Reflect.get(b, 'zz'), Reflect.get(before, 'zz'), `${why}: board field kept`);
  for (const key of ['cards', 'tray'] as const) {
    assert.deepStrictEqual(tags(b[key]), tags(before[key]), `${why}: ${key} keep their order and all stay`);
    b[key].forEach((c, i) => {
      assert.deepStrictEqual(zz(c), zz(before[key][i]), `${why}: card field kept`);
      assert.strictEqual(c.type, before[key][i]?.type);
    });
  }
  const wires = [...b.wires, ...(b.trayWires ?? [])],
    wiresBefore = [...before.wires, ...(before.trayWires ?? [])];
  assert.strictEqual(!!b.trayWires, !!before.trayWires, `${why}: Unsorted wires list stays or stays absent`);
  const lives = (w: Wire) => known.has(w.a) && known.has(w.b);
  assert.deepStrictEqual(tags(wires), tags(wiresBefore.filter(lives)), `${why}: wires that survive keep their order`);
  for (const w of wires)
    assert.ok(
      wiresBefore.some(o => zz(o).n === zz(w).n && o.a === w.a && o.b === w.b),
      `${why}: wire ends kept`,
    );
  b.cards.concat(b.tray).forEach((c, i) => {
    const was = [...before.cards, ...before.tray][i];
    if (c.type !== 'collection' || was?.type !== 'collection') return;
    assert.deepStrictEqual(
      c.kids,
      was.kids.filter(k => known.has(k)),
      `${why}: kids keep their order`,
    );
    assert.deepStrictEqual(
      Object.entries(c.colOf ?? {}),
      Object.entries(was.colOf ?? {}).filter(([k]) => known.has(k)),
      `${why}: colOf keeps its order`,
    );
  });

  // ids: unique, new ones fresh and of the app's shape
  const cardIds = [...b.cards, ...b.tray].map(c => c.id),
    wireIds = wires.map(w => w.id);
  assert.strictEqual(new Set(cardIds).size, cardIds.length, `${why}: card ids are unique`);
  assert.strictEqual(new Set(wireIds).size, wireIds.length, `${why}: wire ids are unique`);
  const was = [...before.cards, ...before.tray];
  [...b.cards, ...b.tray].forEach((c, i) => {
    if (c.id === was[i]?.id) return;
    assert.ok(SHAPE.test(c.id) && !taken.has(c.id), `${why}: ${c.id} is a fresh id`);
  });
  for (const w of wires)
    if (!wiresBefore.some(o => o.id === w.id && zz(o).n === zz(w).n)) assert.ok(SHAPE.test(w.id) && !taken.has(w.id));
}
assert.ok(fixes > 500, 'the generated boards have things to fix');
console.log(`ok - 500 generated boards repair to a clean, ordered, lossless board (${fixes} fixes)`);
