// The board merge (#518): two computers' versions of a board and the version both last had, combined field by field.
// Each check is a story from the issue: what each side did, and what the board holds after. Plain Node.
import assert from 'node:assert';
import { applyEdits, boardOf, factsOf } from '../src/shared/boardEdits.ts';
import { type Clash, mergeBoards } from '../src/shared/boardMerge.ts';
import { keepOrder } from '../src/shared/orderOnBoard.ts';
import { checks } from './support/checks.ts';

const c = checks();
type Board = Record<string, unknown>;
type Item = Record<string, unknown>;

const note = (id: string, ord: string, more: Item = {}): Item => ({
  id,
  type: 'note',
  x: 0,
  y: 0,
  w: 200,
  h: 100,
  name: id,
  ord,
  ...more,
});
const wire = (id: string, a: string, b: string, more: Item = {}): Item => ({ id, a, b, ...more });
const base = (): Board => ({
  id: 'b',
  v: 1,
  name: 'Board',
  cards: [
    note('n1', 'a1', { text: 'one' }),
    note('n2', 'a2', { text: 'two' }),
    {
      id: 'list',
      type: 'checklist',
      x: 0,
      y: 0,
      w: 200,
      h: 200,
      ord: 'a3',
      title: 'Jobs',
      items: [
        { id: 'i1', t: 'wash', ord: 'a0' },
        { id: 'i2', t: 'dry', ord: 'a1' },
      ],
    },
    {
      id: 'k',
      type: 'collection',
      x: 0,
      y: 0,
      w: 400,
      h: 300,
      ord: 'a4',
      kanban: true,
      kids: ['n2'],
      colNames: ['To do', 'Done'],
      colIds: ['c1', 'c2'],
      colOrd: { c1: 'a0', c2: 'a1' },
      kidOrd: { n2: 'a0' },
      colOf: { n2: 0 },
    },
    { id: 'box', type: 'collection', x: 0, y: 0, w: 300, h: 300, ord: 'a5', kids: [], name: 'Box' },
  ],
  wires: [wire('w1', 'n1', 'n2')],
  tray: [],
});

// a copy of the base, changed by `edit`
const changed = (edit: (b: Board) => void): Board => {
  const b = structuredClone(base());
  edit(b);
  return b;
};
const isItem = (x: unknown): x is Item => typeof x === 'object' && x !== null;
const list = (b: Board | Item | null | undefined, key: string): Item[] => {
  const v = b?.[key];
  return Array.isArray(v) ? v.filter(isItem) : [];
};
const cards = (b: Board | null) => list(b, 'cards');
const card = (b: Board | null, id: string) => cards(b).find(x => x.id === id);
const ids = (b: Board | null) => cards(b).map(x => x.id);
const kinds = (clashes: Clash[]) => clashes.map(x => x.kind);
const edit = (b: Board, id: string, fields: Item) => Object.assign(card(b, id) ?? {}, fields);
const drop = (b: Board, id: string) => {
  b.cards = cards(b).filter(x => x.id !== id);
};

await c.check('merging nothing changes nothing', () => {
  const m = mergeBoards(base(), base(), base());
  assert.deepStrictEqual(m, { board: base(), taken: [], clashes: [] });
});

await c.check('a change on one side only is taken, and this computer’s own change stays', () => {
  const ours = changed(b => edit(b, 'n1', { text: 'one, here' })),
    theirs = changed(b => edit(b, 'n2', { text: 'two, there' }));
  const m = mergeBoards(base(), ours, theirs);
  assert.deepStrictEqual([card(m.board, 'n1')?.text, card(m.board, 'n2')?.text], ['one, here', 'two, there']);
  assert.deepStrictEqual(m.clashes, []);
  assert.strictEqual(m.taken.length, 1);
});

await c.check('a card moved here and reworded there takes both', () => {
  const ours = changed(b => edit(b, 'n1', { x: 500, ord: 'a9' })),
    theirs = changed(b => edit(b, 'n1', { text: 'reworded' }));
  const m = mergeBoards(base(), ours, theirs);
  assert.deepStrictEqual(m.clashes, []);
  assert.deepStrictEqual(
    [card(m.board, 'n1')?.x, card(m.board, 'n1')?.text, ids(m.board).at(-1)],
    [500, 'reworded', 'n1'],
  );
});

await c.check(
  'the same field changed both ways is a clash that keeps this computer’s, and its edits make it theirs',
  () => {
    const ours = changed(b => edit(b, 'n1', { text: 'mine' })),
      theirs = changed(b => edit(b, 'n1', { text: 'theirs' }));
    const m = mergeBoards(base(), ours, theirs);
    assert.deepStrictEqual(kinds(m.clashes), ['field']);
    assert.strictEqual(card(m.board, 'n1')?.text, 'mine');
    const taken = boardOf(applyEdits(factsOf(m.board ?? {}), m.clashes[0]?.take ?? []));
    assert.strictEqual(card(taken, 'n1')?.text, 'theirs');
  },
);

await c.check('the same change on both sides is no change and no clash', () => {
  const both = changed(b => edit(b, 'n1', { text: 'agreed' }));
  const m = mergeBoards(base(), both, structuredClone(both));
  assert.deepStrictEqual([m.taken, m.clashes], [[], []]);
});

await c.check('a card deleted there and left alone here goes, with its wires', () => {
  const m = mergeBoards(
    base(),
    base(),
    changed(b => drop(b, 'n1')),
  );
  assert.deepStrictEqual(m.clashes, []);
  assert.strictEqual(card(m.board, 'n1'), undefined);
  assert.deepStrictEqual(m.board?.wires, []);
});

await c.check('a card deleted there and changed here is kept and asked about', () => {
  const m = mergeBoards(
    base(),
    changed(b => edit(b, 'n1', { text: 'still here' })),
    changed(b => drop(b, 'n1')),
  );
  assert.deepStrictEqual(kinds(m.clashes), ['droppedThere']);
  assert.strictEqual(card(m.board, 'n1')?.text, 'still here');
});

await c.check('a wire added here to a card deleted there is asked about, not lost', () => {
  const ours = changed(b => {
      b.wires = [...list(b, 'wires'), wire('w2', 'n1', 'list')];
    }),
    theirs = changed(b => {
      drop(b, 'list');
    });
  const m = mergeBoards(base(), ours, theirs);
  assert.deepStrictEqual(kinds(m.clashes), ['droppedThere']);
  assert.ok(list(m.board, 'wires').some(w => w.id === 'w2'));
});

await c.check(
  'a card deleted here and changed there stays deleted and is asked about; taking theirs brings it back',
  () => {
    const m = mergeBoards(
      base(),
      changed(b => drop(b, 'n1')),
      changed(b => edit(b, 'n1', { text: 'changed there' })),
    );
    assert.deepStrictEqual(kinds(m.clashes), ['droppedHere']);
    assert.strictEqual(card(m.board, 'n1'), undefined);
    const back = boardOf(applyEdits(factsOf(m.board ?? {}), m.clashes[0]?.take ?? []));
    assert.strictEqual(card(back, 'n1')?.text, 'changed there');
  },
);

await c.check('two new cards, one from each side, are both there in the order of their keys', () => {
  const ours = changed(b => {
      b.cards = [...cards(b), note('mine', 'a6')];
    }),
    theirs = changed(b => {
      b.cards = [...cards(b), note('theirs', 'a7')];
    });
  const m = mergeBoards(base(), ours, theirs);
  assert.deepStrictEqual(ids(m.board).slice(-2), ['mine', 'theirs']);
});

await c.check('a checklist takes an item from each side, and a tick there with a reword here', () => {
  const items = (b: Board | null) => list(card(b, 'list'), 'items');
  const ours = changed(b => {
      const [first, ...rest] = items(b);
      edit(b, 'list', { items: [{ ...first, ...{ t: 'wash up' } }, ...rest, { id: 'i3', t: 'mine', ord: 'a2' }] });
    }),
    theirs = changed(b => {
      const [first, ...rest] = items(b);
      edit(b, 'list', { items: [{ ...first, ...{ done: true } }, ...rest, { id: 'i4', t: 'theirs', ord: 'a3' }] });
    });
  const m = mergeBoards(base(), ours, theirs);
  assert.deepStrictEqual(m.clashes, []);
  assert.deepStrictEqual(
    items(m.board).map(i => [i.id, i.t, i.done]),
    [
      ['i1', 'wash up', true],
      ['i2', 'dry', undefined],
      ['i3', 'mine', undefined],
      ['i4', 'theirs', undefined],
    ],
  );
});

await c.check('a kanban column renamed there and a card moved to it here both land', () => {
  const ours = changed(b => edit(b, 'k', { colOf: { n2: 1 } })),
    theirs = changed(b => edit(b, 'k', { colNames: ['To do', 'Shipped'] }));
  const m = mergeBoards(base(), ours, theirs);
  assert.deepStrictEqual(m.clashes, []);
  assert.deepStrictEqual([card(m.board, 'k')?.colNames, card(m.board, 'k')?.colOf], [['To do', 'Shipped'], { n2: 1 }]);
});

await c.check('a card put in one collection here and another there stays where this computer put it, and asks', () => {
  const ours = changed(b => {
      edit(b, 'box', { kids: ['n1'], kidOrd: { n1: 'a0' } });
    }),
    theirs = changed(b => {
      edit(b, 'k', { kids: ['n2', 'n1'], kidOrd: { n2: 'a0', n1: 'a1' }, colOf: { n2: 0, n1: 1 } });
    });
  const m = mergeBoards(base(), ours, theirs);
  assert.deepStrictEqual(kinds(m.clashes), ['field']);
  assert.deepStrictEqual([card(m.board, 'box')?.kids, card(m.board, 'k')?.kids], [['n1'], ['n2']]);
  const taken = boardOf(applyEdits(factsOf(m.board ?? {}), m.clashes[0]?.take ?? []));
  assert.deepStrictEqual(
    [card(taken, 'box')?.kids, card(taken, 'k')?.kids, card(taken, 'k')?.colOf],
    [[], ['n2', 'n1'], { n2: 0, n1: 1 }],
  );
});

await c.check('a card sent to Unsorted there leaves the board here', () => {
  const theirs = changed(b => {
    const n1 = card(b, 'n1') ?? {};
    drop(b, 'n1');
    b.tray = [n1];
  });
  const m = mergeBoards(base(), base(), theirs);
  assert.deepStrictEqual(
    [m.clashes, ids(m.board).includes('n1'), list(m.board, 'tray').map(x => x.id)],
    [[], false, ['n1']],
  );
});

await c.check('a field this build doesn’t know is merged like any other', () => {
  const theirs = changed(b => {
    edit(b, 'n1', { sparkle: { level: 3 } });
    b.mood = 'calm';
  });
  const m = mergeBoards(base(), base(), theirs);
  assert.deepStrictEqual([card(m.board, 'n1')?.sparkle, m.board?.mood], [{ level: 3 }, 'calm']);
});

await c.check('this computer’s part, and what a copy leaves out, stay as they are here', () => {
  const vault = {
    id: 'v',
    type: 'vaultNote',
    x: 0,
    y: 0,
    w: 200,
    h: 100,
    ord: 'a8',
    vault: 'V',
    path: 'p.md',
    excerpt: 'words',
  };
  const ours = changed(b => {
    b.view = { x: 1, y: 2, z: 1 };
    b.chat = [{ role: 'user', text: 'hi' }];
    b.cards = [...cards(b), vault];
  });
  const withVault = (b: Board) => ({ ...b, cards: [...cards(b), { ...vault, excerpt: undefined }] });
  const theirs = changed(b => edit(b, 'n2', { text: 'there' }));
  const m = mergeBoards(withVault(base()), ours, withVault(theirs));
  assert.deepStrictEqual(m.clashes, []);
  assert.deepStrictEqual(
    [m.board?.view, m.board?.chat, card(m.board, 'v')?.excerpt, card(m.board, 'n2')?.text],
    [{ x: 1, y: 2, z: 1 }, [{ role: 'user', text: 'hi' }], 'words', 'there'],
  );
});

await c.check('a board on both sides with no version in common is one clash for the whole board', () => {
  const m = mergeBoards(
    null,
    base(),
    changed(b => edit(b, 'n1', { text: 'elsewhere' })),
  );
  assert.deepStrictEqual([kinds(m.clashes), card(m.board, 'n1')?.text], [['unrelated'], 'one']);
  assert.deepStrictEqual(mergeBoards(null, base(), base()).clashes, []);
  const mine = { ...base(), view: { x: 3, y: 4, z: 2 } };
  const m2 = mergeBoards(
    null,
    mine,
    changed(b => drop(b, 'n1')),
  );
  const taken = boardOf(applyEdits(factsOf(m2.board ?? {}), m2.clashes[0]?.take ?? []));
  assert.deepStrictEqual(
    [taken.view, ids(taken).includes('n1')],
    [{ x: 3, y: 4, z: 2 }, false],
    'taking theirs keeps the view',
  );
});

await c.check('a whole board: new there, removed there, removed here', () => {
  assert.deepStrictEqual(mergeBoards(null, null, base()).board, base());
  assert.deepStrictEqual(kinds(mergeBoards(base(), base(), null).clashes), ['removedThere']);
  assert.deepStrictEqual(mergeBoards(base(), null, base()), { board: null, taken: [], clashes: [] });
  assert.deepStrictEqual(
    kinds(
      mergeBoards(
        base(),
        null,
        changed(b => edit(b, 'n1', { text: 'x' })),
      ).clashes,
    ),
    ['droppedHere'],
  );
});

// Random boards: two computers each make a few changes to the same board.
let seed = 7;
const rand = (n: number) => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return Math.floor(seed / 65536) % n;
};
const KEYS = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9'];
function randomly(b: Board, who: string) {
  for (let i = 0, n = 1 + rand(4); i < n; i++) {
    const list = cards(b),
      pick = list[rand(list.length)];
    if (!pick) continue;
    const roll = rand(6);
    if (roll === 0) pick.text = `${who} ${rand(3)}`;
    else if (roll === 1) pick.ord = KEYS[rand(KEYS.length)];
    else if (roll === 2 && pick.type === 'note') drop(b, String(pick.id));
    else if (roll === 3) b.cards = [...list, note(`${who}${i}${rand(1000)}`, KEYS[rand(KEYS.length)] ?? 'a1')];
    else if (roll === 4) pick.x = rand(5) * 100;
    else b.name = `${who} ${rand(2)}`;
  }
  keepOrder(b);
}

await c.check('on random boards: merging twice is merging once, and the two sides agree when nothing clashes', () => {
  for (let run = 0; run < 300; run++) {
    const was = base(),
      ours = structuredClone(was),
      theirs = structuredClone(was);
    keepOrder(was);
    randomly(ours, 'here');
    randomly(theirs, 'there');
    const m = mergeBoards(was, ours, theirs);
    const again = mergeBoards(was, m.board, theirs);
    assert.deepStrictEqual([again.board, again.taken], [m.board, []], `run ${run}: merging again`);
    if (m.clashes.length) continue;
    const other = mergeBoards(was, theirs, ours);
    assert.deepStrictEqual(other.board, m.board, `run ${run}: the other way round`);
  }
});

c.done();
